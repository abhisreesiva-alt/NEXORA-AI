import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { runAllScenariosBenchmark } from '../engine/agents';
import { METRIC_LABELS, SCENARIO_META, type EvalScenarioResult } from '../engine/types';

interface ServerEfficiencyStats {
  totalRequests: number;
  tier0Bypassed: number;
  cacheHits: number;
  liveCalls: number;
  fallbackCalls: number;
  totalTokensUsed: number;
  totalTokensSavedVsNaive: number;
  cacheEntries: number;
}

export const EvaluationView: React.FC = () => {
  const [results, setResults] = useState<EvalScenarioResult[]>(() =>
    runAllScenariosBenchmark(42, 60),
  );
  const [benchSeed, setBenchSeed] = useState(42);
  const [serverStats, setServerStats] = useState<ServerEfficiencyStats | null>(null);

  const loadStats = () => {
    fetch('/api/efficiency')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setServerStats(data as ServerEfficiencyStats);
      })
      .catch(() => {
        // Keep null if offline
      });
  };

  useEffect(() => {
    loadStats();
  }, []);

  const passedCount = results.filter((r) => r.passed).length;
  const totalFP = results.reduce((acc, r) => acc + r.falsePositives, 0);
  const avgCompression = Math.round(
    results.reduce((acc, r) => acc + r.compressionPct, 0) / Math.max(1, results.length),
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Live LLM efficiency metrics from Express server */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--fg)]">
              LLM efficiency & cost guardrails
            </h2>
            <p className="text-sm text-[var(--mute)]">
              Real session counters from the server routing gateway (Tier 0 math gate, fingerprint cache, compressed packets).
            </p>
          </div>
          <button
            type="button"
            onClick={loadStats}
            className="text-xs font-medium text-[var(--teal)] hover:underline cursor-pointer"
          >
            Refresh stats
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-[var(--line)] pt-4 sm:grid-cols-4">
          <div>
            <div className="text-xs text-[var(--mute)]">Total triage requests</div>
            <div className="font-mono-data mt-0.5 text-xl font-semibold text-[var(--fg)]">
              {serverStats?.totalRequests ?? 0}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--mute)]">Tier 0 + cache hits</div>
            <div className="font-mono-data mt-0.5 text-xl font-semibold text-[var(--ok)]">
              {(serverStats?.tier0Bypassed ?? 0) + (serverStats?.cacheHits ?? 0)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--mute)]">Actual tokens used</div>
            <div className="font-mono-data mt-0.5 text-xl font-semibold text-[var(--fg)]">
              {serverStats?.totalTokensUsed ?? 0}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--mute)]">Tokens saved vs naive</div>
            <div className="font-mono-data mt-0.5 text-xl font-semibold text-[var(--teal)]">
              {serverStats?.totalTokensSavedVsNaive ?? 0}
            </div>
          </div>
        </div>
      </section>

      {/* 6-scenario deterministic accuracy benchmark */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--fg)]">
              6-scenario accuracy benchmark
            </h2>
            <p className="text-xs text-[var(--mute)]">
              <span className="font-mono-data font-medium text-[var(--ok)]">
                {passedCount}/{results.length} passed
              </span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono-data">{totalFP} false positives</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono-data">{avgCompression}% avg payload compression</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="bench-seed" className="text-xs text-[var(--mute)]">
              Seed
            </label>
            <input
              id="bench-seed"
              type="number"
              min={0}
              max={99999}
              value={benchSeed}
              onChange={(e) => setBenchSeed(Number(e.target.value))}
              className="font-mono-data h-9 w-20 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 text-xs text-[var(--fg)]"
            />
            <button
              type="button"
              onClick={() => setResults(runAllScenariosBenchmark(benchSeed, 60))}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--sig)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--sig-hover)] whitespace-nowrap shrink-0 cursor-pointer dark:text-[#0f1b22]"
            >
              <Play className="h-3.5 w-3.5" />
              Run benchmark
            </button>
          </div>
        </div>

        {/* Visual Confidence & Compression Bar Charts */}
        <div className="grid gap-4 border-b border-[var(--line)] px-5 py-4 md:grid-cols-2">
          <div>
            <p className="mb-2.5 text-xs font-semibold text-cyan-300">
              Diagnostic Confidence by Scenario
            </p>
            <div className="space-y-2">
              {results.map((r) => (
                <div key={`conf-${r.scenario}`} className="flex items-center gap-2.5 text-[11px]">
                  <span className="w-36 truncate text-[var(--fg-soft)]">
                    {SCENARIO_META[r.scenario].label}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all duration-300"
                      style={{ width: `${Math.round(r.confidence * 100)}%` }}
                    />
                  </div>
                  <span className="font-mono-data w-9 text-right text-cyan-200">
                    {Math.round(r.confidence * 100)}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2.5 text-xs font-semibold text-purple-300">
              Prompt Token Compression vs Raw Telemetry
            </p>
            <div className="space-y-2">
              {results.map((r) => (
                <div key={`comp-${r.scenario}`} className="flex items-center gap-2.5 text-[11px]">
                  <span className="w-36 truncate text-[var(--fg-soft)]">
                    {SCENARIO_META[r.scenario].label}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-purple-500 transition-all duration-300"
                      style={{ width: `${Math.min(100, r.compressionPct)}%` }}
                    />
                  </div>
                  <span className="font-mono-data w-9 text-right text-purple-200">
                    {r.compressionPct}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                <th className="px-5 py-2.5 font-medium">Scenario</th>
                <th className="px-4 py-2.5 font-medium">Expected root</th>
                <th className="px-4 py-2.5 font-medium">Detected root</th>
                <th className="px-4 py-2.5 font-medium">Symptoms filtered</th>
                <th className="px-4 py-2.5 text-right font-medium">Confidence</th>
                <th className="px-4 py-2.5 text-right font-medium">Compression</th>
                <th className="px-5 py-2.5 text-right font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {results.map((r) => (
                <tr key={r.scenario} className="hover:bg-[var(--panel-alt)]/50">
                  <td className="px-5 py-3 font-medium text-[var(--fg)]">
                    {SCENARIO_META[r.scenario].label}
                  </td>
                  <td className="font-mono-data px-4 py-3 text-[var(--mute)]">
                    {r.expectedRoot ? METRIC_LABELS[r.expectedRoot] : 'None (healthy)'}
                  </td>
                  <td className="font-mono-data px-4 py-3 text-[var(--fg)]">
                    {r.detectedRoot ? METRIC_LABELS[r.detectedRoot] : 'None (healthy)'}
                  </td>
                  <td className="font-mono-data px-4 py-3 text-[var(--mute)]">
                    {r.detectedSymptoms.length > 0
                      ? r.detectedSymptoms.map((m) => METRIC_LABELS[m]).join(', ')
                      : '—'}
                  </td>
                  <td className="font-mono-data px-4 py-3 text-right text-[var(--fg)]">
                    {Math.round(r.confidence * 100)}%
                  </td>
                  <td className="font-mono-data px-4 py-3 text-right text-[var(--teal)]">
                    {r.compressionPct}%
                  </td>
                  <td
                    className={`font-mono-data px-5 py-3 text-right font-semibold ${
                      r.passed ? 'text-[var(--ok)]' : 'text-[var(--sev-high)]'
                    }`}
                  >
                    {r.passed ? 'PASS' : 'FAIL'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
