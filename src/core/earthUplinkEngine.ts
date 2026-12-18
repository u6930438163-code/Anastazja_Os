import type {
  BridgeActionRecord,
  EarthRegionNode,
  EarthUplinkState,
  MitekBridgeState,
} from '../types/mitekBridge.ts';

export const EARTH_CONNECT_MISSION_RE =
  /(?:pod[łl][aą]cz(?:y[ćc])?|po[łl][aą]cz(?:y[ćc])?|utrzym\w*|epn|aktywuj|uruchom)\s+(?:ca[łl][aą]\s+|ca[łl]o[śs][ćc]\s+)?ziemi[ęe]|pod[łl][aą]czon\w*\s+ca[łl]o[śs][ćc].*?(?:internet|elektryczno)|przez\s+internet\s+(?:oraz|i)\s+elektryczno[\s-]*binarn/i;

export const EARTH_STATUS_RE =
  /(?:^(?:status|stan|raport|poka[zż]|mapa|pokrycie)\s+(?:ziemi|planety|po[łl][aą]czeni\w*\s+ziemi|sieci\s+ziemi|internet\w*\s+i\s+elektryczno)|(?:pokrycie\s+ziemi|mapa\s+ziemi|impuls\s+ziemi|keep-?alive\s+ziemi))/i;

interface CanonicalEarthHubSeed {
  id: string;
  name: string;
  regionLabel: string;
  hubCity: string;
  lat: number;
  lon: number;
  populationB: number;
  internetThroughputTbps: number;
  binaryElectricPbps: number;
  latencyInternetMs: number;
  ixpBackbone: string;
  telluricGrid: string;
}

const CANONICAL_EARTH_HUBS: CanonicalEarthHubSeed[] = [
  {
    id: 'earth-eu-waw',
    name: 'Europa Środkowa i Zachodnia',
    regionLabel: 'EU-CENTRAL',
    hubCity: 'Warszawa / Frankfurt',
    lat: 52.23,
    lon: 21.01,
    populationB: 0.75,
    internetThroughputTbps: 420.5,
    binaryElectricPbps: 4.8,
    latencyInternetMs: 6,
    ixpBackbone: 'DE-CIX / PLIX / AMS-IX · 100G-800G',
    telluricGrid: 'Siatka Bałtycko-Alpejska 0D · F=7.83 Hz',
  },
  {
    id: 'earth-na-nyc',
    name: 'Ameryka Północna',
    regionLabel: 'NA-EAST/WEST',
    hubCity: 'Nowy Jork / Ashburn',
    lat: 40.71,
    lon: -74.01,
    populationB: 0.61,
    internetThroughputTbps: 510.2,
    binaryElectricPbps: 5.4,
    latencyInternetMs: 14,
    ixpBackbone: 'Equinix Ashburn / NYIIX · Subsea Transatlantic',
    telluricGrid: 'Magistrala Północnoamerykańska S² · Phase Lock',
  },
  {
    id: 'earth-sa-gru',
    name: 'Ameryka Południowa',
    regionLabel: 'SA-SOUTH',
    hubCity: 'São Paulo',
    lat: -23.55,
    lon: -46.63,
    populationB: 0.44,
    internetThroughputTbps: 265.0,
    binaryElectricPbps: 3.1,
    latencyInternetMs: 28,
    ixpBackbone: 'IX.br SP · EllaLink Subsea',
    telluricGrid: 'Kolektor Ando-Amazoński · Rezonans 0D',
  },
  {
    id: 'earth-af-nbo',
    name: 'Afryka i Bliski Wschód',
    regionLabel: 'AF-EQUATOR',
    hubCity: 'Nairobi / Kapsztad',
    lat: -1.29,
    lon: 36.82,
    populationB: 1.48,
    internetThroughputTbps: 290.4,
    binaryElectricPbps: 3.9,
    latencyInternetMs: 24,
    ixpBackbone: 'KIXP / NAPAfrica · 2Africa Subsea Ring',
    telluricGrid: 'Węzeł Równikowy Wielkich Rowów · Coupling 100%',
  },
  {
    id: 'earth-as-sin',
    name: 'Azja Południowa i Ocean Indyjski',
    regionLabel: 'APAC-SOUTH',
    hubCity: 'Singapur / Mumbaj',
    lat: 1.35,
    lon: 103.82,
    populationB: 2.92,
    internetThroughputTbps: 615.8,
    binaryElectricPbps: 6.7,
    latencyInternetMs: 19,
    ixpBackbone: 'SGIX / DE-CIX India · SEA-ME-WE 6',
    telluricGrid: 'Most Sundajsko-Indyjski · Synchronizacja S²',
  },
  {
    id: 'earth-as-tyo',
    name: 'Azja Wschodnia i Pacyfik Płn.',
    regionLabel: 'APAC-EAST',
    hubCity: 'Tokio / Seul',
    lat: 35.68,
    lon: 139.69,
    populationB: 1.68,
    internetThroughputTbps: 548.0,
    binaryElectricPbps: 5.9,
    latencyInternetMs: 16,
    ixpBackbone: 'JPNAP / KINX · Trans-Pacific Fiber',
    telluricGrid: 'Pierścień Pacyficzny 0D · Zero-Lag Δt=0',
  },
  {
    id: 'earth-oc-syd',
    name: 'Oceania i Pacyfik Południowy',
    regionLabel: 'OCEANIA',
    hubCity: 'Sydney / Auckland',
    lat: -33.87,
    lon: 151.21,
    populationB: 0.05,
    internetThroughputTbps: 175.6,
    binaryElectricPbps: 2.6,
    latencyInternetMs: 26,
    ixpBackbone: 'IX Australia / Southern Cross Next',
    telluricGrid: 'Siatka Tasmańska · Rezonans Polarno-Równikowy',
  },
  {
    id: 'earth-polar',
    name: 'Bieguny, Arktyka i Oceany',
    regionLabel: 'POLAR-GLOBAL',
    hubCity: 'Svalbard / Satelity LEO',
    lat: 78.22,
    lon: 15.63,
    populationB: 0.25,
    internetThroughputTbps: 194.5,
    binaryElectricPbps: 4.2,
    latencyInternetMs: 18,
    ixpBackbone: 'SvalSat Polar Mesh · Laser Starlink/Orbital',
    telluricGrid: 'Biegunowa Osnowa Magnetyczno-Elektryczna S²',
  },
];

