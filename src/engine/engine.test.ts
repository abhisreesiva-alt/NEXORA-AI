import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFiveWhys,
  buildSixMAnalysis,
  computeFingerprint,
  executePipeline,
  runAllScenariosBenchmark,
  validateCitations,
} from './agents.ts';
import { buildDeviceFleet } from './devices.ts';
import { detectAnomalies } from './detector.ts';
import { ReadOnlyGateway } from './gateway.ts';
import {
  MAX_UPLOAD_BYTES,
  createStreamingCsvValidator,
  formatValidationErrorsCsv,
  parseCsvLine,
  validateAndParseTelemetryUpload,
} from './csvValidator.ts';
import {
  buildSampleCsv,
  generateCsvChunk,
  generateTelemetry,
  parseTelemetryUpload,
} from './telemetry.ts';
import { METRICS, SCENARIO_IDS } from './types.ts';

test('seeded telemetry generation is deterministic', () => {
  const a = generateTelemetry('database_latency', 60, 42);
  const b = generateTelemetry('database_latency', 60, 42);
  assert.deepEqual(a, b);
  assert.equal(a.length, 60);
  assert.equal(a[0].component, 'postgres-db');
});

test('normal scenario produces zero false-positive anomaly events', () => {
  const rows = generateTelemetry('normal', 60, 42);
  const detection = detectAnomalies(rows);
  assert.equal(detection.events.length, 0);
});

test('all 6 benchmark scenarios identify expected root cause and separate symptoms', () => {
  const results = runAllScenariosBenchmark(42, 60);
  assert.equal(results.length, SCENARIO_IDS.length);
  for (const res of results) {
    assert.equal(
      res.passed,
      true,
      `Scenario ${res.scenario} failed: expected ${res.expectedRoot}, got ${res.detectedRoot}, FP=${res.falsePositives}`,
    );
  }
});

test('read-only gateway logs allowed reads and blocks write attempts', () => {
  const rows = generateTelemetry('database_latency', 60, 42);
  const detection = detectAnomalies(rows);
  const gateway = new ReadOnlyGateway(rows, detection.events);

  const fetched = gateway.getMetrics('Signal Analyst');
  assert.equal(fetched.length, 60);
  const blocked = gateway.attemptWriteOperation('Diagnostician', 'RESTART SERVICE', 'postgres-db');
  assert.equal(blocked.status, 'WRITE_BLOCKED');
  assert.equal(blocked.operation, 'WRITE_ATTEMPT');

  const log = gateway.getAuditLog();
  assert.equal(log.length, 2);
  assert.equal(log[0].status, 'ALLOWED');
  assert.equal(log[1].status, 'WRITE_BLOCKED');
});

test('citation gate keeps valid IDs and strips hallucinated IDs', () => {
  const res = validateCitations(['E1', 'E99', 'E2', 'E1'], ['E1', 'E2']);
  assert.deepEqual(res.verified, ['E1', 'E2']);
  assert.deepEqual(res.stripped, ['E99']);
  assert.equal(res.integrity, 'partial');

  const clean = validateCitations(['E1', 'E2'], ['E1', 'E2']);
  assert.equal(clean.integrity, 'verified');
  assert.deepEqual(clean.stripped, []);
});

test('compressed evidence packet significantly shrinks token payload vs raw series', () => {
  const rows = generateTelemetry('database_latency', 120, 42);
  const run = executePipeline({
    key: 'db|120|42',
    label: 'Database latency',
    scenario: 'database_latency',
    count: 120,
    seed: 42,
    rows,
  });
  assert.ok(
    run.packet.compressedTokensEstimate < run.packet.rawTokensEstimate * 0.5,
    `Expected >50% compression, got ${run.packet.compressedTokensEstimate} vs ${run.packet.rawTokensEstimate}`,
  );
  const fp1 = computeFingerprint(run.diagnosis.component, run.detection.events);
  const fp2 = computeFingerprint(run.diagnosis.component, run.detection.events);
  assert.equal(fp1, fp2);
});

