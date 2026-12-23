import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { AuditLogView } from './AuditLogView';
import { EvaluationView } from './EvaluationView';
import { WorkflowView } from './WorkflowView';
import type { AuditEntry, InvestigationRun } from '../engine/types';

interface ReportsViewProps {
  run: InvestigationRun | null;
  auditEntries: AuditEntry[];
  onSimulateWriteBlock: (action: string, target: string) => void;
  onExportMarkdown: () => void;
  onExportJson: () => void;
}

type ReportTab = 'benchmark' | 'audit' | 'blueprints';

export const ReportsView: React.FC<ReportsViewProps> = ({
  run,
  auditEntries,
  onSimulateWriteBlock,
  onExportMarkdown,
  onExportJson,
}) => {
  const [tab, setTab] = useState<ReportTab>('benchmark');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--electric)]">
            Governance, Evaluation &amp; Deliverables
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--fg)]">
            Reports &amp; Read-Only Audit
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/Nexora-AI-Presentation.pptx"
            download="Nexora-AI-Presentation.pptx"
            className="nexora-gradient-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Download PPTX Deck
          </a>
          <button
            type="button"
            disabled={!run}
            onClick={onExportMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-3.5 py-2 text-xs font-semibold text-[var(--fg)] hover:border-[var(--electric)] disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Markdown Report
          </button>
          <button
            type="button"
            disabled={!run}
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-3.5 py-2 text-xs font-semibold text-[var(--fg)] hover:border-[var(--electric)] disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            Export JSON Evidence
          </button>
        </div>
      </div>

      {/* Tab switcher */}
      <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[#050d24]/85 p-1">
        {[
          { id: 'benchmark' as const, label: 'Accuracy Benchmark' },
          { id: 'audit' as const, label: 'Read-Only Audit Log' },
          { id: 'blueprints' as const, label: 'Docs & Deck Outline' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === item.id
                ? 'bg-gradient-to-r from-cyan-500/25 to-purple-500/25 text-cyan-200 border border-cyan-400/35'
                : 'text-[var(--mute)] hover:text-[var(--fg)] border border-transparent'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="glass-card rounded-2xl p-5">
        {tab === 'benchmark' && <EvaluationView />}
        {tab === 'audit' && (
          <AuditLogView
            entries={auditEntries}
            onSimulateWriteBlock={onSimulateWriteBlock}
          />
        )}
        {tab === 'blueprints' && <WorkflowView />}
      </div>
    </div>
  );
};
