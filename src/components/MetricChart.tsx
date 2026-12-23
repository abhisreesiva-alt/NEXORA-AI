import React, { useMemo, useState } from 'react';
import type { AnomalyEvent } from '../engine/types';

interface MetricChartProps {
  title: string;
  unit?: string;
  values: number[];
  timestamps: string[];
  events?: AnomalyEvent[];
  baseline?: number;
  threshold?: number;
  accent?: 'teal' | 'signal';
  statusLabel: string;
  statusTone: 'normal' | 'low' | 'medium' | 'high' | 'critical';
}

function formatAxisValue(v: number): string {
  if (Math.abs(v) >= 100) return String(Math.round(v));
  return String(Math.round(v * 10) / 10);
}

function hhmm(iso: string): string {
  return iso.length >= 16 ? iso.slice(11, 16) : iso;
}

const STATUS_COLOR: Record<MetricChartProps['statusTone'], string> = {
  normal: 'text-[var(--ok)]',
  low: 'text-[var(--sev-low)]',
  medium: 'text-[var(--sev-med)]',
  high: 'text-[var(--sev-high)]',
  critical: 'text-[var(--sev-crit)]',
};

export const MetricChart: React.FC<MetricChartProps> = ({
  title,
  unit = '',
  values,
  timestamps,
  events = [],
  baseline,
  threshold,
  accent = 'teal',
  statusLabel,
  statusTone,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const W = 540;
  const H = 186;
  const L = 44;
  const R = 12;
  const T = 14;
  const B = 26;

  const { lo, hi, pathD, peakIdx, yFor, xFor } = useMemo(() => {
    const safeVals = values.length > 0 ? values : [0];
    let minV = Math.min(...safeVals);
    let maxV = Math.max(...safeVals);
    if (threshold !== undefined) {
      maxV = Math.max(maxV, threshold * 1.08);
    }
    if (baseline !== undefined) {
      minV = Math.min(minV, baseline);
      maxV = Math.max(maxV, baseline);
    }
    if (maxV === minV) maxV = minV + 1;
    const pad = (maxV - minV) * 0.1;
    minV -= pad;
    maxV += pad;
    if (minV < 0 && Math.min(...safeVals) >= 0) minV = 0;

    const count = Math.max(safeVals.length, 2);
    const calcX = (i: number) => L + ((W - L - R) * i) / (count - 1);
    const calcY = (v: number) => T + (H - T - B) * (1 - (v - minV) / (maxV - minV));

    const d = safeVals
      .map((val, i) => `${i === 0 ? 'M' : 'L'}${calcX(i).toFixed(1)} ${calcY(val).toFixed(1)}`)
      .join(' ');

    let pIdx = 0;
    for (let i = 1; i < safeVals.length; i++) {
      if (safeVals[i] > safeVals[pIdx]) pIdx = i;
    }

    return { lo: minV, hi: maxV, pathD: d, peakIdx: pIdx, yFor: calcY, xFor: calcX };
  }, [values, baseline, threshold]);

  const strokeColor =
    statusTone === 'normal'
      ? accent === 'signal'
        ? 'var(--sig)'
        : 'var(--teal)'
      : 'var(--sig)';

  const activeIdx = hoverIdx !== null && hoverIdx < values.length ? hoverIdx : null;
  const latestVal = values.length > 0 ? values[values.length - 1] : 0;
  const displayVal = activeIdx !== null ? values[activeIdx] : latestVal;
  const displayTime = activeIdx !== null ? timestamps[activeIdx] : timestamps[timestamps.length - 1];

  return (
    <div className="flex flex-col rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h3 className="truncate text-sm font-semibold text-[var(--fg)]">{title}</h3>
        <span
          className={`font-mono-data text-[11px] font-medium whitespace-nowrap shrink-0 ${STATUS_COLOR[statusTone]}`}
        >
          {statusLabel}
        </span>
      </div>

      <div className="mb-2 flex items-baseline justify-between gap-2 text-xs text-[var(--mute)]">
        <span className="font-mono-data text-[var(--fg)]">
          {formatAxisValue(displayVal)}
          {unit ? ` ${unit}` : ''}
        </span>
        <span className="font-mono-data">
          {activeIdx !== null && displayTime
            ? `${hhmm(displayTime)} UTC`
            : events.length > 0
              ? `peak ${formatAxisValue(values[peakIdx] ?? 0)}${unit}`
              : baseline !== undefined
                ? `base ${formatAxisValue(baseline)}${unit}`
                : `${values.length} pts`}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${title} time series chart (${statusLabel})`}
        className="h-auto w-full select-none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          if (values.length < 2) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * W;
          const norm = Math.max(0, Math.min(1, (relX - L) / (W - L - R)));
          const idx = Math.round(norm * (values.length - 1));
          setHoverIdx(idx);
        }}
      >
        {/* Horizontal gridlines */}
        <line x1={L} y1={T} x2={W - R} y2={T} stroke="var(--line)" strokeOpacity="0.45" strokeDasharray="3 3" />
        <line
          x1={L}
          y1={(T + H - B) / 2}
          x2={W - R}
          y2={(T + H - B) / 2}
          stroke="var(--line)"
          strokeOpacity="0.35"
          strokeDasharray="3 3"
        />

        {/* Shaded anomaly windows */}
        {events.map((evt) => (
          <rect
            key={evt.event_id}
            x={xFor(evt.start_idx)}
            y={T}
            width={Math.max(4, xFor(evt.end_idx) - xFor(evt.start_idx))}
            height={H - T - B}
            fill="var(--sig-bg)"
          />
        ))}

        {/* Baseline or drift threshold reference */}
        {baseline !== undefined && (
          <line
            x1={L}
            y1={yFor(baseline)}
            x2={W - R}
            y2={yFor(baseline)}
            stroke="var(--teal)"
            strokeOpacity="0.55"
            strokeDasharray="4 4"
            strokeWidth="1.25"
          />
        )}
        {threshold !== undefined && (
          <line
            x1={L}
            y1={yFor(threshold)}
            x2={W - R}
            y2={yFor(threshold)}
            stroke="var(--sig)"
            strokeOpacity="0.7"
            strokeDasharray="4 4"
            strokeWidth="1.25"
          />
        )}

        {/* Axes */}
        <line x1={L} y1={H - B} x2={W - R} y2={H - B} stroke="var(--line)" strokeWidth="1" />
        <line x1={L} y1={T} x2={L} y2={H - B} stroke="var(--line)" strokeWidth="1" />

        {/* Data line */}
        <path
          d={pathD}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Peak point marker when anomaly exists */}
        {events.length > 0 && values.length > 0 && (
          <circle
            cx={xFor(peakIdx)}
            cy={yFor(values[peakIdx])}
            r="3.5"
            fill="var(--sig)"
            stroke="var(--panel)"
            strokeWidth="1.5"
          />
        )}

        {/* Hover scrub crosshair */}
        {activeIdx !== null && (
          <>
            <line
              x1={xFor(activeIdx)}
              y1={T}
              x2={xFor(activeIdx)}
              y2={H - B}
              stroke="var(--fg)"
              strokeOpacity="0.3"
              strokeWidth="1"
            />
            <circle
              cx={xFor(activeIdx)}
              cy={yFor(values[activeIdx])}
              r="4"
              fill="var(--fg)"
              stroke="var(--panel)"
              strokeWidth="1.5"
            />
          </>
        )}

        {/* Axis labels */}
        <text
          x={L - 6}
          y={T + 8}
          textAnchor="end"
          fill="var(--mute)"
          className="font-mono-data"
          fontSize="10"
        >
          {formatAxisValue(hi)}
        </text>
        <text
          x={L - 6}
          y={H - B}
          textAnchor="end"
          fill="var(--mute)"
          className="font-mono-data"
          fontSize="10"
        >
          {formatAxisValue(lo)}
        </text>
        {timestamps.length > 0 && (
          <>
            <text
              x={L}
              y={H - 8}
              fill="var(--mute)"
              className="font-mono-data"
              fontSize="10"
            >
              {hhmm(timestamps[0])}
            </text>
            <text
              x={W - R}
              y={H - 8}
              textAnchor="end"
              fill="var(--mute)"
              className="font-mono-data"
              fontSize="10"
            >
              {hhmm(timestamps[timestamps.length - 1])}
            </text>
          </>
        )}
      </svg>
    </div>
  );
};