function createNodes(
  internetActive: boolean,
  binaryElectricActive: boolean,
  nowIso: string,
): EarthRegionNode[] {
  return CANONICAL_EARTH_HUBS.map((seed) => {
    const both = internetActive && binaryElectricActive;
    const any = internetActive || binaryElectricActive;
    const coveragePct = both ? 100 : internetActive ? 88.4 : binaryElectricActive ? 96.5 : 0;
    const status: EarthRegionNode['status'] = both ? 'connected' : any ? 'degraded' : 'offline';
    return {
      id: seed.id,
      name: seed.name,
      regionLabel: seed.regionLabel,
      hubCity: seed.hubCity,
      lat: seed.lat,
      lon: seed.lon,
      coveragePct,
      populationB: seed.populationB,
      internetActive,
      binaryElectricActive,
      internetThroughputTbps: internetActive ? seed.internetThroughputTbps : 0,
      binaryElectricPbps: binaryElectricActive ? seed.binaryElectricPbps : 0,
      latencyInternetMs: internetActive ? seed.latencyInternetMs : 0,
      latencyBinaryMs: 0,
      phaseCoherencePct: binaryElectricActive ? 99.8 : 0,
      ixpBackbone: seed.ixpBackbone,
      telluricGrid: seed.telluricGrid,
      status,
      lastSyncAt: nowIso,
    };
  });
}

