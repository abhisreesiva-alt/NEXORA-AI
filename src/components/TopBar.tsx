import React from 'react';
import { Activity, ShieldCheck, Zap } from 'lucide-react';

export type NavSection =
  | 'dashboard'
  | 'monitoring'
  | 'upload'
  | 'investigation'
  | 'reports'
  | 'settings';

interface TopBarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onRunInvestigation: () => void;
  isLiveStreaming: boolean;
  hasCriticalAlert: boolean;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'monitoring', label: 'Live Monitoring' },
  { id: 'upload', label: 'Dataset Upload' },
  { id: 'investigation', label: 'AI Investigation' },
  { id: 'reports', label: 'Reports' },
  { id: 'settings', label: 'Settings' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onSelectSection,
  onRunInvestigation,
  isLiveStreaming,
  hasCriticalAlert,
}) => {
  return (
    <header className="nexora-header sticky top-0 z-40 backdrop-blur-xl shadow-[0_6px_30px_rgba(2,6,23,0.65)]">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 lg:flex-nowrap lg:px-6 lg:py-3">
        {/* Brand */}
        <a
          href="#dashboard"
          onClick={(e) => {
            e.preventDefault();
            onSelectSection('dashboard');
          }}
          className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line-strong)] bg-white/[0.06] text-[var(--accent-primary)] shadow-[0_0_18px_var(--accent-glow)]"
          >
            <ShieldCheck className="h-4 w-4" />
          </span>
          <span className="font-display text-base font-bold tracking-tight sm:text-lg nexora-gradient-text">
            Nexora-AI
          </span>
        </a>

        {/* Primary nav */}
        <nav
          aria-label="Primary navigation"
          className="order-3 flex w-full items-center gap-4 overflow-x-auto pb-0.5 lg:order-none lg:w-auto lg:min-w-0 lg:gap-5 lg:pb-0"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer sm:text-[13px] ${
                  isActive
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--mute)] hover:text-[var(--fg)]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="nexora-nav-indicator absolute inset-x-0 -bottom-[9px] h-[2px] rounded-full lg:-bottom-[14px]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Live status + primary CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <span
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
            title="Current telemetry stream state"
          >
            <Activity
              className={`h-3.5 w-3.5 ${
                hasCriticalAlert
                  ? 'text-[var(--sev-crit)]'
                  : isLiveStreaming
                    ? 'text-[var(--ok)]'
                    : 'text-[var(--cyan)]'
              }`}
            />
            <span
              className={
                hasCriticalAlert
                  ? 'text-rose-300'
                  : isLiveStreaming
                    ? 'text-emerald-300'
                    : 'text-[var(--fg-soft)]'
              }
            >
              {isLiveStreaming
                ? 'Live stream active'
                : hasCriticalAlert
                  ? 'Anomaly active'
                  : 'Telemetry ready'}
            </span>
          </span>

          <button
            type="button"
            onClick={onRunInvestigation}
            className="nexora-gradient-btn inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Run Investigation</span>
            <span className="sm:hidden">Run</span>
          </button>
        </div>
      </div>
    </header>
  );
};
