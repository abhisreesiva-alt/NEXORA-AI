import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { executePipeline, validateCitations } from './src/engine/agents.ts';
import {
  METRICS,
  type AuditEntry,
  type CompressedEvidencePacket,
  type InvestigationRun,
  type LlmEnrichment,
  type MetricRow,
  type SixMCategory,
  type StoredIncidentSummary,
} from './src/engine/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client (never imported in client code)
const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: 12000,
      },
    })
  : null;

const FAST_MODEL = 'gemini-3.5-flash-lite';
const ESCALATION_MODEL = 'gemini-helium';

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// --- Efficiency Engine: L1 Fingerprint Cache + In-Flight Coalescing + Token Bucket ---
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 128;
const diagnosisCache = new Map<string, { expiresAt: number; value: LlmEnrichment }>();
const inFlightRequests = new Map<string, Promise<LlmEnrichment>>();

// --- Bounded Server-Side Read-Only Audit Log & Incident Ring Buffer ---
const MAX_AUDIT_ENTRIES = 120;
const MAX_STORED_INCIDENTS = 40;
const serverAuditLog: AuditEntry[] = [];
const storedIncidents = new Map<string, InvestigationRun>();
let serverAuditSeq = 0;
let incidentSeq = 0;

function recordServerAudit(
  agent: string,
  tool: string,
  operation: 'READ' | 'WRITE_ATTEMPT',
  target: string,
  rowsReturned: number,
  durationMs: number,
  status: 'ALLOWED' | 'WRITE_BLOCKED',
  detail: string,
): AuditEntry {
  serverAuditSeq += 1;
  const entry: AuditEntry = {
    id: `SRV-${String(serverAuditSeq).padStart(3, '0')}`,
    timestamp: new Date().toISOString().slice(11, 23) + 'Z',
    agent,
    tool,
    operation,
    target,
    rowsReturned,
    durationMs: Math.round(durationMs * 100) / 100,
    status,
    detail,
  };
  serverAuditLog.unshift(entry);
  if (serverAuditLog.length > MAX_AUDIT_ENTRIES) {
    serverAuditLog.length = MAX_AUDIT_ENTRIES;
  }
  return entry;
}

function saveIncidentRun(run: InvestigationRun): string {
  incidentSeq += 1;
  const id = `INC-${String(incidentSeq).padStart(4, '0')}`;
  if (storedIncidents.size >= MAX_STORED_INCIDENTS) {
    const oldestKey = storedIncidents.keys().next().value;
    if (oldestKey) storedIncidents.delete(oldestKey);
  }
  storedIncidents.set(id, { ...run, key: id });
  return id;
}

function toIncidentSummary(id: string, run: InvestigationRun): StoredIncidentSummary {
  return {
    id,
    label: run.label,
    source: run.source ?? 'simulator',
    component: run.diagnosis.component,
    severity: run.diagnosis.severity,
    confidence: run.diagnosis.confidence,
    cause: run.llm?.mode === 'gemini_live' ? run.llm.headline : run.diagnosis.cause,
    eventsCount: run.detection.events.length,
    ranAt: run.ranAt,
  };
}

// Token bucket rate limiter: 16 requests per minute
const RATE_CAPACITY = 16;
const REFILL_PER_MS = RATE_CAPACITY / 60_000;
let tokensAvailable = RATE_CAPACITY;
let lastRefillMs = Date.now();

function consumeRateToken(): boolean {
  const now = Date.now();
  const elapsed = Math.max(0, now - lastRefillMs);
  tokensAvailable = Math.min(RATE_CAPACITY, tokensAvailable + elapsed * REFILL_PER_MS);
  lastRefillMs = now;
  if (tokensAvailable >= 1) {
    tokensAvailable -= 1;
    return true;
  }
  return false;
}