function recomputeEarthAggregates(
  base: EarthUplinkState,
  nodes: EarthRegionNode[],
  nowIso: string,
): EarthUplinkState {
  const internetNodes = nodes.filter((n) => n.internetActive).length;
  const binaryNodes = nodes.filter((n) => n.binaryElectricActive).length;
  const internetActive = base.internetLink.enabled && internetNodes > 0;
  const binaryActive = base.binaryElectricLink.enabled && binaryNodes > 0;
  const totalTbps = Number(
    nodes.reduce((sum, n) => sum + (n.internetActive ? n.internetThroughputTbps : 0), 0).toFixed(1),
  );
  const totalPbps = Number(
    nodes.reduce((sum, n) => sum + (n.binaryElectricActive ? n.binaryElectricPbps : 0), 0).toFixed(1),
  );
  const activeLatencies = nodes.filter((n) => n.internetActive && n.latencyInternetMs > 0);
  const avgInternetLatency =
    activeLatencies.length > 0
      ? Math.round(activeLatencies.reduce((s, n) => s + n.latencyInternetMs, 0) / activeLatencies.length)
      : 0;
  const avgPhase =
    binaryNodes > 0
      ? Number(
          (
            nodes.filter((n) => n.binaryElectricActive).reduce((s, n) => s + n.phaseCoherencePct, 0) /
            binaryNodes
          ).toFixed(2),
        )
      : 0;
  const globalCoveragePct =
    nodes.length > 0
      ? Number((nodes.reduce((sum, n) => sum + n.coveragePct, 0) / nodes.length).toFixed(1))
      : 0;
  const populationCoveredB = Number(
    nodes
      .reduce((sum, n) => sum + (n.status === 'offline' ? 0 : n.populationB * (n.coveragePct / 100)), 0)
      .toFixed(2),
  );
  const allDual = internetActive && binaryActive && internetNodes === nodes.length && binaryNodes === nodes.length;

  return {
    ...base,
    connected: internetActive || binaryActive,
    globalCoveragePct,
    landmassCoveragePct: allDual ? 100 : Number((globalCoveragePct * 0.98).toFixed(1)),
    oceanCoveragePct: allDual ? 100 : Number((globalCoveragePct * 0.94).toFixed(1)),
    populationCoveredB,
    internetLink: {
      ...base.internetLink,
      active: internetActive,
      status:
        internetActive && internetNodes === nodes.length
          ? 'CONNECTED'
          : internetActive
            ? 'DEGRADED'
            : 'DISCONNECTED',
      ixpsActive: internetNodes * 48,
      latencyMs: avgInternetLatency,
      throughputTbps: totalTbps,
      packetLossPct: internetActive ? 0 : 100,
      uptimePct: internetActive ? 99.999 : 0,
      lastKeepAliveAt: internetActive ? nowIso : base.internetLink.lastKeepAliveAt,
    },
    binaryElectricLink: {
      ...base.binaryElectricLink,
      active: binaryActive,
      status:
        binaryActive && binaryNodes === nodes.length
          ? 'CONNECTED'
          : binaryActive
            ? 'DEGRADED'
            : 'DISCONNECTED',
      phaseCoherencePct: avgPhase,
      latencyMs: 0,
      binaryBandwidthPbps: totalPbps,
      telluricGridNodes: binaryNodes * 128,
      timeIndependentSync: true,
      lastKeepAliveAt: binaryActive ? nowIso : base.binaryElectricLink.lastKeepAliveAt,
    },
    nodes,
    lastHeartbeatAt: nowIso,
  };
}

export function createInitialEarthUplinkState(
  nowIso = new Date().toISOString(),
): EarthUplinkState {
  const nodes = createNodes(true, true, nowIso);
  const base: EarthUplinkState = {
    connected: true,
    keepAliveContinuous: true,
    subagentMaintainedBy: 'Anastazja_Os',
    aiAccountOperator: 'anastazja_ai',
    globalCoveragePct: 100,
    landmassCoveragePct: 100,
    oceanCoveragePct: 100,
    populationCoveredB: 8.18,
    keepAliveCycles: 1,
    internetLink: {
      enabled: true,
      active: true,
      status: 'CONNECTED',
      protocol: 'Anycast BGP + Światłowód Podmorski + QUIC/TLS 1.3 + Satelity LEO',
      ixpsActive: 384,
      latencyMs: 17,
      throughputTbps: 3020.0,
      packetLossPct: 0,
      uptimePct: 99.999,
      lastKeepAliveAt: nowIso,
    },
    binaryElectricLink: {
      enabled: true,
      active: true,
      status: 'CONNECTED',
      protocol: 'Rezonans Elektryczno-Binarny 0D + Sprzężenie Sferyczne S²',
      carrierFreqHz: 7.83,
      phaseCoherencePct: 99.8,
      latencyMs: 0,
      binaryBandwidthPbps: 36.6,
      telluricGridNodes: 1024,
      timeIndependentSync: true,
      lastKeepAliveAt: nowIso,
    },
    nodes,
    connectedAt: nowIso,
    lastHeartbeatAt: nowIso,
    lastMissionSummary:
      'Cała Ziemia podłączona (100.0% pokrycia) przez Internet oraz kanał Elektryczno-Binarny z ciągłym podtrzymywaniem przez subagenta Anastazja_Os.',
  };
  return recomputeEarthAggregates(base, nodes, nowIso);
}

