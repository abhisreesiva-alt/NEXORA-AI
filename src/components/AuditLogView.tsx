import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import type { AuditEntry } from '../engine/types';

interface AuditLogViewProps {
  entries: AuditEntry[];
  onSimulateWriteBlock: (action: string, target: string) => void;
}

const TEST_WRITES = [
  { label: 'Test blocked restart', action: 'RESTART SERVICE', target: 'postgres-db' },
  { label: 'Test blocked SQL DROP', action: 'DROP TABLE metrics', target: 'telemetry_db' },
  { label: 'Test blocked config edit', action: 'UPDATE max_connections', target: 'app-server' },
];

export const AuditLogView: React.FC<AuditLogViewProps> = ({
  entries,
  onSimulateWriteBlock,
}) => {
  const [filter, setFilter] = useState<'all' | 'ALLOWED' | 'WRITE_BLOCKED'>('all');
  const [serverEntries, setServerEntries] = useState<AuditEntry[]>([]);
  const [lastGuardResult, setLastGuardResult] = useState<string | null>(null);

  const loadServerAudit = async () => {
    try {
      const res = await fetch('/api/audit');
      if (res.ok) {
        const data = (await res.json()) as { entries: AuditEntry[] };
        setServerEntries(data.entries ?? []);
      }
    } catch {
      // Offline preview fallback
    }
  };

  useEffect(() => {
    void loadServerAudit();
  }, []);

  const handleServerWriteTest = async () => {
    try {
      const res = await fetch('/api/audit/test-write-block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'DELETE FROM incidents', target: 'postgres-db' }),
      });
      const data = (await res.json()) as { error?: string };
      setLastGuardResult(`Server responded HTTP ${res.status}: ${data.error ?? 'Blocked'}`);
      await loadServerAudit();
    } catch {
      setLastGuardResult('Unable to reach server safety endpoint.');
    }
  };

  const merged = [...serverEntries, ...entries];
  const allowedCount = merged.filter((e) => e.status === 'ALLOWED').length;
  const blockedCount = merged.filter((e) => e.status === 'WRITE_BLOCKED').length;
  const visible = merged.filter((e) => (filter === 'all' ? true : e.status === filter));

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
              <ShieldCheck className="h-4 w-4 text-[var(--ok)]" />
              Read-only tool gateway & server firewall audit log
            </div>
            <p className="max-w-[68ch] text-sm text-[var(--mute)]">
              Combines both client ReadOnlyGateway calls and backend Express audit records. Mutating actions are absent from every read connector and return HTTP 403 on the server.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {TEST_WRITES.map((item) => (
              <button
                key={item.action}
                type="button"
                onClick={() => onSimulateWriteBlock(item.action, item.target)}
                className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--fg)] transition-colors hover:border-[var(--sig)] hover:bg-[var(--sig-bg)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={handleServerWriteTest}
              className="rounded-lg border border-[var(--sig)] bg-[var(--sig-bg)] px-3 py-2 text-xs font-semibold text-[var(--fg)] transition-colors hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Test server HTTP 403 block
            </button>
          </div>
        </div>

        {lastGuardResult && (
          <p className="font-mono-data mt-3 text-xs text-[var(--sig)]">
            {lastGuardResult}
          </p>
        )}

        <div className="mt-5 grid grid-cols-3 gap-4 border-t border-[var(--line)] pt-4">
          <div>
            <div className="text-xs text-[var(--mute)]">Total logged calls</div>
            <div className="font-mono-data mt-0.5 text-lg font-semibold text-[var(--fg)]">
              {merged.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--mute)]">Read-only allowed</div>
            <div className="font-mono-data mt-0.5 text-lg font-semibold text-[var(--ok)]">
              {allowedCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--mute)]">Write attempts blocked</div>
            <div className="font-mono-data mt-0.5 text-lg font-semibold text-[var(--sig)]">
              {blockedCount}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-[var(--fg)]">Immutable gateway trace</span>
            <button
              type="button"
              onClick={loadServerAudit}
              aria-label="Refresh server audit log"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--teal)] hover:underline cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Refresh
            </button>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[var(--bg)] p-1">
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'ALLOWED' as const, label: 'Allowed reads' },
              { id: 'WRITE_BLOCKED' as const, label: 'Blocked writes' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === item.id
                    ? 'bg-[var(--panel)] text-[var(--fg)]'
                    : 'text-[var(--mute)] hover:text-[var(--fg)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="p-6 text-sm text-[var(--mute)]">
            No audit records match this filter yet. Click one of the blocked-write tests above to verify gateway enforcement.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="px-4 py-2.5 font-medium">ID</th>
                  <th className="px-4 py-2.5 font-medium">Time (UTC)</th>
                  <th className="px-4 py-2.5 font-medium">Agent</th>
                  <th className="px-4 py-2.5 font-medium">Tool & target</th>
                  <th className="px-4 py-2.5 font-medium">Query / guard detail</th>
                  <th className="px-4 py-2.5 text-right font-medium">Rows</th>
                  <th className="px-4 py-2.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {visible.map((entry, idx) => (
                  <tr key={`${entry.id}-${idx}`} className="hover:bg-[var(--panel-alt)]/50">
                    <td className="font-mono-data px-4 py-2.5 text-[var(--mute)] whitespace-nowrap">{entry.id}</td>
                    <td className="font-mono-data px-4 py-2.5 text-[var(--mute)] whitespace-nowrap">{entry.timestamp}</td>
                    <td className="px-4 py-2.5 font-medium text-[var(--fg)] whitespace-nowrap">{entry.agent}</td>
                    <td className="font-mono-data px-4 py-2.5 text-[var(--fg)]">
                      {entry.tool} <span className="text-[var(--mute)]">({entry.target})</span>
                    </td>
                    <td className="font-mono-data px-4 py-2.5 text-[var(--mute)]">{entry.detail}</td>
                    <td className="font-mono-data px-4 py-2.5 text-right text-[var(--fg)] whitespace-nowrap">
                      {entry.rowsReturned}
                    </td>
                    <td
                      className={`font-mono-data px-4 py-2.5 text-right font-semibold whitespace-nowrap ${
                        entry.status === 'ALLOWED' ? 'text-[var(--ok)]' : 'text-[var(--sig)]'
                      }`}
                    >
                      {entry.status === 'ALLOWED' ? 'READ ALLOWED' : 'WRITE BLOCKED'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