const efficiencyStats = {
  totalRequests: 0,
  tier0Bypassed: 0,
  cacheHits: 0,
  liveCalls: 0,
  failoverCount: 0,
  fallbackCalls: 0,
  totalTokensUsed: 0,
  totalTokensSavedVsNaive: 0,
};

function setCache(key: string, value: LlmEnrichment): void {
  if (diagnosisCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = diagnosisCache.keys().next().value;
    if (oldestKey) diagnosisCache.delete(oldestKey);
  }
  diagnosisCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

function isValidPacket(body: unknown): body is { packet: CompressedEvidencePacket; forceRefresh?: boolean } {
  if (!body || typeof body !== 'object') return false;
  const packet = (body as { packet?: unknown }).packet;
  if (!packet || typeof packet !== 'object') return false;
  const p = packet as Record<string, unknown>;
  return (
    typeof p.fingerprint === 'string' &&
    p.fingerprint.length > 0 &&
    p.fingerprint.length <= 128 &&
    typeof p.component === 'string' &&
    Array.isArray(p.events) &&
    Array.isArray(p.evidence) &&
    Boolean(p.deterministicRoot && typeof p.deterministicRoot === 'object')
  );
}

function sanitizeIncomingRows(rawRows: unknown, defaultComponent: string): { ok: true; rows: MetricRow[] } | { ok: false; error: string } {
  if (!Array.isArray(rawRows)) {
    return { ok: false, error: '"rows" must be an array of telemetry objects.' };
  }
  if (rawRows.length < 20 || rawRows.length > 500) {
    return { ok: false, error: `"rows" must contain between 20 and 500 telemetry points (received ${rawRows.length}).` };
  }

  const baseMs = Date.UTC(2026, 11, 22, 10, 0, 0);
  const rows: MetricRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const item = rawRows[i];
    if (!item || typeof item !== 'object') {
      return { ok: false, error: `Row ${i + 1} is not a valid object.` };
    }
    const rec = item as Record<string, unknown>;
    const t =
      typeof rec.t === 'string' && rec.t.trim()
        ? rec.t.trim().slice(0, 40)
        : new Date(baseMs + i * 60000).toISOString().slice(0, 19) + 'Z';
    const component =
      typeof rec.component === 'string' && rec.component.trim()
        ? rec.component.trim().slice(0, 64)
        : defaultComponent;

    const row: MetricRow = {
      t,
      component,
      cpu_usage_pct: Number(rec.cpu_usage_pct),
      memory_usage_pct: Number(rec.memory_usage_pct),
      api_response_time_ms: Number(rec.api_response_time_ms),
      db_response_time_ms: Number(rec.db_response_time_ms),
      http_error_count: Number(rec.http_error_count),
    };

    for (const metric of METRICS) {
      if (!Number.isFinite(row[metric]) || row[metric] < 0) {
        return { ok: false, error: `Row ${i + 1} has invalid value for "${metric}".` };
      }
    }
    rows.push(row);
  }
  return { ok: true, rows };
}

function buildFallbackResult(
  packet: CompressedEvidencePacket,
  latencyMs: number,
  reason: string,
): LlmEnrichment {
  const validIds = packet.evidence.map((e) => e.id);
  const rawSaved = Math.max(0, packet.rawTokensEstimate);
  return {
    mode: 'deterministic_fallback',
    model: 'deterministic-rules',
    tier: 'Fallback (Deterministic)',
    cacheHit: false,
    latencyMs,
    tokensUsed: 0,
    tokensSavedVsNaive: rawSaved,
    citationIntegrity: 'verified',
    invalidCitationsStripped: [],
    headline: packet.deterministicRoot.cause,
    explanation: `Deterministic causal diagnosis for ${packet.component}. Strongest evidence points to ${packet.deterministicRoot.metric ?? 'nominal telemetry'} (${Math.round(packet.deterministicRoot.confidence * 100)}% confidence).`,
    whatWentWrong: packet.deterministicRoot.cause,
    whereItHappened: `${packet.component} (${packet.events.length} anomaly event${packet.events.length === 1 ? '' : 's'})`,
    whyItHappened: `Upstream signal ${packet.deterministicRoot.metric ?? 'n/a'} drove the strongest robust z-score deviation across the window.`,
    citedEvidenceIds: validIds,
    recommendedChecks: [
      `Inspect read-only metrics and logs for ${packet.component} around onset timestamps`,
      'Compare anomaly onset with recent deploys, migrations, or upstream traffic shifts',
      'Share verified evidence IDs with the owning on-call engineer for approval before any change',
    ],
    alternativeAngles:
      packet.events.length > 1
        ? [`Verify whether secondary metric deviations (${packet.deterministicRoot.symptoms.join(', ')}) recovered after addressing the primary bottleneck.`]
        : ['Check for transient external client bursts not captured in service metrics.'],
    fallbackReason: reason,
  };
}