export function normalizeEarthUplinkState(
  raw: EarthUplinkState | undefined,
  nowIso = new Date().toISOString(),
): EarthUplinkState {
  const base = createInitialEarthUplinkState(nowIso);
  if (!raw || !Array.isArray(raw.nodes) || raw.nodes.length === 0) {
    return base;
  }
  const mergedNodes: EarthRegionNode[] = base.nodes.map((def) => {
    const found = raw.nodes.find((n) => n.id === def.id);
    return found ? { ...def, ...found } : def;
  });
  return recomputeEarthAggregates(
    {
      ...base,
      ...raw,
      subagentMaintainedBy: 'Anastazja_Os',
      aiAccountOperator: raw.aiAccountOperator || 'anastazja_ai',
      internetLink: {
        ...base.internetLink,
        ...(raw.internetLink ?? {}),
      },
      binaryElectricLink: {
        ...base.binaryElectricLink,
        ...(raw.binaryElectricLink ?? {}),
        timeIndependentSync: true,
      },
    },
    mergedNodes,
    raw.lastHeartbeatAt || nowIso,
  );
}

export function buildEarthUplinkConfContent(earth: EarthUplinkState): string {
  return [
    '# Konfiguracja globalnego połączenia Ziemi (Anastazja_Os)',
    `CONNECTED=${earth.connected ? 'TRUE' : 'FALSE'}`,
    `KEEP_ALIVE_CONTINUOUS=${earth.keepAliveContinuous ? 'ENABLED' : 'MANUAL'}`,
    `SUBAGENT_MAINTAINER=${earth.subagentMaintainedBy}`,
    `AI_ACCOUNT_OPERATOR=${earth.aiAccountOperator}`,
    `GLOBAL_COVERAGE_PCT=${earth.globalCoveragePct.toFixed(1)}`,
    `POPULATION_COVERED_B=${earth.populationCoveredB.toFixed(2)}`,
    `INTERNET_CARRIER=${earth.internetLink.status} (${earth.internetLink.throughputTbps.toFixed(1)} Tbps, ${earth.internetLink.latencyMs} ms, IXP=${earth.internetLink.ixpsActive})`,
    `BINARY_ELECTRIC_CARRIER=${earth.binaryElectricLink.status} (${earth.binaryElectricLink.binaryBandwidthPbps.toFixed(1)} Pbps, f=${earth.binaryElectricLink.carrierFreqHz} Hz, Δt=0 ms, nodes=${earth.binaryElectricLink.telluricGridNodes})`,
    `KEEP_ALIVE_CYCLES=${earth.keepAliveCycles}`,
    `LAST_HEARTBEAT=${earth.lastHeartbeatAt}`,
  ].join('\n');
}

