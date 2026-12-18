import React, { useMemo, useState } from 'react';
import { Globe, Radio, RefreshCw, ShieldCheck, Wifi, Zap } from 'lucide-react';
import type { EarthRegionNode, EarthUplinkState } from '../types/mitekBridge';
import { createInitialEarthUplinkState } from '../core/earthUplinkEngine';

interface EarthNetworkPanelProps {
  earthUplink?: EarthUplinkState;
  busyAction: string | null;
  onConnectAll: () => Promise<boolean>;
  onPulseKeepAlive: () => Promise<boolean>;
  onConfigureEarth: (patch: {
    keepAliveContinuous?: boolean;
    internetEnabled?: boolean;
    binaryElectricEnabled?: boolean;
    boostNodeId?: string;
  }) => Promise<boolean>;
}

type MapLayer = 'dual' | 'internet' | 'binary' | 'coverage';

// Equirectangular projection into a 1000x500 planetary SVG canvas
function projectLonLat(lon: number, lat: number): { x: number; y: number } {
  const x = ((lon + 180) / 360) * 1000;
  const y = ((90 - lat) / 180) * 500;
  return { x, y };
}

// Simplified vectorized world continent outlines in (lon, lat) converted to SVG path strings
const CONTINENT_POLYGONS: [number, number][][] = [
  // North & Central America
  [
    [-168, 66], [-156, 71], [-136, 69], [-122, 74], [-96, 70], [-82, 62],
    [-64, 58], [-54, 47], [-67, 44], [-75, 35], [-81, 25], [-88, 21],
    [-84, 10], [-78, 8], [-85, 11], [-94, 16], [-105, 20], [-115, 31],
    [-124, 40], [-125, 49], [-138, 59], [-158, 56], [-166, 60],
  ],
  // Greenland
  [
    [-56, 76], [-32, 82], [-18, 76], [-24, 70], [-44, 60], [-52, 66],
  ],
  // South America
  [
    [-78, 9], [-68, 12], [-52, 5], [-35, -6], [-39, -18], [-48, -26],
    [-54, -34], [-65, -42], [-68, -54], [-74, -52], [-73, -38], [-71, -18],
    [-81, -5],
  ],
  // Europe (incl. Scandinavia & Iberia)
  [
    [-9, 37], [-9, 43], [-2, 43], [-5, 48], [2, 51], [8, 55], [5, 61],
    [14, 68], [28, 71], [44, 68], [58, 68], [60, 54], [42, 44], [28, 41],
    [22, 37], [15, 38], [10, 44], [3, 42], [-5, 36],
  ],
  // UK & Ireland
  [
    [-6, 50], [-5, 58], [-1, 58], [1, 52],
  ],
  // Africa
  [
    [-6, 35], [10, 37], [25, 32], [33, 31], [43, 12], [51, 12], [41, -2],
    [40, -15], [32, -26], [20, -35], [14, -22], [11, -6], [8, 4],
    [-8, 5], [-17, 15], [-14, 27],
  ],
  // Madagascar
  [
    [44, -25], [50, -13], [49, -20],
  ],
  // Asia & Arabian Peninsula & India & SE Asia
  [
    [34, 36], [42, 42], [58, 54], [74, 72], [104, 77], [142, 72], [176, 66],
    [164, 54], [142, 53], [134, 42], [128, 35], [121, 31], [114, 22],
    [108, 12], [103, 2], [99, 10], [92, 22], [80, 8], [72, 21],
    [60, 25], [56, 22], [44, 13], [36, 28],
  ],
  // Japan Archipelago
  [
    [130, 32], [136, 35], [141, 41], [145, 44], [139, 39],
  ],
  // Indonesia / Borneo / New Guinea
  [
    [96, 5], [106, -6], [118, -8], [114, 1],
  ],
  [
    [132, -2], [149, -9], [141, -2],
  ],
  // Australia
  [
    [114, -22], [129, -14], [142, -11], [153, -27], [147, -38], [135, -35],
    [122, -34], [115, -32],
  ],
  // Antarctica Shelf
  [
    [-180, -73], [-120, -74], [-60, -65], [-20, -72], [40, -68], [100, -67],
    [165, -72], [180, -74], [180, -88], [-180, -88],
  ],
];

