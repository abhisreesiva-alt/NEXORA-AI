export const METRICS = [
  'cpu_usage_pct',
  'memory_usage_pct',
  'api_response_time_ms',
  'db_response_time_ms',
  'http_error_count',
] as const;

export type MetricKey = (typeof METRICS)[number];

export const SCENARIO_IDS = [
  'normal',
  'high_cpu',
  'high_memory',
  'slow_api',
  'database_latency',
  'application_errors',
] as const;

export type ScenarioId = (typeof SCENARIO_IDS)[number] | 'custom_upload';

export type Severity = 'none' | 'low' | 'medium' | 'high' | 'critical';

export interface MetricRow {
  t: string;
  component: string;
  cpu_usage_pct: number;
  memory_usage_pct: number;
  api_response_time_ms: number;
  db_response_time_ms: number;
  http_error_count: number;
}

export interface AnomalyEvent {
  event_id: string;
  metric: MetricKey;
  component: string;
  start: string;
  end: string;
  start_idx: number;
  end_idx: number;
  n_points: number;
  peak_value: number;
  baseline: number;
  expected_range: [number, number];
  peak_z: number;
  severity: Exclude<Severity, 'none'>;
  detector: 'robust_zscore' | 'multivariate_drift';
}

export interface MultivariatePoint {
  t: string;
  score: number;
  isAnomaly: boolean;
}

export interface DetectionResult {
  events: AnomalyEvent[];
  multivariate: MultivariatePoint[];
  driftThreshold: number;
}

export interface TimelineEntry {
  time: string;
  id: string;
  text: string;
  severity: Exclude<Severity, 'none'>;
}

export interface SignalAnalysis {
  primary: AnomalyEvent[];
  secondary: AnomalyEvent[];
  timeline: TimelineEntry[];
  summary: string;
}

export interface EvidenceNumbers {
  baseline: number;
  before_mean: number | null;
  during_mean: number;
  peak: number;
  ratio_vs_before: number | null;
  points: number;
}

export interface EvidenceRecord {
  id: string;
  metric: MetricKey;
  event: string;
  component: string;
  why: string;
  excerpt: string;
  numbers: EvidenceNumbers;
}

export interface AlternativeHypothesis {
  hypothesis: string;
  confidence: number;
  evidenceIds: string[];
  metric: MetricKey | null;
}

export interface DiagnosisResult {
  cause: string;
  component: string;
  metric: MetricKey | null;
  confidence: number;
  severity: Severity;
  summary: string;
  cited: string[];
  alternatives: AlternativeHypothesis[];
  symptoms: MetricKey[];
  steps: string[];
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  agent: string;
  tool: string;
  operation: 'READ' | 'WRITE_ATTEMPT';
  target: string;
  rowsReturned: number;
  durationMs: number;
  status: 'ALLOWED' | 'WRITE_BLOCKED';
  detail: string;
}

export interface CompressedEvidencePacket {
  fingerprint: string;
  component: string;
  severity: Severity;
  windowCount: number;
  events: Array<{
    event_id: string;
    metric: MetricKey;
    severity: Exclude<Severity, 'none'>;
    peak_z: number;
    baseline: number;
    peak_value: number;
    start: string;
    end: string;
  }>;
  evidence: Array<{
    id: string;
    metric: MetricKey;
    before_mean: number | null;
    during_mean: number;
    ratio_vs_before: number | null;
    excerpt: string;
  }>;
  deterministicRoot: {
    cause: string;
    metric: MetricKey | null;
    confidence: number;
    symptoms: MetricKey[];
  };
  topologyNeighbors: Array<{ from: string; to: string; relation: string }>;
  rawTokensEstimate: number;
  compressedTokensEstimate: number;
}

export type SixMCategory =
  | 'Man'
  | 'Machine'
  | 'Method'
  | 'Material'
  | 'Measurement'
  | 'Milieu';

export interface SixMEntry {
  category: SixMCategory;
  factor: string;
  assessment: string;
  likelihood: 'Primary' | 'Contributing' | 'Low';
}

export interface SixMAnalysis {
  primaryCategory: SixMCategory;
  entries: SixMEntry[];
}

export type ProtocolMode = 'REST API' | 'WebSocket' | 'MQTT';

