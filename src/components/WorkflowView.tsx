import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  AGENT_WORKFLOW_MARKDOWN,
  GITHUB_README_MARKDOWN,
  PRESENTATION_OUTLINE_MARKDOWN,
} from '../engine/workflowBlueprint';

type DocTab = 'workflow' | 'readme' | 'slides';

const DOCS: Record<
  DocTab,
  { tabLabel: string; title: string; subtitle: string; filename: string; content: string }
> = {
  workflow: {
    tabLabel: 'AGENT_WORKFLOW.md',
    title: 'Antigravity master blueprint (AGENT_WORKFLOW.md)',
    subtitle: 'Track milestones, model routing rules, and architectural decisions inside your repository.',
    filename: 'AGENT_WORKFLOW.md',
    content: AGENT_WORKFLOW_MARKDOWN,
  },
  readme: {
    tabLabel: 'GitHub README.md',
    title: 'Submission-ready GitHub README.md',
    subtitle: 'Drop directly into the root of your GitHub repository for judge review.',
    filename: 'README.md',
    content: GITHUB_README_MARKDOWN,
  },
  slides: {
    tabLabel: 'Presentation outline',
    title: '8-slide Unstop Level 1 pitch deck outline',
    subtitle: 'Structured demo script and slide bullets aligned with the 24 Dec 2026 submission brief.',
    filename: 'PRESENTATION_OUTLINE.md',
    content: PRESENTATION_OUTLINE_MARKDOWN,
  },
};

export const WorkflowView: React.FC = () => {
  const [activeDoc, setActiveDoc] = useState<DocTab>('workflow');
  const [copied, setCopied] = useState(false);

  const doc = DOCS[activeDoc];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(doc.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([doc.content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
        <div
          role="tablist"
          aria-label="Submission documents"
          className="flex gap-1 overflow-x-auto border-b border-[var(--line)] px-4"
        >
          {(Object.keys(DOCS) as DocTab[]).map((id) => {
            const selected = activeDoc === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setActiveDoc(id);
                  setCopied(false);
                }}
                className={`border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selected
                    ? 'border-[var(--sig)] text-[var(--fg)]'
                    : 'border-transparent text-[var(--mute)] hover:text-[var(--fg)]'
                }`}
              >
                {DOCS[id].tabLabel}
              </button>
            );
          })}
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--fg)]">{doc.title}</h2>
              <p className="text-sm text-[var(--mute)]">{doc.subtitle}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 text-xs font-medium text-[var(--fg)] transition-colors hover:bg-[var(--panel-alt)] whitespace-nowrap cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[var(--ok)]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy markdown'}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--sig)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--sig-hover)] whitespace-nowrap cursor-pointer dark:text-[#0f1b22]"
              >
                <Download className="h-3.5 w-3.5" />
                Download {doc.filename}
              </button>
            </div>
          </div>

          <pre className="font-mono-data mt-5 max-h-[540px] overflow-auto rounded-lg border border-[var(--line)] bg-[var(--bg)] p-4 text-xs leading-relaxed text-[var(--fg)] whitespace-pre-wrap">
            {doc.content}
          </pre>
        </div>
      </section>
    </div>
  );
};
