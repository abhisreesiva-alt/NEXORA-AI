import type {
  AnomalyEvent,
  AuditEntry,
  MetricKey,
  MetricRow,
  TopologyEdge,
  TopologyNode,
} from './types.ts';

export const TOPOLOGY_NODES: TopologyNode[] = [
  { id: 'api-gateway', label: 'api-gateway', role: 'Edge ingress & routing', x: 110, y: 120 },
  { id: 'checkout-service', label: 'checkout-service', role: 'Order & payment API', x: 320, y: 65 },
  { id: 'app-server', label: 'app-server', role: 'Core compute runtime', x: 320, y: 175 },
  { id: 'postgres-db', label: 'postgres-db', role: 'Primary OLTP store', x: 540, y: 120 },
];

export const TOPOLOGY_EDGES: TopologyEdge[] = [
  { from: 'api-gateway', to: 'checkout-service', relation: 'HTTP RPC' },
  { from: 'api-gateway', to: 'app-server', relation: 'HTTP RPC' },
  { from: 'checkout-service', to: 'postgres-db', relation: 'SQL pool' },
  { from: 'app-server', to: 'postgres-db', relation: 'SQL pool' },
];

export interface LogLine {
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  component: string;
  message: string;
}

/**
 * Structurally read-only gateway.
 * Only exposes whitelisted read methods and records every invocation in an audit trail.
 * Any write attempt is deterministically blocked and recorded.
 */
export class ReadOnlyGateway {
  private readonly rows: MetricRow[];
  private readonly events: AnomalyEvent[];
  private readonly audit: AuditEntry[] = [];
  private seq = 0;

  constructor(rows: MetricRow[], events: AnomalyEvent[]) {
    this.rows = rows;
    this.events = events;
  }

  private record(
    agent: string,
    tool: string,
    operation: 'READ' | 'WRITE_ATTEMPT',
    target: string,
    rowsReturned: number,
    durationMs: number,
    status: 'ALLOWED' | 'WRITE_BLOCKED',
    detail: string,
  ): AuditEntry {
    this.seq += 1;
    const entry: AuditEntry = {
      id: `AUD-${String(this.seq).padStart(3, '0')}`,
      timestamp: new Date().toISOString().slice(11, 23) + 'Z',
      agent,
      tool,
      operation,
      target,
      rowsReturned,
      durationMs: Math.round(durationMs * 100) / 100,
      status,
      detail,
    };
    this.audit.push(entry);
    return entry;
  }

  getMetrics(agent: string, metric?: MetricKey): MetricRow[] {
    const start = performance.now();
    const target = metric ? `metrics.${metric}` : 'metrics.*';
    const result = this.rows.map((r) => ({ ...r }));
    this.record(
      agent,
      'get_metrics',
      'READ',
      target,
      result.length,
      performance.now() - start,
      'ALLOWED',
      `SELECT ${metric ?? '*'} FROM telemetry_window LIMIT ${result.length}`,
    );
    return result;
  }

  getAnomalyEvents(agent: string): AnomalyEvent[] {
    const start = performance.now();
    const result = this.events.map((e) => ({ ...e }));
    this.record(
      agent,
      'get_anomaly_events',
      'READ',
      'anomaly_events',
      result.length,
      performance.now() - start,
      'ALLOWED',
      `SELECT * FROM anomaly_events ORDER BY start_idx ASC`,
    );
    return result;
  }

  getLogs(agent: string, event: AnomalyEvent): LogLine[] {
    const start = performance.now();
    const level: 'ERROR' | 'WARN' =
      event.severity === 'high' || event.severity === 'critical' ? 'ERROR' : 'WARN';
    const first = this.rows[event.start_idx];
    const last = this.rows[event.end_idx];
    const lines: LogLine[] = [
      {
        timestamp: first.t,
        level,
        component: event.component,
        message: `${event.metric}=${first[event.metric]} (expected <= ${event.expected_range[1]})`,
      },
      {
        timestamp: last.t,
        level,
        component: event.component,
        message: `${event.metric}=${last[event.metric]} (expected <= ${event.expected_range[1]})`,
      },
    ];
    this.record(
      agent,
      'get_logs',
      'READ',
      `logs[${event.component}:${event.event_id}]`,
      lines.length,
      performance.now() - start,
      'ALLOWED',
      `READ log excerpts between ${first.t} and ${last.t}`,
    );
    return lines;
  }

  getServiceTopology(agent: string, component: string): {
    nodes: TopologyNode[];
    edges: TopologyEdge[];
  } {
    const start = performance.now();
    const edges = TOPOLOGY_EDGES.filter(
      (e) => e.from === component || e.to === component,
    );
    const involvedIds = new Set<string>([component]);
    edges.forEach((e) => {
      involvedIds.add(e.from);
      involvedIds.add(e.to);
    });
    const nodes = TOPOLOGY_NODES.filter((n) => involvedIds.has(n.id));
    this.record(
      agent,
      'get_service_topology',
      'READ',
      `topology[${component}]`,
      edges.length,
      performance.now() - start,
      'ALLOWED',
      `READ dependency edges connected to ${component}`,
    );
    return { nodes, edges };
  }

  /**
   * Security firewall check: any mutating action is unconditionally denied.
   */
  attemptWriteOperation(agent: string, action: string, target: string): AuditEntry {
    const start = performance.now();
    return this.record(
      agent,
      'blocked_mutation_guard',
      'WRITE_ATTEMPT',
      target,
      0,
      performance.now() - start,
      'WRITE_BLOCKED',
      `Blocked "${action}" against ${target} — read-only policy enforced in gateway code`,
    );
  }

  getAuditLog(): AuditEntry[] {
    return this.audit.map((entry) => ({ ...entry }));
  }
}