interface GeminiJsonPayload {
  headline: string;
  explanation: string;
  what_went_wrong: string;
  where_it_happened: string;
  why_it_happened: string;
  five_whys: string[];
  six_m_primary: SixMCategory;
  corrective_actions: string[];
  preventive_measures: string[];
  cited_evidence_ids: string[];
  recommended_checks: string[];
  alternative_angles: string[];
}

function formatErrorReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Unexpected upstream error';
  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b/i.test(raw)) {
    return 'Gemini API key is invalid or unauthorized. Verify GEMINI_API_KEY in Settings > Secrets.';
  }
  if (/RESOURCE_EXHAUSTED|\b429\b/i.test(raw)) {
    return 'Gemini API quota or rate limit reached (429). Serving verified deterministic diagnosis.';
  }
  return raw.slice(0, 180);
}

async function invokeModel(
  modelId: string,
  packet: CompressedEvidencePacket,
  isEscalation: boolean,
  timeoutMs: number,
): Promise<{ parsed: Partial<GeminiJsonPayload>; rawText: string }> {
  const validIds = packet.evidence.map((e) => e.id);
  const systemInstruction = [
    'You are Nexora-AI, a strictly read-only Site Reliability Engineering diagnostician.',
    'Analyze the compressed evidence packet and return concise JSON matching the required schema.',
    'NEVER recommend mutating actions as already executed; phrase checks strictly as read-only investigations or human-approved proposals.',
    `ONLY cite evidence IDs from this exact verified allowlist: ${validIds.join(', ')}. Never invent IDs or timestamps.`,
    'Keep headline 6-12 words, explanation 2-3 clear sentences, and populate what_went_wrong, where_it_happened, and why_it_happened crisply.',
  ].join(' ');

  const promptPayload = JSON.stringify({
    component: packet.component,
    severity: packet.severity,
    window_points: packet.windowCount,
    events: packet.events,
    evidence: packet.evidence,
    deterministic_root: packet.deterministicRoot,
    topology_neighbors: packet.topologyNeighbors,
  });

  const extraConfig =
    modelId === ESCALATION_MODEL
      ? { generation_config: { thinking_level: isEscalation ? ('high' as const) : ('low' as const) } }
      : {};

  const interaction = await withTimeout(
    ai!.interactions.create({
      model: modelId,
      input: `Diagnose this verified telemetry incident:\n${promptPayload}`,
      system_instruction: systemInstruction,
      ...extraConfig,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: 'Short 6-12 word root-cause verdict headline.' },
            explanation: { type: 'string', description: '2-3 crisp sentences explaining the root cause and symptom cascade.' },
            what_went_wrong: { type: 'string', description: 'One concise sentence describing the abnormal behavior.' },
            where_it_happened: { type: 'string', description: 'Exact service/component and onset window.' },
            why_it_happened: { type: 'string', description: 'Likely technical cause citing verified metrics.' },
            five_whys: {
              type: 'array',
              items: { type: 'string' },
              description: 'Exactly 5 sequential causal why statements from symptom to root cause.',
            },
            six_m_primary: {
              type: 'string',
              enum: ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Milieu'],
              description: 'Primary 6M root-cause classification category.',
            },
            corrective_actions: {
              type: 'array',
              items: { type: 'string' },
              description: '3 immediate read-only checks or human-approved corrective proposals.',
            },
            preventive_measures: {
              type: 'array',
              items: { type: 'string' },
              description: '3 long-term preventive engineering safeguards.',
            },
            cited_evidence_ids: {
              type: 'array',
              items: { type: 'string' },
              description: 'Subset of provided evidence IDs supporting this conclusion.',
            },
            recommended_checks: {
              type: 'array',
              items: { type: 'string' },
              description: '3 read-only checks or human-approved mitigation steps.',
            },
            alternative_angles: {
              type: 'array',
              items: { type: 'string' },
              description: '1-2 alternative causes worth ruling out.',
            },
          },
          required: [
            'headline',
            'explanation',
            'what_went_wrong',
            'where_it_happened',
            'why_it_happened',
            'five_whys',
            'six_m_primary',
            'corrective_actions',
            'preventive_measures',
            'cited_evidence_ids',
            'recommended_checks',
            'alternative_angles',
          ],
        },
      },
      store: false,
    }),
    timeoutMs,
    `Gemini (${modelId})`,
  );

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error(`Empty response received from ${modelId}.`);
  }
  return { parsed: JSON.parse(rawText) as Partial<GeminiJsonPayload>, rawText };
}