export interface LlmEnrichment {
  mode: 'tier_0_math' | 'gemini_live' | 'deterministic_fallback';
  model: string;
  tier: 'Tier 0 (Math Gate)' | 'Tier 1 (Fast Synthesis)' | 'Tier 2 (Deep Reasoning)' | 'Fallback (Deterministic)';
  cacheHit: boolean;
  latencyMs: number;
  tokensUsed: number;
  tokensSavedVsNaive: number;
  citationIntegrity: 'verified' | 'partial' | 'not_required';
  invalidCitationsStripped: string[];
  headline: string;
  explanation: string;
  whatWentWrong?: string;
  whereItHappened?: string;
  whyItHappened?: string;
  fiveWhys?: string[];
  sixMPrimary?: SixMCategory;
  correctiveActions?: string[];
  preventiveMeasures?: string[];
  citedEvidenceIds: string[];
  recommendedChecks: string[];
  alternativeAngles: string[];
  failoverNote?: string;
  fallbackReason?: string;
}

export interface DeviceTelemetryNode {
  id: string;
  name: string;
  region: string;
  role: string;
  lat: number;
  lon: number;
  status: 'normal' | 'warning' | 'critical';
  anomalyScore: number;
  healthScore: number;
  cpuPct: number;
  memoryPct: number;
  tempC: number;
  networkMbps: number;
  latencyMs: number;
  errorRate: number;
  protocol: ProtocolMode;
  linksTo: string[];
  matchesComponent?: string;
}

export type InvestigationSource = 'simulator' | 'live_stream' | 'upload' | 'webhook';

export interface InvestigationRun {
  key: string;
  label: string;
  scenario: ScenarioId;
  source?: InvestigationSource;
  count: number;
  seed: number;
  ranAt: string;
  rows: MetricRow[];
  detection: DetectionResult;
  signal: SignalAnalysis;
  evidence: EvidenceRecord[];
  diagnosis: DiagnosisResult;
  auditLog: AuditEntry[];
  packet: CompressedEvidencePacket;
  llm: LlmEnrichment | null;
  llmLoading?: boolean;
}

export interface StoredIncidentSummary {
  id: string;
  label: string;
  source: InvestigationSource;
  component: string;
  severity: Severity;
  confidence: number;
  cause: string;
  eventsCount: number;
  ranAt: string;
}

export interface TopologyNode {
  id: string;
  label: string;
  role: string;
  x: number;
  y: number;
}

export interface TopologyEdge {
  from: string;
  to: string;
  relation: string;
}

export interface EvalScenarioResult {
  scenario: (typeof SCENARIO_IDS)[number];
  expectedRoot: MetricKey | null;
  detectedRoot: MetricKey | null;
  expectedSymptom: MetricKey | null;
  detectedSymptoms: MetricKey[];
  falsePositives: number;
  confidence: number;
  passed: boolean;
  rawTokensEstimate: number;
  compressedTokensEstimate: number;
  compressionPct: number;
  eventsCount: number;
}

export const METRIC_LABELS: Record<MetricKey, string> = {
  cpu_usage_pct: 'CPU usage (%)',
  memory_usage_pct: 'Memory usage (%)',
  api_response_time_ms: 'API response time (ms)',
  db_response_time_ms: 'DB response time (ms)',
  http_error_count: 'HTTP errors (count)',
};

export const METRIC_UNITS: Record<MetricKey, string> = {
  cpu_usage_pct: '%',
  memory_usage_pct: '%',
  api_response_time_ms: 'ms',
  db_response_time_ms: 'ms',
  http_error_count: 'req',
};

export const SCENARIO_META: Record<
  (typeof SCENARIO_IDS)[number],
  { label: string; description: string; expectedRoot: MetricKey | null; expectedSymptom: MetricKey | null }
> = {
  normal: {
    label: 'Normal baseline',
    description: 'Healthy production traffic with natural variance and zero injected faults.',
    expectedRoot: null,
    expectedSymptom: null,
  },
  high_cpu: {
    label: 'High CPU saturation',
    description: 'Runaway compute on app-server causing secondary API latency rise.',
    expectedRoot: 'cpu_usage_pct',
    expectedSymptom: 'api_response_time_ms',
  },
  high_memory: {
    label: 'Memory leak ramp',
    description: 'Steady memory climb on app-server with mild secondary API latency drift.',
    expectedRoot: 'memory_usage_pct',
    expectedSymptom: null,
  },
  slow_api: {
    label: 'Slow API gateway',
    description: 'Latency surge originating directly inside api-gateway.',
    expectedRoot: 'api_response_time_ms',
    expectedSymptom: null,
  },
  database_latency: {
    label: 'Database latency',
    description: 'Slow queries on postgres-db cascading upward into API latency.',
    expectedRoot: 'db_response_time_ms',
    expectedSymptom: 'api_response_time_ms',
  },
  application_errors: {
    label: 'Application errors',
    description: 'HTTP 5xx surge on checkout-service with mild secondary latency drift.',
    expectedRoot: 'http_error_count',
    expectedSymptom: null,
  },
};
