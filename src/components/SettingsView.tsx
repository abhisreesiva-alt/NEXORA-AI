import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { GLOBE_THEME_LIST, type GlobeThemeMode } from '../engine/globeTheme';
import type { ProtocolMode } from '../engine/types';

interface HealthSnapshot {
  ok: boolean;
  readOnlyEnforced: boolean;
  geminiConfigured: boolean;
  defaultModel: string;
  escalationModel: string;
  cacheEntries: number;
  storedIncidents: number;
}

interface SettingsViewProps {
  streamIntervalMs: number;
  onChangeStreamInterval: (ms: number) => void;
  defaultProtocol: ProtocolMode;
  onChangeProtocol: (p: ProtocolMode) => void;
  autoRotateGlobe: boolean;
  onToggleAutoRotate: () => void;
  globeThemeMode: GlobeThemeMode;
  onChangeGlobeTheme: (mode: GlobeThemeMode) => void;
  historyCount: number;
  onClearHistory: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  streamIntervalMs,
  onChangeStreamInterval,
  defaultProtocol,
  onChangeProtocol,
  autoRotateGlobe,
  onToggleAutoRotate,
  globeThemeMode,
  onChangeGlobeTheme,
  historyCount,
  onClearHistory,
}) => {
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [checking, setChecking] = useState(false);

  const loadHealth = async () => {
    setChecking(true);
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        setHealth((await res.json()) as HealthSnapshot);
      }
    } catch {
      setHealth(null);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void loadHealth();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--purple)]">Platform Configuration</p>
        <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--fg)]">
          Settings &amp; Safety Policy
        </h1>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Telemetry & UI Preferences */}
        <section className="glass-card rounded-2xl p-5 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--fg)]">
              Monitoring Preferences
            </h2>
            <p className="mt-1 text-xs text-[var(--mute)]">
              Saved automatically in your browser local storage.
            </p>
          </div>

          <div>
            <label htmlFor="pref-interval" className="block text-xs font-medium text-[var(--fg-soft)]">
              Live Stream Refresh Interval
            </label>
            <select
              id="pref-interval"
              value={streamIntervalMs}
              onChange={(e) => onChangeStreamInterval(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[#050d24] px-3 py-2 text-xs text-[var(--fg)]"
            >
              <option value={1000}>Fast (1.0 second)</option>
              <option value={1400}>Balanced (1.4 seconds)</option>
              <option value={2500}>Calm (2.5 seconds)</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-proto" className="block text-xs font-medium text-[var(--fg-soft)]">
              Default Telemetry Protocol
            </label>
            <select
              id="pref-proto"
              value={defaultProtocol}
              onChange={(e) => onChangeProtocol(e.target.value as ProtocolMode)}
              className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[#050d24] px-3 py-2 text-xs text-[var(--fg)]"
            >
              <option value="REST API">REST API (POST /api/ingest)</option>
              <option value="WebSocket">WebSocket (Live Stream)</option>
              <option value="MQTT">MQTT (Read-only Subscriber)</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-globe-theme" className="block text-xs font-medium text-[var(--fg-soft)]">
              Globe &amp; Background Contrast Theme
            </label>
            <select
              id="pref-globe-theme"
              value={globeThemeMode}
              onChange={(e) => onChangeGlobeTheme(e.target.value as GlobeThemeMode)}
              className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[#050d24] px-3 py-2 text-xs text-[var(--fg)]"
            >
              <option value="auto">Auto (match live telemetry severity)</option>
              {GLOBE_THEME_LIST.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--line)] bg-[#06112b]/75 p-3.5">
            <div>
              <p className="text-xs font-semibold text-[var(--fg)]">3D Neural Core Auto-Rotation</p>
              <p className="text-[11px] text-[var(--mute)]">
                Slowly orbit the neural network core when idle on Dashboard.
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleAutoRotate}
              aria-pressed={autoRotateGlobe}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                autoRotateGlobe
                  ? 'nexora-gradient-btn'
                  : 'border border-[var(--line)] bg-[var(--panel-alt)] text-[var(--mute)]'
              }`}
            >
              {autoRotateGlobe ? 'Enabled' : 'Paused'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-rose-500/25 bg-rose-950/20 p-3.5">
            <div>
              <p className="text-xs font-semibold text-[var(--fg)]">Clear Local History</p>
              <p className="text-[11px] text-[var(--mute)]">
                {historyCount} investigation run(s) stored in browser storage.
              </p>
            </div>
            <button
              type="button"
              onClick={onClearHistory}
              disabled={historyCount === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/50 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </section>

        {/* Server Health & Read-Only Policy */}
        <section className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--fg)]">
                Backend AI &amp; Read-Only Guard
              </h2>
              <p className="mt-1 text-xs text-[var(--mute)]">
                Live server verification via <code className="font-mono-data text-[var(--electric)]">GET /api/health</code>. API credentials stay strictly server-side.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadHealth()}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--electric)] cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${checking ? 'animate-spin' : ''}`} />
              Check
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-3.5">
              <p className="text-[11px] text-[var(--mute)]">Server Status</p>
              <p className={`mt-1 text-sm font-bold ${health?.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
                {health?.ok ? 'Healthy & Ready' : checking ? 'Checking...' : 'Unavailable'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-3.5">
              <p className="text-[11px] text-[var(--mute)]">Read-Only Policy</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
                {health?.readOnlyEnforced ? 'Enforced' : 'Strict Read-Only'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-3.5">
              <p className="text-[11px] text-[var(--mute)]">Primary AI Model</p>
              <p className="mt-1 font-mono-data text-xs font-semibold text-cyan-300">
                {health?.defaultModel ?? 'gemini-3.5-flash-lite'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line-purple)] bg-[#0d1233]/78 p-3.5">
              <p className="text-[11px] text-[var(--mute)]">Escalation Model</p>
              <p className="mt-1 font-mono-data text-xs font-semibold text-purple-300">
                {health?.escalationModel ?? 'gemini-helium'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-3.5">
              <p className="text-[11px] text-[var(--mute)]">L1 Fingerprint Cache</p>
              <p className="mt-1 font-mono-data text-sm font-bold text-cyan-300">
                {health?.cacheEntries ?? 0} entries
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[#06112b]/78 p-3.5">
              <p className="text-[11px] text-[var(--mute)]">Webhook Ring Buffer</p>
              <p className="mt-1 font-mono-data text-sm font-bold text-[var(--fg)]">
                {health?.storedIncidents ?? 0} / 40 incidents
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