test('telemetry CSV parser accepts valid sample CSV and rejects malformed payloads', () => {
  const csv = buildSampleCsv();
  const parsed = parseTelemetryUpload(csv, 'sample.csv');
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.rows.length, 60);
  }

  const bad = parseTelemetryUpload('t,cpu_usage_pct\n2026-01-01,50', 'too-short.csv');
  assert.equal(bad.ok, false);

  const badJson = parseTelemetryUpload('{not json', 'broken.json');
  assert.equal(badJson.ok, false);
});

test('buildWhatWhereWhy returns grounded answers for both fault and healthy scenarios', async () => {
  const { buildWhatWhereWhy } = await import('./agents');
  const faultRun = executePipeline({
    key: 'db-www',
    label: 'Database latency',
    scenario: 'database_latency',
    source: 'webhook',
    count: 60,
    seed: 42,
    rows: generateTelemetry('database_latency', 60, 42),
  });
  const faultSummary = buildWhatWhereWhy(faultRun);
  assert.ok(faultSummary.what.includes('DB response time'));
  assert.ok(faultSummary.where.includes('postgres-db'));
  assert.ok(faultSummary.why.length > 10);
  assert.equal(faultRun.source, 'webhook');

  const healthyRun = executePipeline({
    key: 'ok-www',
    label: 'Normal baseline',
    scenario: 'normal',
    count: 60,
    seed: 42,
    rows: generateTelemetry('normal', 60, 42),
  });
  const healthySummary = buildWhatWhereWhy(healthyRun);
  assert.ok(healthySummary.what.toLowerCase().includes('no abnormal'));
});

test('workflow blueprints export non-empty AGENT_WORKFLOW, README, and presentation outline', async () => {
  const bp = await import('./workflowBlueprint.ts');
  assert.ok(bp.AGENT_WORKFLOW_MARKDOWN.includes('gemini-3.5-flash-lite'));
  assert.ok(bp.GITHUB_README_MARKDOWN.includes('/api/ingest'));
  assert.ok(bp.PRESENTATION_OUTLINE_MARKDOWN.includes('Slide 1'));
});

test('Five Whys, 6M framework, and device fleet reflect active fault run', () => {
  const faultRun = executePipeline({
    key: 'db-6m',
    label: 'Database latency',
    scenario: 'database_latency',
    count: 60,
    seed: 42,
    rows: generateTelemetry('database_latency', 60, 42),
  });
  const whys = buildFiveWhys(faultRun);
  assert.equal(whys.length, 5);
  assert.ok(whys.some((w) => w.includes('postgres-db')));

  const sixM = buildSixMAnalysis(faultRun);
  assert.equal(sixM.entries.length, 6);
  assert.equal(sixM.primaryCategory, 'Machine');
  assert.equal(sixM.entries.find((e) => e.category === 'Machine')?.likelihood, 'Primary');

  const fleet = buildDeviceFleet(faultRun, 'REST API');
  assert.equal(fleet.length, 14);
  const dbNode = fleet.find((d) => d.id === 'postgres-db');
  assert.equal(dbNode?.status, 'critical');
  assert.ok((dbNode?.anomalyScore ?? 0) >= 68);
});