async function runGeminiDiagnosis(packet: CompressedEvidencePacket): Promise<LlmEnrichment> {
  const startedAt = Date.now();
  const validIds = packet.evidence.map((e) => e.id);

  if (!ai) {
    efficiencyStats.fallbackCalls += 1;
    efficiencyStats.totalTokensSavedVsNaive += packet.rawTokensEstimate;
    return buildFallbackResult(
      packet,
      Date.now() - startedAt,
      'GEMINI_API_KEY is not configured on the server.',
    );
  }

  if (!consumeRateToken()) {
    efficiencyStats.fallbackCalls += 1;
    efficiencyStats.totalTokensSavedVsNaive += packet.rawTokensEstimate;
    return buildFallbackResult(
      packet,
      Date.now() - startedAt,
      'Server rate-limit guard triggered (16 LLM requests/min).',
    );
  }

  // Smart routing:
  // - Tier 1 (default): gemini-3.5-flash-lite (fast, generous quota, ~1.3-5.7s live)
  // - Tier 2 (complex multi-fault): try gemini-helium first (7s cap), auto-failover to gemini-3.5-flash-lite
  const isComplex = packet.deterministicRoot.confidence < 0.72 || packet.events.length >= 3;
  const routePlan: Array<{ model: string; timeoutMs: number; tier: LlmEnrichment['tier'] }> = isComplex
    ? [
        { model: ESCALATION_MODEL, timeoutMs: 7000, tier: 'Tier 2 (Deep Reasoning)' },
        { model: FAST_MODEL, timeoutMs: 12000, tier: 'Tier 1 (Fast Synthesis)' },
      ]
    : [{ model: FAST_MODEL, timeoutMs: 12000, tier: 'Tier 1 (Fast Synthesis)' }];

  let lastError: unknown = null;
  let failoverNote: string | undefined;

  for (let i = 0; i < routePlan.length; i++) {
    const step = routePlan[i];
    try {
      const { parsed, rawText } = await invokeModel(step.model, packet, isComplex, step.timeoutMs);
      const rawCitations = Array.isArray(parsed.cited_evidence_ids)
        ? parsed.cited_evidence_ids.filter((v): v is string => typeof v === 'string')
        : [];
      const gate = validateCitations(rawCitations, validIds);
      const outputTokensEstimate = Math.max(40, Math.ceil(rawText.length / 4));
      const tokensUsed = packet.compressedTokensEstimate + outputTokensEstimate;
      const savedVsNaive = Math.max(0, packet.rawTokensEstimate - tokensUsed);

      efficiencyStats.liveCalls += 1;
      efficiencyStats.totalTokensUsed += tokensUsed;
      efficiencyStats.totalTokensSavedVsNaive += savedVsNaive;

      recordServerAudit(
        'Gemini Synthesis Agent',
        `interactions.create(${step.model})`,
        'READ',
        `packet[${packet.fingerprint}]`,
        packet.evidence.length,
        Date.now() - startedAt,
        'ALLOWED',
        `Structured JSON synthesis via ${step.model} (~${tokensUsed} tokens, citations ${gate.integrity})`,
      );

      return {
        mode: 'gemini_live',
        model: step.model,
        tier: step.tier,
        cacheHit: false,
        latencyMs: Date.now() - startedAt,
        tokensUsed,
        tokensSavedVsNaive: savedVsNaive,
        citationIntegrity: gate.integrity,
        invalidCitationsStripped: gate.stripped,
        headline:
          typeof parsed.headline === 'string' && parsed.headline.trim()
            ? parsed.headline.trim().slice(0, 160)
            : packet.deterministicRoot.cause,
        explanation:
          typeof parsed.explanation === 'string' && parsed.explanation.trim()
            ? parsed.explanation.trim().slice(0, 900)
            : `Root cause traced to ${packet.component}.`,
        whatWentWrong:
          typeof parsed.what_went_wrong === 'string' && parsed.what_went_wrong.trim()
            ? parsed.what_went_wrong.trim().slice(0, 280)
            : undefined,
        whereItHappened:
          typeof parsed.where_it_happened === 'string' && parsed.where_it_happened.trim()
            ? parsed.where_it_happened.trim().slice(0, 200)
            : undefined,
        whyItHappened:
          typeof parsed.why_it_happened === 'string' && parsed.why_it_happened.trim()
            ? parsed.why_it_happened.trim().slice(0, 320)
            : undefined,
        fiveWhys: Array.isArray(parsed.five_whys)
          ? parsed.five_whys
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(0, 5)
          : undefined,
        sixMPrimary:
          parsed.six_m_primary &&
          ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Milieu'].includes(parsed.six_m_primary)
            ? parsed.six_m_primary
            : undefined,
        correctiveActions: Array.isArray(parsed.corrective_actions)
          ? parsed.corrective_actions
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(0, 4)
          : undefined,
        preventiveMeasures: Array.isArray(parsed.preventive_measures)
          ? parsed.preventive_measures
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(0, 4)
          : undefined,
        citedEvidenceIds: gate.verified.length > 0 ? gate.verified : validIds.slice(0, 1),
        recommendedChecks: Array.isArray(parsed.recommended_checks)
          ? parsed.recommended_checks
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(0, 4)
          : [],
        alternativeAngles: Array.isArray(parsed.alternative_angles)
          ? parsed.alternative_angles
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(0, 3)
          : [],
        failoverNote,
      };
    } catch (err) {
      lastError = err;
      if (i < routePlan.length - 1) {
        efficiencyStats.failoverCount += 1;
        failoverNote = `Escalation model ${step.model} unavailable; automatically routed to ${routePlan[i + 1].model}.`;
      }
    }
  }

  efficiencyStats.fallbackCalls += 1;
  efficiencyStats.totalTokensSavedVsNaive += packet.rawTokensEstimate;
  recordServerAudit(
    'Gemini Synthesis Agent',
    'deterministic_fallback',
    'READ',
    `packet[${packet.fingerprint}]`,
    packet.evidence.length,
    Date.now() - startedAt,
    'ALLOWED',
    `Served verified rule-based diagnosis (${formatErrorReason(lastError)})`,
  );
  return buildFallbackResult(packet, Date.now() - startedAt, formatErrorReason(lastError));
}

