import React, { useMemo, useState } from 'react';
import {
  Pause,
  Play,
  RefreshCw,
  Send,
  Upload,
  Zap,
} from 'lucide-react';
import { deriveExtendedMonitoringSeries } from '../engine/devices';
import {
  METRIC_LABELS,
  METRICS,
  type InvestigationRun,
  type ProtocolMode,
} from '../engine/types';
import { TelemetryLineChart } from './TelemetryLineChart';

interface LiveMonitoringViewProps {
  run: InvestigationRun | null;
  isLiveStreaming: boolean;
  liveInjectFault: boolean;
  protocol: ProtocolMode;
  onChangeProtocol: (p: ProtocolMode) => void;
  onToggleLiveStream: () => void;
  onToggleInjectFault: () => void;
  onRefreshData: () => void;
  onOpenUpload: () => void;
  onSendWebhookTest: () => void;
  webhookBusy: boolean;
}

const PROTOCOLS: ProtocolMode[] = ['REST API', 'WebSocket', 'MQTT'];

export const LiveMonitoringView: React.FC<LiveMonitoringViewProps> = ({
  run,
  isLiveStreaming,
  liveInjectFault,
  protocol,
  onChangeProtocol,
  onToggleLiveStream,
  onToggleInjectFault,
  onRefreshData,
  onOpenUpload,
  onSendWebhookTest,
  webhookBusy,
}) => {
  const [protoNote, setProtoNote] = useState<string>(
    'POST /api/ingest accepts JSON telemetry arrays (20–500 rows) for read-only AI diagnosis.',
  );

  const series = useMemo(() => deriveExtendedMonitoringSeries(run), [run]);
  const timestamps = useMemo(() => series.map((p) => p.t), [series]);

  const cpuVals = series.map((p) => p.cpu);
  const memVals = series.map((p) => p.memory);
  const tempVals = series.map((p) => p.temperature);
  const netVals = series.map((p) => p.networkMbps);
  const latVals = series.map((p) => p.latencyMs);
  const healthVals = series.map((p) => p.deviceHealth);

  const statusFor = (latest: number, warn: number, crit: number, invert = false): 'Normal' | 'Warning' | 'Critical' => {
    if (invert) {
      if (latest <= crit) return 'Critical';
      if (latest <= warn) return 'Warning';
      return 'Normal';
    }
    if (latest >= crit) return 'Critical';
    if (latest >= warn) return 'Warning';
    return 'Normal';
  };

  const latestPoint = series[series.length - 1];

  const handleSelectProtocol = (p: ProtocolMode) => {
    onChangeProtocol(p);
    if (p === 'REST API') {
      setProtoNote('POST /api/ingest accepts JSON telemetry arrays (20–500 rows) for read-only AI diagnosis.');
    } else if (p === 'WebSocket') {
      setProtoNote('Simulated low-latency frame stream ready (use Start Monitoring to push live ticks every cycle).');
    } else {
      setProtoNote('Topic binding: sensors/nexora-ai/+/telemetry (read-only QoS 1 subscriber mode).');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-cyan-300">
            Real-Time Telemetry Streams
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--fg)]">
            Live Monitoring &amp; Anomaly Detection
          </h1>
        </div>
        <div className="font-mono-data text-xs text-[var(--mute)]">
          Window: {series.length} pts · Mode:{' '}
          <span className={isLiveStreaming ? 'text-emerald-300' : 'text-cyan-300'}>
            {isLiveStreaming ? 'STREAMING' : 'SNAPSHOT'}
          </span>
        </div>
      </div>

      {/* Control Toolbar */}
      <section className="glass-card rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={isLiveStreaming ? undefined : onToggleLiveStream}
              disabled={isLiveStreaming}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                isLiveStreaming
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 cursor-default'
                  : 'nexora-gradient-btn'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              Start Monitoring
            </button>

            <button
              type="button"
              onClick={isLiveStreaming ? onToggleLiveStream : undefined}
              disabled={!isLiveStreaming}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-3.5 py-2 text-xs font-semibold text-[var(--fg)] transition-colors hover:border-[var(--electric)] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause Monitoring
            </button>

            <button
              type="button"
              onClick={onToggleInjectFault}
              disabled={!isLiveStreaming}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${
                liveInjectFault
                  ? 'border-rose-400/70 bg-rose-500/20 text-rose-200'
                  : 'border-[var(--line)] bg-[var(--panel-alt)] text-[var(--fg-soft)] hover:border-rose-400/50'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              {liveInjectFault ? 'Fault Active (Stop)' : 'Inject Fault'}
            </button>

            <button
              type="button"
              onClick={onRefreshData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-3.5 py-2 text-xs font-semibold text-[var(--fg)] transition-colors hover:border-[var(--electric)] cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Data
            </button>

            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line-purple)] bg-purple-500/12 px-3.5 py-2 text-xs font-semibold text-purple-200 transition-colors hover:bg-purple-500/22 cursor-pointer whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Dataset
            </button>
          </div>

          {/* Protocol Segmented Control */}
          <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[#050d24]/85 p-1">
            {PROTOCOLS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handleSelectProtocol(p)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  protocol === p
                    ? 'bg-gradient-to-r from-cyan-500/25 to-purple-500/25 text-cyan-200 border border-cyan-400/35'
                    : 'text-[var(--mute)] hover:text-[var(--fg)] border border-transparent'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs text-[var(--mute)]">
          <span>
            <strong className="text-[var(--fg-soft)]">{protocol}:</strong> {protoNote}
          </span>
          <button
            type="button"
            onClick={onSendWebhookTest}
            disabled={webhookBusy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--electric)]/45 bg-[var(--electric)]/12 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-[var(--electric)]/22 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Send className="h-3 w-3" />
            {webhookBusy ? 'Sending REST payload...' : 'Send Live REST Test'}
          </button>
        </div>
      </section>

      {/* 6 Live Animated Metric Charts */}
      <section aria-label="Live telemetry charts" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <TelemetryLineChart
          title="CPU Usage"
          unit="%"
          values={cpuVals}
          timestamps={timestamps}
          accentHex="#38bdf8"
          baseline={35}
          threshold={80}
          statusLabel={statusFor(latestPoint?.cpu ?? 0, 68, 82)}
          maxCap={100}
        />
        <TelemetryLineChart
          title="Memory Usage"
          unit="%"
          values={memVals}
          timestamps={timestamps}
          accentHex="#a855f7"
          baseline={55}
          threshold={85}
          statusLabel={statusFor(latestPoint?.memory ?? 0, 72, 85)}
          maxCap={100}
        />
        <TelemetryLineChart
          title="Temperature"
          unit="°C"
          values={tempVals}
          timestamps={timestamps}
          accentHex="#fbbf24"
          baseline={52}
          threshold={76}
          statusLabel={statusFor(latestPoint?.temperature ?? 0, 65, 76)}
        />
        <TelemetryLineChart
          title="Network Traffic"
          unit=" Mbps"
          values={netVals}
          timestamps={timestamps}
          accentHex="#2dd4bf"
          baseline={340}
          threshold={720}
          statusLabel={statusFor(latestPoint?.networkMbps ?? 0, 560, 720)}
        />
        <TelemetryLineChart
          title="Latency"
          unit=" ms"
          values={latVals}
          timestamps={timestamps}
          accentHex="#f43f5e"
          baseline={150}
          threshold={300}
          statusLabel={statusFor(latestPoint?.latencyMs ?? 0, 220, 310)}
        />
        <TelemetryLineChart
          title="Device Health"
          unit="%"
          values={healthVals}
          timestamps={timestamps}
          accentHex="#34d399"
          baseline={92}
          threshold={65}
          statusLabel={statusFor(latestPoint?.deviceHealth ?? 100, 78, 60, true)}
          invertHealth
          maxCap={100}
        />
      </section>

      {/* AI Anomaly Detection Comparison Table */}
      <section className="glass-card rounded-2xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--fg)]">
              AI Anomaly Detection Matrix
            </h2>
            <p className="text-xs text-[var(--mute)]">
              Incoming readings compared against robust MAD statistical baselines (3.5σ threshold)
            </p>
          </div>
          <span className="font-mono-data text-xs text-[var(--neon-yellow)]">
            {run?.detection.events.length ?? 0} anomaly event(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[var(--mute)]">
                <th className="py-2.5 pr-4 font-medium">Signal Metric</th>
                <th className="py-2.5 pr-4 text-right font-medium">Current</th>
                <th className="py-2.5 pr-4 text-right font-medium">Baseline</th>
                <th className="py-2.5 pr-4 text-right font-medium">Peak Z-Score</th>
                <th className="py-2.5 pr-4 text-right font-medium">Anomaly Score</th>
                <th className="py-2.5 pr-4 text-right font-medium">Confidence</th>
                <th className="py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {METRICS.map((metric) => {
                const ev = run?.detection.events.find((e) => e.metric === metric);
                const latestVal = run?.rows[run.rows.length - 1]?.[metric] ?? 0;
                const baselineVal = ev?.baseline ?? (run?.rows[0]?.[metric] ?? 0);
                const z = ev?.peak_z ?? 0.6;
                const score = ev ? Math.min(100, Math.round((ev.peak_z / 14) * 100)) : Math.round(z * 14);
                const status = ev
                  ? ev.severity === 'critical' || ev.severity === 'high'
                    ? 'Critical'
                    : 'Warning'
                  : 'Normal';
                const conf = ev
                  ? Math.min(99, Math.round(78 + Math.min(21, ev.peak_z * 1.4)))
                  : 96;
                return (
                  <tr key={metric} className="transition-colors hover:bg-white/[0.03]">
                    <td className="py-2.5 pr-4 font-medium text-[var(--fg)] whitespace-nowrap">
                      {METRIC_LABELS[metric]}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-data text-[var(--fg-soft)]">
                      {Math.round(latestVal * 100) / 100}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-data text-[var(--mute)]">
                      {Math.round(baselineVal * 100) / 100}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-data text-[var(--electric)]">
                      {Math.round(z * 100) / 100}σ
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-data text-[var(--fg)]">
                      {score} / 100
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-data text-cyan-300">
                      {conf}%
                    </td>
                    <td className="py-2.5 font-semibold whitespace-nowrap">
                      <span
                        className={
                          status === 'Critical'
                            ? 'text-rose-400'
                            : status === 'Warning'
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }
                      >
                        {status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