test('streaming CSV validator scans 1,000,000+ rows, rectifies 100% of errors, and preserves global anomaly evidence', () => {
  const TOTAL = 1_000_000;
  const CHUNK = 50_000;
  const proc = createStreamingCsvValidator({
    fileName: 'million_rows_test.csv',
    fileSizeBytes: TOTAL * 66,
    autoRectify: true,
  });
  proc.pushChunk(`${['t', 'component', ...METRICS].join(',')}\n`);
  for (let i = 0; i < TOTAL; i += CHUNK) {
    proc.pushChunk(generateCsvChunk(i, Math.min(CHUNK, TOTAL - i), TOTAL, true));
  }
  const report = proc.finish();

  assert.equal(report.ok, true);
  assert.equal(report.autoRectified, true);
  assert.equal(report.totalRowsScanned, TOTAL);
  assert.equal(report.cleanOutputRowCount, TOTAL);
  assert.equal(report.rectifiedRowCount, report.errorRowCount);
  assert.equal(report.rectifiedIssueCount, report.totalErrors + report.totalWarnings);
  assert.ok(report.totalErrors > 300, `Expected > 300 errors, got ${report.totalErrors}`);
  assert.equal(report.analysisRows.length, 500);
  assert.equal(report.downsampledFrom, TOTAL);
  assert.ok(report.totalAnomalousRowsDetected > 10000);
  assert.equal(report.primaryAnomalyMetric, 'db_response_time_ms');

  const dbEv = report.globalEvidence.find((e) => e.metric === 'db_response_time_ms');
  assert.ok(dbEv && dbEv.maxValue > 380, `Expected DB peak > 380ms, got ${dbEv?.maxValue}`);
  assert.ok(
    report.analysisRows.some((r) => r.db_response_time_ms >= 380),
    'Expected exact global DB latency peak to survive 1M -> 500 downsampling',
  );

  const auditCsv = formatValidationErrorsCsv(report);
  assert.ok(auditCsv.startsWith('line,severity,code,column,original_value,rectified_value,rectified,repair_method,message'));
});

test('strict mode flags all error categories while auto-rectify fixes missing headers, quotes, and BOM', () => {
  const chunk = `${['t', 'component', ...METRICS].join(',')}\n${generateCsvChunk(0, 2000, 2000, true)}`;
  const strict = validateAndParseTelemetryUpload(chunk, 'strict_2k.csv', chunk.length, false);
  assert.equal(strict.ok, true);
  assert.equal(strict.autoRectified, false);
  assert.ok(strict.errorRowCount >= 50);
  assert.ok((strict.issueCountsByCode.INVALID_NUMBER ?? 0) > 0);
  assert.ok((strict.issueCountsByCode.OUT_OF_RANGE ?? 0) > 0);
  assert.ok((strict.issueCountsByCode.MISSING_VALUE ?? 0) > 0);
  assert.ok((strict.issueCountsByCode.NEGATIVE_VALUE ?? 0) > 0);
  assert.ok((strict.issueCountsByCode.COLUMN_MISMATCH ?? 0) > 0);

  const line = parseCsvLine('2026-12-22T09:00:00Z,"postgres-db,primary",35.5,52,140,22,0');
  assert.equal(line.unclosedQuote, false);
  assert.equal(line.fields[1], 'postgres-db,primary');

  const bomMissingStrict = validateAndParseTelemetryUpload('\uFEFFt,component,cpu\n2026-01-01,svc,40', 'bad_header.csv', 60, false);
  assert.equal(bomMissingStrict.ok, false);
  assert.ok(bomMissingStrict.missingColumns.includes('memory_usage_pct'));

  const bomMissingRectified = validateAndParseTelemetryUpload(
    `\uFEFFt,component,cpu\n${Array.from({ length: 25 }, (_, i) => `2026-12-22T09:${String(i).padStart(2, '0')}:00Z,svc,${35 + (i % 5)}`).join('\n')}`,
    'fixed_header.csv',
    1024,
    true,
  );
  assert.equal(bomMissingRectified.ok, true);
  assert.equal(bomMissingRectified.autoRectified, true);
  assert.equal(bomMissingRectified.synthesizedColumns.length, 4);

  const tooBig = validateAndParseTelemetryUpload('x', 'huge.csv', MAX_UPLOAD_BYTES + 1);
  assert.equal(tooBig.ok, false);
  assert.equal(tooBig.issueCountsByCode.FILE_TOO_LARGE, 1);
});
