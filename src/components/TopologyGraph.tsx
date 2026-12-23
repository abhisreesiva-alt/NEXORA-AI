import React, { useState } from 'react';
import { TOPOLOGY_EDGES, TOPOLOGY_NODES } from '../engine/gateway';
import { METRIC_LABELS, type InvestigationRun } from '../engine/types';

interface TopologyGraphProps {
  run: InvestigationRun;
  compact?: boolean;
}

type NodeHealth = 'healthy' | 'symptom' | 'root';

export const TopologyGraph: React.FC<TopologyGraphProps> = ({ run, compact = false }) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string>(run.diagnosis.component || 'postgres-db');

  const isHealthy = run.diagnosis.severity === 'none';
  const rootComponent = run.diagnosis.component;
  const hasApiSymptom = run.diagnosis.symptoms.includes('api_response_time_ms');

  const healthForNode = (nodeId: string): NodeHealth => {
    if (isHealthy) return 'healthy';
    if (nodeId === rootComponent) return 'root';
    if (hasApiSymptom && nodeId === 'api-gateway') return 'symptom';
    if (
      rootComponent === 'postgres-db' &&
      hasApiSymptom &&
      (nodeId === 'app-server' || nodeId === 'checkout-service')
    ) {
      return 'symptom';
    }
    if (
      rootComponent === 'checkout-service' &&
      hasApiSymptom &&
      nodeId === 'api-gateway'
    ) {
      return 'symptom';
    }
    return 'healthy';
  };

  const nodeColor = (health: NodeHealth): { fill: string; stroke: string; label: string } => {
    if (health === 'root') {
      return { fill: 'var(--sig-bg)', stroke: 'var(--sig)', label: 'Root cause' };
    }
    if (health === 'symptom') {
      return { fill: 'var(--panel-alt)', stroke: 'var(--sev-low)', label: 'Downstream symptom' };
    }
    return { fill: 'var(--panel)', stroke: 'var(--teal)', label: 'Healthy' };
  };

  const activeNode = TOPOLOGY_NODES.find((n) => n.id === selectedNodeId) ?? TOPOLOGY_NODES[0];
  const activeHealth = healthForNode(activeNode.id);
  const incoming = TOPOLOGY_EDGES.filter((e) => e.to === activeNode.id);
  const outgoing = TOPOLOGY_EDGES.filter((e) => e.from === activeNode.id);

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--fg)]">
              Service dependency & causal cascade
            </h2>
            <p className="text-xs text-[var(--mute)]">
              Click any service node to inspect upstream callers, downstream dependencies, and causal role.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--mute)]">
            <span className="font-mono-data">
              <strong className="text-[var(--sig)]">■</strong> Root cause
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-data">
              <strong className="text-[var(--sev-low)]">■</strong> Symptom
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-data">
              <strong className="text-[var(--teal)]">■</strong> Healthy
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <svg
            viewBox="0 0 650 240"
            role="img"
            aria-label="Interactive service topology dependency graph"
            className={`mx-auto h-auto w-full ${compact ? 'max-w-[740px]' : 'max-w-[860px]'}`}
          >
            <defs>
              <marker
                id="arrow-healthy"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--line)" />
              </marker>
              <marker
                id="arrow-fault"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--sig)" />
              </marker>
            </defs>

            {TOPOLOGY_EDGES.map((edge) => {
              const from = TOPOLOGY_NODES.find((n) => n.id === edge.from)!;
              const to = TOPOLOGY_NODES.find((n) => n.id === edge.to)!;
              const fromH = healthForNode(from.id);
              const toH = healthForNode(to.id);
              const isAffected = fromH !== 'healthy' && toH !== 'healthy';

              const x1 = from.x + 68;
              const y1 = from.y;
              const x2 = to.x - 68;
              const y2 = to.y;
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;

              return (
                <g key={`${edge.from}-${edge.to}`}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isAffected ? 'var(--sig)' : 'var(--line)'}
                    strokeWidth={isAffected ? 2.25 : 1.5}
                    strokeDasharray={isAffected ? '5 4' : undefined}
                    markerEnd={isAffected ? 'url(#arrow-fault)' : 'url(#arrow-healthy)'}
                  />
                  <rect
                    x={midX - 28}
                    y={midY - 9}
                    width="56"
                    height="18"
                    rx="4"
                    fill="var(--panel)"
                  />
                  <text
                    x={midX}
                    y={midY + 3}
                    textAnchor="middle"
                    fill="var(--mute)"
                    className="font-mono-data"
                    fontSize="9"
                  >
                    {edge.relation}
                  </text>
                </g>
              );
            })}

            {TOPOLOGY_NODES.map((node) => {
              const health = healthForNode(node.id);
              const style = nodeColor(health);
              const isSelected = activeNode.id === node.id;

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x - 66}, ${node.y - 30})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.label}, ${style.label}`}
                  onClick={() => setSelectedNodeId(node.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedNodeId(node.id);
                    }
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  <rect
                    width="132"
                    height="60"
                    rx="10"
                    fill={style.fill}
                    stroke={style.stroke}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                  />
                  <text
                    x="66"
                    y="25"
                    textAnchor="middle"
                    fill="var(--fg)"
                    className="font-mono-data"
                    fontSize="11"
                    fontWeight="600"
                  >
                    {node.label}
                  </text>
                  <text
                    x="66"
                    y="43"
                    textAnchor="middle"
                    fill={health === 'root' ? 'var(--sig)' : health === 'symptom' ? 'var(--sev-low)' : 'var(--mute)'}
                    fontSize="10"
                  >
                    {style.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {!compact && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
            <h3 className="mb-1 font-mono-data text-sm font-semibold text-[var(--fg)]">
              {activeNode.label}
            </h3>
            <p className="mb-4 text-sm text-[var(--mute)]">
              {activeNode.role} · Causal state: <strong className="text-[var(--fg)]">{nodeColor(activeHealth).label}</strong>
            </p>
            <div className="space-y-2 text-sm">
              <p className="text-[var(--mute)]">
                Upstream callers:{' '}
                <span className="font-mono-data text-[var(--fg)]">
                  {incoming.length ? incoming.map((e) => e.from).join(', ') : 'External traffic'}
                </span>
              </p>
              <p className="text-[var(--mute)]">
                Downstream dependencies:{' '}
                <span className="font-mono-data text-[var(--fg)]">
                  {outgoing.length ? outgoing.map((e) => e.to).join(', ') : 'Leaf storage node'}
                </span>
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
            <h3 className="mb-2 text-sm font-semibold text-[var(--fg)]">
              Causal separation summary
            </h3>
            {isHealthy ? (
              <p className="text-sm text-[var(--mute)]">
                No active faults on any node in the topology. All dependencies are responding inside nominal latency thresholds.
              </p>
            ) : (
              <div className="space-y-2 text-sm text-[var(--mute)]">
                <p>
                  Root metric:{' '}
                  <span className="font-mono-data font-medium text-[var(--fg)]">
                    {run.diagnosis.metric ? METRIC_LABELS[run.diagnosis.metric] : 'None'}
                  </span>{' '}
                  on <span className="font-mono-data text-[var(--fg)]">{run.diagnosis.component}</span>.
                </p>
                <p>
                  Downstream symptoms filtered out:{' '}
                  <span className="font-mono-data text-[var(--fg)]">
                    {run.diagnosis.symptoms.length
                      ? run.diagnosis.symptoms.map((s) => METRIC_LABELS[s]).join(', ')
                      : 'None'}
                  </span>
                </p>
                <p>
                  Because callers depend on <span className="font-mono-data text-[var(--fg)]">{rootComponent}</span>, latency propagates backward toward edge ingress rather than originating there.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
