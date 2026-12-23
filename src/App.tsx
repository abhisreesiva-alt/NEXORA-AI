import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { AiInvestigationView } from './components/AiInvestigationView';
import { DashboardView } from './components/DashboardView';
import { DatasetUploadView } from './components/DatasetUploadView';
import { LiveMonitoringView } from './components/LiveMonitoringView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { TopBar, type NavSection } from './components/TopBar';
import { executePipeline, formatRunAsMarkdown } from './engine/agents';
import { buildDeviceFleet } from './engine/devices';
import { ReadOnlyGateway } from './engine/gateway';
import { resolveGlobeTheme, type GlobeThemeMode } from './engine/globeTheme';
import {
  generateNextLiveTick,
  generateTelemetry,
} from './engine/telemetry';
import {
  SCENARIO_META,
  type AuditEntry,
  type InvestigationRun,
  type LlmEnrichment,
  type MetricRow,
  type ProtocolMode,
  type ScenarioId,
} from './engine/types';

const HISTORY_STORAGE_KEY = 'nexora_ai_history_v1';
const LEGACY_HISTORY_KEY = 'check_all_rounder_history_v1';
const PREFS_STORAGE_KEY = 'nexora_ai_prefs_v1';
const MAX_LOCAL_HISTORY = 12;

function loadSavedHistory(): InvestigationRun[] {
  try {
    const raw =
      localStorage.getItem(HISTORY_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_HISTORY_KEY) ||
      localStorage.getItem('rootcause_ai_history_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is InvestigationRun =>
        Boolean(item && typeof item === 'object' && typeof (item as InvestigationRun).key === 'string'),
    );
  } catch {
    return [];
  }
}