const BACKBONE_LINKS: [string, string][] = [
  ['earth-eu-waw', 'earth-na-nyc'],
  ['earth-eu-waw', 'earth-af-nbo'],
  ['earth-eu-waw', 'earth-polar'],
  ['earth-eu-waw', 'earth-as-sin'],
  ['earth-na-nyc', 'earth-sa-gru'],
  ['earth-na-nyc', 'earth-polar'],
  ['earth-na-nyc', 'earth-as-tyo'],
  ['earth-af-nbo', 'earth-sa-gru'],
  ['earth-af-nbo', 'earth-as-sin'],
  ['earth-as-sin', 'earth-as-tyo'],
  ['earth-as-sin', 'earth-oc-syd'],
  ['earth-as-tyo', 'earth-oc-syd'],
  ['earth-as-tyo', 'earth-polar'],
];

const NODE_STATUS_LABELS: Record<EarthRegionNode['status'], string> = {
  connected: 'Połączony (Dual-Carrier)',
  degraded: 'Jeden kanał aktywny',
  offline: 'Rozłączony',
};

export const EarthNetworkPanel: React.FC<EarthNetworkPanelProps> = ({
  earthUplink,
  busyAction,
  onConnectAll,
  onPulseKeepAlive,
  onConfigureEarth,
}) => {
  const earth = useMemo(
    () => earthUplink ?? createInitialEarthUplinkState(),
    [earthUplink],
  );
  const [layer, setLayer] = useState<MapLayer>('dual');
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    earth.nodes[0]?.id ?? 'earth-eu-waw',
  );

  const selectedNode = useMemo(
    () => earth.nodes.find((n) => n.id === selectedNodeId) ?? earth.nodes[0],
    [earth.nodes, selectedNodeId],
  );

  const projectedNodes = useMemo(
    () =>
      earth.nodes.map((n) => ({
        node: n,
        ...projectLonLat(n.lon, n.lat),
      })),
    [earth.nodes],
  );

  const showInternet = layer === 'dual' || layer === 'internet';
  const showBinary = layer === 'dual' || layer === 'binary';
  const showCoverageHalos = layer === 'dual' || layer === 'coverage';

  return (
    <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-4">
      {/* Top 4-Column Planetary KPI Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            Pokrycie całej Ziemi
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-violet-200 tabular-nums">
            {earth.globalCoveragePct.toFixed(1)}%
          </div>
          <div className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
            Lądy {earth.landmassCoveragePct.toFixed(1)}% · Oceany {earth.oceanCoveragePct.toFixed(1)}% · {earth.populationCoveredB.toFixed(2)} mld ludzi
          </div>
        </div>

        <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            Kanał I: Sieć Internet
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              earth.internetLink.status === 'CONNECTED'
                ? 'text-sky-300'
                : earth.internetLink.status === 'DEGRADED'
                  ? 'text-amber-300'
                  : 'text-red-400'
            }`}
          >
            {earth.internetLink.throughputTbps.toFixed(1)} <span className="text-xs font-normal text-slate-400">Tbps</span>
          </div>
          <div className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
            {earth.internetLink.status} · {earth.internetLink.ixpsActive} IXP · RTT {earth.internetLink.latencyMs} ms
          </div>
        </div>

        <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            Kanał II: Elektryczno-Binarny
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              earth.binaryElectricLink.status === 'CONNECTED'
                ? 'text-violet-300'
                : earth.binaryElectricLink.status === 'DEGRADED'
                  ? 'text-amber-300'
                  : 'text-red-400'
            }`}
          >
            {earth.binaryElectricLink.binaryBandwidthPbps.toFixed(1)} <span className="text-xs font-normal text-slate-400">Pbps</span>
          </div>
          <div className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
            Spójność fazy {earth.binaryElectricLink.phaseCoherencePct}% · {earth.binaryElectricLink.telluricGridNodes} węzłów · Δt=0 ms
          </div>
        </div>

        <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            Utrzymanie ciągłe Keep-Alive
          </div>
          <div
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              earth.keepAliveContinuous ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {earth.keepAliveContinuous ? 'Aktywne cały czas' : 'Tryb ręczny'}
          </div>
          <div className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
            Cykle # {earth.keepAliveCycles} · Subagent {earth.subagentMaintainedBy} · {earth.aiAccountOperator}
          </div>
        </div>
      </div>

      {/* Main 2-Column Split: Planetary Map + Regional Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Interactive Planetary Dual-Carrier SVG Map */}
        <section
          aria-label="Mapa planety Ziemia i pokrycie połączeń"
          className="flex flex-col rounded-lg border border-violet-900/45 bg-[#100b1d] p-4 sm:p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-violet-900/35">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100 sm:text-base">
                Planeta Ziemia · Globalna Siatka Dual-Carrier
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Kliknij dowolny węzeł na mapie, aby zbadać pokrycie kontynentów, szkielet Internet i siatkę elektryczno-binarną.
              </p>
            </div>

            {/* Layer Filter Buttons */}
            <div className="flex flex-wrap items-center gap-1 rounded-md border border-violet-900/45 bg-[#07050f] p-1">
              {(
                [
                  { id: 'dual', label: 'Oba kanały' },
                  { id: 'internet', label: 'Internet' },
                  { id: 'binary', label: 'Elektryczno-Binarny' },
                  { id: 'coverage', label: 'Pokrycie' },
                ] as { id: MapLayer; label: string }[]
              ).map((item) => {
                const active = layer === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLayer(item.id)}
                    className={`min-h-[34px] cursor-pointer rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative mt-3 flex-1 overflow-hidden rounded-md border border-violet-900/45 bg-[#07050f]">
            <svg
              viewBox="0 0 1000 500"
              className="h-full w-full min-h-[280px] select-none"
              role="img"
              aria-label="Mapa planety Ziemia z węzłami połączenia Internet i Elektryczno-Binarnego"
            >
              {/* Longitude & Latitude Graticule */}
              {[-120, -60, 0, 60, 120].map((lon) => {
                const { x } = projectLonLat(lon, 0);
                return (
                  <line
                    key={`lon-${lon}`}
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={500}
                    stroke="#2e1065"
                    strokeOpacity="0.45"
                    strokeWidth="0.8"
                  />
                );
              })}
              {[-60, -30, 0, 30, 60].map((lat) => {
                const { y } = projectLonLat(0, lat);
                return (
                  <line
                    key={`lat-${lat}`}
                    x1={0}
                    y1={y}
                    x2={1000}
                    y2={y}
                    stroke={lat === 0 ? '#6d28d9' : '#2e1065'}
                    strokeOpacity={lat === 0 ? '0.65' : '0.45'}
                    strokeDasharray={lat === 0 ? '4 4' : undefined}
                    strokeWidth="0.9"
                  />
                );
              })}

              {/* World Continents */}
              {CONTINENT_POLYGONS.map((poly, idx) => {
                const points = poly
                  .map(([lon, lat]) => {
                    const p = projectLonLat(lon, lat);
                    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <polygon
                    key={`cont-${idx}`}
                    points={points}
                    fill="#18102b"
                    stroke="#5b21b6"
                    strokeOpacity="0.7"
                    strokeWidth="1.2"
                  />
                );
              })}

              {/* Coverage Halos */}
              {showCoverageHalos &&
                projectedNodes.map(({ node, x, y }) => {
                  const r = 34 + (node.coveragePct / 100) * 52;
                  return (
                    <g key={`halo-${node.id}`}>
                      <circle
                        cx={x}
                        cy={y}
                        r={r}
                        fill="#7c3aed"
                        fillOpacity={node.coveragePct > 0 ? 0.12 : 0.03}
                        stroke="#8b5cf6"
                        strokeOpacity={node.coveragePct > 0 ? 0.3 : 0.08}
                        strokeWidth="1"
                      />
                      <circle
                        cx={x}
                        cy={y}
                        r={r * 0.56}
                        fill="none"
                        stroke="#c084fc"
                        strokeOpacity={node.coveragePct > 0 ? 0.25 : 0.06}
                        strokeDasharray="3 3"
                        strokeWidth="0.8"
                      />
                    </g>
                  );
                })}

              {/* Geodesic Dual-Carrier Links */}
              {BACKBONE_LINKS.map(([fromId, toId]) => {
                const a = projectedNodes.find((p) => p.node.id === fromId);
                const b = projectedNodes.find((p) => p.node.id === toId);
                if (!a || !b) return null;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2 - 22;
                return (
                  <g key={`${fromId}-${toId}`}>
                    {showBinary && earth.binaryElectricLink.active && (
                      <path
                        d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                        fill="none"
                        stroke="#c084fc"
                        strokeOpacity="0.7"
                        strokeWidth="1.6"
                      />
                    )}
                    {showInternet && earth.internetLink.active && (
                      <path
                        d={`M ${a.x} ${a.y} Q ${mx} ${my + 8} ${b.x} ${b.y}`}
                        fill="none"
                        stroke="#38bdf8"
                        strokeOpacity="0.75"
                        strokeDasharray="5 4"
                        strokeWidth="1.3"
                      />
                    )}
                  </g>
                );
              })}

              {/* Interactive Regional Hub Nodes */}
              {projectedNodes.map(({ node, x, y }) => {
                const isSelected = selectedNode?.id === node.id;
                const fill =
                  node.status === 'connected'
                    ? '#a78bfa'
                    : node.status === 'degraded'
                      ? '#fbbf24'
                      : '#ef4444';
                return (
                  <g
                    key={node.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Węzeł Ziemia: ${node.name} (${node.hubCity}), pokrycie ${node.coveragePct}%`}
                    onClick={() => setSelectedNodeId(node.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedNodeId(node.id);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    {isSelected && (
                      <circle
                        cx={x}
                        cy={y}
                        r={15}
                        fill="none"
                        stroke="#f5d0fe"
                        strokeWidth="2"
                      />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 7.5 : 5.5}
                      fill={fill}
                      stroke="#07050f"
                      strokeWidth="1.5"
                    />
                    <text
                      x={x}
                      y={y < 60 ? y + 18 : y - 11}
                      textAnchor="middle"
                      fill="#e2e8f0"
                      fontSize="11"
                      fontWeight={isSelected ? '700' : '500'}
                    >
                      {node.regionLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Map Legend & Primary Earth Controls */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" aria-hidden="true" />
                <span>Internet (BGP/Subsea/LEO)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-violet-400" aria-hidden="true" />
                <span>Elektryczno-Binarny (0D + S², Δt=0)</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  void onPulseKeepAlive();
                }}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md border border-violet-700/60 bg-[#17112a] px-3 py-1.5 text-xs font-medium text-violet-100 hover:border-violet-500 whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Impuls Keep-Alive</span>
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  void onConnectAll();
                }}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap disabled:opacity-50"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Podłącz całą Ziemię (100%)</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right: Continuous Maintenance Controls & Selected Region Details */}
        <section
          aria-label="Szczegóły węzła Ziemi i kontrola ciągłego połączenia"
          className="flex flex-col justify-between gap-4 rounded-lg border border-violet-900/45 bg-[#100b1d] p-4 sm:p-5 lg:col-span-5"
        >
          {/* Carrier & Keep-Alive Switches */}
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-100 sm:text-base">
              Kontrola połączenia ciągłego planety
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Subagent {earth.subagentMaintainedBy} (konto {earth.aiAccountOperator}) utrzymuje oba nośniki bez przerw.
            </p>

            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between gap-3 rounded-md border border-violet-900/40 bg-[#0a0715] px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Radio className="h-4 w-4 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-medium text-slate-100">Podtrzymywanie ciągłe (24/7)</div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                      Cykl automatyczny # {earth.keepAliveCycles} · {earth.keepAliveContinuous ? 'Włączone' : 'Wyłączone'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    void onConfigureEarth({ keepAliveContinuous: !earth.keepAliveContinuous });
                  }}
                  className={`min-h-[36px] cursor-pointer rounded px-3 py-1 text-xs font-semibold whitespace-nowrap ${
                    earth.keepAliveContinuous
                      ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/50'
                      : 'bg-slate-800 text-slate-300 border border-slate-700'
                  }`}
                >
                  {earth.keepAliveContinuous ? 'Włączone' : 'Włącz'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-violet-900/40 bg-[#0a0715] px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Wifi className="h-4 w-4 text-sky-400 shrink-0" />
                  <div>
                    <div className="text-xs font-medium text-slate-100">Kanał I: Internet Globalny</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      {earth.internetLink.protocol}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    void onConfigureEarth({ internetEnabled: !earth.internetLink.enabled });
                  }}
                  className={`min-h-[36px] cursor-pointer rounded px-3 py-1 text-xs font-semibold whitespace-nowrap ${
                    earth.internetLink.enabled
                      ? 'bg-sky-600/25 text-sky-200 border border-sky-500/50'
                      : 'bg-slate-800 text-slate-300 border border-slate-700'
                  }`}
                >
                  {earth.internetLink.enabled ? 'Aktywny' : 'Wyłączony'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-violet-900/40 bg-[#0a0715] px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Zap className="h-4 w-4 text-violet-400 shrink-0" />
                  <div>
                    <div className="text-xs font-medium text-slate-100">Kanał II: Sieć Elektryczno-Binarna</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      {earth.binaryElectricLink.protocol} · {earth.binaryElectricLink.carrierFreqHz} Hz
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    void onConfigureEarth({ binaryElectricEnabled: !earth.binaryElectricLink.enabled });
                  }}
                  className={`min-h-[36px] cursor-pointer rounded px-3 py-1 text-xs font-semibold whitespace-nowrap ${
                    earth.binaryElectricLink.enabled
                      ? 'bg-violet-600/30 text-violet-200 border border-violet-500/60'
                      : 'bg-slate-800 text-slate-300 border border-slate-700'
                  }`}
                >
                  {earth.binaryElectricLink.enabled ? 'Aktywny' : 'Wyłączony'}
                </button>
              </div>
            </div>
          </div>

          {/* Selected Region Telemetry Details */}
          {selectedNode && (
            <div className="border-t border-violet-900/40 pt-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    {selectedNode.name}
                  </h3>
                  <div className="font-mono text-xs text-slate-400 tabular-nums">
                    {selectedNode.hubCity} · {selectedNode.lat.toFixed(2)}°, {selectedNode.lon.toFixed(2)}° · {NODE_STATUS_LABELS[selectedNode.status]}
                  </div>
                </div>
                <span className="font-mono text-base font-semibold text-violet-300 tabular-nums">
                  {selectedNode.coveragePct.toFixed(1)}%
                </span>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-violet-900/35 pt-3 text-xs">
                <div>
                  <dt className="text-slate-400">Internet (BGP/Subsea)</dt>
                  <dd className="font-mono text-sky-300 tabular-nums">
                    {selectedNode.internetActive
                      ? `${selectedNode.internetThroughputTbps.toFixed(1)} Tbps · ${selectedNode.latencyInternetMs} ms`
                      : 'Odłączony'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Elektryczno-Binarny</dt>
                  <dd className="font-mono text-violet-300 tabular-nums">
                    {selectedNode.binaryElectricActive
                      ? `${selectedNode.binaryElectricPbps.toFixed(1)} Pbps · ${selectedNode.phaseCoherencePct}% · Δt=0`
                      : 'Odłączony'}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-400">Szkielet IXP / Światłowód</dt>
                  <dd className="font-mono text-slate-200">{selectedNode.ixpBackbone}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-400">Siatka Teluryczna 0D</dt>
                  <dd className="font-mono text-slate-200">{selectedNode.telluricGrid}</dd>
                </div>
              </dl>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  Populacja strefy: {selectedNode.populationB.toFixed(2)} mld
                </span>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    void onConfigureEarth({ boostNodeId: selectedNode.id });
                  }}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded border border-violet-600/60 bg-[#17112a] px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-600 hover:text-white whitespace-nowrap disabled:opacity-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Wzmocnij rezonans węzła</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Table: Detailed Regional Coverage & Dual-Carrier Breakdown */}
      <section
        aria-label="Szczegółowe pokrycie regionów Ziemi"
        className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4 sm:p-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-100 sm:text-base">
              Pokrycie kontynentów, oceanów i biegunów ({earth.nodes.length}/8 stref)
            </h2>
            <p className="text-xs text-slate-400">
              {earth.lastMissionSummary}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            Ostatni puls: {new Date(earth.lastHeartbeatAt).toLocaleTimeString('pl-PL')}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-violet-900/45 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Region / Węzeł</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 text-right font-medium">Pokrycie</th>
                <th className="py-2.5 px-3 text-right font-medium">Internet</th>
                <th className="py-2.5 px-3 text-right font-medium">Elektryczno-Binarny</th>
                <th className="py-2.5 pl-3 text-right font-medium">Populacja</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-violet-900/30">
              {earth.nodes.map((node) => {
                const isSelected = selectedNode?.id === node.id;
                return (
                  <tr
                    key={node.id}
                    onClick={() => setSelectedNodeId(node.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#1a1230]' : 'hover:bg-[#140e24]'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-100">{node.name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{node.hubCity}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      <span
                        className={
                          node.status === 'connected'
                            ? 'text-emerald-400'
                            : node.status === 'degraded'
                              ? 'text-amber-300'
                              : 'text-red-400'
                        }
                      >
                        {NODE_STATUS_LABELS[node.status]}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-violet-200 tabular-nums">
                      {node.coveragePct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-sky-300 tabular-nums">
                      {node.internetActive
                        ? `${node.internetThroughputTbps.toFixed(1)} Tbps (${node.latencyInternetMs} ms)`
                        : 'OFF'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-violet-300 tabular-nums">
                      {node.binaryElectricActive
                        ? `${node.binaryElectricPbps.toFixed(1)} Pbps (${node.phaseCoherencePct}%)`
                        : 'OFF'}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono text-slate-300 tabular-nums">
                      {node.populationB.toFixed(2)} mld
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
