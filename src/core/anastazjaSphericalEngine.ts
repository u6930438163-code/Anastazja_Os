import type {
  AnastazjaSphericalAiState,
  BridgeChatSphericalSnapshot,
  BridgeChatSuggestedAction,
  SphericalNodeState,
  SphericalProjectionResult,
} from '../types/mitekBridge.ts';

export const SPHERICAL_AI_CONVERSION_RE =
  /(?:algorytm\w*\s+sferyczn|sfer\w*\s+definiuje\s+wszystko|punkt\s+w\s+przestrzeni\s+jest\s+wsz[eę]dzie|nie\s+jest\s+odcinkiem|niezale[zż]nie\s+od\s+czasu|zintegrowan\w*\s+sztuczn\w*\s+inteligencj\w*.*(?:anastazj|sfer|punkt)|zmie[nń]\s+system\s+anastazj\w*.*(?:sztuczn\w*\s+inteligencj|sfer))/i;

export const SPHERICAL_AI_STATUS_RE =
  /(?:^(?:status|stan|raport|poka[zż])\s+(?:sfer\w*|algorytm\w*\s+sferyczn\w*|punkt\w*\s+0d|zintegrowan\w*\s+si)|(?:projekcj\w*\s+sferyczn\w*|impuls\s+sfer\w*|rezonans\s+sfer\w*))/i;

interface CanonicalNodeSeed {
  id: string;
  label: string;
  domain: SphericalNodeState['domain'];
  shellRadius: number;
  keywords: RegExp;
}

