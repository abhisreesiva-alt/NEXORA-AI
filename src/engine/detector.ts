import {
  METRICS,
  type AnomalyEvent,
  type DetectionResult,
  type MetricKey,
  type MetricRow,
  type MultivariatePoint,
  type Severity,
} from './types.ts';

export const MAD_FLOOR: Record<MetricKey, number> = {
  cpu_usage_pct: 2,
  memory_usage_pct: 2,
  api_response_time_ms: 10,
  db_response_time_ms: 2,
  http_error_count: 1,
};

const Z_THRESHOLD = 3.5;
const MIN_POINTS = 3;
const MAX_GAP = 2;
const MIN_ROWS = 20;
const DRIFT_THRESHOLD = 5.2;

const SEVERITY_BANDS: Array<[number, Exclude<Severity, 'none'>]> = [
  [12, 'critical'],
  [8, 'high'],
  [5, 'medium'],
  [0, 'low'],
];

export const SEVERITY_RANK: Record<Exclude<Severity, 'none'>, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const len = sorted.length;
  if (len === 0) return 0;
  return len % 2 === 1 ? sorted[(len - 1) / 2] : (sorted[len / 2 - 1] + sorted[len / 2]) / 2;
}

function severityForZ(z: number): Exclude<Severity, 'none'> {
  for (const [band, label] of SEVERITY_BANDS) {
    if (z >= band) return label;
  }
  return 'low';
}

export function detectAnomalies(rows: MetricRow[]): DetectionResult {
  if (!rows || rows.length < MIN_ROWS) {
    return { events: [], multivariate: [], driftThreshold: DRIFT_THRESHOLD };
  }

  const component = rows[0].component;
  const events: AnomalyEvent[] = [];
  const metricStats: Record<MetricKey, { med: number; spread: number; zs: number[] }> = {} as Record<
    MetricKey,
    { med: number; spread: number; zs: number[] }
  >;

  for (const metric of METRICS) {
    const vals = rows.map((r) => r[metric]);
    const med = median(vals);
    const mad = median(vals.map((v) => Math.abs(v - med))) * 1.4826;
    const spread = Math.max(mad, MAD_FLOOR[metric]);
    const zs = vals.map((v) => (v - med) / spread);
    metricStats[metric] = { med, spread, zs };

    const groups: number[][] = [];
    let current: number[] = [];

    zs.forEach((z, idx) => {
      if (z >= Z_THRESHOLD) {
        if (current.length > 0 && idx - current[current.length - 1] > MAX_GAP + 1) {
          groups.push(current);
          current = [];
        }
        current.push(idx);
      }
    });
    if (current.length > 0) groups.push(current);

    for (const group of groups) {
      if (group.length < MIN_POINTS) continue;
      let peakIdx = group[0];
      let peakZ = zs[peakIdx];
      let peakValue = vals[peakIdx];
      for (let g = 1; g < group.length; g++) {
        const idx = group[g];
        if (zs[idx] > peakZ) peakZ = zs[idx];
        if (vals[idx] > peakValue) {
          peakValue = vals[idx];
          peakIdx = idx;
        }
      }
      events.push({
        event_id: '',
        metric,
        component: rows[peakIdx]?.component || component,
        start: rows[group[0]].t,
        end: rows[group[group.length - 1]].t,
        start_idx: group[0],
        end_idx: group[group.length - 1],
        n_points: group.length,
        peak_value: round2(peakValue),
        baseline: round2(med),
        expected_range: [round2(med - Z_THRESHOLD * spread), round2(med + Z_THRESHOLD * spread)],
        peak_z: round2(peakZ),
        severity: severityForZ(peakZ),
        detector: 'robust_zscore',
      });
    }
  }

  // Multivariate L2 drift score (catches coordinated multi-metric shifts cleanly)
  const multivariate: MultivariatePoint[] = rows.map((row, idx) => {
    let sumSq = 0;
    for (const metric of METRICS) {
      const z = Math.max(0, metricStats[metric].zs[idx]);
      sumSq += z * z;
    }
    const score = round2(Math.sqrt(sumSq));
    return {
      t: row.t,
      score,
      isAnomaly: score >= DRIFT_THRESHOLD,
    };
  });

  events.sort((a, b) => a.start_idx - b.start_idx || b.peak_z - a.peak_z);
  events.forEach((evt, idx) => {
    evt.event_id = `A${idx + 1}`;
  });

  return {
    events,
    multivariate,
    driftThreshold: DRIFT_THRESHOLD,
  };
}