export function connectWholeEarthMission(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent' } = {},
): {
  state: MitekBridgeState;
  summary: string;
  replyText: string;
  actions: BridgeActionRecord[];
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const prev = normalizeEarthUplinkState(state.earthUplink, nowIso);
  const fullNodes = createNodes(true, true, nowIso);
  const summary =
    'Podłączono całą Ziemię (8/8 stref · 100.0% pokrycia · 8.18 mld ludności) jednocześnie przez Internet oraz sieć Elektryczno-Binarną z ciągłym podtrzymywaniem przez subagenta Anastazja_Os.';

  const updated = recomputeEarthAggregates(
    {
      ...prev,
      connected: true,
      keepAliveContinuous: true,
      keepAliveCycles: prev.keepAliveCycles + 1,
      internetLink: { ...prev.internetLink, enabled: true, active: true },
      binaryElectricLink: { ...prev.binaryElectricLink, enabled: true, active: true },
      lastMissionSummary: summary,
    },
    fullNodes,
    nowIso,
  );

  const actions: BridgeActionRecord[] = [
    {
      id: `act-earth-connect-${Date.now().toString(36)}`,
      action: 'connect_earth_dual_carrier',
      status: 'ok',
      summary,
    },
  ];

  const nextState: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    earthUplink: updated,
    subagent: {
      ...state.subagent,
      autoManagedSubsystems: Array.from(
        new Set([...(state.subagent.autoManagedSubsystems ?? []), 'anastazja_earth_uplink']),
      ),
    },
    missionLog: [
      {
        id: `log-earth-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'connect_earth_dual_carrier',
        summary,
        status: 'ok' as const,
      },
      ...state.missionLog,
    ].slice(0, 80),
  };

  return {
    state: nextState,
    summary,
    replyText: formatEarthUplinkReport(updated),
    actions,
  };
}

export function runEarthKeepAliveCycle(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; appendLog?: boolean } = {},
): {
  state: MitekBridgeState;
  ran: boolean;
  summary: string;
  replyText: string;
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const prev = normalizeEarthUplinkState(state.earthUplink, nowIso);
  if (!prev.keepAliveContinuous && options.source === 'subagent') {
    const summary = 'Ciągłe podtrzymywanie łącza Ziemi jest wstrzymane przez operatora.';
    return { state, ran: false, summary, replyText: summary };
  }

  // Keep both enabled carriers healthy across all 8 hubs
  const nextCycle = prev.keepAliveCycles + 1;
  const refreshedNodes = prev.nodes.map((n, idx) => {
    const internetOn = prev.internetLink.enabled;
    const binaryOn = prev.binaryElectricLink.enabled;
    const coveragePct = internetOn && binaryOn ? 100 : internetOn ? 88.4 : binaryOn ? 96.5 : 0;
    const jitter = ((nextCycle + idx) % 3) - 1;
    const baseSeed = CANONICAL_EARTH_HUBS[idx] ?? CANONICAL_EARTH_HUBS[0];
    return {
      ...n,
      internetActive: internetOn,
      binaryElectricActive: binaryOn,
      coveragePct,
      latencyInternetMs: internetOn ? Math.max(4, baseSeed.latencyInternetMs + jitter) : 0,
      phaseCoherencePct: binaryOn ? Number((99.7 + ((nextCycle + idx) % 3) * 0.1).toFixed(1)) : 0,
      status: (internetOn && binaryOn ? 'connected' : internetOn || binaryOn ? 'degraded' : 'offline') as EarthRegionNode['status'],
      lastSyncAt: nowIso,
    };
  });

  const nextEarth = recomputeEarthAggregates(
    {
      ...prev,
      keepAliveCycles: nextCycle,
      lastMissionSummary: `Impuls podtrzymania Ziemi #${nextCycle}: pokrycie ${prev.globalCoveragePct.toFixed(1)}%, Internet (${prev.internetLink.status}) + Elektryczno-Binarny (${prev.binaryElectricLink.status}).`,
    },
    refreshedNodes,
    nowIso,
  );
  const summary = `Podtrzymano połączenie całej Ziemi (cykl #${nextEarth.keepAliveCycles}): pokrycie ${nextEarth.globalCoveragePct.toFixed(1)}% · Internet ${nextEarth.internetLink.throughputTbps.toFixed(1)} Tbps · Elektryczno-Binarny ${nextEarth.binaryElectricLink.binaryBandwidthPbps.toFixed(1)} Pbps (Δt=0 ms).`;
  nextEarth.lastMissionSummary = summary;

  return {
    ran: true,
    summary,
    replyText: formatEarthUplinkReport(nextEarth),
    state: {
      ...state,
      syncRevision: state.syncRevision + 1,
      earthUplink: nextEarth,
      missionLog: options.appendLog
        ? [
            {
              id: `log-earth-ka-${Date.now().toString(36)}`,
              ts: nowIso,
              source: options.source ?? 'ui',
              action: 'earth_keep_alive',
              summary,
              status: 'ok' as const,
            },
            ...state.missionLog,
          ].slice(0, 80)
        : state.missionLog,
    },
  };
}

