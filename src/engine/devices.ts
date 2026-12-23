import type { DeviceTelemetryNode, InvestigationRun, ProtocolMode } from './types.ts';

interface BaseNodeSpec {
  id: string;
  name: string;
  region: string;
  role: string;
  lat: number;
  lon: number;
  linksTo: string[];
  matchesComponent?: string;
  baseCpu: number;
  baseMem: number;
  baseTemp: number;
  baseNet: number;
  baseLat: number;
}

const BASE_NODES: BaseNodeSpec[] = [
  {
    id: 'api-gateway',
    name: 'api-gateway',
    region: 'US-East · Virginia',
    role: 'Edge Ingress & Routing',
    lat: 38.9,
    lon: -77.0,
    linksTo: ['checkout-service', 'app-server', 'edge-eu-west', 'edge-ap-south'],
    matchesComponent: 'api-gateway',
    baseCpu: 34,
    baseMem: 51,
    baseTemp: 46,
    baseNet: 412,
    baseLat: 42,
  },
  {
    id: 'app-server',
    name: 'app-server',
    region: 'US-West · Oregon',
    role: 'Core Compute Cluster',
    lat: 45.5,
    lon: -122.7,
    linksTo: ['postgres-db', 'analytics-core', 'edge-ap-northeast'],
    matchesComponent: 'app-server',
    baseCpu: 38,
    baseMem: 56,
    baseTemp: 49,
    baseNet: 325,
    baseLat: 68,
  },
  {
    id: 'checkout-service',
    name: 'checkout-service',
    region: 'EU-Central · Frankfurt',
    role: 'Order & Payment Engine',
    lat: 50.1,
    lon: 8.7,
    linksTo: ['postgres-db', 'edge-eu-west', 'iot-broker-dubai'],
    matchesComponent: 'checkout-service',
    baseCpu: 32,
    baseMem: 49,
    baseTemp: 45,
    baseNet: 290,
    baseLat: 54,
  },
  {
    id: 'postgres-db',
    name: 'postgres-db',
    region: 'AP-South · Mumbai',
    role: 'Primary OLTP Database',
    lat: 19.1,
    lon: 72.9,
    linksTo: ['edge-ap-south', 'edge-ap-southeast', 'replica-eu-north'],
    matchesComponent: 'postgres-db',
    baseCpu: 41,
    baseMem: 62,
    baseTemp: 52,
    baseNet: 488,
    baseLat: 24,
  },
  {
    id: 'edge-eu-west',
    name: 'edge-eu-west',
    region: 'EU-West · London',
    role: 'Telemetry Collector',
    lat: 51.5,
    lon: -0.1,
    linksTo: ['replica-eu-north'],
    baseCpu: 29,
    baseMem: 44,
    baseTemp: 43,
    baseNet: 215,
    baseLat: 28,
  },
  {
    id: 'replica-eu-north',
    name: 'replica-eu-north',
    region: 'EU-North · Stockholm',
    role: 'Read Replica & Archive',
    lat: 59.3,
    lon: 18.1,
    linksTo: ['analytics-core'],
    baseCpu: 26,
    baseMem: 58,
    baseTemp: 41,
    baseNet: 186,
    baseLat: 31,
  },
  {
    id: 'edge-ap-south',
    name: 'edge-ap-south',
    region: 'AP-South · Bengaluru',
    role: 'IoT Stream Gateway',
    lat: 12.9,
    lon: 77.6,
    linksTo: ['iot-broker-dubai', 'edge-ap-southeast'],
    baseCpu: 33,
    baseMem: 47,
    baseTemp: 48,
    baseNet: 274,
    baseLat: 35,
  },
  {
    id: 'edge-ap-southeast',
    name: 'edge-ap-southeast',
    region: 'AP-SE · Singapore',
    role: 'MQTT Edge Broker',
    lat: 1.35,
    lon: 103.8,
    linksTo: ['edge-ap-northeast', 'edge-au-east'],
    baseCpu: 30,
    baseMem: 46,
    baseTemp: 47,
    baseNet: 318,
    baseLat: 33,
  },
  {
    id: 'edge-ap-northeast',
    name: 'edge-ap-northeast',
    region: 'AP-NE · Tokyo',
    role: 'High-Speed Cache Node',
    lat: 35.7,
    lon: 139.7,
    linksTo: ['edge-au-east'],
    baseCpu: 36,
    baseMem: 54,
    baseTemp: 45,
    baseNet: 356,
    baseLat: 26,
  },
  {
    id: 'edge-au-east',
    name: 'edge-au-east',
    region: 'AU-East · Sydney',
    role: 'Regional Failover Node',
    lat: -33.9,
    lon: 151.2,
    linksTo: ['sa-east-relay'],
    baseCpu: 24,
    baseMem: 41,
    baseTemp: 42,
    baseNet: 164,
    baseLat: 39,
  },
  {
    id: 'iot-broker-dubai',
    name: 'iot-broker-dubai',
    region: 'ME-Central · Dubai',
    role: 'Industrial SCADA Bridge',
    lat: 25.2,
    lon: 55.3,
    linksTo: ['af-south-relay'],
    baseCpu: 28,
    baseMem: 43,
    baseTemp: 50,
    baseNet: 198,
    baseLat: 44,
  },
  {
    id: 'sa-east-relay',
    name: 'sa-east-relay',
    region: 'SA-East · São Paulo',
    role: 'South Telemetry Relay',
    lat: -23.5,
    lon: -46.6,
    linksTo: ['api-gateway', 'af-south-relay'],
    baseCpu: 27,
    baseMem: 45,
    baseTemp: 44,
    baseNet: 184,
    baseLat: 48,
  },
  {
    id: 'af-south-relay',
    name: 'af-south-relay',
    region: 'AF-South · Cape Town',
    role: 'Edge Anomaly Probe',
    lat: -33.9,
    lon: 18.4,
    linksTo: ['checkout-service'],
    baseCpu: 23,
    baseMem: 39,
    baseTemp: 42,
    baseNet: 142,
    baseLat: 51,
  },
  {
    id: 'analytics-core',
    name: 'analytics-core',
    region: 'US-Central · Iowa',
    role: 'AI Scoring Cluster',
    lat: 41.6,
    lon: -93.6,
    linksTo: ['api-gateway'],
    baseCpu: 44,
    baseMem: 60,
    baseTemp: 48,
    baseNet: 396,
    baseLat: 37,
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function buildDeviceFleet(
  run: InvestigationRun | null,
  protocol: ProtocolMode,
): DeviceTelemetryNode[] {
  const latest = run?.rows[run.rows.length - 1];
  const rootComponent = run?.diagnosis.component ?? '';
  const severity = run?.diagnosis.severity ?? 'none';
  const peakZ =
    run?.detection.events.reduce((max, ev) => Math.max(max, ev.peak_z), 0) ?? 0;
  const normalizedPeakScore = clamp(Math.round((peakZ / 16) * 100), 0, 100);
  const symptomComponents = new Set<string>();
  if (run) {
    for (const ev of run.detection.events) {
      if (ev.component !== rootComponent) {
        symptomComponents.add(ev.component);
      }
    }
    if (run.diagnosis.symptoms.includes('api_response_time_ms')) {
      symptomComponents.add('api-gateway');
    }
  }

  return BASE_NODES.map((spec, idx) => {
    const isRoot = Boolean(
      run &&
        severity !== 'none' &&
        (spec.matchesComponent === rootComponent || spec.id === rootComponent),
    );
    const isSecondary = Boolean(
      !isRoot && run && severity !== 'none' && symptomComponents.has(spec.id),
    );
    const jitter = Math.sin(idx * 2.13 + (run?.rows.length ?? 0) * 0.17) * 2.4;

    if (isRoot && latest) {
      const status: DeviceTelemetryNode['status'] =
        severity === 'critical' || severity === 'high' ? 'critical' : 'warning';
      const anomalyScore = clamp(Math.max(68, normalizedPeakScore || 78), 0, 100);
      const healthScore = clamp(Math.round(100 - anomalyScore * 0.68), 18, 96);
      const derivedTemp = clamp(
        42 + latest.cpu_usage_pct * 0.42 + latest.db_response_time_ms * 0.055,
        38,
        94,
      );
      const derivedNet = clamp(
        180 + latest.api_response_time_ms * 1.1 + latest.http_error_count * 12,
        110,
        1150,
      );
      return {
        id: spec.id,
        name: spec.name,
        region: spec.region,
        role: spec.role,
        lat: spec.lat,
        lon: spec.lon,
        status,
        anomalyScore,
        healthScore,
        cpuPct: round1(latest.cpu_usage_pct),
        memoryPct: round1(latest.memory_usage_pct),
        tempC: round1(derivedTemp),
        networkMbps: Math.round(derivedNet),
        latencyMs: Math.round(
          spec.id === 'postgres-db'
            ? latest.db_response_time_ms
            : latest.api_response_time_ms,
        ),
        errorRate: round1(latest.http_error_count),
        protocol,
        linksTo: spec.linksTo,
        matchesComponent: spec.matchesComponent,
      };
    }

    if (isSecondary && latest) {
      const anomalyScore = clamp(Math.round(normalizedPeakScore * 0.56) || 48, 32, 69);
      const healthScore = clamp(Math.round(100 - anomalyScore * 0.48), 52, 82);
      return {
        id: spec.id,
        name: spec.name,
        region: spec.region,
        role: spec.role,
        lat: spec.lat,
        lon: spec.lon,
        status: 'warning',
        anomalyScore,
        healthScore,
        cpuPct: round1(clamp(spec.baseCpu + 11 + jitter, 15, 92)),
        memoryPct: round1(clamp(spec.baseMem + 7 + jitter * 0.5, 25, 92)),
        tempC: round1(clamp(spec.baseTemp + 9 + jitter * 0.4, 36, 86)),
        networkMbps: Math.round(spec.baseNet * 1.38 + latest.api_response_time_ms * 0.3),
        latencyMs: Math.round(Math.max(spec.baseLat * 2.1, latest.api_response_time_ms * 0.72)),
        errorRate: round1(Math.max(1.2, latest.http_error_count * 0.35)),
        protocol,
        linksTo: spec.linksTo,
        matchesComponent: spec.matchesComponent,
      };
    }

    const anomalyScore = clamp(Math.round(6 + Math.abs(jitter) * 3.2), 2, 22);
    return {
      id: spec.id,
      name: spec.name,
      region: spec.region,
      role: spec.role,
      lat: spec.lat,
      lon: spec.lon,
      status: 'normal',
      anomalyScore,
      healthScore: clamp(100 - anomalyScore, 82, 99),
      cpuPct: round1(clamp(spec.baseCpu + jitter, 12, 68)),
      memoryPct: round1(clamp(spec.baseMem + jitter * 0.6, 22, 74)),
      tempC: round1(clamp(spec.baseTemp + jitter * 0.4, 34, 60)),
      networkMbps: Math.round(spec.baseNet + jitter * 12),
      latencyMs: Math.round(clamp(spec.baseLat + jitter * 2.2, 12, 95)),
      errorRate: round1(Math.max(0, 0.2 + Math.abs(jitter) * 0.15)),
      protocol,
      linksTo: spec.linksTo,
      matchesComponent: spec.matchesComponent,
    };
  });
}

export interface ExtendedSeriesPoint {
  t: string;
  cpu: number;
  memory: number;
  temperature: number;
  networkMbps: number;
  latencyMs: number;
  deviceHealth: number;
}

export function deriveExtendedMonitoringSeries(run: InvestigationRun | null): ExtendedSeriesPoint[] {
  if (!run) return [];
  const driftPoints = run.detection.multivariate;
  return run.rows.map((row, i) => {
    const drift = driftPoints[i]?.score ?? 0;
    const temperature = clamp(
      38 + row.cpu_usage_pct * 0.42 + row.memory_usage_pct * 0.12 + row.db_response_time_ms * 0.04,
      32,
      96,
    );
    const networkMbps = clamp(
      195 + row.api_response_time_ms * 0.72 + row.db_response_time_ms * 0.65 + row.http_error_count * 10,
      120,
      1200,
    );
    const latencyMs = Math.max(row.api_response_time_ms, row.db_response_time_ms);
    const deviceHealth = clamp(100 - drift * 4.2 - row.http_error_count * 0.9, 14, 100);
    return {
      t: row.t,
      cpu: round1(row.cpu_usage_pct),
      memory: round1(row.memory_usage_pct),
      temperature: round1(temperature),
      networkMbps: Math.round(networkMbps),
      latencyMs: round1(latencyMs),
      deviceHealth: round1(deviceHealth),
    };
  });
}
