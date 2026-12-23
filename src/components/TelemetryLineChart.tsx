import React, { useId, useState } from 'react';

interface TelemetryLineChartProps {
  title: string;
  unit: string;
  values: number[];
  timestamps: string[];
  accentHex: string;
  baseline?: number;
  threshold?: number;
  statusLabel: 'Normal' | 'Warning' | 'Critical';
  invertHealth?: boolean;
  maxCap?: number;
}

export const TelemetryLineChart: React.FC<TelemetryLineChartProps> = ({
  title,
  unit,
  values,
  timestamps,
  accentHex,
  baseline,
  threshold,
  statusLabel,
  invertHealth = false,
  maxCap,
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `grad-${uid}`;
  const glowId = `glow-${uid}`;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const w = 360;
  const h = 154;
  const padL = 38;
  const padR = 12;
  const padT = 14;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const safeVals = values.length > 0 ? values : [0, 0];
  const latest = safeVals[safeVals.length - 1];
  const peak = invertHealth ? Math.min(...safeVals) : Math.max(...safeVals);

  const refs = [baseline, threshold].filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  let minY = Math.min(...safeVals, ...refs);
  let maxY = Math.max(...safeVals, ...refs);
  if (maxY - minY < 1) {
    maxY += 5;
    minY = Math.max(0, minY - 5);
  } else {
    const pad = (maxY - minY) * 0.14;
    maxY += pad;
    minY = Math.max(0, minY - pad * 0.5);
  }
  if (typeof maxCap === 'number') {
    maxY = Math.min(maxY, maxCap);
  }

  const xOf = (i: number) =>
    padL + (safeVals.length <= 1 ? plotW / 2 : (i / (safeVals.length - 1)) * plotW);
  const yOf = (v: number) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

  const linePath = safeVals
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${xOf(safeVals.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} L${xOf(0).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const statusTone =
    statusLabel === 'Critical'
      ? 'text-rose-300'
      : statusLabel === 'Warning'
        ? 'text-amber-300'
        : 'text-emerald-300';

  const activeIdx = hoverIdx !== null ? Math.min(Math.max(hoverIdx, 0), safeVals.length - 1) : null;
  const activeVal = activeIdx !== null ? safeVals[activeIdx] : latest;
  const activeTime =
    activeIdx !== null && timestamps[activeIdx]
      ? timestamps[activeIdx].slice(11, 16) + ' UTC'
      : 'Latest';

  const formatTick = (t?: string) => (t ? t.slice(11, 16) : '');
  const lastX = xOf(safeVals.length - 1);
  const lastY = yOf(latest);

  return (
    <article className="glass-card glass-card-hover rounded-xl p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--fg)]">{title}</h3>
          <p className="mt-0.5 text-[11px] text-[var(--mute)]">
            {activeTime} · {invertHealth ? 'Min' : 'Peak'}{' '}
            <span className="font-mono-data text-[var(--fg-soft)]">
              {Math.round(peak * 10) / 10}
              {unit}
            </span>
          </p>
        </div>
        <div className="text-right">
          <div className="font-mono-data text-lg font-bold text-[var(--fg)]">
            {Math.round(activeVal * 10) / 10}
            <span className="ml-0.5 text-xs font-medium text-[var(--mute)]">{unit}</span>
          </div>
          <div className={`text-[11px] font-semibold ${statusTone}`}>{statusLabel}</div>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="mt-2 h-[150px] w-full select-none"
        role="img"
        aria-label={`${title} live chart (${statusLabel})`}
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * w;
          const idx = Math.round(((relX - padL) / plotW) * (safeVals.length - 1));
          if (idx >= 0 && idx < safeVals.length) setHoverIdx(idx);
        }}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentHex} stopOpacity="0.42" />
            <stop offset="65%" stopColor={accentHex} stopOpacity="0.1" />
            <stop offset="100%" stopColor={accentHex} stopOpacity="0.01" />
          </linearGradient>
          <filter id={glowId} x="-10%" y="-25%" width="120%" height="150%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((frac) => {
          const y = padT + plotH * frac;
          const val = maxY - (maxY - minY) * frac;
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="rgba(56, 189, 248, 0.14)"
                strokeWidth="1"
              />
              <text
                x={padL - 5}
                y={y + 3}
                textAnchor="end"
                fontSize="9.5"
                fill="#8ca3d2"
                className="font-mono-data"
              >
                {val >= 100 ? Math.round(val) : Math.round(val * 10) / 10}
              </text>
            </g>
          );
        })}

        {typeof threshold === 'number' && (
          <line
            x1={padL}
            y1={yOf(threshold)}
            x2={w - padR}
            y2={yOf(threshold)}
            stroke="#f43f5e"
            strokeWidth="1"
            strokeDasharray="4 3"
            opacity="0.72"
          />
        )}

        {typeof baseline === 'number' && (
          <line
            x1={padL}
            y1={yOf(baseline)}
            x2={w - padR}
            y2={yOf(baseline)}
            stroke="#38bdf8"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.5"
          />
        )}

        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={accentHex}
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          filter={`url(#${glowId})`}
        />

        {/* Current endpoint marker */}
        <circle cx={lastX} cy={lastY} r="3.4" fill={accentHex} stroke="#050d24" strokeWidth="1.5" />

        {activeIdx !== null && (
          <g>
            <line
              x1={xOf(activeIdx)}
              y1={padT}
              x2={xOf(activeIdx)}
              y2={padT + plotH}
              stroke="rgba(34, 211, 238, 0.55)"
              strokeDasharray="2 2"
            />
            <circle
              cx={xOf(activeIdx)}
              cy={yOf(safeVals[activeIdx])}
              r="4.5"
              fill="#22d3ee"
              stroke="#040a1f"
              strokeWidth="1.6"
            />
          </g>
        )}

        <text
          x={padL}
          y={h - 5}
          fontSize="9.5"
          fill="#8ca3d2"
          className="font-mono-data"
        >
          {formatTick(timestamps[0])}
        </text>
        <text
          x={w - padR}
          y={h - 5}
          textAnchor="end"
          fontSize="9.5"
          fill="#8ca3d2"
          className="font-mono-data"
        >
          {formatTick(timestamps[timestamps.length - 1])}
        </text>
      </svg>
    </article>
  );
};
