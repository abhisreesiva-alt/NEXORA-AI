import { SEVERITY_RANK, detectAnomalies } from './detector.ts';
import { ReadOnlyGateway, TOPOLOGY_EDGES } from './gateway.ts';
import { generateTelemetry } from './telemetry.ts';
import {
  METRIC_LABELS,
  SCENARIO_IDS,
  SCENARIO_META,
  type AlternativeHypothesis,
  type AnomalyEvent,
  type CompressedEvidencePacket,
  type DiagnosisResult,
  type EvalScenarioResult,
  type EvidenceRecord,
  type InvestigationRun,
  type InvestigationSource,
  type MetricKey,
  type MetricRow,
  type ScenarioId,
  type SignalAnalysis,
  type SixMAnalysis,
  type SixMCategory,
} from './types.ts';

const UPSTREAM_METRICS: ReadonlySet<MetricKey> = new Set([
  'cpu_usage_pct',
  'memory_usage_pct',
  'db_response_time_ms',
  'http_error_count',
]);

const CAUSE_CATALOG: Record<MetricKey, { title: string; steps: string[] }> = {
  cpu_usage_pct: {
    title: 'CPU saturation on {c} (runaway process or traffic surge)',
    steps: [
      'Identify the top CPU-consuming process or thread on {c} using read-only profiling snapshots',
      'Compare spike onset against recent deployment timestamps or sudden traffic bursts',
      'Prepare horizontal scaling or rate-limiting plan for human operator approval',
    ],
  },
  memory_usage_pct: {
    title: 'Memory leak or exhaustion on {c}',
    steps: [
      'Capture a read-only heap/allocation profile from {c} to locate retaining objects',
      'Audit recent releases for unbounded in-memory caches, queues, or unclosed listeners',
      'Escalate to the service owner for a staged rolling restart once evidence is confirmed',
    ],
  },
  db_response_time_ms: {
    title: 'Database slowdown on {c} (slow queries, locks, or pool saturation)',
    steps: [
      'Review pg_stat_statements / slow-query logs and active lock waits on {c} (read-only)',
      'Inspect connection-pool saturation across app-server and checkout-service callers',
      'Check for recent schema migrations, missing indexes, or overlapping heavy batch jobs',
    ],
  },
  api_response_time_ms: {
    title: 'API latency degradation originating in {c}',
    steps: [
      'Trace slow requests across edge routes to isolate any stalled downstream hop',
      'Compare latency onset against gateway configuration, timeout, or routing changes',
      'Verify upstream client burst patterns and downstream endpoint health metrics',
    ],
  },
  http_error_count: {
    title: 'Application error surge in {c} (bad deploy or failing dependency)',
    steps: [
      'Inspect read-only application logs for the dominant exception class and stack frame',
      'Correlate error burst onset with the latest deployment or feature-flag rollout',
      'Recommend rollback review to the on-call owner if errors followed a recent release',
    ],
  },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function estimateTokens(obj: unknown): number {
  return Math.max(1, Math.ceil(JSON.stringify(obj).length / 4));
}

export function computeFingerprint(component: string, events: AnomalyEvent[]): string {
  if (events.length === 0) {
    return `healthy:${component}:0`;
  }
  const signature = [...events]
    .sort((a, b) => a.metric.localeCompare(b.metric))
    .map((e) => {
      const zBucket = Math.round(e.peak_z / 2) * 2;
      return `${e.metric}:${e.severity}:z${zBucket}`;
    })
    .join('|');
  // Deterministic lightweight hash safe in both browser and Node
  let hash = 2166136261;
  const raw = `${component}|${signature}`;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fp_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function runSignalAnalyst(events: AnomalyEvent[]): SignalAnalysis {
  if (!events.length) {
    return {
      primary: [],
      secondary: [],
      timeline: [],
      summary: 'All five monitored telemetry signals stayed within baseline bounds.',
    };
  }

  const ranked = [...events].sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      b.peak_z - a.peak_z ||
      a.start_idx - b.start_idx,
  );
  const topRank = SEVERITY_RANK[ranked[0].severity];
  const primary = ranked.filter(
    (e) =>
      SEVERITY_RANK[e.severity] >= Math.max(topRank - 1, 1) &&
      e.peak_z >= 0.5 * ranked[0].peak_z,
  );
  const primaryIds = new Set(primary.map((e) => e.event_id));
  const secondary = ranked.filter((e) => !primaryIds.has(e.event_id));

  const timeline = events.map((e) => ({
    time: e.start,
    id: e.event_id,
    severity: e.severity,
    text: `${METRIC_LABELS[e.metric]} deviated above baseline (${e.peak_value} vs ${e.baseline}, z=${e.peak_z})`,
  }));

  return {
    primary,
    secondary,
    timeline,
    summary: `${events.length} anomaly event(s) detected on ${events[0].component}. Strongest signal: ${METRIC_LABELS[ranked[0].metric]} (${ranked[0].severity}, peak ${ranked[0].peak_value}).`,
  };
}

export function runEvidenceInvestigator(
  gateway: ReadOnlyGateway,
  signal: SignalAnalysis,
): EvidenceRecord[] {
  const events = [...signal.primary, ...signal.secondary].sort(
    (a, b) => a.start_idx - b.start_idx || b.peak_z - a.peak_z,
  );
  if (!events.length) return [];

  const rows = gateway.getMetrics('Evidence Investigator');
  const records: EvidenceRecord[] = [];

  events.forEach((evt, idx) => {
    const col = rows.map((r) => r[evt.metric]);
    const pre = col.slice(0, evt.start_idx);
    const dur = col.slice(evt.start_idx, evt.end_idx + 1);
    const beforeAvg = mean(pre);
    const duringAvg = mean(dur) ?? evt.peak_value;
    const pm = beforeAvg !== null ? round2(beforeAvg) : null;
    const dm = round2(duringAvg);
    const logLines = gateway.getLogs('Evidence Investigator', evt);

    records.push({
      id: `E${idx + 1}`,
      metric: evt.metric,
      event: evt.event_id,
      component: evt.component,
      why: `${METRIC_LABELS[evt.metric]} averaged ${dm} during the anomaly window vs ${pm ?? 'n/a'} before onset.`,
      excerpt: logLines.map((l) => `${l.timestamp} ${l.level} [${l.component}] ${l.message}`).join('\n'),
      numbers: {
        baseline: evt.baseline,
        before_mean: pm,
        during_mean: dm,
        peak: evt.peak_value,
        ratio_vs_before: pm && pm > 0 ? round2(dm / pm) : null,
        points: evt.n_points,
      },
    });
  });

  return records;
}

export function runRootCauseDiagnostician(
  gateway: ReadOnlyGateway,
  signal: SignalAnalysis,
  evidence: EvidenceRecord[],
  fallbackComponent: string,
): DiagnosisResult {
  const all = [...signal.primary, ...signal.secondary];
  if (!all.length) {
    return {
      cause: 'No anomaly detected',
      component: fallbackComponent,
      metric: null,
      confidence: 1,
      severity: 'none',
      summary: 'System telemetry is nominal. Tier 0 math gate resolved the check with zero LLM tokens.',
      cited: [],
      alternatives: [],
      symptoms: [],
      steps: ['No intervention needed. Continue passive read-only monitoring.'],
    };
  }

  gateway.getServiceTopology('Root Cause Diagnostician', all[0].component);

  const evidenceByEvent = new Map<string, string>();
  evidence.forEach((ev) => evidenceByEvent.set(ev.event, ev.id));

  const strongestByMetric = new Map<MetricKey, AnomalyEvent>();
  for (const evt of all) {
    const prev = strongestByMetric.get(evt.metric);
    if (!prev || evt.peak_z > prev.peak_z) {
      strongestByMetric.set(evt.metric, evt);
    }
  }

  const metrics = Array.from(strongestByMetric.keys());
  const upstream = metrics.filter((m) => UPSTREAM_METRICS.has(m));
  const candidates = upstream.length > 0 ? upstream : metrics;

  const ranked = [...candidates].sort((a, b) => {
    const ea = strongestByMetric.get(a)!;
    const eb = strongestByMetric.get(b)!;
    return (
      SEVERITY_RANK[eb.severity] - SEVERITY_RANK[ea.severity] ||
      eb.peak_z - ea.peak_z ||
      ea.start_idx - eb.start_idx
    );
  });

  const rootMetric = ranked[0];
  const rootEvent = strongestByMetric.get(rootMetric)!;
  const component = rootEvent.component;
  const symptoms = metrics.filter((m) => m !== rootMetric);

  const totalZ = candidates.reduce((s, m) => s + strongestByMetric.get(m)!.peak_z, 0);
  const share = totalZ > 0 ? rootEvent.peak_z / totalZ : 1;
  const confidence = round2(Math.min(0.97, 0.55 + 0.4 * share + 0.03 * symptoms.length));
  const restZ = Math.max(totalZ - rootEvent.peak_z, 1e-9);

  const alternatives: AlternativeHypothesis[] = ranked.slice(1).map((metric) => {
    const ev = strongestByMetric.get(metric)!;
    return {
      hypothesis: CAUSE_CATALOG[metric].title.replace('{c}', ev.component),
      confidence: round2(Math.max(0.05, ((1 - confidence) * ev.peak_z) / restZ)),
      evidenceIds: [evidenceByEvent.get(ev.event_id) ?? ''].filter(Boolean),
      metric,
    };
  });

  const cause = CAUSE_CATALOG[rootMetric].title.replace('{c}', component);
  const symptomNote =
    rootMetric !== 'api_response_time_ms' && strongestByMetric.has('api_response_time_ms')
      ? ' API response latency rose as a downstream symptom.'
      : '';

  const cited = [
    evidenceByEvent.get(rootEvent.event_id) ?? '',
    ...symptoms.map((m) => evidenceByEvent.get(strongestByMetric.get(m)!.event_id) ?? ''),
  ].filter(Boolean);

  return {
    cause,
    component,
    metric: rootMetric,
    confidence,
    severity: rootEvent.severity,
    summary: `${cause}. ${METRIC_LABELS[rootMetric]} peaked at ${rootEvent.peak_value} vs baseline ${rootEvent.baseline}.${symptomNote}`,
    cited,
    alternatives,
    symptoms,
    steps: CAUSE_CATALOG[rootMetric].steps.map((s) => s.replace('{c}', component)),
  };
}

export function buildCompressedPacket(
  rows: MetricRow[],
  events: AnomalyEvent[],
  evidence: EvidenceRecord[],
  diagnosis: DiagnosisResult,
): CompressedEvidencePacket {
  const component = diagnosis.component;
  const topologyNeighbors = TOPOLOGY_EDGES.filter(
    (e) => e.from === component || e.to === component,
  );

  const packetBody = {
    fingerprint: computeFingerprint(component, events),
    component,
    severity: diagnosis.severity,
    windowCount: rows.length,
    events: events.map((e) => ({
      event_id: e.event_id,
      metric: e.metric,
      severity: e.severity,
      peak_z: e.peak_z,
      baseline: e.baseline,
      peak_value: e.peak_value,
      start: e.start,
      end: e.end,
    })),
    evidence: evidence.map((ev) => ({
      id: ev.id,
      metric: ev.metric,
      before_mean: ev.numbers.before_mean,
      during_mean: ev.numbers.during_mean,
      ratio_vs_before: ev.numbers.ratio_vs_before,
      excerpt: ev.excerpt,
    })),
    deterministicRoot: {
      cause: diagnosis.cause,
      metric: diagnosis.metric,
      confidence: diagnosis.confidence,
      symptoms: diagnosis.symptoms,
    },
    topologyNeighbors,
  };

  // Naive baseline estimates dumping raw telemetry rows + verbose log lines
  const rawTokensEstimate = estimateTokens({
    instruction: 'Analyze all telemetry rows and logs to determine root cause.',
    rows,
    events,
  });
  const compressedTokensEstimate = estimateTokens(packetBody);

  return {
    ...packetBody,
    rawTokensEstimate,
    compressedTokensEstimate,
  };
}

export function validateCitations(
  candidateIds: string[],
  validIds: string[],
): {
  verified: string[];
  stripped: string[];
  integrity: 'verified' | 'partial';
} {
  const allowed = new Set(validIds);
  const verified: string[] = [];
  const stripped: string[] = [];

  for (const id of candidateIds) {
    const clean = id.trim();
    if (!clean) continue;
    if (allowed.has(clean)) {
      if (!verified.includes(clean)) verified.push(clean);
    } else {
      stripped.push(clean);
    }
  }

  return {
    verified,
    stripped,
    integrity: stripped.length === 0 ? 'verified' : 'partial',
  };
}

export function buildWhatWhereWhy(run: InvestigationRun): {
  what: string;
  where: string;
  why: string;
} {
  if (run.diagnosis.severity === 'none' || !run.diagnosis.metric) {
    return {
      what: 'No abnormal signals detected across CPU, memory, API latency, DB latency, or HTTP errors.',
      where: `${run.diagnosis.component} (all monitored dependencies nominal).`,
      why: 'Every metric stayed inside the 3.5-sigma robust baseline envelope; Tier 0 resolved with zero LLM tokens.',
    };
  }

  const rootMetricLabel = METRIC_LABELS[run.diagnosis.metric];
  const primaryEvt = run.detection.events.find((e) => e.metric === run.diagnosis.metric);
  const symptomLabels = run.diagnosis.symptoms.map((m) => METRIC_LABELS[m]).join(', ');

  const what =
    run.llm?.whatWentWrong?.trim() ||
    (primaryEvt
      ? `${rootMetricLabel} spiked to ${primaryEvt.peak_value} (baseline ${primaryEvt.baseline}, z=${primaryEvt.peak_z}).${symptomLabels ? ` Downstream effect: ${symptomLabels}.` : ''}`
      : run.diagnosis.cause);

  const where =
    run.llm?.whereItHappened?.trim() ||
    `${run.diagnosis.component} (${run.detection.events.length} anomaly event${run.detection.events.length === 1 ? '' : 's'} starting ${primaryEvt ? primaryEvt.start.slice(11, 16) + ' UTC' : 'in window'}).`;

  const why =
    run.llm?.whyItHappened?.trim() ||
    run.llm?.explanation?.trim() ||
    run.diagnosis.summary;

  return { what, where, why };
}

export function executePipeline(params: {
  key: string;
  label: string;
  scenario: ScenarioId;
  source?: InvestigationSource;
  count: number;
  seed: number;
  rows: MetricRow[];
}): InvestigationRun {
  const { key, label, scenario, source = 'simulator', count, seed, rows } = params;
  const detection = detectAnomalies(rows);
  const gateway = new ReadOnlyGateway(rows, detection.events);
  const observedEvents = gateway.getAnomalyEvents('Signal Analyst');
  const signal = runSignalAnalyst(observedEvents);
  const evidence = runEvidenceInvestigator(gateway, signal);
  const diagnosis = runRootCauseDiagnostician(
    gateway,
    signal,
    evidence,
    rows[0]?.component ?? 'unknown-service',
  );
  const packet = buildCompressedPacket(rows, observedEvents, evidence, diagnosis);

  return {
    key,
    label,
    scenario,
    source,
    count,
    seed,
    ranAt: new Date().toISOString(),
    rows,
    detection,
    signal,
    evidence,
    diagnosis,
    auditLog: gateway.getAuditLog(),
    packet,
    llm: null,
    llmLoading: false,
  };
}

export function runAllScenariosBenchmark(seed = 42, count = 60): EvalScenarioResult[] {
  return SCENARIO_IDS.map((scenario) => {
    const meta = SCENARIO_META[scenario];
    const rows = generateTelemetry(scenario, count, seed);
    const run = executePipeline({
      key: `${scenario}|${count}|${seed}`,
      label: meta.label,
      scenario,
      count,
      seed,
      rows,
    });

    const detectedRoot = run.diagnosis.metric;
    const falsePositives = scenario === 'normal' ? run.detection.events.length : 0;
    const symptomOk =
      meta.expectedSymptom === null || run.diagnosis.symptoms.includes(meta.expectedSymptom);
    const passed = detectedRoot === meta.expectedRoot && symptomOk && falsePositives === 0;
    const compressionPct =
      run.packet.rawTokensEstimate > 0
        ? Math.max(
            0,
            Math.round(
              (1 - run.packet.compressedTokensEstimate / run.packet.rawTokensEstimate) * 100,
            ),
          )
        : 0;

    return {
      scenario,
      expectedRoot: meta.expectedRoot,
      detectedRoot,
      expectedSymptom: meta.expectedSymptom,
      detectedSymptoms: run.diagnosis.symptoms,
      falsePositives,
      confidence: run.diagnosis.confidence,
      passed,
      rawTokensEstimate: run.packet.rawTokensEstimate,
      compressedTokensEstimate: run.packet.compressedTokensEstimate,
      compressionPct,
      eventsCount: run.detection.events.length,
    };
  });
}

export function buildFiveWhys(run: InvestigationRun): string[] {
  if (run.llm?.fiveWhys && run.llm.fiveWhys.length >= 3) {
    return run.llm.fiveWhys;
  }
  const metric = run.diagnosis.metric;
  const comp = run.diagnosis.component;
  const ev = run.evidence[0];
  const peakText = ev
    ? `${ev.numbers.peak} (baseline ${ev.numbers.baseline})`
    : 'outside normal bounds';

  switch (metric) {
    case 'db_response_time_ms':
      return [
        `Why did API response times rise? Downstream callers stalled waiting on ${comp} queries.`,
        `Why did ${comp} queries stall? DB response time surged to ${peakText}.`,
        `Why did query execution time climb sharply? Lock contention, unindexed scans, or pool saturation built up.`,
        `Why wasn't saturation cushioned? Active query concurrency exceeded connection-pool and cache headroom.`,
        `Why did that reach production? Missing slow-query alerts and pre-merge query-plan checks on heavy workloads.`,
      ];
    case 'cpu_usage_pct':
      return [
        `Why did user requests slow down? Compute threads queued on ${comp}.`,
        `Why did compute threads queue? CPU utilization peaked at ${peakText}.`,
        `Why did CPU spike abruptly? A runaway loop, batch job, or unthrottled traffic burst saturated cores.`,
        `Why wasn't load shed automatically? Autoscaling lag or missing per-route concurrency caps absorbed the burst.`,
        `Why did that persist across the window? Alert thresholds waited on sustained average latency rather than rapid z-score drift.`,
      ];
    case 'memory_usage_pct':
      return [
        `Why did ${comp} health degrade progressively? Available heap headroom contracted steadily.`,
        `Why did headroom shrink? Memory utilization climbed to ${peakText}.`,
        `Why wasn't memory reclaimed by GC? Long-lived references accumulated in caches, buffers, or listeners.`,
        `Why did the leak pass staging? Short smoke tests did not exercise sustained traffic duration.`,
        `Why was it caught late? Lack of automated monotonic slope tracking on memory baselines.`,
      ];
    case 'http_error_count':
      return [
        `Why did clients receive failed responses? ${comp} returned elevated HTTP 5xx errors.`,
        `Why did HTTP 5xx spike? Error count surged to ${peakText}.`,
        `Why did request handlers fail? Unhandled exceptions, bad config, or failed upstream dependencies rejected traffic.`,
        `Why didn't retries recover cleanly? Circuit breakers or canary rollback triggers were not engaged in time.`,
        `Why did errors remain concentrated? Deployment health gates did not block on sudden error-ratio anomalies.`,
      ];
    case 'api_response_time_ms':
      return [
        `Why did end-to-end latency spike? Edge routing inside ${comp} stalled incoming requests.`,
        `Why did ${comp} stall? API response time climbed to ${peakText}.`,
        `Why didn't downstream DB or CPU spike first? The bottleneck originated in gateway TLS, routing, or rate-limit queues.`,
        `Why wasn't traffic rerouted? Health probes checked liveness rather than tail latency SLOs.`,
        `Why did the degradation linger? Gateway timeout budgets were too generous to fail fast.`,
      ];
    default:
      return [
        'All monitored telemetry metrics stayed inside robust MAD statistical bounds.',
        'No primary or cascading anomaly events crossed the 3.5-sigma detection threshold.',
        'System throughput, latency, memory, and error baselines remained stable.',
        'Continue passive read-only telemetry observation across all connected nodes.',
        'Re-run investigation automatically if multivariate drift exceeds 5.2 sigma.',
      ];
  }
}

export function buildSixMAnalysis(run: InvestigationRun): SixMAnalysis {
  const metric = run.diagnosis.metric;
  const primaryFromLlm = run.llm?.sixMPrimary;
  const defaultPrimary: SixMCategory =
    metric === 'db_response_time_ms' || metric === 'cpu_usage_pct' || metric === 'memory_usage_pct'
      ? 'Machine'
      : metric === 'http_error_count'
        ? 'Method'
        : metric === 'api_response_time_ms'
          ? 'Milieu'
          : 'Measurement';
  const primary: SixMCategory = primaryFromLlm ?? defaultPrimary;

  const isHealthy = metric === null;

  const map: Record<SixMCategory, { factor: string; assessment: string; likelihood: 'Primary' | 'Contributing' | 'Low' }> = {
    Man: {
      factor: 'Operator / Deploy Actions',
      assessment: isHealthy
        ? 'No unauthorized or faulty operator changes flagged.'
        : 'Review recent manual config updates, migrations, or rollout decisions around onset time.',
      likelihood: !isHealthy && metric === 'http_error_count' ? 'Contributing' : 'Low',
    },
    Machine: {
      factor: 'Hardware, Compute & Runtime',
      assessment: isHealthy
        ? 'CPU, memory, temperature, and DB engine operating comfortably within limits.'
        : metric === 'db_response_time_ms'
          ? 'Database engine latency or connection-pool exhaustion on postgres-db.'
          : metric === 'cpu_usage_pct'
            ? 'Compute core saturation on app-server driven by elevated execution load.'
            : metric === 'memory_usage_pct'
              ? 'Sustained RAM climb indicating allocation retention or insufficient heap headroom.'
              : 'Runtime resources show secondary pressure from upstream bottlenecks.',
      likelihood: isHealthy
        ? 'Low'
        : primary === 'Machine'
          ? 'Primary'
          : 'Contributing',
    },
    Method: {
      factor: 'Code, Algorithms & Process',
      assessment: isHealthy
        ? 'Deployment workflows and request handlers executing cleanly.'
        : metric === 'http_error_count'
          ? 'Application handler regression, missing exception guard, or faulty release logic.'
          : 'Inspect query plans, retry loops, timeouts, and autoscaling rules.',
      likelihood: isHealthy
        ? 'Low'
        : primary === 'Method'
          ? 'Primary'
          : 'Contributing',
    },
    Material: {
      factor: 'Data Payload & Input Volume',
      assessment: isHealthy
        ? 'Input payload sizes and telemetry records match baseline expectations.'
        : 'Evaluate payload spikes, corrupted records, or unexpectedly large query result sets.',
      likelihood: !isHealthy && metric === 'db_response_time_ms' ? 'Contributing' : 'Low',
    },
    Measurement: {
      factor: 'Sensors, Telemetry & Thresholds',
      assessment: isHealthy
        ? 'Robust MAD z-score (3.5σ) and L2 drift (5.2σ) telemetry verified zero false positives.'
        : `Confirmed via ${run.detection.events.length} anomaly event(s) with citation-gated evidence (${Math.round(run.diagnosis.confidence * 100)}% confidence).`,
      likelihood: isHealthy ? 'Primary' : 'Low',
    },
    Milieu: {
      factor: 'Environment, Network & Traffic',
      assessment: isHealthy
        ? 'External traffic volume and network transit latencies remain stable.'
        : metric === 'api_response_time_ms'
          ? 'Edge network congestion, upstream burst traffic, or gateway routing latency.'
          : 'Check cross-region network jitter, thermal load, or neighbor workload contention.',
      likelihood: isHealthy
        ? 'Low'
        : primary === 'Milieu'
          ? 'Primary'
          : metric === 'cpu_usage_pct'
            ? 'Contributing'
            : 'Low',
    },
  };

  const order: SixMCategory[] = ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Milieu'];
  return {
    primaryCategory: primary,
    entries: order.map((category) => ({
      category,
      ...map[category],
      likelihood: category === primary ? 'Primary' : map[category].likelihood === 'Primary' ? 'Contributing' : map[category].likelihood,
    })),
  };
}

export function buildCorrectiveAndPreventive(run: InvestigationRun): {
  corrective: string[];
  preventive: string[];
} {
  if (run.diagnosis.severity === 'none') {
    return {
      corrective: ['No immediate corrective intervention required — all nodes healthy.'],
      preventive: [
        'Keep continuous passive read-only telemetry streaming enabled.',
        'Run periodic 6-scenario benchmark checks to validate detector calibration.',
        'Export baseline snapshots before major planned releases.',
      ],
    };
  }
  const corrective =
    run.llm?.correctiveActions && run.llm.correctiveActions.length > 0
      ? run.llm.correctiveActions
      : run.llm?.recommendedChecks && run.llm.recommendedChecks.length > 0
        ? run.llm.recommendedChecks
        : run.diagnosis.steps;

  const preventive =
    run.llm?.preventiveMeasures && run.llm.preventiveMeasures.length > 0
      ? run.llm.preventiveMeasures
      : [
          `Add early-warning MAD z-score alerts on ${run.diagnosis.component} prior to SLO breach.`,
          'Gate production releases with automated latency and error-ratio canary checks.',
          'Document verified evidence IDs and Five Whys outcomes in the post-incident knowledge base.',
        ];

  return { corrective, preventive };
}

export function formatRunAsMarkdown(run: InvestigationRun): string {
  const whys = buildFiveWhys(run);
  const sixM = buildSixMAnalysis(run);
  const { corrective, preventive } = buildCorrectiveAndPreventive(run);
  const lines: string[] = [
    `# Nexora-AI Incident Report: ${run.label}`,
    '',
    `- **Generated:** ${run.ranAt}`,
    `- **Component:** ${run.diagnosis.component}`,
    `- **Severity:** ${run.diagnosis.severity.toUpperCase()}`,
    `- **Confidence:** ${Math.round(run.diagnosis.confidence * 100)}%`,
    `- **Primary 6M Category:** ${sixM.primaryCategory}`,
    `- **Read-Only Audit Calls:** ${run.auditLog.filter((a) => a.status === 'ALLOWED').length} allowed / ${run.auditLog.filter((a) => a.status === 'WRITE_BLOCKED').length} blocked`,
    '',
    `## Root Cause Verdict`,
    `**${run.llm?.headline ?? run.diagnosis.cause}**`,
    '',
    run.llm?.explanation ?? run.diagnosis.summary,
    '',
    `## Five Whys Analysis`,
    ...whys.map((w, i) => `${i + 1}. **Why ${i + 1}:** ${w}`),
    '',
    `## 6M Root Cause Classification`,
    ...sixM.entries.map((e) => `- **${e.category} (${e.likelihood}):** ${e.factor} — ${e.assessment}`),
    '',
    `## Timeline`,
    ...(run.signal.timeline.length
      ? run.signal.timeline.map((t) => `- \`${t.time}\` (${t.id}): ${t.text}`)
      : ['- No anomalies detected.']),
    '',
    `## Cited Evidence`,
    ...(run.evidence.length
      ? run.evidence.flatMap((ev) => [
          `### ${ev.id} — ${METRIC_LABELS[ev.metric]}`,
          ev.why,
          '```text',
          ev.excerpt,
          '```',
        ])
      : ['- Healthy baseline; no anomaly evidence recorded.']),
    '',
    `## Recommended Corrective Actions`,
    ...corrective.map((s, i) => `${i + 1}. ${s}`),
    '',
    `## Preventive Measures`,
    ...preventive.map((s, i) => `${i + 1}. ${s}`),
  ];
  return lines.join('\n');
}