async function resolveDiagnosis(
  packet: CompressedEvidencePacket,
  forceRefresh = false,
): Promise<LlmEnrichment> {
  efficiencyStats.totalRequests += 1;

  // Tier 0 Math Gate: never spend tokens on healthy telemetry
  if (packet.events.length === 0) {
    efficiencyStats.tier0Bypassed += 1;
    efficiencyStats.totalTokensSavedVsNaive += packet.rawTokensEstimate;
    return {
      mode: 'tier_0_math',
      model: 'robust-zscore + drift',
      tier: 'Tier 0 (Math Gate)',
      cacheHit: false,
      latencyMs: 1,
      tokensUsed: 0,
      tokensSavedVsNaive: packet.rawTokensEstimate,
      citationIntegrity: 'not_required',
      invalidCitationsStripped: [],
      headline: 'Healthy baseline — no anomaly detected',
      explanation:
        'All five telemetry metrics remained inside robust statistical bounds. Tier 0 resolved this check without invoking an LLM.',
      whatWentWrong: 'No abnormal behavior detected in this monitoring window.',
      whereItHappened: `${packet.component} (all monitored dependencies healthy)`,
      whyItHappened: 'Every signal stayed below the 3.5-sigma robust MAD threshold.',
      citedEvidenceIds: [],
      recommendedChecks: ['Continue passive read-only monitoring.'],
      alternativeAngles: [],
    };
  }

  // L1 Fingerprint Cache lookup
  const cached = diagnosisCache.get(packet.fingerprint);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    efficiencyStats.cacheHits += 1;
    efficiencyStats.totalTokensSavedVsNaive += packet.rawTokensEstimate;
    recordServerAudit(
      'Cache Layer',
      'l1_fingerprint_cache',
      'READ',
      `cache[${packet.fingerprint}]`,
      1,
      0.5,
      'ALLOWED',
      `Cache hit — returned verified diagnosis with 0 LLM tokens`,
    );
    return {
      ...cached.value,
      cacheHit: true,
      latencyMs: 1,
      tokensUsed: 0,
      tokensSavedVsNaive: packet.rawTokensEstimate,
    };
  }

  // In-flight coalescing so simultaneous duplicate alerts make only 1 API call
  let pending = inFlightRequests.get(packet.fingerprint);
  if (!pending) {
    pending = runGeminiDiagnosis(packet).finally(() => {
      inFlightRequests.delete(packet.fingerprint);
    });
    inFlightRequests.set(packet.fingerprint, pending);
  }

  const result = await pending;
  if (result.mode === 'gemini_live') {
    setCache(packet.fingerprint, result);
  }
  return result;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      readOnlyEnforced: true,
      geminiConfigured: Boolean(ai),
      defaultModel: FAST_MODEL,
      escalationModel: ESCALATION_MODEL,
      cacheEntries: diagnosisCache.size,
      storedIncidents: storedIncidents.size,
    });
  });

  app.get('/api/efficiency', (_req: Request, res: Response) => {
    res.json({
      ...efficiencyStats,
      cacheEntries: diagnosisCache.size,
      rateTokensAvailable: Math.floor(tokensAvailable),
      defaultModel: FAST_MODEL,
      escalationModel: ESCALATION_MODEL,
    });
  });

  app.get('/api/audit', (_req: Request, res: Response) => {
    res.json({
      readOnlyEnforced: true,
      entries: serverAuditLog,
    });
  });

  app.post('/api/audit/test-write-block', (req: Request, res: Response) => {
    const rawAction =
      req.body && typeof req.body === 'object' && typeof (req.body as { action?: unknown }).action === 'string'
        ? (req.body as { action: string }).action.trim().slice(0, 80)
        : 'MUTATE_TARGET';
    const rawTarget =
      req.body && typeof req.body === 'object' && typeof (req.body as { target?: unknown }).target === 'string'
        ? (req.body as { target: string }).target.trim().slice(0, 80)
        : 'postgres-db';

    const entry = recordServerAudit(
      'Server Safety Firewall',
      'http_403_mutation_guard',
      'WRITE_ATTEMPT',
      rawTarget,
      0,
      0.2,
      'WRITE_BLOCKED',
      `HTTP 403 denied "${rawAction}" on ${rawTarget} — server strictly read-only`,
    );
    res.status(403).json({
      blocked: true,
      error: `Write operation "${rawAction}" blocked by read-only policy.`,
      auditEntry: entry,
    });
  });

  app.post('/api/diagnose', async (req: Request, res: Response) => {
    if (!isValidPacket(req.body)) {
      res.status(400).json({ error: 'Invalid evidence packet payload.' });
      return;
    }
    const { packet, forceRefresh } = req.body;
    try {
      const result = await resolveDiagnosis(packet, Boolean(forceRefresh));
      res.json(result);
    } catch (err) {
      efficiencyStats.fallbackCalls += 1;
      res.json(buildFallbackResult(packet, 0, formatErrorReason(err)));
    }
  });

  // External live data platform read-only webhook ingestion endpoint
  app.post('/api/ingest', async (req: Request, res: Response) => {
    const started = Date.now();
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Expected JSON payload with "rows" array.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const label =
      typeof body.label === 'string' && body.label.trim()
        ? body.label.trim().slice(0, 64)
        : 'Webhook signal';
    const defaultComp =
      typeof body.component === 'string' && body.component.trim()
        ? body.component.trim().slice(0, 64)
        : 'postgres-db';

    const checked = sanitizeIncomingRows(body.rows, defaultComp);
    if (!checked.ok) {
      res.status(400).json({ error: checked.error });
      return;
    }

    const baseRun = executePipeline({
      key: `webhook|${Date.now()}`,
      label,
      scenario: 'custom_upload',
      source: 'webhook',
      count: checked.rows.length,
      seed: 0,
      rows: checked.rows,
    });

    recordServerAudit(
      'Webhook Ingest API',
      'POST /api/ingest',
      'READ',
      `platform[${defaultComp}]`,
      checked.rows.length,
      Date.now() - started,
      'ALLOWED',
      `Ingested ${checked.rows.length} external telemetry points (read-only analysis)`,
    );

    const llm = await resolveDiagnosis(baseRun.packet, false);
    const enrichedRun: InvestigationRun = { ...baseRun, llm, llmLoading: false };
    const id = saveIncidentRun(enrichedRun);

    res.status(201).json({
      id,
      summary: toIncidentSummary(id, enrichedRun),
      run: { ...enrichedRun, key: id },
    });
  });

  app.get('/api/incidents', (req: Request, res: Response) => {
    const severityFilter =
      typeof req.query.severity === 'string' ? req.query.severity.toLowerCase().trim() : '';
    const search =
      typeof req.query.q === 'string' ? req.query.q.toLowerCase().trim() : '';

    const list: StoredIncidentSummary[] = [];
    for (const [id, run] of storedIncidents.entries()) {
      const summary = toIncidentSummary(id, run);
      if (severityFilter && severityFilter !== 'all' && summary.severity !== severityFilter) {
        continue;
      }
      if (
        search &&
        !`${summary.id} ${summary.label} ${summary.component} ${summary.cause}`
          .toLowerCase()
          .includes(search)
      ) {
        continue;
      }
      list.unshift(summary);
    }

    res.json({ incidents: list });
  });

  app.get('/api/incidents/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const found = storedIncidents.get(id);
    if (!found) {
      res.status(404).json({ error: `Incident "${id}" not found.` });
      return;
    }
    res.json({ id, run: found });
  });

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Nexora-AI listening on http://localhost:${PORT} (Gemini configured: ${Boolean(ai)}, default: ${FAST_MODEL})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Nexora-AI server:', err);
  process.exit(1);
});
