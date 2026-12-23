import { METRICS, type MetricKey, type MetricRow, type ScenarioId } from './types.ts';
import {
  createStreamingCsvValidator,
  validateAndParseTelemetryUpload,
  type CsvScanProgress,
  type CsvValidationReport,
} from './csvValidator.ts';

type FaultEffect = ['add' | 'mult' | 'ramp', number];

export const BASELINE_PARAMS: Record<MetricKey, [number, number]> = {
  cpu_usage_pct: [35, 4],
  memory_usage_pct: [55, 3],
  api_response_time_ms: [150, 15],
  db_response_time_ms: [20, 3],
  http_error_count: [0.4, 0],
};

export const SCENARIO_CONFIG: Record<
  Exclude<ScenarioId, 'custom_upload'>,
  { component: string; effects: Partial<Record<MetricKey, FaultEffect>> }
> = {
  normal: { component: 'app-server', effects: {} },
  high_cpu: {
    component: 'app-server',
    effects: { cpu_usage_pct: ['add', 52], api_response_time_ms: ['mult', 2.2] },
  },
  high_memory: {
    component: 'app-server',
    effects: { memory_usage_pct: ['ramp', 40], api_response_time_ms: ['mult', 1.5] },
  },
  slow_api: {
    component: 'api-gateway',
    effects: { api_response_time_ms: ['mult', 6] },
  },
  database_latency: {
    component: 'postgres-db',
    effects: { db_response_time_ms: ['mult', 16], api_response_time_ms: ['mult', 2.6] },
  },
  application_errors: {
    component: 'checkout-service',
    effects: { http_error_count: ['add', 35], api_response_time_ms: ['mult', 1.6] },
  },
};