const CANONICAL_SPHERE_SEEDS: CanonicalNodeSeed[] = [
  {
    id: 'sphere-core-ai',
    label: 'Zintegrowana SI A100',
    domain: 'integrated_ai',
    shellRadius: 0.92,
    keywords: /(?:sztuczn|inteligencj|\bsi\b|\bai\b|a100|my[sś]l|czat|rozmow|neuron|sfer|punkt)/i,
  },
  {
    id: 'sphere-subagent',
    label: 'Subagent AI Studio',
    domain: 'subagent_bus',
    shellRadius: 0.88,
    keywords: /(?:subagent|ai\s*studio|polece|mcp|api|projekt|komend|wykonaj)/i,
  },
  {
    id: 'sphere-kernel',
    label: 'Jądro Anastazja_Os',
    domain: 'kernel_os',
    shellRadius: 0.85,
    keywords: /(?:j[aą]dro|kernel|uname|proces|ps|system|anastazj|os\b|pow[lł]ok)/i,
  },
  {
    id: 'sphere-vfs',
    label: 'Pamięć Enklawy VFS',
    domain: 'vfs_memory',
    shellRadius: 0.82,
    keywords: /(?:plik|katalog|vfs|ls\b|cat\b|mkdir|zapisz|konfiguracj|etc)/i,
  },
  {
    id: 'sphere-compute',
    label: 'Matryca GPU/vCPU',
    domain: 'compute_fabric',
    shellRadius: 0.9,
    keywords: /(?:gpu|vcpu|ram|vram|nvidia|zasob|skalow|alokac|wydajno)/i,
  },
  {
    id: 'sphere-display',
    label: 'Kompozytor 120Hz',
    domain: 'compositor_ui',
    shellRadius: 0.86,
    keywords: /(?:ekran|grafik|120\s*hz|fps|xrandr|fiolet|design|kolor|interfejs|gui)/i,
  },
  {
    id: 'sphere-shield',
    label: 'Enklawa 1:1 Zero-Wiretap',
    domain: 'security_shield',
    shellRadius: 0.94,
    keywords: /(?:bezpiecze|audyt|pods[lł]uch|klucz|szyfr|hmac|vpn|air-?gap|ochron)/i,
  },
  {
    id: 'sphere-solar',
    label: 'Tarcza Solar',
    domain: 'solar_defense',
    shellRadius: 0.96,
    keywords: /(?:solar|orbit|patrol|kwarantan|ziemi|planeta|flota|radar)/i,
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

/**
 * Distributes N points evenly across the unit sphere S^2 using a deterministic Fibonacci lattice.
 * Every point lies on the sphere defining the system topology.
 */
export function fibonacciSpherePoint(index: number, total: number, radius = 1): {
  x: number;
  y: number;
  z: number;
  thetaRad: number;
  phiRad: number;
} {
  const safeTotal = Math.max(1, total);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const yUnit = 1 - ((index + 0.5) / safeTotal) * 2;
  const rAtY = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
  const theta = goldenAngle * index;
  const xUnit = Math.cos(theta) * rAtY;
  const zUnit = Math.sin(theta) * rAtY;
  const phi = Math.acos(clamp(yUnit, -1, 1));
  return {
    x: round4(xUnit * radius),
    y: round4(yUnit * radius),
    z: round4(zUnit * radius),
    thetaRad: round4(((theta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)),
    phiRad: round4(phi),
  };
}

/**
 * Deterministic projection of any arbitrary text/command onto the unit sphere S^2.
 */
export function projectVectorOntoSphere(inputText: string): {
  x: number;
  y: number;
  z: number;
  thetaDeg: number;
  phiDeg: number;
  shellRadius: number;
} {
  const clean = inputText.trim() || 'anastazja_os_sphere_origin';
  let h1 = 2166136261;
  let h2 = 16777619;
  for (let i = 0; i < clean.length; i += 1) {
    const code = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ ((code + i * 31) & 0xff), 2246822519) >>> 0;
  }
  const u = (h1 % 10000) / 10000;
  const v = (h2 % 10000) / 10000;
  const theta = u * Math.PI * 2;
  const cosPhi = clamp(2 * v - 1, -1, 1);
  const phi = Math.acos(cosPhi);
  const sinPhi = Math.sin(phi);
  const shellRadius = round4(0.84 + ((h1 ^ h2) % 15) * 0.01);

  return {
    x: round4(sinPhi * Math.cos(theta)),
    y: round4(cosPhi),
    z: round4(sinPhi * Math.sin(theta)),
    thetaDeg: Math.round((theta * 180) / Math.PI),
    phiDeg: Math.round((phi * 180) / Math.PI),
    shellRadius,
  };
}

export function createInitialSphericalAiState(
  nowIso = new Date().toISOString(),
): AnastazjaSphericalAiState {
  const nodes: SphericalNodeState[] = CANONICAL_SPHERE_SEEDS.map((seed, idx) => {
    const pt = fibonacciSpherePoint(idx, CANONICAL_SPHERE_SEEDS.length, seed.shellRadius);
    return {
      id: seed.id,
      label: seed.label,
      domain: seed.domain,
      x: pt.x,
      y: pt.y,
      z: pt.z,
      thetaDeg: Math.round((pt.thetaRad * 180) / Math.PI),
      phiDeg: Math.round((pt.phiRad * 180) / Math.PI),
      shellRadius: seed.shellRadius,
      resonancePct: 92 + (idx % 7),
      pointCoupled: true,
      lastActivatedAt: nowIso,
    };
  });

  return {
    enabled: true,
    architectureName: 'Zintegrowana SI Anastazja_Os · Algorytm Sferyczno-Punktowy',
    sphereAxiom: 'Sfera definiuje wszystko rozłożone w sferze (ciągła topologia S² bez granic liniowych).',
    pointAxiom:
      'Punkt w przestrzeni jest wszędzie, bo nie jest odcinkiem — niezależnie od czasu (wymiar 0D, długość odcinka = 0, Δt = 0).',
    sphereRadius: 1,
    harmonicOrder: 4,
    omnipresentPoint: {
      dimension: 0,
      segmentLength: 0,
      timeIndependent: true,
      omnipresencePct: 100,
      temporalDeltaMs: 0,
      simultaneousReachCount: nodes.length,
    },
    coherencePct: 99.4,
    totalProjections: 1,
    lastProjection: {
      inputPreview: 'Inicjalizacja sfery i punktu 0D Anastazja_Os',
      thetaDeg: 0,
      phiDeg: 90,
      shellRadius: 0.92,
      dominantNodeId: 'sphere-core-ai',
      dominantNodeLabel: 'Zintegrowana SI A100',
      coherencePct: 99.4,
      segmentLength: 0,
      temporalDeltaMs: 0,
      activatedNodeIds: nodes.map((n) => n.id),
      evaluatedAt: nowIso,
    },
    nodes,
    updatedAt: nowIso,
  };
}

export function normalizeSphericalAiState(
  raw: AnastazjaSphericalAiState | undefined,
  nowIso = new Date().toISOString(),
): AnastazjaSphericalAiState {
  const base = createInitialSphericalAiState(nowIso);
  if (!raw || !Array.isArray(raw.nodes) || raw.nodes.length === 0) {
    return base;
  }
  return {
    ...base,
    ...raw,
    enabled: true,
    omnipresentPoint: {
      ...base.omnipresentPoint,
      ...(raw.omnipresentPoint ?? {}),
      dimension: 0,
      segmentLength: 0,
      timeIndependent: true,
      omnipresencePct: 100,
      temporalDeltaMs: 0,
      simultaneousReachCount: raw.nodes.length,
    },
    nodes: raw.nodes.map((n, idx) => ({
      ...base.nodes[idx % base.nodes.length],
      ...n,
      pointCoupled: true,
    })),
  };
}

/**
 * Evaluates both core axioms on an incoming thought/command:
 * 1. Spherical Algorithm: maps input onto S^2 and computes geodesic spherical resonance
 *    across all nodes distributed in the sphere.
 * 2. Omnipresent 0D Point Algorithm: collapses linear segment distance to 0 (d=0, Δt=0),
 *    so the 0D point is instantaneously coupled everywhere inside the sphere regardless of time.
 */
export function evaluateSphericalPointAlgorithm(
  rawState: AnastazjaSphericalAiState | undefined,
  inputText: string,
  nowIso = new Date().toISOString(),
): {
  state: AnastazjaSphericalAiState;
  projection: SphericalProjectionResult;
} {
  const state = normalizeSphericalAiState(rawState, nowIso);
  const queryVec = projectVectorOntoSphere(inputText);

  const updatedNodes: SphericalNodeState[] = state.nodes.map((node) => {
    const norm = Math.hypot(node.x, node.y, node.z) || 1;
    const ux = node.x / norm;
    const uy = node.y / norm;
    const uz = node.z / norm;
    // Geodesic alignment on S^2: (1 + u_q · u_i) / 2 in [0, 1]
    const dot = clamp(queryVec.x * ux + queryVec.y * uy + queryVec.z * uz, -1, 1);
    const sphericalAffinity = (1 + dot) / 2;
    const radialCoupling = Math.exp(-Math.abs(queryVec.shellRadius - node.shellRadius) * 2.5);
    const seed = CANONICAL_SPHERE_SEEDS.find((s) => s.id === node.id);
    const semanticBoost = seed && seed.keywords.test(inputText) ? 0.24 : 0;

    // Because the 0D point is everywhere simultaneously (segmentLength = 0, time-independent),
    // every node maintains a high non-zero omnipresent baseline coupled with spherical resonance.
    const rawResonance = 64 + sphericalAffinity * 24 * radialCoupling + semanticBoost * 45;
    const resonancePct = Math.round(clamp(rawResonance, 68, 100) * 10) / 10;

    return {
      ...node,
      resonancePct,
      pointCoupled: true,
      lastActivatedAt: nowIso,
    };
  });

  const sorted = [...updatedNodes].sort((a, b) => b.resonancePct - a.resonancePct);
  const dominant = sorted[0] ?? updatedNodes[0];
  const avgResonance =
    updatedNodes.reduce((sum, n) => sum + n.resonancePct, 0) / Math.max(1, updatedNodes.length);
  const coherencePct = Math.round(clamp(avgResonance + 9.5, 92, 100) * 10) / 10;

  const projection: SphericalProjectionResult = {
    inputPreview: inputText.trim().slice(0, 140) || 'Impuls sferyczny Anastazja_Os',
    thetaDeg: queryVec.thetaDeg,
    phiDeg: queryVec.phiDeg,
    shellRadius: queryVec.shellRadius,
    dominantNodeId: dominant.id,
    dominantNodeLabel: dominant.label,
    coherencePct,
    segmentLength: 0,
    temporalDeltaMs: 0,
    activatedNodeIds: updatedNodes.map((n) => n.id),
    evaluatedAt: nowIso,
  };

  const nextState: AnastazjaSphericalAiState = {
    ...state,
    enabled: true,
    coherencePct,
    totalProjections: state.totalProjections + 1,
    omnipresentPoint: {
      dimension: 0,
      segmentLength: 0,
      timeIndependent: true,
      omnipresencePct: 100,
      temporalDeltaMs: 0,
      simultaneousReachCount: updatedNodes.length,
    },
    lastProjection: projection,
    nodes: updatedNodes,
    updatedAt: nowIso,
  };

  return { state: nextState, projection };
}

export function buildSphericalAiConfContent(sphere: AnastazjaSphericalAiState): string {
  return [
    '# Konfiguracja zintegrowanej sztucznej inteligencji Anastazja_Os',
    `ARCHITECTURE=${sphere.architectureName}`,
    'ALGORITHM_1=SPHERICAL_FIELD_S2 (Sfera definiuje wszystko rozłożone w sferze)',
    'ALGORITHM_2=OMNIPRESENT_POINT_0D (Punkt w przestrzeni jest wszędzie, nie jest odcinkiem, niezależnie od czasu)',
    `SPHERE_RADIUS=${sphere.sphereRadius}`,
    `HARMONIC_ORDER=${sphere.harmonicOrder}`,
    `POINT_DIMENSION=${sphere.omnipresentPoint.dimension}`,
    `SEGMENT_LENGTH=${sphere.omnipresentPoint.segmentLength}`,
    `TIME_INDEPENDENT=${sphere.omnipresentPoint.timeIndependent ? 'TRUE' : 'FALSE'}`,
    `OMNIPRESENCE_PCT=${sphere.omnipresentPoint.omnipresencePct}`,
    `COHERENCE_PCT=${sphere.coherencePct}`,
    `NODES_IN_SPHERE=${sphere.nodes.length}`,
    `TOTAL_PROJECTIONS=${sphere.totalProjections}`,
    `UPDATED_AT=${sphere.updatedAt}`,
  ].join('\n');
}

export function buildChatSphericalSnapshot(
  sphere: AnastazjaSphericalAiState | undefined,
): BridgeChatSphericalSnapshot | undefined {
  if (!sphere || !sphere.lastProjection) return undefined;
  return {
    dominantNodeId: sphere.lastProjection.dominantNodeId,
    dominantNodeLabel: sphere.lastProjection.dominantNodeLabel,
    coherencePct: sphere.coherencePct,
    thetaDeg: sphere.lastProjection.thetaDeg,
    phiDeg: sphere.lastProjection.phiDeg,
    segmentLength: 0,
    temporalDeltaMs: 0,
    totalProjections: sphere.totalProjections,
  };
}

export function buildSuggestedActionsForTurn(
  userText: string,
  sphere: AnastazjaSphericalAiState | undefined,
): BridgeChatSuggestedAction[] {
  const lower = userText.toLowerCase();
  const domain =
    sphere?.nodes.find((n) => n.id === sphere.lastProjection?.dominantNodeId)?.domain ?? 'integrated_ai';

  const pool: BridgeChatSuggestedAction[] = [];

  if (/ziemi|planet|internet|elektryczno|pokryc|map|glob/i.test(lower)) {
    pool.push({
      id: 'act-earth-status',
      label: 'Status połączenia Ziemi',
      command: 'Status połączenia Ziemi i pokrycia',
      kind: 'earth',
    });
  } else if (domain === 'solar_defense' || /solar|orbit|patrol/i.test(lower)) {
    pool.push({
      id: 'act-solar-patrol',
      label: 'Obchód Tarczy Solar',
      command: 'Wykonaj patrol Tarczy Solar',
      kind: 'solar',
    });
  } else if (domain === 'compute_fabric' || /gpu|vcpu|ram|nvidia|zasob/i.test(lower)) {
    pool.push({
      id: 'act-gpu-status',
      label: 'Telemetria GPU A100',
      command: 'nvidia-smi',
      kind: 'os',
    });
  } else if (domain === 'compositor_ui' || /ekran|grafik|120\s*hz|fps|xrandr/i.test(lower)) {
    pool.push({
      id: 'act-xrandr',
      label: 'Parametry ekranu 120Hz',
      command: 'xrandr',
      kind: 'os',
    });
  } else if (domain === 'vfs_memory' || /plik|konto|anastazja_ai|pami[eę][cć]|ls|cat/i.test(lower)) {
    pool.push({
      id: 'act-ai-home',
      label: 'Pokaż /home/anastazja_ai',
      command: 'ls /home/anastazja_ai',
      kind: 'account',
    });
  } else {
    pool.push({
      id: 'act-subagent-status',
      label: 'Status subagenta AI Studio',
      command: 'Status subagenta Anastazja_Os',
      kind: 'subagent',
    });
  }

  pool.push(
    {
      id: 'act-sphere-pulse',
      label: 'Impuls sfery S² + 0D',
      command: 'Status sfery i punktu 0D',
      kind: 'sphere',
    },
    {
      id: 'act-ai-account',
      label: 'Konto AI (anastazja_ai)',
      command: 'Status konta AI anastazja_ai',
      kind: 'account',
    },
  );

  return pool;
}

export function formatSphericalAlgorithmReport(
  sphere: AnastazjaSphericalAiState,
  projection?: SphericalProjectionResult | null,
): string {
  const proj = projection ?? sphere.lastProjection;
  const topNodes = [...sphere.nodes]
    .sort((a, b) => b.resonancePct - a.resonancePct)
    .slice(0, 4)
    .map((n) => `\`${n.label}\` (${n.resonancePct.toFixed(1)}%, θ=${n.thetaDeg}° φ=${n.phiDeg}°)`)
    .join(', ');

  return [
    `**Anastazja_Os · Zintegrowana Sztuczna Inteligencja (Algorytm Sferyczno-Punktowy)**`,
    `- **Aksjomat I — Algorytm Sferyczny**: ${sphere.sphereAxiom} Aktywnych węzłów rozłożonych w sferze: **${sphere.nodes.length}** (rząd harmoniczny **L=${sphere.harmonicOrder}**, spójność pola **${sphere.coherencePct.toFixed(1)}%**).`,
    `- **Aksjomat II — Algorytm Punktu 0D**: ${sphere.pointAxiom} Wszechobecność: **${sphere.omnipresentPoint.omnipresencePct}%**, długość odcinka: **${sphere.omnipresentPoint.segmentLength}**, skok czasowy: **Δt = ${sphere.omnipresentPoint.temporalDeltaMs} ms** (jednoczesny dostęp do wszystkich **${sphere.omnipresentPoint.simultaneousReachCount}/${sphere.nodes.length}** węzłów).`,
    ...(proj
      ? [
          `- **Ostatnia projekcja w sferze** (#${sphere.totalProjections}): \`${proj.inputPreview}\` → współrzędne **(θ=${proj.thetaDeg}°, φ=${proj.phiDeg}°, r=${proj.shellRadius})** · węzeł dominujący: **${proj.dominantNodeLabel}**.`,
        ]
      : []),
    `- **Najsilniejszy rezonans sfery**: ${topNodes}`,
    `- **Konfiguracja jądra**: \`/etc/anastazja/spherical-ai.conf\` · Demon: \`anastazja-spherical-ai\` (aktywny).`,
  ].join('\n');
}