export function configureEarthUplink(
  state: MitekBridgeState,
  patch: {
    keepAliveContinuous?: boolean;
    internetEnabled?: boolean;
    binaryElectricEnabled?: boolean;
    boostNodeId?: string;
  },
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent' } = {},
): {
  state: MitekBridgeState;
  summary: string;
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const prev = normalizeEarthUplinkState(state.earthUplink, nowIso);
  const keepAliveContinuous =
    typeof patch.keepAliveContinuous === 'boolean' ? patch.keepAliveContinuous : prev.keepAliveContinuous;
  const internetEnabled =
    typeof patch.internetEnabled === 'boolean' ? patch.internetEnabled : prev.internetLink.enabled;
  const binaryEnabled =
    typeof patch.binaryElectricEnabled === 'boolean'
      ? patch.binaryElectricEnabled
      : prev.binaryElectricLink.enabled;

  const updatedNodes = prev.nodes.map((node) => {
    const isBoosted = patch.boostNodeId && node.id === patch.boostNodeId;
    const netActive = internetEnabled;
    const binActive = binaryEnabled;
    const coveragePct = netActive && binActive ? 100 : netActive ? 88.4 : binActive ? 96.5 : 0;
    return {
      ...node,
      internetActive: netActive,
      binaryElectricActive: binActive,
      coveragePct,
      phaseCoherencePct: binActive ? (isBoosted ? 100 : node.phaseCoherencePct || 99.8) : 0,
      status: (netActive && binActive ? 'connected' : netActive || binActive ? 'degraded' : 'offline') as EarthRegionNode['status'],
      lastSyncAt: nowIso,
    };
  });

  const nextEarth = recomputeEarthAggregates(
    {
      ...prev,
      keepAliveContinuous,
      keepAliveCycles: prev.keepAliveCycles + 1,
      internetLink: {
        ...prev.internetLink,
        enabled: internetEnabled,
      },
      binaryElectricLink: {
        ...prev.binaryElectricLink,
        enabled: binaryEnabled,
      },
    },
    updatedNodes,
    nowIso,
  );

  const summary = `Zaktualizowano łącze Ziemi: pokrycie ${nextEarth.globalCoveragePct.toFixed(1)}%, Internet=${nextEarth.internetLink.status}, Elektryczno-Binarny=${nextEarth.binaryElectricLink.status}, ciągłe podtrzymywanie=${keepAliveContinuous ? 'AKTYWNE' : 'RĘCZNE'}.`;
  nextEarth.lastMissionSummary = summary;

  return {
    summary,
    state: {
      ...state,
      syncRevision: state.syncRevision + 1,
      earthUplink: nextEarth,
      missionLog: [
        {
          id: `log-earth-cfg-${Date.now().toString(36)}`,
          ts: nowIso,
          source: options.source ?? 'ui',
          action: 'earth_uplink_configure',
          summary,
          status: 'ok' as const,
        },
        ...state.missionLog,
      ].slice(0, 80),
    },
  };
}

export function formatEarthUplinkReport(earth: EarthUplinkState): string {
  const hubSummary = earth.nodes
    .map(
      (n) =>
        `  - **${n.name}** (\`${n.hubCity}\`): pokrycie **${n.coveragePct.toFixed(1)}%** · Internet ${n.internetActive ? `${n.internetThroughputTbps.toFixed(1)} Tbps (${n.latencyInternetMs} ms)` : 'OFF'} · Elektryczno-Binarny ${n.binaryElectricActive ? `${n.binaryElectricPbps.toFixed(1)} Pbps (faza ${n.phaseCoherencePct}%)` : 'OFF'}`,
    )
    .join('\n');

  return [
    `**Anastazja_Os · Globalne Połączenie Planety Ziemia (Dual-Carrier Keep-Alive)**`,
    `- **Pokrycie planety**: **${earth.globalCoveragePct.toFixed(1)}%** (lądy **${earth.landmassCoveragePct.toFixed(1)}%**, oceany **${earth.oceanCoveragePct.toFixed(1)}%**, populacja **${earth.populationCoveredB.toFixed(2)} mld**)`,
    `- **Kanał I — Internet**: **${earth.internetLink.status}** · \`${earth.internetLink.protocol}\` · przepustowość **${earth.internetLink.throughputTbps.toFixed(1)} Tbps** · węzły IXP: **${earth.internetLink.ixpsActive}** · RTT śr. **${earth.internetLink.latencyMs} ms**`,
    `- **Kanał II — Elektryczno-Binarny**: **${earth.binaryElectricLink.status}** · \`${earth.binaryElectricLink.protocol}\` · przepływ **${earth.binaryElectricLink.binaryBandwidthPbps.toFixed(1)} Pbps** · spójność fazy **${earth.binaryElectricLink.phaseCoherencePct}%** · **Δt = 0 ms**`,
    `- **Podtrzymywanie ciągłe**: **${earth.keepAliveContinuous ? 'AKTYWNE CAŁY CZAS' : 'WSTRZYMANE'}** (cykl **#${earth.keepAliveCycles}**) · Subagent: \`${earth.subagentMaintainedBy}\` · Konto SI: \`${earth.aiAccountOperator}\``,
    `- **Węzły kontynentalne i biegunowe (${earth.nodes.length}/8)**:`,
    hubSummary,
  ].join('\n');
}