function mulberry32(seedInput: number): () => number {
  let a = seedInput | 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRng(seed: number) {
  const rand = mulberry32((Math.imul(seed, 2654435761) >>> 0) || 1);
  return {
    normal(mean: number, std: number): number {
      const u = 1 - rand();
      const v = rand();
      return mean + std * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    poisson(lambda: number): number {
      const limit = Math.exp(-lambda);
      let k = 0;
      let p = 1;
      do {
        k++;
        p *= rand();
      } while (p > limit);
      return k - 1;
    },
  };
}

function synthesizeValue(
  metric: MetricKey,
  rng: ReturnType<typeof createRng>,
  effect: FaultEffect | undefined,
  inFault: boolean,
  offset: number,
  span: number,
  rampUp: number,
): number {
  let value =
    metric === 'http_error_count'
      ? rng.poisson(BASELINE_PARAMS[metric][0])
      : rng.normal(BASELINE_PARAMS[metric][0], BASELINE_PARAMS[metric][1]);

  if (inFault && effect) {
    const [kind, mag] = effect;
    if (kind === 'add') value += mag * rampUp;
    else if (kind === 'mult') value *= 1 + (mag - 1) * rampUp;
    else if (kind === 'ramp') value += (mag * (offset + 1)) / span;
  }

  if (metric === 'cpu_usage_pct' || metric === 'memory_usage_pct') {
    value = Math.min(Math.max(value, 0), 100);
  }
  return metric === 'http_error_count'
    ? Math.floor(Math.max(value, 0))
    : Math.round(Math.max(value, 0) * 100) / 100;
}

export function generateTelemetry(
  scenario: Exclude<ScenarioId, 'custom_upload'>,
  count: number,
  seed: number,
): MetricRow[] {
  const cfg = SCENARIO_CONFIG[scenario];
  const rng = createRng(seed);
  const faultStart = Math.floor(count * 0.6);
  const startMs = Date.UTC(2026, 11, 22, 9, 0, 0);
  const hasEffects = Object.keys(cfg.effects).length > 0;
  const rows: MetricRow[] = [];

  for (let i = 0; i < count; i++) {
    const inFault = i >= faultStart && hasEffects;
    const offset = i - faultStart;
    const span = Math.max(count - faultStart, 1);
    const rampUp = inFault ? Math.min(1, (offset + 1) / 3) : 0;
    const row: MetricRow = {
      t: new Date(startMs + i * 60000).toISOString().slice(0, 19) + 'Z',
      component: cfg.component,
      cpu_usage_pct: 0,
      memory_usage_pct: 0,
      api_response_time_ms: 0,
      db_response_time_ms: 0,
      http_error_count: 0,
    };

    for (const metric of METRICS) {
      row[metric] = synthesizeValue(
        metric,
        rng,
        cfg.effects[metric],
        inFault,
        offset,
        span,
        rampUp,
      );
    }
    rows.push(row);
  }

  return rows;
}

export function generateNextLiveTick(
  scenario: Exclude<ScenarioId, 'custom_upload'>,
  previousRows: MetricRow[],
  tickIndex: number,
  seed: number,
  injectFault: boolean,
): MetricRow {
  const cfg = SCENARIO_CONFIG[scenario];
  const rng = createRng(seed * 7919 + tickIndex * 101);
  const lastTimeMs = previousRows.length
    ? Date.parse(previousRows[previousRows.length - 1].t)
    : Date.UTC(2026, 11, 22, 9, 0, 0);
  const hasEffects = Object.keys(cfg.effects).length > 0;
  const inFault = injectFault && hasEffects;
  const rampUp = inFault ? Math.min(1, (tickIndex % 15 + 1) / 3) : 0;

  const row: MetricRow = {
    t: new Date(lastTimeMs + 60000).toISOString().slice(0, 19) + 'Z',
    component: cfg.component,
    cpu_usage_pct: 0,
    memory_usage_pct: 0,
    api_response_time_ms: 0,
    db_response_time_ms: 0,
    http_error_count: 0,
  };

  for (const metric of METRICS) {
    row[metric] = synthesizeValue(metric, rng, cfg.effects[metric], inFault, tickIndex % 20, 20, rampUp);
  }
  return row;
}

export function parseTelemetryUpload(
  content: string,
  fileName: string,
): { ok: true; rows: MetricRow[] } | { ok: false; error: string } {
  const report = validateAndParseTelemetryUpload(content, fileName, content.length, false);
  if (report.ok) {
    return { ok: true, rows: report.analysisRows };
  }
  const firstErr = report.issues.find((i) => i.severity === 'error');
  return {
    ok: false,
    error: firstErr
      ? firstErr.line > 0
        ? `Line ${firstErr.line}: ${firstErr.message}`
        : firstErr.message
      : `Found ${report.totalErrors} validation error(s). Fix invalid rows and re-upload.`,
  };
}

export function buildSampleCsv(): string {
  const rows = generateTelemetry('database_latency', 60, 108);
  const header = ['t', 'component', ...METRICS].join(',');
  const lines = rows.map((r) =>
    [r.t, r.component, ...METRICS.map((m) => r[m])].join(','),
  );
  return [header, ...lines].join('\n');
}

/**
 * Generates one chunk of a realistic large CSV (including 1,000,000+ rows)
 * in O(chunk) memory without hitting JS single-string size limits.
 */
export function generateCsvChunk(
  startIdx: number,
  chunkSize: number,
  totalRows: number,
  includeErrors: boolean,
): string {
  const startMs = Date.UTC(2026, 11, 20, 0, 0, 0);
  const faultStart = Math.floor(totalRows * 0.72);
  const faultEnd = Math.floor(totalRows * 0.82);
  const peakCenter = Math.floor((faultStart + faultEnd) / 2);
  const halfSpan = Math.max(1, (faultEnd - faultStart) / 2);
  const errStride = totalRows >= 500000 ? 12500 : totalRows >= 50000 ? 1000 : 160;
  const lines = new Array<string>(chunkSize);

  for (let offset = 0; offset < chunkSize; offset++) {
    const i = startIdx + offset;
    const tMs = startMs + i * 1000;
    const t = new Date(tMs).toISOString().slice(0, 19) + 'Z';
    const inFault = i >= faultStart && i <= faultEnd;
    const comp = inFault ? 'postgres-db' : i % 3 === 0 ? 'postgres-db' : i % 3 === 1 ? 'api-gateway' : 'app-server';

    // Fast deterministic oscillation without heavy RNG overhead for 1M+ throughput
    const w1 = Math.sin(i * 0.13);
    const w2 = Math.cos(i * 0.07);
    const cpu = Math.round((35 + w1 * 6 + (inFault ? 8 : 0)) * 100) / 100;
    const mem = Math.round((55 + w2 * 4 + (inFault ? 6 : 0)) * 100) / 100;
    const faultIntensity = inFault ? Math.max(0.25, 1 - Math.abs(i - peakCenter) / halfSpan) : 0;
    const api = Math.round((148 + w1 * 18 + faultIntensity * 318) * 100) / 100;
    const db = Math.round((21 + w2 * 4 + faultIntensity * 388) * 100) / 100;
    const err = inFault && faultIntensity > 0.7 ? Math.floor(faultIntensity * 6) : 0;

    if (includeErrors) {
      const m = i % errStride;
      if (m === 17) {
        lines[offset] = `${t},${comp},N/A,${mem},${api},${db},${err}`;
        continue;
      }
      if (m === Math.floor(errStride * 0.2)) {
        lines[offset] = `${t},${comp},${cpu},132.7,${api},${db},${err}`;
        continue;
      }
      if (m === Math.floor(errStride * 0.36)) {
        lines[offset] = `${t},${comp},${cpu},${mem},,${db},${err}`;
        continue;
      }
      if (m === Math.floor(errStride * 0.52)) {
        lines[offset] = `${t},${comp},${cpu},${mem},-14.8,${db},${err}`;
        continue;
      }
      if (m === Math.floor(errStride * 0.66)) {
        lines[offset] = `${t},${comp},${cpu},${mem}`;
        continue;
      }
      if (m === Math.floor(errStride * 0.78)) {
        lines[offset] = `bad-timestamp,${comp},${cpu},${mem},${api},${db},${err}`;
        continue;
      }
      if (m === Math.floor(errStride * 0.88)) {
        lines[offset] = `${t},${comp},${cpu},${mem},${api},${db},2.5`;
        continue;
      }
      if (m === Math.floor(errStride * 0.95) && i > 0) {
        const prevT = new Date(tMs - 1000).toISOString().slice(0, 19) + 'Z';
        lines[offset] = `${prevT},${comp},${cpu},${mem},${api},${db},${err}`;
        continue;
      }
    }

    lines[offset] = `${t},${comp},${cpu},${mem},${api},${db},${err}`;
  }

  return lines.join('\n') + '\n';
}

/**
 * Generates chunked Blob string parts for creating real downloadable CSV files up to 1,000,000+ rows.
 */
export function buildLargeCsvBlobParts(totalRows = 1000000, includeErrors = true): string[] {
  const CHUNK = 25000;
  const parts: string[] = [`${['t', 'component', ...METRICS].join(',')}\n`];
  for (let i = 0; i < totalRows; i += CHUNK) {
    const size = Math.min(CHUNK, totalRows - i);
    parts.push(generateCsvChunk(i, size, totalRows, includeErrors));
  }
  return parts;
}

/**
 * Streams a synthetic 1,000,000+ row CSV through the real streaming validator & auto-rectifier
 * with live progress callbacks, keeping memory flat and UI fully responsive.
 */
export async function runChunkedSyntheticCsvScan(options: {
  totalRows: number;
  includeErrors: boolean;
  autoRectify: boolean;
  fileName?: string;
  onProgress?: (progress: CsvScanProgress) => void;
}): Promise<CsvValidationReport> {
  const { totalRows, includeErrors, autoRectify, onProgress } = options;
  const CHUNK = 25000;
  const approxBytes = totalRows * 66;
  const fileName = options.fileName ?? `nexora_telemetry_${totalRows.toLocaleString().replace(/,/g, '_')}_rows.csv`;
  const proc = createStreamingCsvValidator({
    fileName,
    fileSizeBytes: approxBytes,
    autoRectify,
  });

  proc.pushChunk(`${['t', 'component', ...METRICS].join(',')}\n`);
  let bytesRead = 80;

  for (let i = 0; i < totalRows; i += CHUNK) {
    const size = Math.min(CHUNK, totalRows - i);
    const chunk = generateCsvChunk(i, size, totalRows, includeErrors);
    proc.pushChunk(chunk);
    bytesRead += chunk.length;
    onProgress?.(proc.getProgress(Math.min(approxBytes, bytesRead)));
    // Yield to browser paint loop between chunks
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return proc.finish();
}
