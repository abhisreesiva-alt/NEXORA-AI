import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  HardDrive,
  Network,
  ShieldAlert,
  Thermometer,
  Timer,
} from 'lucide-react';
import { buildCorrectiveAndPreventive } from '../engine/agents';
import {
  GLOBE_THEMES,
  GLOBE_THEME_LIST,
  type GlobeThemeId,
  type GlobeThemeMode,
} from '../engine/globeTheme';
import type { DeviceTelemetryNode, InvestigationRun } from '../engine/types';
import { TelemetryGlobe3D } from './TelemetryGlobe3D';

interface DashboardViewProps {
  run: InvestigationRun | null;
  devices: DeviceTelemetryNode[];
  onOpenInvestigation: () => void;
  onOpenMonitoring: () => void;
  onOpenUpload: () => void;
  autoRotateGlobe: boolean;
  onCoreInteract?: (active: boolean) => void;
  globeThemeMode: GlobeThemeMode;
  activeGlobeTheme: GlobeThemeId;
  onChangeGlobeTheme: (mode: GlobeThemeMode) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  run,
  devices,
  onOpenInvestigation,
  onOpenMonitoring,
  onOpenUpload,
  autoRotateGlobe,
  onCoreInteract,
  globeThemeMode,
  activeGlobeTheme,
  onChangeGlobeTheme,
}) => {
  const defaultSelectedId = useMemo(() => {
    const crit = devices.find((d) => d.status === 'critical');
    if (crit) return crit.id;
    const warn = devices.find((d) => d.status === 'warning');
    return warn?.id ?? devices[0]?.id ?? null;
  }, [devices]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const lastRunKeyRef = React.useRef<string | null>(null);

  const effectiveSelectedId = useMemo(() => {
    if (run && run.key !== lastRunKeyRef.current) {
      lastRunKeyRef.current = run.key;
      return defaultSelectedId;
    }
    return selectedId ?? defaultSelectedId;
  }, [run, selectedId, defaultSelectedId]);

  const selectedDevice = useMemo(
    () =>
      devices.find((d) => d.id === effectiveSelectedId) ??
      devices.find((d) => d.id === defaultSelectedId) ??
      devices[0] ??
      null,
    [devices, effectiveSelectedId, defaultSelectedId],
  );

  const normalCount = devices.filter((d) => d.status === 'normal').length;
  const warningCount = devices.filter((d) => d.status === 'warning').length;
  const criticalCount = devices.filter((d) => d.status === 'critical').length;
  const abnormalCount = warningCount + criticalCount;
  const avgHealth = Math.round(
    devices.reduce((acc, d) => acc + d.healthScore, 0) / Math.max(1, devices.length),
  );
  const peakAnomalyScore = devices.reduce((max, d) => Math.max(max, d.anomalyScore), 0);
  const activeAlerts = run?.detection.events.length ?? 0;

  const severity = run?.diagnosis.severity ?? 'none';
  const confidencePct = Math.round((run?.diagnosis.confidence ?? 0.92) * 100);
  const hybridAiScore =
    severity === 'none'
      ? Math.max(8, peakAnomalyScore)
      : Math.min(99, Math.round(peakAnomalyScore * 0.55 + confidencePct * 0.45));

  const classificationLabel =
    severity === 'critical'
      ? 'Critical Anomaly'
      : severity === 'high'
        ? 'High Severity Fault'
        : severity === 'medium' || severity === 'low'
          ? 'Warning Drift'
          : 'Normal Baseline';

  const resultState =
    severity === 'critical' || severity === 'high'
      ? {
          title: 'Critical – Immediate Investigation Required',
          border: 'border-rose-500/50 alert-glow-critical',
          bg: 'from-rose-950/55 via-[#0a1533]/92 to-[#060f28]/92',
          icon: <ShieldAlert className="h-5 w-5 text-rose-400" />,
          labelColor: 'text-rose-300',
        }
      : severity === 'medium' || severity === 'low'
        ? {
            title: 'Warning – Anomaly Detected',
            border: 'border-amber-400/50',
            bg: 'from-amber-950/38 via-[#0a1533]/92 to-[#060f28]/92',
            icon: <AlertTriangle className="h-5 w-5 text-amber-300" />,
            labelColor: 'text-amber-300',
          }
        : {
            title: 'All Clear – System Healthy',
            border: 'border-emerald-400/42',
            bg: 'from-emerald-950/32 via-[#0a1533]/92 to-[#060f28]/92',
            icon: <CheckCircle2 className="h-5 w-5 text-emerald-400" />,
            labelColor: 'text-emerald-300',
          };

  const headline = run?.llm?.headline ?? run?.diagnosis.cause ?? 'All monitored telemetry nominal';
  const diagnosisSummary =
    run?.llm?.explanation ??
    run?.diagnosis.summary ??
    'Continuous statistical and AI monitoring active across all 14 global telemetry nodes.';
  const { corrective } = run
    ? buildCorrectiveAndPreventive(run)
    : { corrective: ['Continue passive read-only observation.'] };

  const normalRatioPct = Math.round((normalCount / Math.max(1, devices.length)) * 100);

  return (
    <div className="space-y-6">
      {/* Section title row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-cyan-300">
            Nexora-AI Telemetry Anomaly Monitor
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--fg)] sm:text-3xl">
            Global Control Center
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenMonitoring}
            className="rounded-lg border border-[var(--line)] bg-[#0b193b]/80 px-3.5 py-2 text-xs font-semibold text-[var(--fg)] transition-colors hover:border-cyan-400 hover:text-cyan-200 cursor-pointer whitespace-nowrap"
          >
            Live Monitoring
          </button>
          <button
            type="button"
            onClick={onOpenUpload}
            className="rounded-lg border border-[var(--line-purple)] bg-purple-500/15 px-3.5 py-2 text-xs font-semibold text-purple-200 transition-colors hover:bg-purple-500/25 cursor-pointer whitespace-nowrap"
          >
            Upload Dataset
          </button>
        </div>
      </div>

      {/* 3-Column Hero: Left Metrics | Center 3D Neural Network Core | Right AI Analysis */}
      <div className="grid items-stretch gap-5 xl:grid-cols-[270px_minmax(0,1fr)_290px]">
        {/* Left-side 5 Metric Cards */}
        <section aria-label="System telemetry metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-1">
          <div className="glass-card glass-card-hover rounded-xl p-4">
            <p className="text-xs text-[var(--mute)]">System Health Score</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono-data text-2xl font-bold text-emerald-300">
                {avgHealth}%
              </span>
              <span className="text-[11px] text-[var(--fg-soft)]">
                {avgHealth >= 85 ? 'Stable' : avgHealth >= 70 ? 'Degraded' : 'Critical'}
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${avgHealth}%` }}
              />
            </div>
          </div>

          <div className="glass-card glass-card-hover rounded-xl p-4">
            <p className="text-xs text-[var(--mute)]">Total Devices Monitored</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono-data text-2xl font-bold text-cyan-300">
                {devices.length}
              </span>
              <span className="text-[11px] text-[var(--fg-soft)]">global nodes</span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--mute)]">
              Read-only telemetry streams
            </p>
          </div>

          <div className="glass-card glass-card-hover rounded-xl p-4">
            <p className="text-xs text-[var(--mute)]">Peak Anomaly Score</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`font-mono-data text-2xl font-bold ${
                  peakAnomalyScore >= 70
                    ? 'text-rose-400'
                    : peakAnomalyScore >= 40
                      ? 'text-amber-300'
                      : 'text-cyan-300'
                }`}
              >
                {peakAnomalyScore}
              </span>
              <span className="text-[11px] text-[var(--mute)]">/ 100</span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--mute)]">
              MAD z-score &amp; L2 drift fused
            </p>
          </div>

          <div className="glass-card glass-card-hover rounded-xl p-4">
            <p className="text-xs text-[var(--mute)]">Active Alerts</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`font-mono-data text-2xl font-bold ${
                  activeAlerts > 0 ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {activeAlerts}
              </span>
              <span className="text-[11px] text-[var(--fg-soft)]">
                {activeAlerts === 0 ? 'None triggered' : 'Detected events'}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--mute)]">
              {run?.diagnosis.component ?? 'all-nodes'} focus
            </p>
          </div>

          <div className="glass-card glass-card-hover col-span-2 rounded-xl p-4 sm:col-span-1">
            <p className="text-xs text-[var(--mute)]">Normal vs Abnormal Devices</p>
            <div className="mt-1.5 flex items-baseline justify-between font-mono-data text-sm font-bold">
              <span className="text-emerald-300">{normalCount} normal</span>
              <span className={abnormalCount > 0 ? 'text-rose-400' : 'text-[var(--mute)]'}>
                {abnormalCount} abnormal
              </span>
            </div>
            <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-rose-500/35">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${normalRatioPct}%` }}
              />
            </div>
          </div>
        </section>

        {/* Center 3D Neural Network Core + Selected Device Inspector */}
        <section className="glass-card-webgl flex flex-col justify-between rounded-2xl p-4 cyber-grid-bg">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                3D Neural Network Telemetry Core
              </h2>
              <p className="text-[11px] text-[var(--mute)]">
                Theme synced: <span className="font-medium text-[var(--accent-primary)]">{GLOBE_THEMES[activeGlobeTheme].label}</span>
                {globeThemeMode === 'auto' ? ' (auto)' : ''} · background shifts with globe theme
              </p>
            </div>
            <div
              role="group"
              aria-label="Globe and background theme"
              className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--line)] bg-[#040a18]/80 p-1"
            >
              <button
                type="button"
                onClick={() => onChangeGlobeTheme('auto')}
                aria-pressed={globeThemeMode === 'auto'}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  globeThemeMode === 'auto'
                    ? 'bg-white/14 text-[var(--fg)]'
                    : 'text-[var(--mute)] hover:text-[var(--fg)]'
                }`}
              >
                Auto
              </button>
              {GLOBE_THEME_LIST.map((t) => {
                const selected = globeThemeMode === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeGlobeTheme(t.id)}
                    aria-pressed={selected}
                    title={`Switch globe & background to ${t.label}`}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selected
                        ? 'bg-white/14 text-[var(--fg)] ring-1 ring-white/25'
                        : 'text-[var(--mute)] hover:text-[var(--fg)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: t.swatch }}
                    />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <TelemetryGlobe3D
            devices={devices}
            selectedDeviceId={selectedDevice?.id ?? null}
            onSelectDevice={setSelectedId}
            autoRotate={autoRotateGlobe}
            onCoreInteract={onCoreInteract}
            themeId={activeGlobeTheme}
          />

          {/* Selected Device Quick Telemetry Bar */}
          {selectedDevice && (
            <div className="mt-3 rounded-xl border border-[var(--line)] bg-black/35 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-data text-sm font-bold text-[var(--fg)]">
                      {selectedDevice.name}
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        selectedDevice.status === 'critical'
                          ? 'text-rose-400'
                          : selectedDevice.status === 'warning'
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                      }`}
                    >
                      {selectedDevice.status.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--mute)]">
                    {selectedDevice.region} · {selectedDevice.role}
                  </p>
                </div>
                <div className="font-mono-data text-xs text-[var(--fg-soft)]">
                  Health <span className="font-bold text-emerald-300">{selectedDevice.healthScore}%</span>
                  {' · '}
                  Anomaly{' '}
                  <span
                    className={`font-bold ${
                      selectedDevice.anomalyScore >= 70
                        ? 'text-rose-400'
                        : selectedDevice.anomalyScore >= 40
                          ? 'text-amber-300'
                          : 'text-cyan-300'
                    }`}
                  >
                    {selectedDevice.anomalyScore}
                  </span>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <div className="flex items-center gap-2 rounded-lg bg-cyan-400/[0.05] px-2.5 py-2 border border-white/[0.04]">
                  <Cpu className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                  <div>
                    <div className="text-[10px] text-[var(--mute)]">CPU</div>
                    <div className="font-mono-data text-xs font-semibold text-[var(--fg)]">
                      {selectedDevice.cpuPct}%
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-purple-400/[0.05] px-2.5 py-2 border border-white/[0.04]">
                  <HardDrive className="h-3.5 w-3.5 text-purple-300 shrink-0" />
                  <div>
                    <div className="text-[10px] text-[var(--mute)]">Memory</div>
                    <div className="font-mono-data text-xs font-semibold text-[var(--fg)]">
                      {selectedDevice.memoryPct}%
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-amber-400/[0.05] px-2.5 py-2 border border-white/[0.04]">
                  <Thermometer className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                  <div>
                    <div className="text-[10px] text-[var(--mute)]">Temp</div>
                    <div className="font-mono-data text-xs font-semibold text-[var(--fg)]">
                      {selectedDevice.tempC}°C
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-emerald-400/[0.05] px-2.5 py-2 border border-white/[0.04]">
                  <Network className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                  <div>
                    <div className="text-[10px] text-[var(--mute)]">Traffic</div>
                    <div className="font-mono-data text-xs font-semibold text-[var(--fg)]">
                      {selectedDevice.networkMbps} Mbps
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-rose-400/[0.05] px-2.5 py-2 border border-white/[0.04] col-span-2 sm:col-span-1">
                  <Timer className="h-3.5 w-3.5 text-rose-300 shrink-0" />
                  <div>
                    <div className="text-[10px] text-[var(--mute)]">Latency</div>
                    <div className="font-mono-data text-xs font-semibold text-[var(--fg)]">
                      {selectedDevice.latencyMs} ms
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right-side 5 AI Analysis Cards */}
        <section aria-label="AI analysis insights" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
          <div className="glass-card glass-card-hover rounded-xl p-4 border-[var(--line-purple)]">
            <p className="text-xs text-[var(--mute)]">Hybrid AI Score</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono-data text-2xl font-bold text-purple-300">
                {hybridAiScore}
              </span>
              <span className="text-[11px] text-[var(--fg-soft)]">/ 100 composite</span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--mute)]">
              Statistical detector + Gemini verification
            </p>
          </div>

          <div className="glass-card glass-card-hover rounded-xl p-4">
            <p className="text-xs text-[var(--mute)]">Anomaly Classification</p>
            <div className="mt-1 font-display text-base font-bold text-[var(--fg)]">
              {classificationLabel}
            </div>
            <p className="mt-1 text-[11px] text-cyan-300">
              {run?.llm?.tier ?? 'Tier 0 / Deterministic'}
            </p>
          </div>

          <div className="glass-card glass-card-hover rounded-xl p-4">
            <p className="text-xs text-[var(--mute)]">AI Diagnosis</p>
            <p className="mt-1 text-xs font-semibold leading-snug text-[var(--fg)]">
              {headline}
            </p>
            <p className="mt-1 text-[11px] text-[var(--mute)]">
              {run?.llmLoading
                ? 'Synthesizing live Gemini insight...'
                : run?.llm?.model
                  ? `Model: ${run.llm.model}`
                  : 'Verified rule-based engine'}
            </p>
          </div>

          <div className="glass-card glass-card-hover rounded-xl p-4">
            <p className="text-xs text-[var(--mute)]">Confidence Percentage</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono-data text-2xl font-bold text-cyan-300">
                {confidencePct}%
              </span>
              <span className="text-[11px] text-[var(--fg-soft)]">citation-gated</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-400 to-purple-500 transition-all duration-300"
                style={{ width: `${confidencePct}%` }}
              />
            </div>
          </div>

          <div className="glass-card glass-card-hover sm:col-span-2 xl:col-span-1 rounded-xl p-4">
            <p className="text-xs text-[var(--mute)]">Root Cause Prediction</p>
            <p className="mt-1 font-mono-data text-sm font-bold text-cyan-300">
              {run?.diagnosis.component ?? 'app-server'}
            </p>
            <p className="mt-1 text-[11px] text-[var(--fg-soft)]">
              {run?.diagnosis.metric
                ? `Primary signal: ${run.diagnosis.metric}`
                : 'No fault signal active'}
            </p>
          </div>
        </section>
      </div>

      {/* Full-Width Investigation Results Panel */}
      <section
        aria-label="Investigation results"
        className={`rounded-2xl border bg-gradient-to-r p-5 sm:p-6 backdrop-blur-md ${resultState.border} ${resultState.bg}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-white/5 p-2">{resultState.icon}</div>
            <div>
              <div className={`text-xs font-semibold ${resultState.labelColor}`}>
                Investigation Results Panel
              </div>
              <h2 className="font-display mt-0.5 text-xl font-bold text-[var(--fg)]">
                {resultState.title}
              </h2>
              <p className="mt-1 max-w-3xl text-sm text-[var(--fg-soft)]">
                {diagnosisSummary}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenInvestigation}
            className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/50 bg-cyan-400/14 px-4 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-400/24 cursor-pointer whitespace-nowrap"
          >
            Open AI Investigation
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-5 grid gap-4 border-t border-white/10 pt-4 md:grid-cols-3">
          <div>
            <h3 className="text-xs font-semibold text-cyan-300">Supporting Evidence</h3>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--fg-soft)]">
              {run && run.evidence.length > 0 ? (
                run.evidence.slice(0, 3).map((ev) => (
                  <li key={ev.id} className="leading-snug">
                    <span className="font-mono-data font-semibold text-cyan-300">
                      {ev.id}
                    </span>{' '}
                    · {ev.component}: peak{' '}
                    <span className="font-mono-data">{ev.numbers.peak}</span> (baseline{' '}
                    <span className="font-mono-data">{ev.numbers.baseline}</span>)
                  </li>
                ))
              ) : (
                <li>All monitored signals remain inside baseline statistical bounds.</li>
              )}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-purple-300">Possible Root Causes</h3>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--fg-soft)]">
              <li>Primary: {run?.diagnosis.cause ?? 'Healthy operation'}</li>
              {(run?.llm?.alternativeAngles ?? []).slice(0, 2).map((alt, i) => (
                <li key={i}>Alt: {alt}</li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-emerald-300">Recommended Solutions</h3>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--fg-soft)]">
              {corrective.slice(0, 3).map((step, i) => (
                <li key={i}>
                  {i + 1}. {step}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};
