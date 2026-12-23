import React, { useRef, useState } from 'react';
import {
  Download,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  Sun,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  METRICS,
  METRIC_LABELS,
  METRIC_UNITS,
  SCENARIO_IDS,
  SCENARIO_META,
  type InvestigationRun,
  type ScenarioId,
  type Severity,
} from '../engine/types';
import { buildWhatWhereWhy, formatRunAsMarkdown } from '../engine/agents';
import { buildSampleCsv } from '../engine/telemetry';
import { MetricChart } from './MetricChart';

interface InvestigateViewProps {
  scenario: ScenarioId;
  count: number;
  seed: number;
  onChangeScenario: (s: ScenarioId) => void;
  onChangeCount: (n: number) => void;
  onChangeSeed: (n: number) => void;
  onRunInvestigation: () => void;
  onReRunSynthesis: (forceRefresh: boolean) => void;
  onSendWebhookTest: () => Promise<void>;
  webhookBusy: boolean;
  onUploadFile: (content: string, name: string) => void;
  isLiveStreaming: boolean;
  liveInjectFault: boolean;
  onToggleLiveStream: () => void;
  onToggleInjectFault: () => void;
  errorMsg: string | null;
  infoMsg: string | null;
  history: InvestigationRun[];
  currentRun: InvestigationRun | null;
  onSelectRun: (run: InvestigationRun) => void;
  onDeleteRun: (key: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onJumpToTopology: () => void;
}

type DetailTab = 'steps' | 'evidence' | 'alts';

const SEV_BG: Record<Severity, string> = {
  none: 'bg-[var(--sev-none)] text-white',
  low: 'bg-[var(--sev-low)] text-[#1b1500]',
  medium: 'bg-[var(--sev-med)] text-white',
  high: 'bg-[var(--sev-high)] text-white',
  critical: 'bg-[var(--sev-crit)] text-white',
};

function hhmm(iso: string): string {
  return iso.length >= 16 ? iso.slice(11, 16) : iso;
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const SOURCE_LABELS: Record<NonNullable<InvestigationRun['source']>, string> = {
  simulator: 'Simulator',
  live_stream: 'Live stream',
  upload: 'Uploaded file',
  webhook: 'Webhook ingest',
};

export const InvestigateView: React.FC<InvestigateViewProps> = ({
  scenario,
  count,
  seed,
  onChangeScenario,
  onChangeCount,
  onChangeSeed,
  onRunInvestigation,
  onReRunSynthesis,
  onSendWebhookTest,
  webhookBusy,
  onUploadFile,
  isLiveStreaming,
  liveInjectFault,
  onToggleLiveStream,
  onToggleInjectFault,
  errorMsg,
  infoMsg,
  history,
  currentRun,
  onSelectRun,
  onDeleteRun,
  darkMode,
  onToggleDarkMode,
  onJumpToTopology,
}) => {
  const [tab, setTab] = useState<DetailTab>('steps');
  const [historySearch, setHistorySearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [showWebhookPanel, setShowWebhookPanel] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      onUploadFile(text, file.name);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredHistory = history.filter((run) => {
    if (severityFilter !== 'all' && run.diagnosis.severity !== severityFilter) return false;
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return `${run.label} ${run.diagnosis.component} ${run.diagnosis.cause}`
      .toLowerCase()
      .includes(q);
  });

  const www = currentRun ? buildWhatWhereWhy(currentRun) : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Control bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onRunInvestigation();
        }}
        className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="scenario-select" className="text-xs font-medium text-[var(--mute)]">
              Scenario
            </label>
            <select
              id="scenario-select"
              value={scenario}
              onChange={(e) => onChangeScenario(e.target.value as ScenarioId)}
              className="h-10 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
            >
              {SCENARIO_IDS.map((id) => (
                <option key={id} value={id}>
                  {SCENARIO_META[id].label}
                </option>
              ))}
              {scenario === 'custom_upload' && (
                <option value="custom_upload">External / uploaded signal</option>
              )}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="count-input" className="text-xs font-medium text-[var(--mute)]">
              Data points
            </label>
            <input
              id="count-input"
              type="number"
              min={20}
              max={500}
              value={count}
              onChange={(e) => onChangeCount(Number(e.target.value))}
              className="font-mono-data h-10 w-24 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="seed-input" className="text-xs font-medium text-[var(--mute)]">
              Seed
            </label>
            <input
              id="seed-input"
              type="number"
              min={0}
              max={99999}
              value={seed}
              onChange={(e) => onChangeSeed(Number(e.target.value))}
              className="font-mono-data h-10 w-24 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
            />
          </div>

          <button
            type="submit"
            className="h-10 rounded-lg bg-[var(--sig)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--sig-hover)] whitespace-nowrap shrink-0 cursor-pointer dark:text-[#0f1b22]"
          >
            Run investigation
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleLiveStream}
            className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              isLiveStreaming
                ? 'border-[var(--sig)] bg-[var(--sig-bg)] text-[var(--fg)]'
                : 'border-[var(--line)] bg-[var(--bg)] text-[var(--fg)] hover:bg-[var(--panel-alt)]'
            }`}
          >
            {isLiveStreaming ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isLiveStreaming ? 'Pause stream' : 'Live stream'}
          </button>

          {isLiveStreaming && scenario !== 'normal' && (
            <button
              type="button"
              onClick={onToggleInjectFault}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                liveInjectFault
                  ? 'border-[var(--sig)] bg-[var(--sig)] text-white dark:text-[#0f1b22]'
                  : 'border-[var(--line)] bg-[var(--bg)] text-[var(--fg)] hover:bg-[var(--panel-alt)]'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              {liveInjectFault ? 'Fault active' : 'Inject fault'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowWebhookPanel((v) => !v)}
            aria-expanded={showWebhookPanel}
            className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              showWebhookPanel
                ? 'border-[var(--teal)] bg-[var(--panel-alt)] text-[var(--fg)]'
                : 'border-[var(--line)] bg-[var(--bg)] text-[var(--fg)] hover:bg-[var(--panel-alt)]'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            Webhook API
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload CSV or JSON telemetry"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--fg)] transition-colors hover:bg-[var(--panel-alt)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload CSV/JSON
          </button>

          <button
            type="button"
            onClick={() => downloadText('rootcause_sample_telemetry.csv', buildSampleCsv(), 'text/csv')}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--mute)] transition-colors hover:bg-[var(--panel-alt)] hover:text-[var(--fg)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Sample CSV
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--bg)] text-[var(--fg)] transition-colors hover:bg-[var(--panel-alt)] cursor-pointer"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </form>

      {/* Collapsible external live webhook tester */}
      {showWebhookPanel && (
        <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--fg)]">
                External live data platform ingestion (POST /api/ingest)
              </h2>
              <p className="text-xs text-[var(--mute)]">
                Push 20–500 telemetry points from Prometheus exporters, Airflow jobs, or scripts to run read-only root cause diagnosis.
              </p>
            </div>
            <button
              type="button"
              disabled={webhookBusy}
              onClick={() => void onSendWebhookTest()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--teal)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer dark:text-[#0f1b22]"
            >
              <Send className="h-3.5 w-3.5" />
              {webhookBusy ? 'Sending signal...' : 'Send webhook test'}
            </button>
          </div>
          <pre className="font-mono-data mt-3 overflow-x-auto rounded-lg bg-[var(--bg)] p-3 text-xs text-[var(--fg)]">
            {`curl -X POST /api/ingest -H "Content-Type: application/json" \\
  -d '{"label":"prod-alert","component":"postgres-db","rows":[ /* 20-500 metric points */ ]}'`}
          </pre>
        </section>
      )}

      {/* Validation & status notices */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--sev-high)] bg-[var(--panel)] px-4 py-3 text-sm text-[var(--fg)]"
        >
          {errorMsg}
        </div>
      )}
      {infoMsg && <p className="text-xs text-[var(--mute)]">{infoMsg}</p>}

      {/* Session history switcher with search & severity filter */}
      {history.length > 0 && (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2" aria-label="Investigations this session">
            <span className="text-xs text-[var(--mute)] mr-1">History:</span>
            {filteredHistory.length === 0 ? (
              <span className="text-xs text-[var(--mute)]">No runs match filter.</span>
            ) : (
              filteredHistory.map((run, idx) => {
                const active = currentRun?.key === run.key;
                return (
                  <div
                    key={run.key}
                    className={`inline-flex items-center rounded-md border text-xs transition-colors ${
                      active
                        ? 'border-[var(--sig)] bg-[var(--sig-bg)] text-[var(--fg)]'
                        : 'border-[var(--line)] bg-[var(--panel)] text-[var(--mute)]'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        onSelectRun(run);
                        setTab('steps');
                      }}
                      className="px-2.5 py-1 font-medium whitespace-nowrap cursor-pointer hover:text-[var(--fg)]"
                    >
                      <span className="font-mono-data mr-1">#{idx + 1}</span>
                      {run.label}
                    </button>
                    {history.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${run.label} from history`}
                        onClick={() => onDeleteRun(run.key)}
                        className="border-l border-[var(--line)] px-1.5 py-1 text-[var(--mute)] hover:text-[var(--fg)] cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {history.length > 1 && (
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--mute)]" />
                <input
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Filter runs..."
                  aria-label="Filter investigation history"
                  className="h-8 w-36 rounded-lg border border-[var(--line)] bg-[var(--panel)] pl-8 pr-2.5 text-xs text-[var(--fg)]"
                />
              </div>
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as 'all' | Severity)}
                aria-label="Filter history by severity"
                className="h-8 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2 text-xs text-[var(--fg)]"
              >
                <option value="all">All severities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
                <option value="none">Healthy</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {!currentRun && (
        <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--panel)] p-10 text-center">
          <p className="text-sm text-[var(--mute)]">
            Choose a scenario or upload a telemetry CSV/JSON file, then select{' '}
            <strong className="text-[var(--fg)]">Run investigation</strong>.
          </p>
        </div>
      )}

      {/* Main investigation output */}
      {currentRun && www && (
        <>
          {/* Verdict Banner */}
          <section
            aria-label="Root cause verdict"
            className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5 sm:p-6"
          >
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-[var(--mute)]">
                  <span className="font-mono-data text-[var(--fg)]">{currentRun.diagnosis.component}</span>
                  <span aria-hidden="true">·</span>
                  <span>{SOURCE_LABELS[currentRun.source ?? 'simulator']}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {currentRun.llmLoading
                      ? 'Synthesizing evidence with Gemini'
                      : currentRun.llm?.mode === 'gemini_live'
                        ? `${currentRun.llm.model} (${currentRun.llm.latencyMs}ms)`
                        : currentRun.llm?.tier ?? 'Deterministic engine'}
                  </span>
                  {currentRun.llm?.cacheHit && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-data font-medium text-[var(--ok)]">
                        Cache hit (0 tokens)
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-data">
                    {currentRun.auditLog.filter((a) => a.status === 'ALLOWED').length} read-only calls
                  </span>
                </div>

                <h1
                  className="mb-2 text-2xl font-semibold tracking-tight text-[var(--fg)]"
                  style={{ textWrap: 'balance' }}
                >
                  {currentRun.llm?.mode === 'gemini_live'
                    ? currentRun.llm.headline
                    : currentRun.diagnosis.cause}
                </h1>

                <p className="max-w-[74ch] text-sm leading-relaxed text-[var(--mute)]">
                  {currentRun.llm?.explanation ?? currentRun.diagnosis.summary}
                </p>

                {currentRun.llm?.failoverNote && (
                  <p className="mt-1.5 text-xs text-[var(--mute)]">
                    {currentRun.llm.failoverNote}
                  </p>
                )}

                {currentRun.llm?.mode === 'deterministic_fallback' && currentRun.llm.fallbackReason && (
                  <p className="mt-1.5 text-xs text-[var(--mute)]">
                    LLM synthesis unavailable ({currentRun.llm.fallbackReason}). Displaying verified rule-based diagnosis.
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onReRunSynthesis(false)}
                    disabled={currentRun.llmLoading}
                    className="inline-flex items-center gap-1 font-medium text-[var(--teal)] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Check cache / re-run AI
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadText(
                        `rootcause_${currentRun.scenario}_${currentRun.seed}.md`,
                        formatRunAsMarkdown(currentRun),
                        'text/markdown',
                      )
                    }
                    className="font-medium text-[var(--teal)] hover:underline cursor-pointer"
                  >
                    Export Markdown report
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadText(
                        `rootcause_${currentRun.scenario}_${currentRun.seed}.json`,
                        JSON.stringify(
                          {
                            diagnosis: currentRun.diagnosis,
                            whatWhereWhy: www,
                            evidence: currentRun.evidence,
                            llm: currentRun.llm,
                            auditCount: currentRun.auditLog.length,
                          },
                          null,
                          2,
                        ),
                        'application/json',
                      )
                    }
                    className="font-medium text-[var(--teal)] hover:underline cursor-pointer"
                  >
                    Export JSON evidence
                  </button>
                  <button
                    type="button"
                    onClick={onJumpToTopology}
                    className="font-medium text-[var(--fg)] hover:underline cursor-pointer"
                  >
                    View causal topology
                  </button>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-6 border-t border-[var(--line)] pt-4 lg:border-t-0 lg:pt-0">
                <div>
                  <span
                    className={`inline-block rounded-md px-3 py-1.5 font-mono-data text-xs font-semibold uppercase tracking-wider ${SEV_BG[currentRun.diagnosis.severity]}`}
                  >
                    {currentRun.diagnosis.severity === 'none' ? 'healthy' : currentRun.diagnosis.severity}
                  </span>
                </div>
                <div className="text-right">
                  <div className="font-mono-data text-3xl font-semibold leading-none text-[var(--fg)]">
                    {Math.round(currentRun.diagnosis.confidence * 100)}%
                  </div>
                  <div className="mt-1 text-xs text-[var(--mute)]">confidence</div>
                </div>
              </div>
            </div>

            {/* Structured What / Where / Why breakdown */}
            <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[var(--line)] pt-4 md:grid-cols-3">
              <div>
                <div className="text-xs font-semibold text-[var(--fg)]">What went wrong</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--mute)]">{www.what}</p>
              </div>
              <div>
                <div className="text-xs font-semibold text-[var(--fg)]">Where it happened</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--mute)]">{www.where}</p>
              </div>
              <div>
                <div className="text-xs font-semibold text-[var(--fg)]">Why it happened</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--mute)]">{www.why}</p>
              </div>
            </div>

            {/* Compact quantitative summary strip */}
            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-[var(--line)] pt-4 sm:grid-cols-4">
              <div>
                <div className="text-xs text-[var(--mute)]">Anomaly events</div>
                <div className="font-mono-data mt-0.5 text-base font-semibold text-[var(--fg)]">
                  {currentRun.detection.events.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--mute)]">Citation gate</div>
                <div className="font-mono-data mt-0.5 text-base font-semibold text-[var(--ok)]">
                  {currentRun.llm?.citedEvidenceIds.length ?? currentRun.diagnosis.cited.length} / {currentRun.evidence.length}
                  {currentRun.llm?.citationIntegrity === 'verified' ? ' ok' : ''}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--mute)]">Tokens used</div>
                <div className="font-mono-data mt-0.5 text-base font-semibold text-[var(--fg)]">
                  {currentRun.llm ? currentRun.llm.tokensUsed : currentRun.packet.compressedTokensEstimate}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--mute)]">Saved vs raw logs</div>
                <div className="font-mono-data mt-0.5 text-base font-semibold text-[var(--ok)]">
                  {currentRun.packet.rawTokensEstimate > 0
                    ? `${Math.max(
                        0,
                        Math.round(
                          (1 -
                            (currentRun.llm ? currentRun.llm.tokensUsed : currentRun.packet.compressedTokensEstimate) /
                              currentRun.packet.rawTokensEstimate) *
                            100,
                        ),
                      )}%`
                    : '0%'}
                </div>
              </div>
            </div>
          </section>

          {/* 5-stage Agent Pipeline Trace */}
          <section
            aria-label="Agentic workflow trace"
            className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-5 py-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:gap-4">
              {[
                {
                  step: '01. Observe & detect',
                  meta: `${currentRun.detection.events.length} anomaly event${currentRun.detection.events.length === 1 ? '' : 's'}`,
                  tone: 'text-[var(--ok)]',
                },
                {
                  step: '02. Signal analyst',
                  meta: `${currentRun.signal.primary.length} primary · ${currentRun.signal.secondary.length} secondary`,
                  tone: 'text-[var(--ok)]',
                },
                {
                  step: '03. Evidence investigator',
                  meta: `${currentRun.evidence.length} read-only record${currentRun.evidence.length === 1 ? '' : 's'}`,
                  tone: 'text-[var(--ok)]',
                },
                {
                  step: '04. Causal diagnostician',
                  meta: `${currentRun.diagnosis.component} (${Math.round(currentRun.diagnosis.confidence * 100)}%)`,
                  tone: 'text-[var(--ok)]',
                },
                {
                  step: '05. AI synthesis & gate',
                  meta: currentRun.llmLoading
                    ? 'Running...'
                    : currentRun.llm?.mode === 'gemini_live'
                      ? `${currentRun.llm.model} · verified`
                      : currentRun.llm?.mode === 'tier_0_math'
                        ? 'Tier 0 bypassed'
                        : 'Fallback rules',
                  tone:
                    currentRun.llm?.mode === 'gemini_live' || currentRun.llm?.mode === 'tier_0_math'
                      ? 'text-[var(--ok)]'
                      : 'text-[var(--mute)]',
                },
              ].map((stage, i) => (
                <div
                  key={stage.step}
                  className={i > 0 ? 'lg:border-l lg:border-[var(--line)] lg:pl-4' : ''}
                >
                  <div className="text-xs font-semibold text-[var(--fg)]">{stage.step}</div>
                  <div className={`font-mono-data mt-0.5 text-[11px] ${stage.tone}`}>
                    {stage.meta}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 5 Metric charts + Multivariate drift score chart */}
          <section aria-label="Telemetry metrics">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {METRICS.map((metric) => {
                const evs = currentRun.detection.events.filter((e) => e.metric === metric);
                const topSev = evs[0]?.severity ?? 'normal';
                const label = evs.length > 0 ? `${topSev} (z=${evs[0].peak_z})` : 'normal';
                return (
                  <MetricChart
                    key={metric}
                    title={METRIC_LABELS[metric]}
                    unit={METRIC_UNITS[metric]}
                    values={currentRun.rows.map((r) => r[metric])}
                    timestamps={currentRun.rows.map((r) => r.t)}
                    events={evs}
                    baseline={evs[0]?.baseline}
                    statusLabel={label}
                    statusTone={topSev}
                  />
                );
              })}

              <MetricChart
                title="Multivariate drift score"
                unit="σ"
                values={currentRun.detection.multivariate.map((p) => p.score)}
                timestamps={currentRun.detection.multivariate.map((p) => p.t)}
                threshold={currentRun.detection.driftThreshold}
                accent="signal"
                statusLabel={
                  currentRun.detection.multivariate.some((p) => p.isAnomaly)
                    ? 'drift detected'
                    : 'normal'
                }
                statusTone={
                  currentRun.detection.multivariate.some((p) => p.isAnomaly)
                    ? 'high'
                    : 'normal'
                }
              />
            </div>
          </section>

          {/* Detail Tabs */}
          <section
            aria-label="Investigation details"
            className="rounded-xl border border-[var(--line)] bg-[var(--panel)]"
          >
            <div
              role="tablist"
              aria-label="Diagnosis tabs"
              className="flex gap-1 overflow-x-auto border-b border-[var(--line)] px-4"
            >
              {[
                { id: 'steps' as const, label: 'Timeline & steps' },
                { id: 'evidence' as const, label: `Evidence (${currentRun.evidence.length})` },
                { id: 'alts' as const, label: 'Alternatives & symptoms' },
              ].map((t) => {
                const selected = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setTab(t.id)}
                    className={`border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--sig)] text-[var(--fg)]'
                        : 'border-transparent text-[var(--mute)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div role="tabpanel" className="p-5 sm:p-6">
              {tab === 'steps' && (
                <div className="grid gap-8 md:grid-cols-2">
                  <div>
                    <h2 className="mb-3 text-sm font-semibold text-[var(--fg)]">
                      Chronological onset timeline
                    </h2>
                    {currentRun.signal.timeline.length === 0 ? (
                      <p className="text-sm text-[var(--mute)]">
                        No anomalies occurred in this window, so no incident timeline was generated.
                      </p>
                    ) : (
                      <ol className="divide-y divide-[var(--line)]">
                        {currentRun.signal.timeline.map((item) => (
                          <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                            <div className="font-mono-data text-xs text-[var(--mute)]">
                              {hhmm(item.time)} UTC · {item.id} · {item.severity}
                            </div>
                            <p className="mt-1 text-sm text-[var(--fg)]">{item.text}</p>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>

                  <div>
                    <h2 className="mb-3 text-sm font-semibold text-[var(--fg)]">
                      Recommended read-only checks (suggestions only)
                    </h2>
                    <ol className="space-y-3 text-sm text-[var(--fg)]">
                      {(currentRun.llm?.recommendedChecks.length
                        ? currentRun.llm.recommendedChecks
                        : currentRun.diagnosis.steps
                      ).map((step, i) => (
                        <li key={i} className="flex gap-3">
                          <span className="font-mono-data shrink-0 pt-0.5 text-xs font-semibold text-[var(--sig)]">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              )}

              {tab === 'evidence' && (
                <div>
                  {currentRun.evidence.length === 0 ? (
                    <p className="text-sm text-[var(--mute)]">
                      No anomaly evidence required. Every metric stayed inside expected bounds.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--line)]">
                      {currentRun.evidence.map((ev) => {
                        const citedList =
                          currentRun.llm?.citedEvidenceIds ?? currentRun.diagnosis.cited;
                        const isCited = citedList.includes(ev.id);
                        return (
                          <article key={ev.id} className="py-4 first:pt-0 last:pb-0">
                            <div className="mb-1 flex flex-wrap items-baseline gap-2">
                              <span className="font-mono-data text-sm font-semibold text-[var(--fg)]">
                                {ev.id}
                              </span>
                              <span className="text-sm font-medium text-[var(--fg)]">
                                {METRIC_LABELS[ev.metric]}
                              </span>
                              <span className="text-xs text-[var(--mute)]">· event {ev.event}</span>
                              {isCited && (
                                <span className="font-mono-data text-xs font-medium text-[var(--ok)]">
                                  · cited in diagnosis
                                </span>
                              )}
                            </div>
                            <p className="mb-2 text-sm text-[var(--mute)]">{ev.why}</p>
                            <pre className="font-mono-data overflow-x-auto rounded-lg bg-[var(--panel-alt)] p-3 text-xs leading-relaxed text-[var(--fg)]">
                              {ev.excerpt}
                            </pre>
                            <div className="font-mono-data mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--mute)]">
                              <span>baseline: {ev.numbers.baseline}</span>
                              <span>before mean: {ev.numbers.before_mean ?? 'n/a'}</span>
                              <span>during mean: {ev.numbers.during_mean}</span>
                              <span>peak: {ev.numbers.peak}</span>
                              <span>ratio: {ev.numbers.ratio_vs_before ? `${ev.numbers.ratio_vs_before}x` : 'n/a'}</span>
                              <span>points: {ev.numbers.points}</span>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'alts' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="mb-3 text-sm font-semibold text-[var(--fg)]">
                      Competing hypotheses evaluated
                    </h2>
                    {currentRun.diagnosis.alternatives.length === 0 ? (
                      <p className="text-sm text-[var(--mute)]">
                        No competing upstream hypotheses were triggered in this window.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--line)]">
                        {currentRun.diagnosis.alternatives.map((alt, i) => (
                          <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                            <span className="text-sm text-[var(--fg)]">{alt.hypothesis}</span>
                            <span className="font-mono-data text-xs text-[var(--mute)]">
                              {Math.round(alt.confidence * 100)}% likelihood · evidence {alt.evidenceIds.join(', ')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {currentRun.llm && currentRun.llm.alternativeAngles.length > 0 && (
                    <div className="border-t border-[var(--line)] pt-5">
                      <h2 className="mb-2 text-sm font-semibold text-[var(--fg)]">
                        Follow-up checks to rule out alternatives
                      </h2>
                      <ul className="space-y-1.5 text-sm text-[var(--mute)]">
                        {currentRun.llm.alternativeAngles.map((angle, i) => (
                          <li key={i}>• {angle}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="border-t border-[var(--line)] pt-5">
                    <h2 className="mb-2 text-sm font-semibold text-[var(--fg)]">
                      Metrics classified as downstream symptoms
                    </h2>
                    {currentRun.diagnosis.symptoms.length === 0 ? (
                      <p className="text-sm text-[var(--mute)]">No secondary symptoms recorded.</p>
                    ) : (
                      <p className="text-sm text-[var(--mute)]">
                        {currentRun.diagnosis.symptoms.map((s) => METRIC_LABELS[s]).join(', ')} — treated as downstream effects of{' '}
                        <span className="font-mono-data text-[var(--fg)]">{currentRun.diagnosis.component}</span> rather than root cause.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