function loadPrefs(): {
  streamIntervalMs: number;
  defaultProtocol: ProtocolMode;
  autoRotateGlobe: boolean;
  globeThemeMode: GlobeThemeMode;
} {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return { streamIntervalMs: 1400, defaultProtocol: 'REST API', autoRotateGlobe: true, globeThemeMode: 'auto' };
    }
    const p = JSON.parse(raw) as Partial<{
      streamIntervalMs: number;
      defaultProtocol: ProtocolMode;
      autoRotateGlobe: boolean;
      globeThemeMode: GlobeThemeMode;
    }>;
    const validTheme: GlobeThemeMode =
      p.globeThemeMode === 'deep-space' ||
      p.globeThemeMode === 'crimson' ||
      p.globeThemeMode === 'solar' ||
      p.globeThemeMode === 'emerald'
        ? p.globeThemeMode
        : 'auto';
    return {
      streamIntervalMs: p.streamIntervalMs === 1000 || p.streamIntervalMs === 2500 ? p.streamIntervalMs : 1400,
      defaultProtocol: p.defaultProtocol === 'WebSocket' || p.defaultProtocol === 'MQTT' ? p.defaultProtocol : 'REST API',
      autoRotateGlobe: typeof p.autoRotateGlobe === 'boolean' ? p.autoRotateGlobe : true,
      globeThemeMode: validTheme,
    };
  } catch {
    return { streamIntervalMs: 1400, defaultProtocol: 'REST API', autoRotateGlobe: true, globeThemeMode: 'auto' };
  }
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [scenario, setScenario] = useState<ScenarioId>('database_latency');
  const [count, setCount] = useState<number>(60);
  const [seed, setSeed] = useState<number>(42);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [webhookBusy, setWebhookBusy] = useState<boolean>(false);

  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [streamIntervalMs, setStreamIntervalMs] = useState<number>(initialPrefs.streamIntervalMs);
  const [protocol, setProtocol] = useState<ProtocolMode>(initialPrefs.defaultProtocol);
  const [autoRotateGlobe, setAutoRotateGlobe] = useState<boolean>(initialPrefs.autoRotateGlobe);
  const [globeThemeMode, setGlobeThemeMode] = useState<GlobeThemeMode>(initialPrefs.globeThemeMode);

  const [history, setHistory] = useState<InvestigationRun[]>(() => loadSavedHistory());
  const [currentRun, setCurrentRun] = useState<InvestigationRun | null>(null);
  const [extraAuditEntries, setExtraAuditEntries] = useState<AuditEntry[]>([]);

  const [isLiveStreaming, setIsLiveStreaming] = useState<boolean>(false);
  const [liveInjectFault, setLiveInjectFault] = useState<boolean>(false);
  const [coreGlowActive, setCoreGlowActive] = useState<boolean>(false);
  const liveTickRef = useRef<number>(0);
  const liveRowsRef = useRef<MetricRow[]>([]);
  const lastFingerprintRef = useRef<string>('');

  const activeGlobeTheme = resolveGlobeTheme(globeThemeMode, currentRun?.diagnosis.severity ?? null);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-globe-theme', activeGlobeTheme);
  }, [activeGlobeTheme]);

  useEffect(() => {
    const active = activeSection === 'dashboard' && coreGlowActive;
    document.body.classList.toggle('core-glow-active', active);
    return () => {
      document.body.classList.remove('core-glow-active');
    };
  }, [activeSection, coreGlowActive]);

  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({ streamIntervalMs, defaultProtocol: protocol, autoRotateGlobe, globeThemeMode }),
      );
    } catch {
      // Ignore storage errors
    }
  }, [streamIntervalMs, protocol, autoRotateGlobe, globeThemeMode]);

  useEffect(() => {
    try {
      const compact = history.slice(-MAX_LOCAL_HISTORY).map((item) => ({
        ...item,
        llmLoading: false,
      }));
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore quota errors
    }
  }, [history]);

  const enrichWithGemini = useCallback(async (run: InvestigationRun, forceRefresh = false) => {
    lastFingerprintRef.current = run.packet.fingerprint;
    setCurrentRun((prev) =>
      prev && prev.key === run.key ? { ...prev, llmLoading: true } : prev,
    );

    try {
      const response = await fetch('/api/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packet: run.packet, forceRefresh }),
      });

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }
      const llm = (await response.json()) as LlmEnrichment;

      setCurrentRun((prev) =>
        prev && prev.key === run.key ? { ...prev, llm, llmLoading: false } : prev,
      );
      setHistory((prev) =>
        prev.map((item) =>
          item.key === run.key ? { ...item, llm, llmLoading: false } : item,
        ),
      );
      if (llm.cacheHit) {
        setInfoMsg('Verified diagnosis served from L1 fingerprint cache (0 LLM tokens used).');
      } else if (llm.mode === 'gemini_live') {
        setInfoMsg(`Live AI root-cause diagnosis completed by ${llm.model} (${llm.latencyMs}ms).`);
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unable to reach /api/diagnose';
      const fallback: LlmEnrichment = {
        mode: 'deterministic_fallback',
        model: 'deterministic-rules',
        tier: 'Fallback (Deterministic)',
        cacheHit: false,
        latencyMs: 0,
        tokensUsed: 0,
        tokensSavedVsNaive: run.packet.rawTokensEstimate,
        citationIntegrity: 'verified',
        invalidCitationsStripped: [],
        headline: run.diagnosis.cause,
        explanation: run.diagnosis.summary,
        citedEvidenceIds: run.diagnosis.cited,
        recommendedChecks: run.diagnosis.steps,
        alternativeAngles: [],
        fallbackReason: reason,
      };
      setCurrentRun((prev) =>
        prev && prev.key === run.key ? { ...prev, llm: fallback, llmLoading: false } : prev,
      );
      setHistory((prev) =>
        prev.map((item) =>
          item.key === run.key ? { ...item, llm: fallback, llmLoading: false } : item,
        ),
      );
    }
  }, []);

  const runInvestigation = useCallback(
    (overrideScenario?: ScenarioId, overrideCount?: number, overrideSeed?: number, jumpToInvestigation = false) => {
      setErrorMsg(null);
      setInfoMsg(null);
      setIsLiveStreaming(false);
      setLiveInjectFault(false);

      const targetScenario = overrideScenario ?? scenario;
      const targetCount = overrideCount ?? count;
      const targetSeed = overrideSeed ?? seed;

      if (targetScenario === 'custom_upload') {
        if (currentRun) {
          void enrichWithGemini(currentRun, false);
          if (jumpToInvestigation) setActiveSection('investigation');
        }
        return;
      }

      if (
        !Number.isFinite(targetCount) ||
        targetCount < 20 ||
        targetCount > 500 ||
        !Number.isFinite(targetSeed) ||
        targetSeed < 0 ||
        targetSeed > 99999
      ) {
        setErrorMsg('Data points must be between 20 and 500, and seed must be between 0 and 99999.');
        return;
      }

      const key = `${targetScenario}|${targetCount}|${targetSeed}`;
      const existing = history.find((item) => item.key === key);
      if (existing) {
        setCurrentRun(existing);
        void enrichWithGemini(existing, false);
        if (jumpToInvestigation) setActiveSection('investigation');
        return;
      }

      const rows = generateTelemetry(targetScenario, targetCount, targetSeed);
      const run = executePipeline({
        key,
        label: SCENARIO_META[targetScenario].label,
        scenario: targetScenario,
        source: 'simulator',
        count: targetCount,
        seed: targetSeed,
        rows,
      });

      setCurrentRun(run);
      setHistory((prev) => [...prev.slice(-(MAX_LOCAL_HISTORY - 1)), run]);
      void enrichWithGemini(run, false);
      if (jumpToInvestigation) setActiveSection('investigation');
    },
    [scenario, count, seed, history, currentRun, enrichWithGemini],
  );

  // Boot once with saved history or initial database_latency incident
  const bootedRef = useRef(false);
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    const saved = loadSavedHistory();
    if (saved.length > 0) {
      const latest = saved[saved.length - 1];
      setCurrentRun(latest);
      setScenario(latest.scenario);
      if (latest.llm?.mode !== 'gemini_live' && latest.detection.events.length > 0) {
        void enrichWithGemini(latest, false);
      }
      return;
    }

    const rows = generateTelemetry('database_latency', 60, 42);
    const initialRun = executePipeline({
      key: 'database_latency|60|42',
      label: SCENARIO_META.database_latency.label,
      scenario: 'database_latency',
      source: 'simulator',
      count: 60,
      seed: 42,
      rows,
    });
    setCurrentRun(initialRun);
    setHistory([initialRun]);
    void enrichWithGemini(initialRun, false);
  }, [enrichWithGemini]);

  // Live telemetry stream interval
  useEffect(() => {
    if (!isLiveStreaming) return;
    const baseScenario = scenario === 'custom_upload' ? 'database_latency' : scenario;

    if (liveRowsRef.current.length < 20) {
      liveRowsRef.current = generateTelemetry('normal', 40, seed);
    }

    const interval = window.setInterval(() => {
      liveTickRef.current += 1;
      const next = generateNextLiveTick(
        baseScenario,
        liveRowsRef.current,
        liveTickRef.current,
        seed,
        liveInjectFault,
      );
      const updated = [...liveRowsRef.current.slice(-59), next];
      liveRowsRef.current = updated;

      const liveRun = executePipeline({
        key: `live|${baseScenario}|${seed}`,
        label: `Live: ${SCENARIO_META[baseScenario].label}`,
        scenario: baseScenario,
        source: 'live_stream',
        count: updated.length,
        seed,
        rows: updated,
      });

      setCurrentRun(liveRun);

      if (liveRun.packet.fingerprint !== lastFingerprintRef.current) {
        void enrichWithGemini(liveRun, false);
      }
    }, streamIntervalMs);

    return () => window.clearInterval(interval);
  }, [isLiveStreaming, liveInjectFault, scenario, seed, streamIntervalMs, enrichWithGemini]);

  const handleToggleLiveStream = () => {
    setErrorMsg(null);
    if (!isLiveStreaming) {
      liveTickRef.current = 0;
      liveRowsRef.current = generateTelemetry('normal', 40, seed);
      setLiveInjectFault(false);
      setInfoMsg('Live monitoring stream started. Click "Inject Fault" to trigger anomaly detection.');
      setIsLiveStreaming(true);
    } else {
      setIsLiveStreaming(false);
      setLiveInjectFault(false);
      setInfoMsg('Live monitoring stream paused.');
    }
  };

  const handleAnalyzeValidatedRows = (
    rows: MetricRow[],
    meta: {
      fileName: string;
      totalScanned: number;
      validCount: number;
      skippedErrors: number;
      rectifiedCount: number;
      anomalousRows: number;
      downsampledFrom: number | null;
    },
  ) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setIsLiveStreaming(false);
    setLiveInjectFault(false);

    const key = `upload|${meta.fileName}|${meta.totalScanned}|${Date.now()}`;
    const run = executePipeline({
      key,
      label: meta.fileName.slice(0, 28),
      scenario: 'custom_upload',
      source: 'upload',
      count: rows.length,
      seed: 0,
      rows,
    });
    setScenario('custom_upload');
    setCurrentRun(run);
    setHistory((prev) => [...prev.slice(-(MAX_LOCAL_HISTORY - 1)), run]);

    const parts = [
      `Scanned ${meta.totalScanned.toLocaleString()} rows from ${meta.fileName}`,
      meta.rectifiedCount > 0 ? `auto-rectified ${meta.rectifiedCount.toLocaleString()} issue(s)` : null,
      meta.skippedErrors > 0 ? `skipped ${meta.skippedErrors.toLocaleString()} error row(s)` : null,
      meta.anomalousRows > 0 ? `${meta.anomalousRows.toLocaleString()} anomalous rows found` : null,
      meta.downsampledFrom
        ? `peak-preserved ${meta.downsampledFrom.toLocaleString()} → ${rows.length} analysis points`
        : `${rows.length} points loaded`,
    ].filter(Boolean);
    setInfoMsg(`${parts.join(' · ')}.`);
    setActiveSection('investigation');
    void enrichWithGemini(run, false);
  };

  const handleSendWebhookTest = async () => {
    setErrorMsg(null);
    setWebhookBusy(true);
    try {
      const sampleRows = generateTelemetry('high_cpu', 60, 77);
      const res = await fetch('/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: 'REST API: CPU surge',
          component: 'app-server',
          rows: sampleRows,
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { id: string; run: InvestigationRun };
      setScenario('custom_upload');
      setCurrentRun(data.run);
      setHistory((prev) => [...prev.slice(-(MAX_LOCAL_HISTORY - 1)), data.run]);
      setInfoMsg(`REST API ingest accepted (${data.id}, HTTP 201) — read-only pipeline completed.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'REST API ingest test failed.');
    } finally {
      setWebhookBusy(false);
    }
  };

  const handleDeleteRun = (key: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.key !== key);
      if (currentRun?.key === key && next.length > 0) {
        setCurrentRun(next[next.length - 1]);
      }
      return next;
    });
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
      localStorage.removeItem(LEGACY_HISTORY_KEY);
    } catch {
      // Ignore
    }
    setInfoMsg('Cleared saved browser investigation history.');
  };

  const handleSimulateWriteBlock = (action: string, target: string) => {
    const gateway = new ReadOnlyGateway(currentRun?.rows ?? [], currentRun?.detection.events ?? []);
    const entry = gateway.attemptWriteOperation('Safety Guard Test', action, target);
    setExtraAuditEntries((prev) => [
      { ...entry, id: `GUARD-${String(prev.length + 1).padStart(3, '0')}` },
      ...prev,
    ]);
  };

  const handleExportMarkdown = () => {
    if (!currentRun) return;
    const blob = new Blob([formatRunAsMarkdown(currentRun)], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexora_ai_${currentRun.scenario}_${currentRun.seed}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    if (!currentRun) return;
    const payload = {
      platform: 'Nexora-AI',
      ranAt: currentRun.ranAt,
      scenario: currentRun.scenario,
      diagnosis: currentRun.diagnosis,
      evidence: currentRun.evidence,
      packet: currentRun.packet,
      llm: currentRun.llm,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexora_ai_${currentRun.scenario}_evidence.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const devices = useMemo(
    () => buildDeviceFleet(currentRun, protocol),
    [currentRun, protocol],
  );

  const combinedAuditLog: AuditEntry[] = [
    ...extraAuditEntries,
    ...(currentRun?.auditLog ?? []),
  ];

  const hasCriticalAlert =
    currentRun?.diagnosis.severity === 'critical' ||
    currentRun?.diagnosis.severity === 'high';

  return (
    <div className="relative min-h-screen text-[var(--fg)]">
      <div className="globe-theme-backdrop" aria-hidden="true" />
      <div className="deep-space-stars" aria-hidden="true" />
      <div className="theme-energy-overlay" aria-hidden="true" />
      <div className="relative z-10">
      <TopBar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onRunInvestigation={() => runInvestigation(undefined, undefined, undefined, true)}
        isLiveStreaming={isLiveStreaming}
        hasCriticalAlert={hasCriticalAlert}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 sm:py-6">
        {(errorMsg || infoMsg) && (
          <div
            role={errorMsg ? 'alert' : 'status'}
            className={`mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium backdrop-blur-md ${
              errorMsg
                ? 'border-rose-500/45 bg-rose-950/55 text-rose-200'
                : 'border-[var(--cyan)]/40 bg-[#081533]/85 text-cyan-100'
            }`}
          >
            <div className="flex items-center gap-2">
              {errorMsg ? (
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-[var(--electric)] shrink-0" />
              )}
              <span>{errorMsg ?? infoMsg}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => {
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="rounded p-1 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {activeSection === 'dashboard' && (
          <DashboardView
            run={currentRun}
            devices={devices}
            onOpenInvestigation={() => setActiveSection('investigation')}
            onOpenMonitoring={() => setActiveSection('monitoring')}
            onOpenUpload={() => setActiveSection('upload')}
            autoRotateGlobe={autoRotateGlobe}
            onCoreInteract={setCoreGlowActive}
            globeThemeMode={globeThemeMode}
            activeGlobeTheme={activeGlobeTheme}
            onChangeGlobeTheme={setGlobeThemeMode}
          />
        )}

        {activeSection === 'monitoring' && (
          <LiveMonitoringView
            run={currentRun}
            isLiveStreaming={isLiveStreaming}
            liveInjectFault={liveInjectFault}
            protocol={protocol}
            onChangeProtocol={setProtocol}
            onToggleLiveStream={handleToggleLiveStream}
            onToggleInjectFault={() => setLiveInjectFault((v) => !v)}
            onRefreshData={() => runInvestigation(scenario, count, seed, false)}
            onOpenUpload={() => setActiveSection('upload')}
            onSendWebhookTest={() => void handleSendWebhookTest()}
            webhookBusy={webhookBusy}
          />
        )}

        {activeSection === 'upload' && (
          <DatasetUploadView
            scenario={scenario}
            count={count}
            seed={seed}
            onChangeScenario={setScenario}
            onChangeCount={setCount}
            onChangeSeed={setSeed}
            onRunInvestigation={() => runInvestigation(scenario, count, seed, true)}
            onAnalyzeValidatedRows={handleAnalyzeValidatedRows}
            history={history}
            currentRun={currentRun}
            onSelectRun={(run) => {
              setIsLiveStreaming(false);
              setCurrentRun(run);
              setErrorMsg(null);
              setActiveSection('investigation');
            }}
            onDeleteRun={handleDeleteRun}
          />
        )}

        {activeSection === 'investigation' && (
          <AiInvestigationView
            run={currentRun}
            onReRunSynthesis={(forceRefresh) => {
              if (currentRun) void enrichWithGemini(currentRun, forceRefresh);
            }}
            onExportMarkdown={handleExportMarkdown}
            onExportJson={handleExportJson}
          />
        )}

        {activeSection === 'reports' && (
          <ReportsView
            run={currentRun}
            auditEntries={combinedAuditLog}
            onSimulateWriteBlock={handleSimulateWriteBlock}
            onExportMarkdown={handleExportMarkdown}
            onExportJson={handleExportJson}
          />
        )}

        {activeSection === 'settings' && (
          <SettingsView
            streamIntervalMs={streamIntervalMs}
            onChangeStreamInterval={setStreamIntervalMs}
            defaultProtocol={protocol}
            onChangeProtocol={setProtocol}
            autoRotateGlobe={autoRotateGlobe}
            onToggleAutoRotate={() => setAutoRotateGlobe((v) => !v)}
            globeThemeMode={globeThemeMode}
            onChangeGlobeTheme={setGlobeThemeMode}
            historyCount={history.length}
            onClearHistory={handleClearHistory}
          />
        )}
      </main>
      </div>
    </div>
  );
}
