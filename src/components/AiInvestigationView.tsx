import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  buildCorrectiveAndPreventive,
  buildFiveWhys,
  buildSixMAnalysis,
  buildWhatWhereWhy,
} from '../engine/agents';
import { METRIC_LABELS, type InvestigationRun } from '../engine/types';

interface AiInvestigationViewProps {
  run: InvestigationRun | null;
  onReRunSynthesis: (forceRefresh: boolean) => void;
  onExportMarkdown: () => void;
  onExportJson: () => void;
}

export const AiInvestigationView: React.FC<AiInvestigationViewProps> = ({
  run,
  onReRunSynthesis,
  onExportMarkdown,
  onExportJson,
}) => {
  const analysis = useMemo(() => {
    if (!run) return null;
    return {
      www: buildWhatWhereWhy(run),
      fiveWhys: buildFiveWhys(run),
      sixM: buildSixMAnalysis(run),
      actions: buildCorrectiveAndPreventive(run),
    };
  }, [run]);

  if (!run || !analysis) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center">
        <p className="font-display text-lg font-semibold text-[var(--fg)]">
          No investigation run loaded
        </p>
        <p className="mt-1 text-xs text-[var(--mute)]">
          Select Run Investigation in the top bar or upload a dataset to generate a full 7-step diagnosis.
        </p>
      </div>
    );
  }

  const severity = run.diagnosis.severity;
  const confidencePct = Math.round(run.diagnosis.confidence * 100);
  const verdict =
    severity === 'critical' || severity === 'high'
      ? {
          title: 'Critical – Immediate Investigation Required',
          border: 'border-rose-500/55 alert-glow-critical',
          bg: 'from-rose-950/55 via-[#0a1533]/92 to-[#060f28]/92',
          icon: <ShieldAlert className="h-6 w-6 text-rose-400" />,
          tone: 'text-rose-300',
        }
      : severity === 'medium' || severity === 'low'
        ? {
            title: 'Warning – Anomaly Detected',
            border: 'border-amber-400/55',
            bg: 'from-amber-950/38 via-[#0a1533]/92 to-[#060f28]/92',
            icon: <AlertTriangle className="h-6 w-6 text-amber-300" />,
            tone: 'text-amber-300',
          }
        : {
            title: 'All Clear – System Healthy',
            border: 'border-emerald-400/45',
            bg: 'from-emerald-950/32 via-[#0a1533]/92 to-[#060f28]/92',
            icon: <CheckCircle2 className="h-6 w-6 text-emerald-400" />,
            tone: 'text-emerald-300',
          };

  const citedCount = run.llm?.citedEvidenceIds.length ?? run.diagnosis.cited.length;
  const totalEv = run.evidence.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--purple)]">
            Read-Only Multi-Agent Diagnosis
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--fg)]">
            AI Root Cause Investigation
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={run.llmLoading}
            onClick={() => onReRunSynthesis(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-3.5 py-2 text-xs font-semibold text-[var(--fg)] hover:border-[var(--electric)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${run.llmLoading ? 'animate-spin' : ''}`} />
            Check Cache / Re-run AI
          </button>
          <button
            type="button"
            onClick={onExportMarkdown}
            className="nexora-gradient-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Report
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line-purple)] bg-purple-500/12 px-3.5 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-500/22 cursor-pointer whitespace-nowrap"
          >
            JSON Evidence
          </button>
        </div>
      </div>

      {/* Verdict Banner */}
      <section className={`rounded-2xl border bg-gradient-to-r p-5 sm:p-6 ${verdict.border} ${verdict.bg}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-xl bg-white/5 p-2.5">{verdict.icon}</div>
            <div>
              <p className={`text-xs font-semibold ${verdict.tone}`}>{verdict.title}</p>
              <h2 className="font-display mt-0.5 text-xl font-bold text-[var(--fg)] sm:text-2xl">
                {run.llm?.headline ?? run.diagnosis.cause}
              </h2>
              <p className="mt-1.5 max-w-3xl text-sm text-[var(--fg-soft)]">
                {run.llm?.explanation ?? run.diagnosis.summary}
              </p>
              <p className="mt-2 text-xs text-[var(--mute)]">
                {run.llmLoading
                  ? 'Running live Gemini synthesis...'
                  : run.llm
                    ? `${run.llm.tier} · ${run.llm.model}${run.llm.cacheHit ? ' (cache hit)' : ` (${run.llm.latencyMs}ms)`} · ${run.llm.tokensUsed} tokens`
                    : 'Deterministic diagnosis active'}
              </p>
              {run.llm?.failoverNote && (
                <p className="mt-1 text-xs text-[var(--neon-yellow)]">{run.llm.failoverNote}</p>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div className="font-mono-data text-4xl font-bold text-[var(--neon-yellow)]">
              {confidencePct}%
            </div>
            <div className="text-xs text-[var(--mute)]">confidence</div>
            <div className="mt-1 text-xs font-medium text-emerald-300 inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5" />
              Citation gate {citedCount}/{totalEv}
            </div>
          </div>
        </div>
      </section>

      {/* Step 1: Problem Identified */}
      <section className="glass-card rounded-2xl p-5">
        <h2 className="font-display text-base font-bold text-[var(--fg)]">
          01. Problem Identified
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-4">
            <p className="text-xs font-semibold text-cyan-300">What went wrong</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-soft)]">
              {analysis.www.what}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-4">
            <p className="text-xs font-semibold text-sky-300">Where it happened</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-soft)]">
              {analysis.www.where}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--line-purple)] bg-[#0d1233]/78 p-4">
            <p className="text-xs font-semibold text-purple-300">Why it happened</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-soft)]">
              {analysis.www.why}
            </p>
          </div>
        </div>
      </section>

      {/* Step 2: Anomaly Evidence */}
      <section className="glass-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[var(--fg)]">
            02. Anomaly Evidence
          </h2>
          <span className="font-mono-data text-xs text-[var(--electric)]">
            {run.evidence.length} verified record(s) · read-only snapshots
          </span>
        </div>
        {run.evidence.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--mute)]">
            All five telemetry signals stayed within baseline bounds — zero abnormal evidence records created.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {run.evidence.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl border border-[var(--line)] bg-[#06112b]/80 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-data text-xs font-bold text-cyan-300">
                    {ev.id} · {METRIC_LABELS[ev.metric]}
                  </span>
                  <span className="font-mono-data text-[11px] text-purple-300">
                    {ev.component}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--fg-soft)]">{ev.why}</p>
                <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 font-mono-data text-[11px] text-[var(--mute)]">
                  <span>Baseline: {ev.numbers.baseline}</span>
                  <span>During mean: {ev.numbers.during_mean}</span>
                  <span className="text-rose-300">Peak: {ev.numbers.peak}</span>
                  <span>Points: {ev.numbers.points}</span>
                </div>
                <pre className="mt-2.5 overflow-x-auto rounded-lg bg-[#03091a] border border-white/[0.05] p-2.5 font-mono-data text-[11px] text-cyan-200/90">
                  {ev.excerpt}
                </pre>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Step 3: Five Whys Analysis */}
      <section className="glass-card rounded-2xl p-5">
        <h2 className="font-display text-base font-bold text-[var(--fg)]">
          03. Five Whys Causal Analysis
        </h2>
        <ol className="relative mt-4 space-y-3">
          {analysis.fiveWhys.map((statement, idx) => (
            <li
              key={idx}
              className="flex items-start gap-3.5 rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-3.5"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-400/35 bg-gradient-to-br from-cyan-500/25 via-blue-500/25 to-purple-500/30 font-mono-data text-xs font-bold text-cyan-200">
                W{idx + 1}
              </span>
              <p className="pt-1 text-xs leading-relaxed text-[var(--fg-soft)] sm:text-[13px]">
                {statement}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Step 4: Root Cause Identification */}
      <section className="glass-card rounded-2xl p-5">
        <h2 className="font-display text-base font-bold text-[var(--fg)]">
          04. Root Cause Identification
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-cyan-400/45 bg-gradient-to-br from-cyan-500/12 via-blue-600/10 to-purple-600/12 p-4 shadow-[0_0_24px_rgba(34,211,238,0.1)]">
            <p className="text-xs font-semibold text-cyan-300">Primary Root Cause</p>
            <p className="mt-1 font-display text-base font-bold text-[var(--fg)]">
              {run.diagnosis.cause}
            </p>
            <p className="mt-2 font-mono-data text-xs text-sky-300">
              Component: {run.diagnosis.component} · Metric: {run.diagnosis.metric ?? 'nominal'} · Confidence: {confidencePct}%
            </p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-4">
            <p className="text-xs font-semibold text-purple-300">Alternative Angles Evaluated</p>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--fg-soft)]">
              {run.diagnosis.alternatives.length > 0 ? (
                run.diagnosis.alternatives.map((alt, idx) => (
                  <li key={idx}>
                    {alt.hypothesis}{' '}
                    <span className="font-mono-data text-[var(--mute)]">
                      ({Math.round(alt.confidence * 100)}%)
                    </span>
                  </li>
                ))
              ) : (
                <li>No competing anomaly hypotheses detected in this window.</li>
              )}
              {(run.llm?.alternativeAngles ?? []).map((angle, idx) => (
                <li key={`llm-${idx}`} className="text-[var(--mute)]">
                  AI note: {angle}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Step 5: 6M Framework Classification */}
      <section className="glass-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[var(--fg)]">
            05. Root Cause Classification (6M Framework)
          </h2>
          <span className="text-xs font-semibold text-[var(--neon-yellow)]">
            Primary classification: {analysis.sixM.primaryCategory}
          </span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {analysis.sixM.entries.map((entry) => {
            const isPrimary = entry.likelihood === 'Primary';
            const isContrib = entry.likelihood === 'Contributing';
            return (
              <div
                key={entry.category}
                className={`rounded-xl border p-4 transition-colors ${
                  isPrimary
                    ? 'border-cyan-400/65 bg-gradient-to-br from-cyan-500/14 to-purple-500/12 shadow-[0_0_24px_rgba(34,211,238,0.14)]'
                    : isContrib
                      ? 'border-purple-400/45 bg-purple-500/[0.08]'
                      : 'border-[var(--line)] bg-[#06112b]/72'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-[var(--fg)]">
                    {entry.category}
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      isPrimary
                        ? 'text-cyan-300'
                        : isContrib
                          ? 'text-purple-300'
                          : 'text-[var(--mute)]'
                    }`}
                  >
                    {entry.likelihood}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-[var(--fg-soft)]">{entry.factor}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--mute)]">
                  {entry.assessment}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Steps 6 & 7: Corrective Actions & Preventive Measures */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="glass-card rounded-2xl p-5">
          <h2 className="font-display text-base font-bold text-[var(--fg)]">
            06. Recommended Corrective Actions
          </h2>
          <p className="mt-1 text-xs text-[var(--mute)]">
            Read-only verification steps &amp; human-approved proposals (no automated mutations executed)
          </p>
          <ol className="mt-4 space-y-2.5">
            {analysis.actions.corrective.map((item, i) => (
              <li
                key={i}
                className="flex items-start gap-3 rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-3 text-xs text-[var(--fg-soft)]"
              >
                <span className="font-mono-data font-bold text-[var(--electric)]">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="glass-card rounded-2xl p-5">
          <h2 className="font-display text-base font-bold text-[var(--fg)]">
            07. Preventive Measures
          </h2>
          <p className="mt-1 text-xs text-[var(--mute)]">
            Long-term reliability controls to prevent recurrence
          </p>
          <ol className="mt-4 space-y-2.5">
            {analysis.actions.preventive.map((item, i) => (
              <li
                key={i}
                className="flex items-start gap-3 rounded-xl border border-[var(--line-purple)] bg-purple-500/[0.06] p-3 text-xs text-[var(--fg-soft)]"
              >
                <span className="font-mono-data font-bold text-purple-300">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
};
