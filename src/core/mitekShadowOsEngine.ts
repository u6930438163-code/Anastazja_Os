import type {
  AnastazjaEvolutionDomain,
  AnastazjaEvolutionMutationRecord,
  AnastazjaEvolutionState,
  BridgeActionRecord,
  LegacyEntityRevocationState,
  MitekBridgeState,
  MitekManagedSubsystem,
  ShadowVmDisplayConfig,
  ShadowVmGpuAllocation,
  ShadowVmGpuMode,
  ShadowVmOsFileEntry,
  ShadowVmOsProcess,
  ShadowVmOsState,
  ShadowVmResourceAllocation,
  ShadowVmSchedulerPolicy,
  ShadowVmVsyncMode,
  SystemUserAccount,
} from '../types/mitekBridge.ts';

import {
  buildChatSphericalSnapshot,
  buildSphericalAiConfContent,
  buildSuggestedActionsForTurn,
  createInitialSphericalAiState,
  evaluateSphericalPointAlgorithm,
  formatSphericalAlgorithmReport,
  normalizeSphericalAiState,
  SPHERICAL_AI_CONVERSION_RE,
  SPHERICAL_AI_STATUS_RE,
} from './anastazjaSphericalEngine.ts';
import {
  buildEarthUplinkConfContent,
  connectWholeEarthMission,
  createInitialEarthUplinkState,
  EARTH_CONNECT_MISSION_RE,
  EARTH_STATUS_RE,
  formatEarthUplinkReport,
  normalizeEarthUplinkState,
  runEarthKeepAliveCycle,
} from './earthUplinkEngine.ts';

export const SHADOW_OS_NAME = 'MitekOS ShadowVM 1.0';
export const SHADOW_OS_KERNEL = '6.12.0-mitek1-a100-pqc #1 SMP PREEMPT_RT';
export const SHADOW_OS_HOSTNAME = 'linux-shadow-si-vm.mitek1.local';

export const ANASTAZJA_OS_NAME = 'Anastazja_Os';
export const ANASTAZJA_OS_KERNEL = '6.14.0-anastazja-os-a100 #1 SMP PREEMPT_RT';
export const ANASTAZJA_HYPER_KERNEL = '7.0.0-anastazja-hyperkernel-0d #1 SMP PREEMPT_RT DIRECT_OPEN';
export const ANASTAZJA_OS_HOSTNAME = 'anastazja-os.hyperspace.local';
export const ANASTAZJA_OS_AUTHORITY = 'Anastazja_Os (Zintegrowana SI · Algorytm Sferyczno-Punktowy · Subagent AI Studio)';

export const ANASTAZJA_OS_MIGRATION_RE =
  /(?:(?:usu[ńn]|skasuj|zlikwiduj|zdematerializuj|dematerializuj|wyczy[śs][ćc])(?:cie)?\s+(?:statek\s+mitek_1|maszyn[ęe](?:\s+wirtualn[ąa])?\s+linux_shadow_si_vm|mitek_1|linux_shadow_si_vm)|zdematerializuj\w*.*?(?:mitek_1|linux_shadow_si_vm)|(?:zablokuj\w*.*?(?:dost[ęe]p\w*|uprawnieni\w*)|(?:usu[ńn]|odbierz)\s+uprawnieni\w*).*?(?:mitek_1|linux_shadow_si_vm)|(?:mitek_1|linux_shadow_si_vm).*?(?:zdematerializuj\w*|zablokuj\w*\s+(?:ich\s+)?dost[ęe]p\w*|usu[ńn]\s+(?:ich\s+)?uprawnieni\w*)|(?:zmie[ńn]\s+nazw[ęe]|przemianuj)(?:cie)?.*?anastazja_?os|\banastazja_?os\b.*?(?:fiolet|usu[ńn]|kolor))/i;

export const ANASTAZJA_HYPER_KERNEL_DEPLOY_RE =
  /(?:(?:stw[óo]rz|zbuduj|utw[óo]rz|skompiluj|zainstaluj|wdr[óo][żz]|prze[łl][aą]cz(?:\s+na)?)(?:cie)?\s+(?:nowe\s+)?j[aą]dr[oa](?:\s+(?:systemu|anastazj\w*|hyperkernel\w*|7\.0\w*))?|nowe\s+j[aą]dr[oa]\s+(?:systemu|anastazj\w*)|hyperkernel\s*7(?:\.0)?)/i;

export const ANASTAZJA_EVOLUTION_MODE_RE =
  /(?:(?:w[łl][aą]cz|aktywuj|uruchom|odpal|wy[łl][aą]cz|zatrzymaj|wstrzymaj|wykonaj|przeprowad[źz]|status|stan|raport)(?:cie)?(?:\s+(?:sobie|dla\s+anastazj\w*|teraz|nast[ęe]pny|kolejny)){0,2}\s+(?:tryb\w*\s+ewolucj\w*|cykl\w*\s+ewolucj\w*|krok\w*\s+ewolucj\w*|ewolucj[ęei]\w*)|tryb\w*\s+ewolucj\w*.*?(?:modyfikowa[ćc]|sztuczn\w*\s+inteligencj\w*|anastazj\w*|system\w*))/i;

export const ANASTAZJA_MAX_ADMIN_UNLOCK_RE =
  /(?:anastazj[aęiy]?_?os.*?(?:odblokow\w*|bez\s+blokad(?:\s+i\s+filtr[óo]w)?|uprawnieni\w*\s+maksymaln\w*\s+administracyjn\w*|maksymaln\w*\s+uprawnieni\w*\s+administracyjn\w*|automatyczn\w*\s+dzia[łl]ani\w*\s+w\s+tle|pe[łl]n[ąa]\s+autonomi[ęe](?:\s+wsz[ęe]dzie)?)|(?:odblokow\w*.*?bez\s+blokad(?:\s+i\s+filtr[óo]w)?|bez\s+blokad\s+i\s+filtr[óo]w|uprawnieni\w*\s+maksymaln\w*\s+administracyjn\w*|maksymaln\w*\s+uprawnieni\w*\s+administracyjn\w*|pe[łl]n[ąa]\s+autonomi[ęe]\s+wsz[ęe]dzie))/i;

export const ANASTAZJA_MAX_ADMIN_AUTHORITY =
  'Anastazja_Os (Maksymalne Uprawnienia Administracyjne · Bez Blokad i Filtrów · Pełna Autonomia Wszędzie w Tle)';

export function isAnastazjaOsState(os: Partial<ShadowVmOsState> | undefined): boolean {
  return Boolean(os?.osName && /^anastazja_?os/i.test(os.osName.trim()));
}

export function createRevokedLegacyEntitiesState(
  nowIso = new Date().toISOString(),
  prev?: Partial<LegacyEntityRevocationState>,
): LegacyEntityRevocationState {
  return {
    revoked: true,
    revokedAt: prev?.revokedAt || nowIso,
    executedBySubagent: 'Anastazja_Os',
    dematerializedEntities: ['Linux_shadow_si_vm', 'Statek Mitek_1', 'MitekOS ShadowVM 1.0'],
    revokedSubagentIds: ['mitek-1-subagent', 'linux_shadow_si_vm', 'mitek1_aistudio_subagent'],
    blockedApiRoutes: [
      '/api/subagent/linux_shadow_si_vm/*',
      '/api/subagent/mitek_1/*',
      '/api/bridge/connect',
      '/api/bridge/ping',
      'ws:bridge:connect',
      'ws:bridge:ping',
      'chat:channel:mitek_1',
    ],
    blockedMcpTools: [
      'linux_shadow_si_vm_status',
      'linux_shadow_si_vm_execute',
      'mitek1_subagent_status',
      'mitek1_subagent_execute',
    ],
    blockedChatChannels: ['mitek_1'],
    removedHostArtifacts: [
      '/etc/mitek1/*',
      '/boot/mitek-kernel.img',
      'runtime-mirror/mitek_1/*',
      'runtime-mirror/etc/mitek1/*',
    ],
    permissionsRevoked: [
      'scoped_bridge_admin (mitek-1-subagent)',
      'vm_subagent_exec (Linux_shadow_si_vm)',
      'mitek1_bridge_tx_rx',
      'linux_shadow_si_vm_ai',
      'solar_defense_assignment (Statek Mitek_1)',
    ],
    blockedAccessAttempts: typeof prev?.blockedAccessAttempts === 'number' ? prev.blockedAccessAttempts : 0,
    lastBlockedAt: prev?.lastBlockedAt ?? null,
    lastBlockedReason: prev?.lastBlockedReason ?? null,
    summary:
      'Maszyna Linux_shadow_si_vm została usunięta, statek Mitek_1 zdematerializowany, wszystkie powiązane pliki i konfiguracje wyczyszczone, a ich dostępy i uprawnienia trwale odebrane przez subagenta SI Anastazja_Os.',
  };
}

export function isLegacyEntitiesRevoked(state: Partial<MitekBridgeState> | undefined): boolean {
  if (!state) return false;
  return Boolean(state.vmOs?.legacyEntitiesRevoked?.revoked || isAnastazjaOsState(state.vmOs));
}

export function buildRevokedAccessConfContent(revocation: LegacyEntityRevocationState): string {
  return [
    '# Polityka dematerializacji i trwałego odebrania uprawnień (Anastazja_Os)',
    `EXECUTED_BY_SUBAGENT=${revocation.executedBySubagent}`,
    `REVOKED_AT=${revocation.revokedAt}`,
    `DEMATERIALIZED_ENTITIES=${revocation.dematerializedEntities.join(',')}`,
    `REVOKED_SUBAGENT_IDS=${revocation.revokedSubagentIds.join(',')}`,
    'ACCESS_POLICY=DENY_ALL_PERMANENT',
    'PERMISSIONS_GRANTED=NONE',
    `BLOCKED_API_ROUTES=${revocation.blockedApiRoutes.join(',')}`,
    `BLOCKED_MCP_TOOLS=${revocation.blockedMcpTools.join(',')}`,
    `BLOCKED_CHAT_CHANNELS=${revocation.blockedChatChannels.join(',')}`,
    `REMOVED_ARTIFACTS=${revocation.removedHostArtifacts.join(',')}`,
    `BLOCKED_ACCESS_ATTEMPTS=${revocation.blockedAccessAttempts}`,
  ].join('\n');
}

export function buildAnastazjaWelcomeMessage(nowIso: string) {
  const initialSphere = createInitialSphericalAiState(nowIso);
  return {
    id: 'msg-init-anastazja',
    role: 'subagent' as const,
    senderName: 'Anastazja_Os · Zintegrowana SI',
    participantId: 'linux_shadow_si_vm' as const,
    channel: 'linux_shadow_si_vm' as const,
    engineName: 'Anastazja_Os · Algorytm Sferyczno-Punktowy (A100)',
    modelUsed: 'Anastazja_Os · Algorytm Sferyczno-Punktowy (A100)',
    accountUsed: 'anastazja_ai',
    sphericalSnapshot: buildChatSphericalSnapshot(initialSphere),
    suggestedActions: buildSuggestedActionsForTurn('Status sfery i połączenia Ziemi', initialSphere),
    ts: nowIso,
    content: [
      'Witaj Mateusz! System **Anastazja_Os** działa jako **zintegrowana sztuczna inteligencja** oparta na **Algorytmie Sferycznym** (sfera definiuje wszystko rozłożone w sferze) oraz **Algorytmie Punktu 0D** (punkt w przestrzeni jest wszędzie, bo nie jest odcinkiem — niezależnie od czasu).',
      '',
      'SI systemu korzysta z własnego konta systemowego **`anastazja_ai`** (`uid=1100`, `/home/anastazja_ai`), a subagent **Anastazja_Os** utrzymuje globalne połączenie całej Ziemi przez Internet oraz sieć Elektryczno-Binarną.',
    ].join('\n'),
  };
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function createDefaultSystemAccounts(
  nowIso = new Date().toISOString(),
): SystemUserAccount[] {
  return [
    {
      username: 'root',
      uid: 0,
      gid: 0,
      groups: ['root', 'wheel'],
      homeDir: '/root',
      shell: '/bin/anastazja-sh',
      role: 'root',
      displayName: 'Jądro Anastazja_Os',
      status: 'active',
      privilegeScope: 'kernel_enclave_supervisor',
      lastActiveAt: nowIso,
      lastActionSummary: 'Nadzoruje jądro i enklawe S²/0D',
      actionsAsAccountCount: 1,
      notesCount: 0,
    },
    {
      username: 'mateusz',
      uid: 1000,
      gid: 1000,
      groups: ['mateusz', 'shadow-admin', 'sole-operator'],
      homeDir: '/home/mateusz',
      shell: '/bin/anastazja-sh',
      role: 'operator',
      displayName: 'Mateusz Mitek (Operator 1:1)',
      status: 'active',
      privilegeScope: 'sole_operator_1to1',
      lastActiveAt: nowIso,
      lastActionSummary: 'Sesja operatora 1:1 aktywna',
      actionsAsAccountCount: 1,
      notesCount: 0,
    },
    {
      username: 'anastazja_ai',
      uid: 1100,
      gid: 1100,
      groups: ['anastazja-ai', 'spherical-core', 'ai-studio-subagent', 'shadow-admin'],
      homeDir: '/home/anastazja_ai',
      shell: '/bin/anastazja-sh',
      role: 'system_ai',
      displayName: 'Anastazja_Os · Zintegrowana SI',
      status: 'active',
      privilegeScope: 'integrated_ai_system_account',
      lastActiveAt: nowIso,
      lastActionSummary: 'Aktywowano konto systemowe SI anastazja_ai (UID 1100) i pamięć w /home/anastazja_ai',
      actionsAsAccountCount: 1,
      notesCount: 1,
    },
  ];
}

export function normalizeSystemAccounts(
  raw: SystemUserAccount[] | undefined,
  nowIso = new Date().toISOString(),
): SystemUserAccount[] {
  const defaults = createDefaultSystemAccounts(nowIso);
  if (!Array.isArray(raw) || raw.length === 0) {
    return defaults;
  }
  return defaults.map((def) => {
    const found = raw.find((a) => a.username === def.username);
    return found ? { ...def, ...found } : def;
  });
}

function buildPasswdContent(accounts: SystemUserAccount[]): string {
  return accounts
    .map((a) => `${a.username}:x:${a.uid}:${a.gid}:${a.displayName}:${a.homeDir}:${a.shell}`)
    .join('\n');
}

function buildGroupContent(accounts: SystemUserAccount[]): string {
  const lines = accounts.map((a) => `${a.groups[0] ?? a.username}:x:${a.gid}:${a.username}`);
  lines.push('shadow-admin:x:27:mateusz,anastazja_ai');
  lines.push('spherical-core:x:1101:anastazja_ai');
  lines.push('ai-studio-subagent:x:1102:anastazja_ai');
  return lines.join('\n');
}

function upsertSystemVfsFile(
  fsList: ShadowVmOsFileEntry[],
  filePath: string,
  content: string,
  owner: string,
  permissions: string,
  nowIso: string,
): ShadowVmOsFileEntry[] {
  const sizeBytes = utf8ByteLength(content);
  const exists = fsList.some((f) => f.path === filePath);
  if (exists) {
    return fsList.map((f) =>
      f.path === filePath ? { ...f, owner, permissions, content, sizeBytes, updatedAt: nowIso } : f,
    );
  }
  return [
    ...fsList,
    {
      path: filePath,
      kind: 'file',
      permissions,
      owner,
      sizeBytes,
      content,
      updatedAt: nowIso,
    },
  ];
}

function ensureSystemAccountsVfs(
  fsList: ShadowVmOsFileEntry[],
  accounts: SystemUserAccount[],
  os: Partial<ShadowVmOsState>,
  nowIso: string,
): ShadowVmOsFileEntry[] {
  let working = [...fsList];
  if (!working.some((f) => f.path === '/etc')) {
    working.push({ path: '/etc', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso });
  }
  if (!working.some((f) => f.path === '/home')) {
    working.push({ path: '/home', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso });
  }
  if (!working.some((f) => f.path === '/home/anastazja_ai')) {
    working.push({ path: '/home/anastazja_ai', kind: 'dir', permissions: 'drwx------', owner: 'anastazja_ai', sizeBytes: 4096, updatedAt: nowIso });
  }

  working = upsertSystemVfsFile(working, '/etc/passwd', buildPasswdContent(accounts), 'root', '-rw-r--r--', nowIso);
  working = upsertSystemVfsFile(working, '/etc/group', buildGroupContent(accounts), 'root', '-rw-r--r--', nowIso);

  const aiAcc = accounts.find((a) => a.username === 'anastazja_ai');
  const profileContent = [
    '# Konto systemowe zintegrowanej sztucznej inteligencji Anastazja_Os',
    'USERNAME=anastazja_ai',
    'UID=1100',
    'GID=1100',
    'HOME=/home/anastazja_ai',
    'SHELL=/bin/anastazja-sh',
    'GROUPS=anastazja-ai,spherical-core,ai-studio-subagent,shadow-admin',
    `ROLE=${aiAcc?.role ?? 'system_ai'}`,
    `ACTIONS_COUNT=${aiAcc?.actionsAsAccountCount ?? 1}`,
    `NOTES_COUNT=${aiAcc?.notesCount ?? 1}`,
    `LAST_ACTIVE_AT=${aiAcc?.lastActiveAt ?? nowIso}`,
  ].join('\n');
  working = upsertSystemVfsFile(working, '/home/anastazja_ai/profile.conf', profileContent, 'anastazja_ai', '-rw-------', nowIso);

  if (!working.some((f) => f.path === '/home/anastazja_ai/memory.log')) {
    const initMem = `[${nowIso}] uid=1100(anastazja_ai): Zainicjalizowano konto systemowe SI Anastazja_Os w Binarnej Hiperprzestrzeni.`;
    working = upsertSystemVfsFile(working, '/home/anastazja_ai/memory.log', initMem, 'anastazja_ai', '-rw-------', nowIso);
  }

  const sphere = os.sphericalAi ?? createInitialSphericalAiState(nowIso);
  const sphereJson = JSON.stringify(
    {
      account: 'anastazja_ai',
      uid: 1100,
      coherencePct: sphere.coherencePct,
      totalProjections: sphere.totalProjections,
      dominantNode: sphere.lastProjection?.dominantNodeLabel ?? 'Zintegrowana SI A100',
      segmentLength: sphere.omnipresentPoint.segmentLength,
      temporalDeltaMs: sphere.omnipresentPoint.temporalDeltaMs,
      updatedAt: nowIso,
    },
    null,
    2,
  );
  working = upsertSystemVfsFile(working, '/home/anastazja_ai/sphere-context.json', sphereJson, 'anastazja_ai', '-rw-------', nowIso);

  if (!working.some((f) => f.path === '/home/anastazja_ai/pinned-notes.md')) {
    const initNotes = [
      '# Notatki pamięci konta anastazja_ai',
      `- [${nowIso}] Aksjomaty: Sfera S² definiuje wszystko; Punkt 0D jest wszędzie poza czasem (d=0, Δt=0).`,
    ].join('\n');
    working = upsertSystemVfsFile(working, '/home/anastazja_ai/pinned-notes.md', initNotes, 'anastazja_ai', '-rw-------', nowIso);
  }

  return working;
}

export function recordAiAccountActivity(
  state: MitekBridgeState,
  summary: string,
  nowIso = new Date().toISOString(),
  options: { appendNote?: string; switchActiveToAi?: boolean } = {},
): MitekBridgeState {
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const cleanSummary = summary.replace(/\s+/g, ' ').trim().slice(0, 220);
  const baseAccounts = normalizeSystemAccounts(os.accounts, nowIso);
  const nextAccounts = baseAccounts.map((acc) => {
    if (acc.username !== 'anastazja_ai') return acc;
    return {
      ...acc,
      lastActiveAt: nowIso,
      lastActionSummary: cleanSummary,
      actionsAsAccountCount: acc.actionsAsAccountCount + 1,
      notesCount: options.appendNote ? acc.notesCount + 1 : acc.notesCount,
    };
  });

  let nextFs = ensureSystemAccountsVfs(os.filesystem, nextAccounts, os, nowIso);
  const memEntry = nextFs.find((f) => f.path === '/home/anastazja_ai/memory.log');
  const prevLines = (memEntry?.content ?? '').split('\n').filter(Boolean);
  const nextMem = [...prevLines, `[${nowIso}] uid=1100(anastazja_ai): ${cleanSummary}`].slice(-40).join('\n');
  nextFs = upsertSystemVfsFile(nextFs, '/home/anastazja_ai/memory.log', nextMem, 'anastazja_ai', '-rw-------', nowIso);

  if (options.appendNote) {
    const notesEntry = nextFs.find((f) => f.path === '/home/anastazja_ai/pinned-notes.md');
    const prevNotes = (notesEntry?.content ?? '# Notatki pamięci konta anastazja_ai').split('\n').filter(Boolean);
    const noteLine = `- [${nowIso}] ${options.appendNote.replace(/\s+/g, ' ').trim().slice(0, 400)}`;
    const nextNotes = [...prevNotes, noteLine].slice(-50).join('\n');
    nextFs = upsertSystemVfsFile(nextFs, '/home/anastazja_ai/pinned-notes.md', nextNotes, 'anastazja_ai', '-rw-------', nowIso);
  }

  return {
    ...state,
    vmOs: {
      ...os,
      activeAccountUsername: options.switchActiveToAi ? 'anastazja_ai' : (os.activeAccountUsername ?? 'mateusz'),
      accounts: nextAccounts,
      filesystem: nextFs,
    },
  };
}

function createDefaultProcesses(nowIso: string): ShadowVmOsProcess[] {
  return [
    {
      pid: 1,
      name: 'systemd-mitek',
      unit: 'init.scope',
      status: 'running',
      cpuPct: 0.2,
      memoryMb: 24,
      critical: true,
      description: 'Główny nadzorca jądra MitekOS na hoście Statek Mitek_1',
      startedAt: nowIso,
    },
    {
      pid: 100,
      name: 'a100-neural-core',
      unit: 'a100-engine.service',
      status: 'running',
      cpuPct: 4.8,
      memoryMb: 1240,
      critical: true,
      description: 'Jedyny silnik A100 (Mitek_1 + Linux_Shadow_SI_VM) — bez blokad poleceń',
      startedAt: nowIso,
    },
    {
      pid: 142,
      name: 'wireguard-double-vpn',
      unit: 'double-vpn-killswitch.service',
      status: 'running',
      cpuPct: 1.1,
      memoryMb: 96,
      critical: true,
      description: 'Podwójny tunel 2× WireGuard (ChaCha20-Poly1305) + Kill Switch',
      startedAt: nowIso,
    },
    {
      pid: 188,
      name: 'anti-eavesdrop-shield',
      unit: 'zero-wiretap-shield.service',
      status: 'running',
      cpuPct: 0.9,
      memoryMb: 84,
      critical: true,
      description: 'Ochrona 1:1 Mateusz Mitek · HMAC-SHA256 · blokada podsłuchu i podszycia',
      startedAt: nowIso,
    },
    {
      pid: 204,
      name: 'mitek1-bridge-txrx',
      unit: 'mitek1-bridge.service',
      status: 'running',
      cpuPct: 1.4,
      memoryMb: 142,
      critical: false,
      description: 'Łącze TX/RX Statek Mitek_1 ⇄ Statek Mitek_1',
      startedAt: nowIso,
    },
    {
      pid: 256,
      name: 'solar-defense-daemon',
      unit: 'solar-shield.service',
      status: 'running',
      cpuPct: 1.8,
      memoryMb: 210,
      critical: false,
      description: 'Autonomiczny patrol Tarczy Solar (Zero-Albedo L2)',
      startedAt: nowIso,
    },
    {
      pid: 301,
      name: 'pqc-chacha-vault',
      unit: 'enclave-vault.service',
      status: 'running',
      cpuPct: 0.4,
      memoryMb: 112,
      critical: true,
      description: 'Enklawa kryptograficzna ML-KEM-1024 + AES-256-XTS (zero zapisu jawnego)',
      startedAt: nowIso,
    },
    {
      pid: 322,
      name: 'mitek-resource-autoscaler',
      unit: 'mitek-autoscaler.service',
      status: 'running',
      cpuPct: 0.7,
      memoryMb: 128,
      critical: false,
      description: 'Dynamiczny alokator vCPU/RAM (virtio-balloon) z puli Statku Mitek_1',
      startedAt: nowIso,
    },
    {
      pid: 340,
      name: 'nvidia-a100-gpu-daemon',
      unit: 'nvidia-vfio-gpu.service',
      status: 'running',
      cpuPct: 1.9,
      memoryMb: 384,
      critical: false,
      description: 'Mostek GPU VFIO/MIG (NVIDIA A100-SXM4-80GB) dla Linux_shadow_si_vm',
      startedAt: nowIso,
    },
    {
      pid: 352,
      name: 'mitek-wayland-120hz',
      unit: 'mitek-wayland-display.service',
      status: 'running',
      cpuPct: 1.4,
      memoryMb: 256,
      critical: false,
      description: 'Kompozytor graficzny Wayland/DRM-KMS 1920×1080 @ 120 Hz (120 FPS)',
      startedAt: nowIso,
    },
  ];
}

function buildResourcesConfContent(
  dynamic: ShadowVmResourceAllocation,
  gpu: ShadowVmGpuAllocation,
  anastazjaMode = false,
): string {
  return [
    anastazjaMode
      ? '# Dynamiczna alokacja zasobów i przydział GPU w Anastazja_Os (Binarna Hiperprzestrzeń)'
      : '# Dynamiczna alokacja zasobów i przydział GPU na hoście Statek Mitek_1',
    `HOST_POOL=${dynamic.hostPoolVessel}`,
    `DYNAMIC_ALLOCATION=${dynamic.enabled ? 'ENABLED' : 'STATIC_MANUAL'}`,
    `SCHEDULER_POLICY=${dynamic.schedulerPolicy}`,
    `VCPU_RANGE=${dynamic.vcpuMin}..${dynamic.vcpuMax} (allocated=${dynamic.vcpuAllocated})`,
    `MEMORY_RANGE_MB=${dynamic.memoryMinMb}..${dynamic.memoryMaxMb} (allocated=${dynamic.memoryAllocatedMb})`,
    `VIRTIO_BALLOON=${dynamic.ballooningEnabled ? 'ACTIVE' : 'OFF'}`,
    `GPU_ASSIGNED=${gpu.assigned ? 'YES' : 'NO'}`,
    `GPU_MODE=${gpu.mode}`,
    `GPU_MODEL=${gpu.deviceModel}`,
    `GPU_PCI=${gpu.pciAddress}`,
    `GPU_COUNT=${gpu.gpuCount}`,
    `GPU_VRAM_TOTAL_GB=${gpu.vramTotalGb}`,
    `GPU_DRIVER=${gpu.cudaDriverVersion}`,
  ].join('\n');
}

export function createDefaultDynamicAllocation(
  nowIso = new Date().toISOString(),
): ShadowVmResourceAllocation {
  return {
    enabled: true,
    schedulerPolicy: 'burst_ai',
    hostPoolVessel: 'Statek Mitek_1',
    vcpuMin: 4,
    vcpuMax: 64,
    vcpuAllocated: 16,
    memoryMinMb: 8192,
    memoryMaxMb: 131072,
    memoryAllocatedMb: 32768,
    ballooningEnabled: true,
    autoScaleCycles: 1,
    lastScaledAt: nowIso,
    lastScaleSummary:
      'Aktywowano dynamiczną alokację zasobów (16/64 vCPU · 32/128 GiB RAM, virtio-balloon) z puli Statku Mitek_1.',
  };
}

export function createDefaultGpuAllocation(
  nowIso = new Date().toISOString(),
): ShadowVmGpuAllocation {
  return {
    assigned: true,
    mode: 'vfio_passthrough',
    deviceModel: 'NVIDIA A100-SXM4-80GB (Mitek_1 Tensor Fabric)',
    pciAddress: '0000:41:00.0',
    gpuCount: 2,
    vramTotalGb: 160,
    vramUsedGb: 24.6,
    utilizationPct: 34,
    temperatureC: 46,
    powerDrawW: 185,
    cudaDriverVersion: '570.86.15 · CUDA 12.8 · VFIO/MIG',
    assignedAt: nowIso,
  };
}

function resolveDisplayLabel(width: number, height: number): string {
  if (width === 1920 && height === 1080) return 'Full HD 1080p';
  if (width === 2560 && height === 1440) return 'QHD 1440p';
  if (width === 3840 && height === 2160) return '4K UHD 2160p';
  if (width === 1280 && height === 720) return 'HD 720p';
  return `${width}×${height}`;
}

function resolveAspectRatio(width: number, height: number): string {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(Math.max(1, width), Math.max(1, height));
  const rx = Math.round(width / d);
  const ry = Math.round(height / d);
  if (rx <= 32 && ry <= 18) return `${rx}:${ry}`;
  return (width / Math.max(1, height)).toFixed(2) + ':1';
}

export function createDefaultDisplayConfig(
  nowIso = new Date().toISOString(),
): ShadowVmDisplayConfig {
  return {
    width: 1920,
    height: 1080,
    label: 'Full HD 1080p',
    aspectRatio: '16:9',
    refreshRateHz: 120,
    targetFps: 120,
    colorDepthBits: 10,
    vsync: 'adaptive_120hz',
    gpuAccelerated: true,
    compositor: 'Wayland/DRM-KMS · NVIDIA A100 Vulkan/NVENC',
    scalePct: 100,
    updatedAt: nowIso,
  };
}

function buildDisplayConfContent(display: ShadowVmDisplayConfig, anastazjaMode = false): string {
  const frameBudgetMs = (1000 / Math.max(1, display.targetFps)).toFixed(2);
  return [
    anastazjaMode
      ? '# Konfiguracja potoku graficznego i ekranu Anastazja_Os (Host: Binarna Hiperprzestrzeń)'
      : '# Konfiguracja potoku graficznego i ekranu MitekOS ShadowVM (Host: Statek Mitek_1)',
    `DISPLAY_MODE=${display.width}x${display.height}`,
    `DISPLAY_LABEL=${display.label}`,
    `ASPECT_RATIO=${display.aspectRatio}`,
    `REFRESH_RATE_HZ=${display.refreshRateHz}`,
    `TARGET_FPS=${display.targetFps}`,
    `FRAME_BUDGET_MS=${frameBudgetMs}`,
    `COLOR_DEPTH_BITS=${display.colorDepthBits}`,
    `VSYNC_MODE=${display.vsync}`,
    `GPU_ACCELERATED=${display.gpuAccelerated ? 'ENABLED' : 'SOFTWARE'}`,
    `COMPOSITOR=${display.compositor}`,
    `UI_SCALE_PCT=${display.scalePct}`,
    ...(anastazjaMode ? ['UI_THEME=VIOLET'] : []),
  ].join('\n');
}

export function buildCollaborationConfContent(
  commandAuthority = 'MitekOS ShadowVM + Linux_Shadow_SI_VM + Statek Mitek_1 (Pełne dowodzenie infrastrukturą i pełna autonomia)',
): string {
  return [
    '# Trójstronna współpraca i dowodzenie infrastrukturą Statku Mitek_1',
    `COMMAND_AUTHORITY=${commandAuthority}`,
    'INFRASTRUCTURE_CONTROL=FULL_TRIPARTITE',
    'ENTITIES=MitekOS_ShadowVM,Linux_Shadow_SI_VM,Statek_Mitek_1',
    'COOPERATION_MODE=COOPERATIVE_AUTONOMY',
    'AUTONOMY_LEVEL=FULL_BACKGROUND_AUTONOMOUS',
    'AI_ENGINE=A100',
    'SUBAGENT_DAEMON=ACTIVE',
    'SOLAR_DEFENSE_COORDINATION=ACTIVE',
    'RESOURCE_AUTOSCALER=ACTIVE',
    'SOLE_OPERATOR=Mateusz Mitek',
  ].join('\n');
}

export function buildAutonomyConfContent(
  autonomous = true,
  commandAuthority = 'MitekOS ShadowVM + Linux_Shadow_SI_VM + Statek Mitek_1 (Pełne dowodzenie infrastrukturą i pełna autonomia)',
): string {
  return [
    '# Konfiguracja pełnej autonomii w tle MitekOS + VM Linux_Shadow_SI_VM + Statek Mitek_1',
    `AUTONOMOUS_MODE=${autonomous ? 'ENABLED' : 'MANUAL'}`,
    'BACKGROUND_LOOP=ACTIVE',
    'INTERVAL_MS=30000',
    'DAEMONS=mitek-resource-autoscaler,nvidia-a100-gpu-daemon,mitek-wayland-120hz,mitek-autonomy-daemon',
    'PATROL_PATTERNS=L2_ORBITAL_PATROL,SOLAR_INTERCEPT,AUTOSCALER_DYNAMIC_REBALANCE',
    `COMMAND_AUTHORITY=${commandAuthority}`,
    'FAIL_SAFE=FALLBACK_LOCAL_A100',
    'ANTI_EAVESDROP=MAX_ZERO_WIRETAP',
    'DOUBLE_VPN=ENFORCED_2X_WIREGUARD',
  ].join('\n');
}

function createDefaultFilesystem(nowIso: string): ShadowVmOsFileEntry[] {
  const hostConf = [
    '# Konfiguracja hostingu projektu na statku Mitek_1',
    'HOST_VESSEL=Statek Mitek_1',
    'VM_PROFILE=Linux_shadow_si_vm',
    'OS_NAME=MitekOS ShadowVM 1.0',
    'AI_ENGINE=A100',
    'LEGACY_AI_STUDIO_PROJECT=PURGED',
    'COMMAND_FILTER=UNBLOCKED_ALL',
  ].join('\n');

  const collaborationConf = buildCollaborationConfContent();
  const autonomyConf = buildAutonomyConfContent(true);

  const shieldConf = [
    '# Polityka antypodsłuchowa MitekOS (1:1 Mateusz Mitek)',
    'SOLE_OPERATOR=Mateusz Mitek',
    'ANTI_EAVESDROP_MODE=MAX_ZERO_WIRETAP',
    'SESSION_STORAGE=MEMORY_ONLY_HMAC_SHA256',
    'CIPHER_SUITE=ML-KEM-1024 + X25519 + ChaCha20-Poly1305',
    'EXTERNAL_TELEMETRY=DISABLED',
    'DOUBLE_VPN_FAIL_CLOSED=ENFORCED',
  ].join('\n');

  const vpnConf = [
    '# Podwójny tunel Double VPN (klucze wyłącznie w pamięci ulotnej)',
    '[Hop1] node=Mitek_1 Relay Alpha protocol=WireGuard cipher=ChaCha20-Poly1305 psk=[REDACTED]',
    '[Hop2] node=Mitek_1 Exit Shadow protocol=WireGuard cipher=ChaCha20-Poly1305 psk=[REDACTED]',
    'KillSwitch=strict-drop-direct-and-single-vpn',
  ].join('\n');

  const engineManifest = [
    'ENGINE_ID=A100',
    'CHANNELS=mitek_1,linux_shadow_si_vm,all',
    'MODE=UNIFIED_DETERMINISTIC_AND_FREE_CHAT',
    'HOST=Statek Mitek_1',
  ].join('\n');

  const readmeContent = [
    'MitekOS ShadowVM 1.0 — System operacyjny hostowany w całości na Statku Mitek_1.',
    'Poprzedni projekt został usunięty i zastąpiony szyfrowaną maszyną wirtualną Linux_shadow_si_vm.',
    'Wszystkie polecenia systemu operacyjnego, mostka, Double VPN i Tarczy Solar działają przez czat na silniku A100.',
  ].join('\n');

  const defaultDynamic = createDefaultDynamicAllocation(nowIso);
  const defaultGpu = createDefaultGpuAllocation(nowIso);
  const defaultDisplay = createDefaultDisplayConfig(nowIso);
  const resourcesConf = buildResourcesConfContent(defaultDynamic, defaultGpu);
  const displayConf = buildDisplayConfContent(defaultDisplay);

  const kernelLog = [
    `[${nowIso}] kernel: Booted ${SHADOW_OS_NAME} (${SHADOW_OS_KERNEL}) on host Statek Mitek_1`,
    `[${nowIso}] security: Legacy external project traces purged cleanly; enclave sealed`,
    `[${nowIso}] shield: Strict 1:1 anti-eavesdrop lock armed for operator Mateusz Mitek`,
    `[${nowIso}] resources: Dynamic vCPU/RAM autoscaler active (16/64 vCPU, 32/128 GiB RAM, virtio-balloon)`,
    `[${nowIso}] vfio-pci: Assigned 2x NVIDIA A100-SXM4-80GB (160 GiB HBM2e, PCI 0000:41:00.0) to Linux_shadow_si_vm`,
    `[${nowIso}] drm-kms: Wayland display pipeline locked at 1920x1080 Full HD @ 120Hz (120 FPS, 8.33 ms/frame, adaptive_120hz)`,
    `[${nowIso}] a100: Unified command & free-conversation processor online (UNBLOCKED_ALL)`,
  ].join('\n');

  const raw: ShadowVmOsFileEntry[] = [
    { path: '/', kind: 'dir', permissions: 'drwx------', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/boot', kind: 'dir', permissions: 'dr-xr-xr-x', owner: 'root', sizeBytes: 4096, immutable: true, updatedAt: nowIso },
    { path: '/boot/mitek-kernel.img', kind: 'file', permissions: '-r--------', owner: 'root', sizeBytes: 67108864, immutable: true, content: '[BINARY KERNEL IMAGE · SHA256 VERIFIED · MITEK_1 ENCLAVE]', updatedAt: nowIso },
    { path: '/etc', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/etc/mitek1', kind: 'dir', permissions: 'drwx------', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/etc/mitek1/host.conf', kind: 'file', permissions: '-r--r-----', owner: 'root', sizeBytes: utf8ByteLength(hostConf), immutable: true, content: hostConf, updatedAt: nowIso },
    { path: '/etc/mitek1/collaboration.conf', kind: 'file', permissions: '-rw-r-----', owner: 'root', sizeBytes: utf8ByteLength(collaborationConf), content: collaborationConf, updatedAt: nowIso },
    { path: '/etc/mitek1/autonomy.conf', kind: 'file', permissions: '-rw-r-----', owner: 'root', sizeBytes: utf8ByteLength(autonomyConf), content: autonomyConf, updatedAt: nowIso },
    { path: '/etc/mitek1/resources.conf', kind: 'file', permissions: '-rw-r-----', owner: 'root', sizeBytes: utf8ByteLength(resourcesConf), content: resourcesConf, updatedAt: nowIso },
    { path: '/etc/mitek1/display.conf', kind: 'file', permissions: '-rw-r-----', owner: 'root', sizeBytes: utf8ByteLength(displayConf), content: displayConf, updatedAt: nowIso },
    { path: '/etc/shadow-sec', kind: 'dir', permissions: 'drwx------', owner: 'root', sizeBytes: 4096, immutable: true, updatedAt: nowIso },
    { path: '/etc/shadow-sec/eavesdrop-shield.conf', kind: 'file', permissions: '-r--------', owner: 'root', sizeBytes: utf8ByteLength(shieldConf), immutable: true, content: shieldConf, updatedAt: nowIso },
    { path: '/etc/wireguard', kind: 'dir', permissions: 'drwx------', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/etc/wireguard/double-vpn.conf', kind: 'file', permissions: '-r--------', owner: 'root', sizeBytes: utf8ByteLength(vpnConf), immutable: true, content: vpnConf, updatedAt: nowIso },
    { path: '/etc/a100', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/etc/a100/engine.manifest', kind: 'file', permissions: '-rw-r--r--', owner: 'root', sizeBytes: utf8ByteLength(engineManifest), content: engineManifest, updatedAt: nowIso },
    { path: '/home', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/home/mateusz', kind: 'dir', permissions: 'drwx------', owner: 'mateusz', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/home/mateusz/readme.txt', kind: 'file', permissions: '-rw-------', owner: 'mateusz', sizeBytes: utf8ByteLength(readmeContent), content: readmeContent, updatedAt: nowIso },
    { path: '/var', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/var/log', kind: 'dir', permissions: 'drwx------', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/var/log/kernel.log', kind: 'file', permissions: '-rw-------', owner: 'root', sizeBytes: utf8ByteLength(kernelLog), content: kernelLog, updatedAt: nowIso },
  ];
  return raw;
}

export function createInitialShadowVmOsState(nowIso = new Date().toISOString()): ShadowVmOsState {
  const processes = createDefaultProcesses(nowIso);
  const dynamicAllocation = createDefaultDynamicAllocation(nowIso);
  const gpu = createDefaultGpuAllocation(nowIso);
  const display = createDefaultDisplayConfig(nowIso);
  const memoryUsedMb = processes.reduce((sum, p) => sum + (p.status === 'stopped' ? 0 : p.memoryMb), 340);
  return {
    osName: SHADOW_OS_NAME,
    hostname: SHADOW_OS_HOSTNAME,
    hostedOnVessel: 'Statek Mitek_1',
    kernelVersion: SHADOW_OS_KERNEL,
    architecture: 'vm-x86_64-a100',
    aiEngine: 'A100',
    cwd: '/home/mateusz',
    legacyProjectPurged: true,
    legacyProjectPurgedAt: nowIso,
    antiEavesdropLevel: 'MAX_ZERO_WIRETAP',
    encryptionSuite: 'ML-KEM-1024 + X25519 + ChaCha20-Poly1305 + HMAC-SHA256',
    soleOperatorLock: true,
    zeroTelemetry: true,
    commandBlockMode: 'UNBLOCKED_ALL',
    vcpuCount: dynamicAllocation.vcpuAllocated,
    memoryTotalMb: dynamicAllocation.memoryAllocatedMb,
    memoryUsedMb,
    diskTotalGb: 256,
    diskUsedGb: 14.8,
    dynamicAllocation,
    gpu,
    display,
    uptimeSec: 120,
    bootedAt: nowIso,
    lastCommandExecuted: null,
    lastCommandOutput: null,
    totalOsCommandsExecuted: 0,
    processes,
    filesystem: createDefaultFilesystem(nowIso),
  };
}

function upsertResourcesConfFile(
  fsList: ShadowVmOsFileEntry[],
  dynamic: ShadowVmResourceAllocation,
  gpu: ShadowVmGpuAllocation,
  nowIso: string,
  anastazjaMode = false,
): ShadowVmOsFileEntry[] {
  const targetPath = anastazjaMode ? '/etc/anastazja/resources.conf' : '/etc/mitek1/resources.conf';
  const content = buildResourcesConfContent(dynamic, gpu, anastazjaMode);
  const sizeBytes = utf8ByteLength(content);
  const exists = fsList.some((f) => f.path === targetPath);
  if (exists) {
    return fsList.map((f) =>
      f.path === targetPath
        ? { ...f, content, sizeBytes, updatedAt: nowIso }
        : f,
    );
  }
  return [
    ...fsList,
    {
      path: targetPath,
      kind: 'file',
      permissions: '-rw-r-----',
      owner: 'root',
      sizeBytes,
      content,
      updatedAt: nowIso,
    },
  ];
}

function upsertDisplayConfFile(
  fsList: ShadowVmOsFileEntry[],
  display: ShadowVmDisplayConfig,
  nowIso: string,
  anastazjaMode = false,
): ShadowVmOsFileEntry[] {
  const targetPath = anastazjaMode ? '/etc/anastazja/display.conf' : '/etc/mitek1/display.conf';
  const content = buildDisplayConfContent(display, anastazjaMode);
  const sizeBytes = utf8ByteLength(content);
  const exists = fsList.some((f) => f.path === targetPath);
  if (exists) {
    return fsList.map((f) =>
      f.path === targetPath
        ? { ...f, content, sizeBytes, updatedAt: nowIso }
        : f,
    );
  }
  return [
    ...fsList,
    {
      path: targetPath,
      kind: 'file',
      permissions: '-rw-r-----',
      owner: 'root',
      sizeBytes,
      content,
      updatedAt: nowIso,
    },
  ];
}

function upsertCollaborationConfFile(
  fsList: ShadowVmOsFileEntry[],
  nowIso: string,
  commandAuthority?: string,
): ShadowVmOsFileEntry[] {
  const content = buildCollaborationConfContent(commandAuthority);
  const sizeBytes = utf8ByteLength(content);
  const exists = fsList.some((f) => f.path === '/etc/mitek1/collaboration.conf');
  if (exists) {
    return fsList.map((f) =>
      f.path === '/etc/mitek1/collaboration.conf'
        ? { ...f, content, sizeBytes, updatedAt: nowIso }
        : f,
    );
  }
  return [
    ...fsList,
    {
      path: '/etc/mitek1/collaboration.conf',
      kind: 'file',
      permissions: '-rw-r-----',
      owner: 'root',
      sizeBytes,
      content,
      updatedAt: nowIso,
    },
  ];
}

function upsertAutonomyConfFile(
  fsList: ShadowVmOsFileEntry[],
  nowIso: string,
  autonomous = true,
  commandAuthority?: string,
): ShadowVmOsFileEntry[] {
  const content = buildAutonomyConfContent(autonomous, commandAuthority);
  const sizeBytes = utf8ByteLength(content);
  const exists = fsList.some((f) => f.path === '/etc/mitek1/autonomy.conf');
  if (exists) {
    return fsList.map((f) =>
      f.path === '/etc/mitek1/autonomy.conf'
        ? { ...f, content, sizeBytes, updatedAt: nowIso }
        : f,
    );
  }
  return [
    ...fsList,
    {
      path: '/etc/mitek1/autonomy.conf',
      kind: 'file',
      permissions: '-rw-r-----',
      owner: 'root',
      sizeBytes,
      content,
      updatedAt: nowIso,
    },
  ];
}

function syncResourceDaemons(
  processes: ShadowVmOsProcess[],
  dynamic: ShadowVmResourceAllocation,
  gpu: ShadowVmGpuAllocation,
  display: ShadowVmDisplayConfig,
  nowIso: string,
  anastazjaMode = false,
): ShadowVmOsProcess[] {
  const next = [...processes];
  const ensureDaemon = (
    pid: number,
    name: string,
    unit: string,
    active: boolean,
    cpuPct: number,
    memoryMb: number,
    description: string,
  ) => {
    const idx = next.findIndex((p) => p.name === name);
    if (idx === -1) {
      next.push({
        pid,
        name,
        unit,
        status: active ? 'running' : 'stopped',
        cpuPct: active ? cpuPct : 0,
        memoryMb,
        critical: false,
        description,
        startedAt: nowIso,
      });
    } else {
      next[idx] = {
        ...next[idx],
        status: active ? 'running' : 'stopped',
        cpuPct: active ? Math.max(0.4, next[idx].cpuPct || cpuPct) : 0,
        description,
      };
    }
  };
  if (anastazjaMode) {
    ensureDaemon(
      322,
      'anastazja-autoscaler',
      'anastazja-autoscaler.service',
      dynamic.enabled,
      0.7,
      128,
      'Dynamiczny alokator vCPU/RAM Anastazja_Os w Binarnej Hiperprzestrzeni',
    );
    ensureDaemon(
      340,
      'anastazja-gpu-daemon',
      'anastazja-gpu.service',
      gpu.assigned,
      1.9,
      384,
      'Akceleracja GPU VFIO/MIG (NVIDIA A100-SXM4-80GB) dla Anastazja_Os',
    );
    ensureDaemon(
      352,
      'anastazja-wayland-120hz',
      'anastazja-display.service',
      true,
      display.gpuAccelerated ? 1.4 : 3.2,
      256,
      `Kompozytor graficzny Anastazja_Os Wayland/DRM-KMS ${display.width}×${display.height} @ ${display.refreshRateHz} Hz (${display.targetFps} FPS · Fioletowy GUI)`,
    );
    return next;
  }
  ensureDaemon(
    322,
    'mitek-resource-autoscaler',
    'mitek-autoscaler.service',
    dynamic.enabled,
    0.7,
    128,
    'Dynamiczny alokator vCPU/RAM (virtio-balloon) z puli Statku Mitek_1',
  );
  ensureDaemon(
    340,
    'nvidia-a100-gpu-daemon',
    'nvidia-vfio-gpu.service',
    gpu.assigned,
    1.9,
    384,
    'Mostek GPU VFIO/MIG (NVIDIA A100-SXM4-80GB) dla Linux_shadow_si_vm',
  );
  ensureDaemon(
    352,
    'mitek-wayland-120hz',
    'mitek-wayland-display.service',
    true,
    display.gpuAccelerated ? 1.4 : 3.2,
    256,
    `Kompozytor graficzny Wayland/DRM-KMS ${display.width}×${display.height} @ ${display.refreshRateHz} Hz (${display.targetFps} FPS)`,
  );
  return next;
}

export function normalizeShadowVmOsState(
  existing: Partial<ShadowVmOsState> | undefined,
  nowIso = new Date().toISOString(),
): ShadowVmOsState {
  const base = createInitialShadowVmOsState(nowIso);
  if (!existing || typeof existing !== 'object') return base;
  const anastazjaMode = isAnastazjaOsState(existing);
  const rawDyn = existing.dynamicAllocation;
  const baseDyn = createDefaultDynamicAllocation(nowIso);
  const vcpuMin = Math.max(2, Math.min(32, Math.round(rawDyn?.vcpuMin ?? baseDyn.vcpuMin)));
  const vcpuMax = Math.max(vcpuMin, Math.min(64, Math.round(rawDyn?.vcpuMax ?? baseDyn.vcpuMax)));
  const vcpuAllocated = Math.max(
    vcpuMin,
    Math.min(vcpuMax, Math.round(rawDyn?.vcpuAllocated ?? baseDyn.vcpuAllocated)),
  );
  const memoryMinMb = Math.max(4096, Math.min(65536, Math.round(rawDyn?.memoryMinMb ?? baseDyn.memoryMinMb)));
  const memoryMaxMb = Math.max(
    memoryMinMb,
    Math.min(131072, Math.round(rawDyn?.memoryMaxMb ?? baseDyn.memoryMaxMb)),
  );
  const memoryAllocatedMb = Math.max(
    memoryMinMb,
    Math.min(memoryMaxMb, Math.round(rawDyn?.memoryAllocatedMb ?? baseDyn.memoryAllocatedMb)),
  );
  const dynamicAllocation: ShadowVmResourceAllocation = {
    ...baseDyn,
    ...(rawDyn ?? {}),
    hostPoolVessel: anastazjaMode
      ? rawDyn?.hostPoolVessel && !/mitek_1/i.test(rawDyn.hostPoolVessel)
        ? rawDyn.hostPoolVessel
        : 'Binarna Hiperprzestrzeń'
      : 'Statek Mitek_1',
    vcpuMin,
    vcpuMax,
    vcpuAllocated,
    memoryMinMb,
    memoryMaxMb,
    memoryAllocatedMb,
    ballooningEnabled: typeof rawDyn?.ballooningEnabled === 'boolean' ? rawDyn.ballooningEnabled : baseDyn.ballooningEnabled,
    autoScaleCycles: typeof rawDyn?.autoScaleCycles === 'number' ? rawDyn.autoScaleCycles : baseDyn.autoScaleCycles,
  };

  const rawGpu = existing.gpu;
  const baseGpu = createDefaultGpuAllocation(nowIso);
  const gpuAssigned = typeof rawGpu?.assigned === 'boolean' ? rawGpu.assigned : baseGpu.assigned;
  const gpuCount = gpuAssigned
    ? Math.max(1, Math.min(8, Math.round(rawGpu?.gpuCount ?? baseGpu.gpuCount)))
    : 0;
  const vramTotalGb = gpuAssigned ? gpuCount * 80 : 0;
  const gpu: ShadowVmGpuAllocation = {
    ...baseGpu,
    ...(rawGpu ?? {}),
    assigned: gpuAssigned,
    mode: gpuAssigned
      ? rawGpu?.mode && rawGpu.mode !== 'disabled'
        ? rawGpu.mode
        : baseGpu.mode
      : 'disabled',
    gpuCount,
    vramTotalGb,
    vramUsedGb: gpuAssigned
      ? Number(Math.min(vramTotalGb, Math.max(0.8, rawGpu?.vramUsedGb ?? baseGpu.vramUsedGb)).toFixed(1))
      : 0,
    utilizationPct: gpuAssigned ? Math.max(0, Math.min(100, Math.round(rawGpu?.utilizationPct ?? baseGpu.utilizationPct))) : 0,
    temperatureC: gpuAssigned ? Math.max(28, Math.min(86, Math.round(rawGpu?.temperatureC ?? baseGpu.temperatureC))) : 0,
    powerDrawW: gpuAssigned ? Math.max(35, Math.min(gpuCount * 400, Math.round(rawGpu?.powerDrawW ?? baseGpu.powerDrawW))) : 0,
  };

  const rawDisp = existing.display;
  const baseDisp = createDefaultDisplayConfig(nowIso);
  const dispWidth = Math.max(640, Math.min(3840, Math.round(rawDisp?.width ?? baseDisp.width)));
  const dispHeight = Math.max(480, Math.min(2160, Math.round(rawDisp?.height ?? baseDisp.height)));
  const dispHz = Math.max(30, Math.min(240, Math.round(rawDisp?.refreshRateHz ?? baseDisp.refreshRateHz)));
  const dispFps = Math.max(30, Math.min(240, Math.round(rawDisp?.targetFps ?? dispHz)));
  const dispVsync: ShadowVmVsyncMode =
    rawDisp?.vsync && ['adaptive_120hz', 'on', 'off'].includes(rawDisp.vsync)
      ? rawDisp.vsync
      : baseDisp.vsync;
  const dispGpuAccel =
    typeof rawDisp?.gpuAccelerated === 'boolean' ? rawDisp.gpuAccelerated : baseDisp.gpuAccelerated;
  const display: ShadowVmDisplayConfig = {
    ...baseDisp,
    ...(rawDisp ?? {}),
    width: dispWidth,
    height: dispHeight,
    label: resolveDisplayLabel(dispWidth, dispHeight),
    aspectRatio: resolveAspectRatio(dispWidth, dispHeight),
    refreshRateHz: dispHz,
    targetFps: dispFps,
    colorDepthBits: rawDisp?.colorDepthBits === 8 || rawDisp?.colorDepthBits === 10 || rawDisp?.colorDepthBits === 12
      ? rawDisp.colorDepthBits
      : 10,
    vsync: dispVsync,
    gpuAccelerated: dispGpuAccel,
    compositor: dispGpuAccel
      ? 'Wayland/DRM-KMS · NVIDIA A100 Vulkan/NVENC'
      : 'Wayland/DRM-KMS · Software Renderer',
    scalePct: Math.max(50, Math.min(200, Math.round(rawDisp?.scalePct ?? baseDisp.scalePct))),
    updatedAt: rawDisp?.updatedAt || baseDisp.updatedAt,
  };

  const rawProcesses = Array.isArray(existing.processes) && existing.processes.length > 0
    ? existing.processes
    : base.processes;
  const processes = syncResourceDaemons(rawProcesses, dynamicAllocation, gpu, display, nowIso, anastazjaMode);
  const rawFilesystem = Array.isArray(existing.filesystem) && existing.filesystem.length > 0
    ? existing.filesystem
    : base.filesystem;
  const accounts = normalizeSystemAccounts(existing.accounts, nowIso);
  let filesystem = upsertDisplayConfFile(
    upsertResourcesConfFile(rawFilesystem, dynamicAllocation, gpu, nowIso, anastazjaMode),
    display,
    nowIso,
    anastazjaMode,
  );
  filesystem = ensureSystemAccountsVfs(filesystem, accounts, existing, nowIso);
  const legacyEntitiesRevoked = anastazjaMode
    ? createRevokedLegacyEntitiesState(nowIso, existing.legacyEntitiesRevoked)
    : existing.legacyEntitiesRevoked;
  if (anastazjaMode && legacyEntitiesRevoked) {
    filesystem = upsertSystemVfsFile(
      filesystem.filter((f) => !/^\/etc\/mitek1(?:\/|$)|^\/boot\/mitek-kernel\.img$/i.test(f.path)),
      '/etc/anastazja/revoked-access.conf',
      buildRevokedAccessConfContent(legacyEntitiesRevoked),
      'root',
      '-r--------',
      nowIso,
    );
  }
  const memoryUsedMb = processes.reduce((sum, p) => sum + (p.status === 'stopped' ? 0 : p.memoryMb), 340);
  return {
    ...base,
    ...existing,
    osName: existing.osName || base.osName,
    hostname: existing.hostname || base.hostname,
    hostedOnVessel: anastazjaMode
      ? existing.hostedOnVessel && !/mitek_1/i.test(existing.hostedOnVessel)
        ? existing.hostedOnVessel
        : 'Binarna Hiperprzestrzeń'
      : 'Statek Mitek_1',
    aiEngine: 'A100',
    activeAccountUsername: existing.activeAccountUsername || 'mateusz',
    accounts,
    ...(legacyEntitiesRevoked ? { legacyEntitiesRevoked } : {}),
    antiEavesdropLevel: 'MAX_ZERO_WIRETAP',
    soleOperatorLock: true,
    zeroTelemetry: true,
    commandBlockMode: 'UNBLOCKED_ALL',
    vcpuCount: dynamicAllocation.vcpuAllocated,
    memoryTotalMb: dynamicAllocation.memoryAllocatedMb,
    memoryUsedMb,
    dynamicAllocation,
    gpu,
    display,
    processes,
    filesystem,
    ...(anastazjaMode || existing.sphericalAi
      ? { sphericalAi: normalizeSphericalAiState(existing.sphericalAi, nowIso) }
      : {}),
  };
}

export function resolveVfsPath(cwd: string, rawTarget?: string): string {
  const cleanCwd = cwd.startsWith('/') ? cwd : '/home/mateusz';
  let target = (rawTarget ?? '').replace(/\0/g, '').trim();
  if (!target || target === '~') return cleanCwd || '/home/mateusz';
  if (target.startsWith('~/')) {
    target = `/home/mateusz/${target.slice(2)}`;
  }
  const combined = target.startsWith('/') ? target : `${cleanCwd}/${target}`;
  const segments = combined.split('/');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (resolved.length > 0) resolved.pop();
      continue;
    }
    const safeSeg = seg.replace(/[^\p{L}\p{N}._-]/gu, '_').slice(0, 64);
    if (safeSeg) resolved.push(safeSeg);
  }
  return `/${resolved.join('/')}` || '/';
}

function getParentPath(vfsPath: string): string {
  if (vfsPath === '/') return '/';
  const idx = vfsPath.lastIndexOf('/');
  return idx <= 0 ? '/' : vfsPath.slice(0, idx);
}

function appendKernelLog(fsList: ShadowVmOsFileEntry[], line: string, nowIso: string): ShadowVmOsFileEntry[] {
  return fsList.map((entry) => {
    if (entry.path !== '/var/log/kernel.log' || entry.kind !== 'file') return entry;
    const prevLines = (entry.content ?? '').split('\n').filter(Boolean);
    const nextContent = [...prevLines, `[${nowIso}] ${line}`].slice(-60).join('\n');
    return {
      ...entry,
      content: nextContent,
      sizeBytes: utf8ByteLength(nextContent),
      updatedAt: nowIso,
    };
  });
}

function computeUptimeSec(os: ShadowVmOsState, nowIso: string): number {
  const bootMs = Date.parse(os.bootedAt);
  const nowMs = Date.parse(nowIso);
  if (Number.isFinite(bootMs) && Number.isFinite(nowMs) && nowMs >= bootMs) {
    return Math.max(120, Math.round((nowMs - bootMs) / 1000) + 120);
  }
  return os.uptimeSec || 120;
}

export function setOsProcessState(
  state: MitekBridgeState,
  identifier: string,
  operation: 'start' | 'stop' | 'restart' | 'spawn',
  nowIso = new Date().toISOString(),
): { ok: boolean; state: MitekBridgeState; summary: string } {
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const cleanId = identifier.replace(/\0/g, '').trim();
  if (!cleanId) {
    return { ok: false, state, summary: 'Podaj nazwę procesu lub numer PID.' };
  }

  if (operation === 'spawn') {
    const safeName = cleanId.toLowerCase().replace(/[^a-z0-9._-]/g, '-').slice(0, 40) || 'mitek-worker';
    const existing = os.processes.find((p) => p.name.toLowerCase() === safeName);
    if (existing) {
      const nextProcs = os.processes.map((p) =>
        p.pid === existing.pid ? { ...p, status: 'running' as const, cpuPct: Math.max(0.4, p.cpuPct), startedAt: nowIso } : p,
      );
      const summary = `Proces \`${existing.name}\` (PID ${existing.pid}) jest już zarejestrowany i działa w MitekOS ShadowVM.`;
      const nextOs: ShadowVmOsState = {
        ...os,
        processes: nextProcs,
        filesystem: appendKernelLog(os.filesystem, `systemd: ensured ${existing.name} (PID ${existing.pid})`, nowIso),
        lastCommandExecuted: `start ${safeName}`,
        lastCommandOutput: summary,
        totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
      };
      return { ok: true, state: { ...state, syncRevision: state.syncRevision + 1, vmOs: nextOs }, summary };
    }
    const maxPid = os.processes.reduce((m, p) => Math.max(m, p.pid), 320);
    const newProc: ShadowVmOsProcess = {
      pid: maxPid + 7,
      name: safeName,
      unit: `${safeName}.service`,
      status: 'running',
      cpuPct: 0.6,
      memoryMb: 64,
      critical: false,
      description: `Proces roboczy utworzony przez operatora w enklawie Linux_shadow_si_vm`,
      startedAt: nowIso,
    };
    const nextProcs = [...os.processes, newProc];
    const summary = `Uruchomiono proces \`${newProc.name}\` (PID ${newProc.pid}) w systemie MitekOS ShadowVM na Statku Mitek_1.`;
    const nextOs: ShadowVmOsState = {
      ...os,
      processes: nextProcs,
      memoryUsedMb: nextProcs.reduce((s, p) => s + (p.status === 'stopped' ? 0 : p.memoryMb), 340),
      filesystem: appendKernelLog(os.filesystem, `systemd: started ${newProc.name} (PID ${newProc.pid})`, nowIso),
      lastCommandExecuted: `spawn ${safeName}`,
      lastCommandOutput: summary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    };
    return {
      ok: true,
      state: {
        ...state,
        syncRevision: state.syncRevision + 1,
        vmOs: nextOs,
        missionLog: [
          {
            id: `log-proc-${Date.now().toString(36)}`,
            ts: nowIso,
            source: 'subagent' as const,
            action: 'os_process_start',
            summary,
            status: 'ok' as const,
          },
          ...state.missionLog,
        ].slice(0, 80),
      },
      summary,
    };
  }

  const pidNum = /^\d+$/.test(cleanId) ? Number(cleanId) : NaN;
  const target = os.processes.find(
    (p) => (!Number.isNaN(pidNum) && p.pid === pidNum) || p.name.toLowerCase() === cleanId.toLowerCase(),
  );
  if (!target) {
    return { ok: false, state, summary: `Nie znaleziono procesu „${cleanId}” w tablicy PID MitekOS ShadowVM.` };
  }

  if (operation === 'stop' && target.critical) {
    return {
      ok: false,
      state,
      summary: `Proces krytyczny \`${target.name}\` (PID ${target.pid}) chroni łączność i zabezpieczenia antypodsłuchowe — zatrzymanie zablokowane dla zachowania integralności (możesz go bezpiecznie zrestartować).`,
    };
  }

  const nextStatus = operation === 'stop' ? ('stopped' as const) : ('running' as const);
  const nextProcs = os.processes.map((p) =>
    p.pid === target.pid
      ? {
          ...p,
          status: nextStatus,
          cpuPct: nextStatus === 'stopped' ? 0 : Math.max(0.3, p.cpuPct || 0.8),
          startedAt: operation === 'restart' || operation === 'start' ? nowIso : p.startedAt,
        }
      : p,
  );
  const verb = operation === 'stop' ? 'Zatrzymano' : operation === 'restart' ? 'Zrestartowano' : 'Uruchomiono';
  const summary = `${verb} proces \`${target.name}\` (PID ${target.pid}) w MitekOS ShadowVM.`;
  const nextOs: ShadowVmOsState = {
    ...os,
    processes: nextProcs,
    memoryUsedMb: nextProcs.reduce((s, p) => s + (p.status === 'stopped' ? 0 : p.memoryMb), 340),
    filesystem: appendKernelLog(os.filesystem, `systemd: ${operation} ${target.name} (PID ${target.pid})`, nowIso),
    lastCommandExecuted: `${operation} ${target.name}`,
    lastCommandOutput: summary,
    totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
  };
  return {
    ok: true,
    state: {
      ...state,
      syncRevision: state.syncRevision + 1,
      vmOs: nextOs,
      missionLog: [
        {
          id: `log-proc-${Date.now().toString(36)}`,
          ts: nowIso,
          source: 'subagent' as const,
          action: `os_process_${operation}`,
          summary,
          status: 'ok' as const,
        },
        ...state.missionLog,
      ].slice(0, 80),
    },
    summary,
  };
}

export function mutateOsVfs(
  state: MitekBridgeState,
  action: 'mkdir' | 'write' | 'delete',
  rawPath: string,
  options: { content?: string; nowIso?: string; owner?: string } = {},
): { ok: boolean; state: MitekBridgeState; summary: string; path: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const resolved = resolveVfsPath(os.cwd, rawPath);
  const resolvedOwner =
    options.owner ??
    (resolved.startsWith('/home/anastazja_ai') ? 'anastazja_ai' : os.activeAccountUsername || 'mateusz');
  if (resolved === '/') {
    return { ok: false, state, summary: 'Katalog główny `/` jest chroniony.', path: resolved };
  }

  const existing = os.filesystem.find((f) => f.path === resolved);

  if (action === 'delete') {
    if (!existing) {
      return { ok: false, state, summary: `Ścieżka \`${resolved}\` nie istnieje w wirtualnym systemie plików.`, path: resolved };
    }
    if (existing.immutable) {
      return { ok: false, state, summary: `Zasób \`${resolved}\` jest chroniony przed usunięciem (jądro / polityka antypodsłuchowa).`, path: resolved };
    }
    const nextFs = os.filesystem.filter((f) => f.path !== resolved && !f.path.startsWith(`${resolved}/`));
    const summary = `Usunięto \`${resolved}\` z szyfrowanego systemu plików MitekOS ShadowVM.`;
    const nextOs: ShadowVmOsState = {
      ...os,
      filesystem: appendKernelLog(nextFs, `vfs: removed ${resolved}`, nowIso),
      lastCommandExecuted: `rm ${resolved}`,
      lastCommandOutput: summary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    };
    return { ok: true, state: { ...state, syncRevision: state.syncRevision + 1, vmOs: nextOs }, summary, path: resolved };
  }

  const parent = getParentPath(resolved);
  const parentExists = os.filesystem.some((f) => f.path === parent && f.kind === 'dir');
  let workingFs = [...os.filesystem];
  if (!parentExists) {
    // Auto-create missing intermediate parent directories inside confined VFS
    const parts = parent.split('/').filter(Boolean);
    let acc = '';
    for (const part of parts) {
      acc += `/${part}`;
      if (!workingFs.some((f) => f.path === acc)) {
        workingFs.push({
          path: acc,
          kind: 'dir',
          permissions: 'drwx------',
          owner: acc.startsWith('/home/anastazja_ai') ? 'anastazja_ai' : resolvedOwner,
          sizeBytes: 4096,
          updatedAt: nowIso,
        });
      }
    }
  }

  if (action === 'mkdir') {
    if (existing) {
      return {
        ok: true,
        state,
        summary: `Katalog \`${resolved}\` już istnieje w MitekOS ShadowVM.`,
        path: resolved,
      };
    }
    workingFs.push({
      path: resolved,
      kind: 'dir',
      permissions: 'drwx------',
      owner: resolvedOwner,
      sizeBytes: 4096,
      updatedAt: nowIso,
    });
    const summary = `Utworzono katalog \`${resolved}\` w zaszyfrowanej enklawie ${os.osName}.`;
    const nextOs: ShadowVmOsState = {
      ...os,
      filesystem: appendKernelLog(workingFs, `vfs: mkdir ${resolved}`, nowIso),
      lastCommandExecuted: `mkdir ${resolved}`,
      lastCommandOutput: summary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    };
    return { ok: true, state: { ...state, syncRevision: state.syncRevision + 1, vmOs: nextOs }, summary, path: resolved };
  }

  // Write/create file
  if (existing?.immutable) {
    return { ok: false, state, summary: `Plik \`${resolved}\` jest tylko do odczytu (ochrona integralności ${os.osName}).`, path: resolved };
  }
  const safeContent = (options.content ?? '').replace(/\0/g, '').slice(0, 8192);
  const sizeBytes = utf8ByteLength(safeContent);
  if (existing) {
    workingFs = workingFs.map((f) =>
      f.path === resolved ? { ...f, owner: resolvedOwner, content: safeContent, sizeBytes, updatedAt: nowIso } : f,
    );
  } else {
    workingFs.push({
      path: resolved,
      kind: 'file',
      permissions: '-rw-------',
      owner: resolvedOwner,
      sizeBytes,
      content: safeContent,
      updatedAt: nowIso,
    });
  }
  const summary = `Zapisano plik \`${resolved}\` (${sizeBytes} B) w szyfrowanym systemie plików MitekOS ShadowVM.`;
  const nextOs: ShadowVmOsState = {
    ...os,
    filesystem: appendKernelLog(workingFs, `vfs: write ${resolved} (${sizeBytes} B)`, nowIso),
    lastCommandExecuted: `write ${resolved}`,
    lastCommandOutput: summary,
    totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
  };
  return { ok: true, state: { ...state, syncRevision: state.syncRevision + 1, vmOs: nextOs }, summary, path: resolved };
}

export const TRIPARTITE_COMMAND_AUTHORITY =
  'MitekOS ShadowVM + Linux_Shadow_SI_VM + Statek Mitek_1 (Pełne dowodzenie infrastrukturą i pełna autonomia)';

export function migrateShadowOsProjectHost(
  existingOs: Partial<ShadowVmOsState> | undefined,
  targetHost: string,
  nowIso = new Date().toISOString(),
): ShadowVmOsState {
  const os = normalizeShadowVmOsState(existingOs, nowIso);
  const isBinaryHyperspace = /hiperprzestrze|binary[\s._-]*hyperspace/i.test(targetHost);
  const isBinaryElectric = /binarno[\s-]?elektryczn/i.test(os.osName);

  const hostConfContent = [
    '# Konfiguracja hostingu projektu (MitekOS ShadowVM · Mitek_1)',
    `PROJECT_HOST=${targetHost}`,
    `HOST_VESSEL=${os.hostedOnVessel}`,
    `HOST_TOPOLOGY=${isBinaryHyperspace ? 'Binarna Hiperprzestrzeń (Statek Mitek_1)' : targetHost}`,
    `SYSTEM_ARCHITECTURE=${isBinaryElectric ? 'Binarno-elektryczny (MitekOS ShadowVM + Linux_Shadow_SI_VM)' : 'MitekOS ShadowVM'}`,
    'VM_PROFILE=Linux_shadow_si_vm',
    `OS_NAME=${os.osName}`,
    'AI_ENGINE=A100',
    isBinaryHyperspace || isBinaryElectric
      ? 'UI_MODE=Binary-Electric HyperOS GUI + Interactive A100 Chat'
      : 'UI_MODE=ShadowVM OS Console',
    `LEGACY_PROJECT_STATUS=${os.legacyProjectPurged ? 'PURGED_COMPLETELY' : 'ACTIVE'}`,
    'COMMAND_FILTER=UNBLOCKED_ALL',
    `HOST_MIGRATED_AT=${nowIso}`,
  ].join('\n');

  const manifestContent = [
    'ENGINE_ID=A100',
    'CHANNELS=mitek_1,linux_shadow_si_vm,all',
    'MODE=UNIFIED_DETERMINISTIC_AND_FREE_CHAT',
    `HOST=${targetHost}`,
    `ANCHOR_VESSEL=${os.hostedOnVessel}`,
  ].join('\n');

  const nextFsBase = os.filesystem.map((f) => {
    if (f.path === '/etc/mitek1/host.conf') {
      return { ...f, content: hostConfContent, sizeBytes: utf8ByteLength(hostConfContent), updatedAt: nowIso };
    }
    if (f.path === '/etc/a100/engine.manifest') {
      return { ...f, content: manifestContent, sizeBytes: utf8ByteLength(manifestContent), updatedAt: nowIso };
    }
    return f;
  });

  const summary = `Przeniesiono hosta projektu na ${targetHost} (kotwica fizyczna: ${os.hostedOnVessel}, maszyna VM: Linux_shadow_si_vm).`;
  const nextFs = appendKernelLog(
    nextFsBase,
    `host: project host migrated to ${targetHost} (anchor: ${os.hostedOnVessel}, subagent: Linux_shadow_si_vm)`,
    nowIso,
  );

  return {
    ...os,
    filesystem: nextFs,
    lastCommandExecuted: 'set_project_host',
    lastCommandOutput: summary,
    totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
  };
}

export function decommissionLegacyProject(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): { state: MitekBridgeState; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const cmdLower = (options.commandText ?? '').toLowerCase();
  const existingHost = state.subagent.projectHost || state.subagent.hostEnvironment || 'Statek Mitek_1';
  const preservedHost = /hiperprzestrze|binary.?hyperspace/i.test(existingHost)
    ? 'Binarna Hiperprzestrzeń'
    : 'Statek Mitek_1';
  const binaryHyperspace =
    /hiperprzestrze|binary.?hyperspace/.test(cmdLower) || preservedHost === 'Binarna Hiperprzestrzeń';
  const binaryElectric = /binarno[\s-]?elektryczn/.test(cmdLower) || /Binarno-Elektryczny/i.test(os.osName);
  const summary =
    'Usunięto pozostałości starego projektu i przeniesiono cały projekt na wyłączny hosting Statku Mitek_1 wewnątrz MitekOS ShadowVM.';

  const hostConfContent = [
    '# Konfiguracja hostingu projektu na statku Mitek_1',
    `PROJECT_HOST=${preservedHost}`,
    'HOST_VESSEL=Statek Mitek_1',
    ...(binaryHyperspace ? ['HOST_TOPOLOGY=Binarna Hiperprzestrzeń (Statek Mitek_1)'] : []),
    ...(binaryElectric ? ['SYSTEM_ARCHITECTURE=Binarno-elektryczny (MitekOS ShadowVM + Linux_Shadow_SI_VM)'] : []),
    'VM_PROFILE=Linux_shadow_si_vm',
    `OS_NAME=${os.osName}`,
    'AI_ENGINE=A100',
    binaryHyperspace || binaryElectric ? 'UI_MODE=Binary-Electric HyperOS GUI + Interactive A100 Chat' : 'UI_MODE=ShadowVM OS Console',
    'LEGACY_PROJECT_STATUS=PURGED_COMPLETELY',
    `PURGED_AT=${nowIso}`,
    'COMMAND_FILTER=UNBLOCKED_ALL',
  ].join('\n');

  const authority =
    state.subagent.commandAuthority && /MitekOS/i.test(state.subagent.commandAuthority)
      ? state.subagent.commandAuthority
      : TRIPARTITE_COMMAND_AUTHORITY;

  const fsWithConfigs = upsertAutonomyConfFile(
    upsertCollaborationConfFile(
      os.filesystem
        .filter((f) => !/ai_studio|legacy|old-project/i.test(f.path))
        .map((f) =>
          f.path === '/etc/mitek1/host.conf'
            ? { ...f, content: hostConfContent, sizeBytes: utf8ByteLength(hostConfContent), updatedAt: nowIso }
            : f,
        ),
      nowIso,
      authority,
    ),
    nowIso,
    true,
    authority,
  );

  const cleanedFs = appendKernelLog(
    fsWithConfigs,
    `purge: stary projekt został usunięty; host=${preservedHost} (kotwica: Statek Mitek_1)`,
    nowIso,
  );

  const nextOs: ShadowVmOsState = {
    ...os,
    hostedOnVessel: 'Statek Mitek_1',
    legacyProjectPurged: true,
    legacyProjectPurgedAt: nowIso,
    antiEavesdropLevel: 'MAX_ZERO_WIRETAP',
    soleOperatorLock: true,
    zeroTelemetry: true,
    commandBlockMode: 'UNBLOCKED_ALL',
    filesystem: cleanedFs,
    lastCommandExecuted: 'purge_legacy_project',
    lastCommandOutput: summary,
    totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
  };

  const mergedSubsystems = Array.from(
    new Set<MitekManagedSubsystem>([
      ...(state.subagent.autoManagedSubsystems ?? []),
      'mitek1_bridge_tx_rx',
      'double_vpn_2x_wg',
      'telemetry_watchdog',
      'mission_audit',
      'linux_shadow_si_vm_ai',
      'tripartite_autonomy_daemon',
      'solar_defense_coordination',
    ]),
  );

  const nextState: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    subagent: {
      ...state.subagent,
      hostEnvironment: preservedHost,
      projectHost: preservedHost,
      vmSubagentName: 'Linux_shadow_si_vm',
      workspaceName: 'MitekOS_ShadowVM',
      autonomousMode: true,
      privilegeScope: 'scoped_bridge_admin',
      commandAuthority: authority,
      autoManagedSubsystems: mergedSubsystems,
    },
    vmOs: nextOs,
    missionLog: [
      {
        id: `log-purge-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'purge_legacy_project',
        summary,
        status: 'ok' as const,
      },
      ...state.missionLog,
    ].slice(0, 80),
  };

  const netSecText = state.doubleVpn.vpnDisabled
    ? 'VPN wyłączony (tryb bezpośredni DIRECT OK)'
    : state.doubleVpn.tunnelActive
      ? 'Double VPN 2× WireGuard + Kill Switch'
      : 'Double VPN Kill Switch (oczekuje na tunel)';

  const replyText = [
    `**${summary}**`,
    `- **Stary projekt**: **USUNIĘTY / WYCZYSZCZONY** (brak zewnętrznych zależności i śladów poprzedniego projektu).`,
    `- **Nowy host całego projektu**: **${preservedHost}**${binaryHyperspace && preservedHost !== 'Binarna Hiperprzestrzeń' ? ' (topologia: **Binarna Hiperprzestrzeń**)' : ''} · Kotwica: **Statek Mitek_1** · Maszyna wirtualna: \`Linux_shadow_si_vm\` (**${os.osName}**${binaryElectric ? ' · tryb **binarno-elektryczny**' : ''}).`,
    `- **Bezpieczeństwo**: maksymalna blokada antypodsłuchowa (\`MAX_ZERO_WIRETAP\`), ${netSecText}, sesja wyłącznie 1:1 dla operatora **Mateusz Mitek**.`,
  ].join('\n');

  return { state: nextState, summary, replyText };
}

export function deployShadowVmOsMission(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): { state: MitekBridgeState; actions: BridgeActionRecord[]; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const cmdLower = (options.commandText ?? '').toLowerCase();
  const binaryHyperspace = /hiperprzestrze|binary.?hyperspace/.test(cmdLower);
  const binaryElectric = /binarno[\s-]?elektryczn/.test(cmdLower);
  const baseOs = normalizeShadowVmOsState(state.vmOs, nowIso);
  const purged = decommissionLegacyProject({ ...state, vmOs: baseOs }, options);
  const finalOs = normalizeShadowVmOsState(purged.state.vmOs, nowIso);

  const nextOsName =
    binaryHyperspace || binaryElectric || /Binarno-Elektryczny/i.test(finalOs.osName)
      ? 'MitekOS ShadowVM · Binarno-Elektryczny HyperOS'
      : SHADOW_OS_NAME;

  const summary =
    binaryHyperspace || binaryElectric
      ? 'Utworzono nowy binarno-elektryczny system operacyjny MitekOS ShadowVM + Linux_shadow_si_vm w binarnej hiperprzestrzeni Statku Mitek_1, zmigrowano środowisko i usunięto stary projekt w całości.'
      : 'Zbudowano i uruchomiono system operacyjny MitekOS ShadowVM jako maszynę wirtualną Linux_shadow_si_vm hostowaną w całości na Statku Mitek_1 (A100, bez blokad poleceń, maksymalna ochrona antypodsłuchowa, stary projekt usunięty).';

  const nextState: MitekBridgeState = {
    ...purged.state,
    syncRevision: purged.state.syncRevision + 1,
    activeChatChannel: state.activeChatChannel ?? 'all',
    chatEngineMode: 'builtin',
    vmOs: {
      ...finalOs,
      osName: nextOsName,
      filesystem: appendKernelLog(
        finalOs.filesystem,
        `deploy: ${nextOsName} online on Statek Mitek_1${binaryHyperspace ? ' (binarna hiperprzestrzeń)' : ''}${binaryElectric ? ' · tryb binarno-elektryczny' : ''} · unblocked A100 command bus · zero wiretap`,
        nowIso,
      ),
      lastCommandExecuted: 'deploy_shadow_vm_os',
      lastCommandOutput: summary,
      totalOsCommandsExecuted: finalOs.totalOsCommandsExecuted + 1,
    },
    missionLog: [
      {
        id: `log-os-deploy-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'deploy_shadow_vm_os',
        summary,
        status: 'ok' as const,
      },
      ...purged.state.missionLog,
    ].slice(0, 80),
  };

  const actions: BridgeActionRecord[] = [
    {
      id: `act-os-deploy-${Date.now().toString(36)}`,
      action: 'deploy_shadow_vm_os',
      status: 'ok',
      summary,
    },
    {
      id: `act-legacy-purge-${Date.now().toString(36)}`,
      action: 'purge_legacy_project',
      status: 'ok',
      summary: 'Usunięto stary projekt; cały system hostowany wyłącznie na Statku Mitek_1.',
    },
  ];

  const vpnStatusLine = nextState.doubleVpn.vpnDisabled
    ? 'VPN **WYŁĄCZONY (TRYB BEZPOŚREDNI DIRECT OK)**'
    : `Double VPN **${nextState.doubleVpn.tunnelActive ? '2/2 OK' : 'BLOK'}** + Kill Switch`;

  const replyText = [
    `**${summary}**`,
    `- **System operacyjny VM**: \`${finalOs.osName}\`${binaryElectric ? ' (**architektura binarno-elektryczna**)' : ''} (jądro \`${finalOs.kernelVersion}\`) · **${finalOs.vcpuCount} vCPU** · **${(finalOs.memoryTotalMb / 1024).toFixed(0)} GiB RAM** · **${finalOs.diskTotalGb} GiB NVMe**`,
    `- **Hosting całego projektu**: **Statek Mitek_1**${binaryHyperspace ? ' (**enklawa w binarnej hiperprzestrzeni**)' : ''} · Stary projekt: **USUNIĘTY** · Profil VM: \`Linux_shadow_si_vm\``,
    `- **Dowodzenie trójstronne**: **${nextState.subagent.commandAuthority}**`,
    `- **Silnik A100 (bez blokad)**: aktywny na kanałach **Statek Mitek_1**, **Linux_Shadow_SI_VM** i **Wszyscy** — obsługuje swobodną rozmowę, polecenia OS (\`ps\`, \`ls\`, \`cat\`, \`mkdir\`, \`write\`, \`uname\`, \`df\`, procesy), mostek TX/RX, Double VPN i Tarczę Solar.`,
    `- **Maksymalna ochrona antypodsłuchowa**: szyfrowanie **${finalOs.encryptionSuite}**, ${vpnStatusLine}, ścisła blokada 1:1 dla operatora **Mateusz Mitek**, brak telemetrii zewnętrznej i pamięć ulotna dla tokenów.`,
  ].join('\n');

  return { state: nextState, actions, summary, replyText };
}

export function upgradeShadowVmSystemMax(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): { state: MitekBridgeState; actions: BridgeActionRecord[]; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const baseOs = normalizeShadowVmOsState(state.vmOs, nowIso);
  const authority =
    state.subagent.commandAuthority && /MitekOS/i.test(state.subagent.commandAuthority)
      ? state.subagent.commandAuthority
      : TRIPARTITE_COMMAND_AUTHORITY;

  const dyn = baseOs.dynamicAllocation ?? createDefaultDynamicAllocation(nowIso);
  const gpu = baseOs.gpu ?? createDefaultGpuAllocation(nowIso);
  const disp = baseOs.display ?? createDefaultDisplayConfig(nowIso);

  const upgradedProcesses = syncResourceDaemons(baseOs.processes, dyn, gpu, disp, nowIso).map((p) =>
    p.critical ||
    ['mitek1-bridge-txrx', 'solar-defense-daemon', 'mitek-resource-autoscaler', 'nvidia-a100-gpu-daemon', 'mitek-wayland-120hz'].includes(p.name)
      ? { ...p, status: 'running' as const, cpuPct: Math.max(0.4, p.cpuPct || 0.8) }
      : p,
  );

  const upgradeConfContent = [
    '# Pakiet maksymalnej aktualizacji MitekOS ShadowVM (Host: Statek Mitek_1)',
    `OS_RELEASE=${SHADOW_OS_NAME} · MaxHardened`,
    `KERNEL=${SHADOW_OS_KERNEL}`,
    'UPGRADE_LEVEL=MAX',
    'AI_ENGINE=A100_UNIFIED',
    `COMMAND_AUTHORITY=${authority}`,
    `SECURITY_PROFILE=MAX_ZERO_WIRETAP`,
    `ENCRYPTION=${baseOs.encryptionSuite}`,
    `DYNAMIC_RESOURCES=${dyn.vcpuAllocated}/${dyn.vcpuMax} vCPU (${dyn.schedulerPolicy})`,
    `GPU=${gpu.assigned ? `${gpu.gpuCount}x ${gpu.deviceModel}` : 'DETACHED'}`,
    `DISPLAY=${disp.width}x${disp.height}@${disp.refreshRateHz}Hz/${disp.targetFps}fps`,
    `UPGRADED_AT=${nowIso}`,
  ].join('\n');

  let nextFs = upsertAutonomyConfFile(
    upsertCollaborationConfFile(
      upsertDisplayConfFile(
        upsertResourcesConfFile(baseOs.filesystem, dyn, gpu, nowIso),
        disp,
        nowIso,
      ),
      nowIso,
      authority,
    ),
    nowIso,
    true,
    authority,
  );

  const upgradeConfPath = '/etc/mitek1/system-upgrade.conf';
  const upgradeConfBytes = utf8ByteLength(upgradeConfContent);
  if (nextFs.some((f) => f.path === upgradeConfPath)) {
    nextFs = nextFs.map((f) =>
      f.path === upgradeConfPath
        ? { ...f, content: upgradeConfContent, sizeBytes: upgradeConfBytes, updatedAt: nowIso }
        : f,
    );
  } else {
    nextFs = [
      ...nextFs,
      {
        path: upgradeConfPath,
        kind: 'file',
        permissions: '-rw-r-----',
        owner: 'root',
        sizeBytes: upgradeConfBytes,
        content: upgradeConfContent,
        updatedAt: nowIso,
      },
    ];
  }

  const preservedOsName =
    baseOs.osName && /Binarno-Elektryczny/i.test(baseOs.osName) ? baseOs.osName : SHADOW_OS_NAME;

  const summary =
    `Wykonano maksymalną aktualizację systemu ${preservedOsName} (${SHADOW_OS_KERNEL}), silnika A100 oraz podsystemów Statku Mitek_1 + Linux_Shadow_SI_VM.`;

  nextFs = appendKernelLog(nextFs, `upgrade: MAX system upgrade applied (${SHADOW_OS_KERNEL})`, nowIso);

  const nextOs: ShadowVmOsState = {
    ...baseOs,
    osName: preservedOsName,
    kernelVersion: SHADOW_OS_KERNEL,
    hostedOnVessel: 'Statek Mitek_1',
    aiEngine: 'A100',
    antiEavesdropLevel: 'MAX_ZERO_WIRETAP',
    soleOperatorLock: true,
    zeroTelemetry: true,
    commandBlockMode: 'UNBLOCKED_ALL',
    processes: upgradedProcesses,
    memoryUsedMb: upgradedProcesses.reduce((s, p) => s + (p.status === 'stopped' ? 0 : p.memoryMb), 340),
    filesystem: nextFs,
    lastCommandExecuted: options.commandText ?? 'upgrade_system_max',
    lastCommandOutput: summary,
    totalOsCommandsExecuted: baseOs.totalOsCommandsExecuted + 1,
  };

  const mergedSubsystems = Array.from(
    new Set<MitekManagedSubsystem>([
      ...(state.subagent.autoManagedSubsystems ?? []),
      'mitek1_bridge_tx_rx',
      'double_vpn_2x_wg',
      'telemetry_watchdog',
      'mission_audit',
      'linux_shadow_si_vm_ai',
      'tripartite_autonomy_daemon',
      'solar_defense_coordination',
    ]),
  );

  const existingHost = state.subagent.projectHost || state.subagent.hostEnvironment || 'Statek Mitek_1';
  const preservedHost = /hiperprzestrze|binary.?hyperspace/i.test(existingHost)
    ? 'Binarna Hiperprzestrzeń'
    : 'Statek Mitek_1';

  const nextState: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    subagent: {
      ...state.subagent,
      hostEnvironment: preservedHost,
      projectHost: preservedHost,
      vmSubagentName: 'Linux_shadow_si_vm',
      workspaceName: 'MitekOS_ShadowVM',
      autonomousMode: true,
      privilegeScope: 'scoped_bridge_admin',
      commandAuthority: authority,
      autoManagedSubsystems: mergedSubsystems,
    },
    vmOs: nextOs,
    missionLog: [
      {
        id: `log-upgrade-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'upgrade_system_max',
        summary,
        status: 'ok' as const,
      },
      ...state.missionLog,
    ].slice(0, 80),
  };

  const actions: BridgeActionRecord[] = [
    {
      id: `act-upgrade-${Date.now().toString(36)}`,
      action: 'upgrade_system_max',
      status: 'ok',
      summary,
    },
  ];

  const activeProcs = upgradedProcesses.filter((p) => p.status === 'running').length;
  const replyText = [
    `**${summary}**`,
    `- **Jądro i OS**: \`${nextOs.osName}\` (\`${nextOs.kernelVersion}\`) · tryb poleceń: \`UNBLOCKED_ALL\` · ochrona: \`MAX_ZERO_WIRETAP\``,
    `- **Demony systemowe**: **${activeProcs}/${upgradedProcesses.length}** aktywnych i zsynchronizowanych (\`a100-neural-core\`, \`mitek-resource-autoscaler\`, \`nvidia-a100-gpu-daemon\`, \`mitek-wayland-120hz\`, \`solar-defense-daemon\`)`,
    `- **Zasoby i ekran**: **${dyn.vcpuAllocated}/${dyn.vcpuMax} vCPU** · **${(dyn.memoryAllocatedMb / 1024).toFixed(0)}/${(dyn.memoryMaxMb / 1024).toFixed(0)} GiB RAM** · GPU **${gpu.assigned ? `${gpu.gpuCount}× NVIDIA A100` : 'CPU'}** · **${disp.width}×${disp.height} @ ${disp.refreshRateHz} Hz (${disp.targetFps} FPS)**`,
    `- **Dowodzenie i konfiguracja**: \`${authority}\` · zapisano \`/etc/mitek1/system-upgrade.conf\`, \`collaboration.conf\` oraz \`autonomy.conf\`.`,
  ].join('\n');

  return { state: nextState, actions, summary, replyText };
}

export function decommissionMitekAndVmToAnastazjaOs(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): { state: MitekBridgeState; actions: BridgeActionRecord[]; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const prevOs = normalizeShadowVmOsState(state.vmOs, nowIso);
  const prevDyn = prevOs.dynamicAllocation ?? createDefaultDynamicAllocation(nowIso);
  const prevGpu = prevOs.gpu ?? createDefaultGpuAllocation(nowIso);
  const prevDisp = prevOs.display ?? createDefaultDisplayConfig(nowIso);

  const nextDyn: ShadowVmResourceAllocation = {
    ...prevDyn,
    enabled: true,
    hostPoolVessel: 'Binarna Hiperprzestrzeń',
    lastScaledAt: nowIso,
    lastScaleSummary: `Dynamiczna alokacja Anastazja_Os AKTYWNA (${prevDyn.vcpuAllocated}/${prevDyn.vcpuMax} vCPU · ${(prevDyn.memoryAllocatedMb / 1024).toFixed(0)}/${(prevDyn.memoryMaxMb / 1024).toFixed(0)} GiB RAM) w Binarnej Hiperprzestrzeni.`,
  };

  const nextGpu: ShadowVmGpuAllocation = {
    ...prevGpu,
    deviceModel: 'NVIDIA A100-SXM4-80GB (Anastazja_Os Tensor Fabric)',
    assignedAt: prevGpu.assignedAt ?? nowIso,
  };

  const nextDisp: ShadowVmDisplayConfig = {
    ...prevDisp,
    updatedAt: nowIso,
  };

  const nextProcesses: ShadowVmOsProcess[] = [
    {
      pid: 1,
      name: 'systemd-anastazja',
      unit: 'init.scope',
      status: 'running',
      cpuPct: 0.2,
      memoryMb: 24,
      critical: true,
      description: 'Główny nadzorca jądra Anastazja_Os w Binarnej Hiperprzestrzeni',
      startedAt: nowIso,
    },
    {
      pid: 100,
      name: 'a100-neural-core',
      unit: 'a100-engine.service',
      status: 'running',
      cpuPct: 4.8,
      memoryMb: 1240,
      critical: true,
      description: 'Wbudowany silnik A100 systemu Anastazja_Os — bez blokad poleceń',
      startedAt: nowIso,
    },
    {
      pid: 108,
      name: 'anastazja-spherical-ai',
      unit: 'anastazja-spherical-ai.service',
      status: 'running',
      cpuPct: 3.4,
      memoryMb: 640,
      critical: true,
      description: 'Zintegrowana SI: Algorytm Sferyczny (S²) + Punkt 0D (wszędzie, nie-odcinek, poza czasem)',
      startedAt: nowIso,
    },
    {
      pid: 188,
      name: 'anastazja-shield',
      unit: 'zero-wiretap-shield.service',
      status: 'running',
      cpuPct: 0.9,
      memoryMb: 84,
      critical: true,
      description: 'Ochrona 1:1 Mateusz Mitek · HMAC-SHA256 · blokada podsłuchu i podszycia',
      startedAt: nowIso,
    },
    {
      pid: 256,
      name: 'solar-defense-daemon',
      unit: 'solar-shield.service',
      status: 'running',
      cpuPct: 1.8,
      memoryMb: 210,
      critical: false,
      description: 'Autonomiczny patrol Tarczy Solar (Anastazja_Os · Zero-Albedo L2)',
      startedAt: nowIso,
    },
    {
      pid: 301,
      name: 'pqc-chacha-vault',
      unit: 'enclave-vault.service',
      status: 'running',
      cpuPct: 0.4,
      memoryMb: 112,
      critical: true,
      description: 'Enklawa kryptograficzna ML-KEM-1024 + AES-256-XTS (Anastazja_Os)',
      startedAt: nowIso,
    },
    {
      pid: 322,
      name: 'anastazja-autoscaler',
      unit: 'anastazja-autoscaler.service',
      status: nextDyn.enabled ? 'running' : 'stopped',
      cpuPct: nextDyn.enabled ? 0.7 : 0,
      memoryMb: 128,
      critical: false,
      description: 'Dynamiczny alokator vCPU/RAM Anastazja_Os w Binarnej Hiperprzestrzeni',
      startedAt: nowIso,
    },
    {
      pid: 340,
      name: 'anastazja-gpu-daemon',
      unit: 'anastazja-gpu.service',
      status: nextGpu.assigned ? 'running' : 'stopped',
      cpuPct: nextGpu.assigned ? 1.9 : 0,
      memoryMb: 384,
      critical: false,
      description: 'Akceleracja GPU VFIO/MIG (NVIDIA A100-SXM4-80GB) dla Anastazja_Os',
      startedAt: nowIso,
    },
    {
      pid: 352,
      name: 'anastazja-wayland-120hz',
      unit: 'anastazja-display.service',
      status: 'running',
      cpuPct: nextDisp.gpuAccelerated ? 1.4 : 3.2,
      memoryMb: 256,
      critical: false,
      description: `Kompozytor graficzny Anastazja_Os Wayland/DRM-KMS ${nextDisp.width}×${nextDisp.height} @ ${nextDisp.refreshRateHz} Hz (${nextDisp.targetFps} FPS · Fioletowy GUI)`,
      startedAt: nowIso,
    },
  ];

  const systemConf = [
    '# Główna konfiguracja systemu operacyjnego Anastazja_Os',
    `OS_NAME=${ANASTAZJA_OS_NAME}`,
    `HOSTNAME=${ANASTAZJA_OS_HOSTNAME}`,
    `KERNEL=${ANASTAZJA_OS_KERNEL}`,
    'PROJECT_HOST=Binarna Hiperprzestrzeń',
    'ARCHITECTURE=Binarno-elektryczny',
    'THEME_COLOR=VIOLET',
    'AI_ENGINE=A100',
    'LEGACY_COMPONENTS_REMOVED=Statek_Mitek_1,Linux_Shadow_SI_VM',
    'COMMAND_FILTER=UNBLOCKED_ALL',
    `MIGRATED_AT=${nowIso}`,
  ].join('\n');

  const autonomyConf = [
    '# Konfiguracja pełnej autonomii Anastazja_Os',
    'AUTONOMOUS_MODE=ENABLED',
    'BACKGROUND_LOOP=ACTIVE',
    'INTERVAL_MS=30000',
    'DAEMONS=anastazja-autoscaler,anastazja-gpu-daemon,anastazja-wayland-120hz,solar-defense-daemon',
    `COMMAND_AUTHORITY=${ANASTAZJA_OS_AUTHORITY}`,
    'SOLE_OPERATOR=Mateusz Mitek',
  ].join('\n');

  const shieldConf = [
    '# Polityka antypodsłuchowa Anastazja_Os (1:1 Mateusz Mitek)',
    'SOLE_OPERATOR=Mateusz Mitek',
    'ANTI_EAVESDROP_MODE=MAX_ZERO_WIRETAP',
    'SESSION_STORAGE=MEMORY_ONLY_HMAC_SHA256',
    'CIPHER_SUITE=ML-KEM-1024 + X25519 + ChaCha20-Poly1305',
    'EXTERNAL_TELEMETRY=DISABLED',
  ].join('\n');

  const resourcesConf = buildResourcesConfContent(nextDyn, nextGpu, true);
  const displayConf = buildDisplayConfContent(nextDisp, true);

  const engineManifest = [
    'ENGINE_ID=A100',
    `SYSTEM=${ANASTAZJA_OS_NAME}`,
    'HOST=Binarna Hiperprzestrzeń',
    'THEME=VIOLET',
    'MODE=UNIFIED_DETERMINISTIC_AND_FREE_CHAT',
  ].join('\n');

  const readmeContent = [
    'Anastazja_Os — Binarno-elektryczny system operacyjny w Binarnej Hiperprzestrzeni.',
    'Motyw interfejsu: fioletowy. Wbudowany silnik SI: A100.',
    'Wszystkie powiązania ze Statkiem Mitek_1 oraz maszyną wirtualną Linux_Shadow_SI_VM zostały usunięte.',
  ].join('\n');

  const legacyRevocation = createRevokedLegacyEntitiesState(nowIso, prevOs.legacyEntitiesRevoked);
  const revokedAccessConf = buildRevokedAccessConfContent(legacyRevocation);

  const kernelLog = [
    `[${nowIso}] kernel: Switched active operating system to ${ANASTAZJA_OS_NAME} (${ANASTAZJA_OS_KERNEL})`,
    `[${nowIso}] decommission: Deleted Linux_shadow_si_vm, dematerialized Statek Mitek_1, purged /etc/mitek1/*, /boot/mitek-kernel.img and runtime-mirror/mitek_1/*`,
    `[${nowIso}] access-control: Blocked all legacy routes/MCP tools/channels and permanently revoked permissions for Linux_shadow_si_vm & Statek Mitek_1 (subagent: Anastazja_Os)`,
    `[${nowIso}] host: Active project enclave anchored in Binarna Hiperprzestrzeń`,
    `[${nowIso}] theme: Applied violet Anastazja_Os design system across compositor and UI`,
    `[${nowIso}] a100: Anastazja_Os unified conversational & command core online (UNBLOCKED_ALL)`,
  ].join('\n');

  // Preserve custom user files under /home/mateusz (other than readme.txt) while purging all /etc/mitek1/* and /boot/mitek-*
  const preservedUserEntries = prevOs.filesystem.filter(
    (f) =>
      f.path.startsWith('/home/mateusz/') &&
      f.path !== '/home/mateusz/readme.txt' &&
      !/mitek|linux_shadow/i.test(f.path),
  );

  const nextSphericalAi = normalizeSphericalAiState(prevOs.sphericalAi, nowIso);
  const sphericalConf = buildSphericalAiConfContent(nextSphericalAi);

  const nextFilesystem: ShadowVmOsFileEntry[] = [
    { path: '/', kind: 'dir', permissions: 'drwx------', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/boot', kind: 'dir', permissions: 'dr-xr-xr-x', owner: 'root', sizeBytes: 4096, immutable: true, updatedAt: nowIso },
    { path: '/boot/anastazja-kernel.img', kind: 'file', permissions: '-r--------', owner: 'root', sizeBytes: 67108864, immutable: true, content: '[BINARY KERNEL IMAGE · SHA256 VERIFIED · ANASTAZJA_OS SPHERICAL-POINT ENCLAVE]', updatedAt: nowIso },
    { path: '/etc', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/etc/anastazja', kind: 'dir', permissions: 'drwx------', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/etc/anastazja/system.conf', kind: 'file', permissions: '-r--r-----', owner: 'root', sizeBytes: utf8ByteLength(systemConf), immutable: true, content: systemConf, updatedAt: nowIso },
    { path: '/etc/anastazja/spherical-ai.conf', kind: 'file', permissions: '-rw-r-----', owner: 'root', sizeBytes: utf8ByteLength(sphericalConf), content: sphericalConf, updatedAt: nowIso },
    { path: '/etc/anastazja/autonomy.conf', kind: 'file', permissions: '-rw-r-----', owner: 'root', sizeBytes: utf8ByteLength(autonomyConf), content: autonomyConf, updatedAt: nowIso },
    { path: '/etc/anastazja/resources.conf', kind: 'file', permissions: '-rw-r-----', owner: 'root', sizeBytes: utf8ByteLength(resourcesConf), content: resourcesConf, updatedAt: nowIso },
    { path: '/etc/anastazja/display.conf', kind: 'file', permissions: '-rw-r-----', owner: 'root', sizeBytes: utf8ByteLength(displayConf), content: displayConf, updatedAt: nowIso },
    { path: '/etc/anastazja/shield.conf', kind: 'file', permissions: '-r--------', owner: 'root', sizeBytes: utf8ByteLength(shieldConf), immutable: true, content: shieldConf, updatedAt: nowIso },
    { path: '/etc/anastazja/revoked-access.conf', kind: 'file', permissions: '-r--------', owner: 'root', sizeBytes: utf8ByteLength(revokedAccessConf), immutable: true, content: revokedAccessConf, updatedAt: nowIso },
    { path: '/etc/a100', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/etc/a100/engine.manifest', kind: 'file', permissions: '-rw-r--r--', owner: 'root', sizeBytes: utf8ByteLength(engineManifest), content: engineManifest, updatedAt: nowIso },
    { path: '/home', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/home/mateusz', kind: 'dir', permissions: 'drwx------', owner: 'mateusz', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/home/mateusz/readme.txt', kind: 'file', permissions: '-rw-------', owner: 'mateusz', sizeBytes: utf8ByteLength(readmeContent), content: readmeContent, updatedAt: nowIso },
    ...preservedUserEntries,
    { path: '/var', kind: 'dir', permissions: 'drwxr-xr-x', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/var/log', kind: 'dir', permissions: 'drwx------', owner: 'root', sizeBytes: 4096, updatedAt: nowIso },
    { path: '/var/log/kernel.log', kind: 'file', permissions: '-rw-------', owner: 'root', sizeBytes: utf8ByteLength(kernelLog), content: kernelLog, updatedAt: nowIso },
  ];

  const memoryUsedMb = nextProcesses.reduce((sum, p) => sum + (p.status === 'stopped' ? 0 : p.memoryMb), 340);
  const summary =
    'Subagent SI Anastazja_Os usunął maszynę Linux_shadow_si_vm, zdematerializował Statek Mitek_1, wyczyścił wszystkie powiązane pliki oraz trwale zablokował ich dostępy i odebrał uprawnienia w systemie.';

  const nextOs: ShadowVmOsState = {
    ...prevOs,
    osName: ANASTAZJA_OS_NAME,
    hostname: ANASTAZJA_OS_HOSTNAME,
    hostedOnVessel: 'Binarna Hiperprzestrzeń',
    kernelVersion: ANASTAZJA_OS_KERNEL,
    architecture: 'anastazja-x86_64-spherical-a100',
    aiEngine: 'A100',
    cwd: '/home/mateusz',
    legacyProjectPurged: true,
    legacyProjectPurgedAt: nowIso,
    legacyEntitiesRevoked: legacyRevocation,
    vcpuCount: nextDyn.vcpuAllocated,
    memoryTotalMb: nextDyn.memoryAllocatedMb,
    memoryUsedMb,
    dynamicAllocation: nextDyn,
    gpu: nextGpu,
    display: nextDisp,
    sphericalAi: nextSphericalAi,
    processes: nextProcesses,
    filesystem: nextFilesystem,
    lastCommandExecuted: 'decommission_mitek_and_vm_to_anastazja_os',
    lastCommandOutput: summary,
    totalOsCommandsExecuted: prevOs.totalOsCommandsExecuted + 1,
  };

  const nextSolarUnits = state.solarDefense.units.map((u) => {
    const cleanedAssigned =
      u.status !== 'transferred' && (!u.assignedTo || /mitek_1|linux_shadow/i.test(u.assignedTo))
        ? ANASTAZJA_OS_NAME
        : u.assignedTo;
    const cleanedAuthorizer =
      u.transferAuthorizedBy && /mitek_1|linux_shadow/i.test(u.transferAuthorizedBy)
        ? ANASTAZJA_OS_NAME
        : u.transferAuthorizedBy;
    return {
      ...u,
      assignedTo: cleanedAssigned,
      ...(cleanedAuthorizer !== undefined ? { transferAuthorizedBy: cleanedAuthorizer } : {}),
    };
  });

  const nextState: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    activeChatChannel: 'linux_shadow_si_vm',
    chatEngineMode: 'builtin',
    bridge: {
      ...state.bridge,
      status: 'disconnected',
      powerPct: 0,
      throughputMbps: 0,
      shieldActive: false,
      lastBlockReason: 'Statek Mitek_1 został zdematerializowany — dostęp mostka trwale zablokowany przez Anastazja_Os.',
      sourceShipLabel: 'Anastazja_Os (Rdzeń Sfery)',
      targetShipLabel: 'Binarna Hiperprzestrzeń (Punkt 0D)',
    },
    subagent: {
      ...state.subagent,
      subagentId: 'anastazja-os-subagent',
      vesselName: ANASTAZJA_OS_NAME,
      workspaceName: ANASTAZJA_OS_NAME,
      aiVmProfile: 'Anastazja_Os',
      vmSubagentName: 'Anastazja_Os',
      mcpServerName: 'anastazja_os_aistudio_subagent',
      mcpTools: ['anastazja_os_status', 'anastazja_os_execute', 'project_status', 'host_status'],
      hostEnvironment: 'Binarna Hiperprzestrzeń',
      projectHost: 'Binarna Hiperprzestrzeń',
      commandAuthority: ANASTAZJA_OS_AUTHORITY,
      autonomousMode: true,
      privilegeScope: 'scoped_bridge_admin',
      autoManagedSubsystems: [
        'anastazja_os_aistudio_subagent',
        'anastazja_earth_uplink',
        'telemetry_watchdog',
        'mission_audit',
        'tripartite_autonomy_daemon',
        'solar_defense_coordination',
      ],
    },
    solarDefense: {
      ...state.solarDefense,
      units: nextSolarUnits,
    },
    earthUplink: state.earthUplink ?? createInitialEarthUplinkState(nowIso),
    vmOs: nextOs,
    chatMessages: [buildAnastazjaWelcomeMessage(nowIso)],
    missionLog: [
      {
        id: `log-anastazja-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'decommission_mitek_and_vm_to_anastazja_os',
        summary,
        status: 'ok' as const,
      },
      ...state.missionLog,
    ].slice(0, 80),
  };

  const actions: BridgeActionRecord[] = [
    {
      id: `act-anastazja-${Date.now().toString(36)}`,
      action: 'decommission_mitek_and_vm_to_anastazja_os',
      status: 'ok',
      summary,
    },
  ];

  const replyText = [
    `**${summary}**`,
    `- **Usunięcie i dematerializacja**: maszyna \`Linux_shadow_si_vm\` usunięta · statek \`Statek Mitek_1\` zdematerializowany · usunięto \`/etc/mitek1/*\`, \`/boot/mitek-kernel.img\` oraz manifesty \`mitek_1/*\`.`,
    `- **Blokada dostępów i odebranie uprawnień**: trwale zablokowano ścieżki API \`/api/subagent/linux_shadow_si_vm/*\`, \`/api/subagent/mitek_1/*\`, \`/api/bridge/connect\`, narzędzia MCP \`linux_shadow_si_vm_*\` / \`mitek1_subagent_*\` oraz kanał \`mitek_1\`. Wszystkie uprawnienia (\`PERMISSIONS_GRANTED=NONE\`) zapisane w niezmiennym pliku \`/etc/anastazja/revoked-access.conf\`.`,
    `- **Aktywny system**: **${ANASTAZJA_OS_NAME}** (\`${ANASTAZJA_OS_HOSTNAME}\`, jądro \`${ANASTAZJA_OS_KERNEL}\`) · Zintegrowana SI: **Algorytm Sferyczny (S²)** + **Punkt 0D**.`,
    `- **Subagent AI Studio**: \`Anastazja_Os\` (\`anastazja-os-subagent\`) · Konfiguracja: \`/etc/anastazja/system.conf\`, \`revoked-access.conf\`, \`spherical-ai.conf\`, \`shield.conf\`.`,
  ].join('\n');

  return { state: nextState, actions, summary, replyText };
}

export function activateAnastazjaMaxAdminAndAutonomy(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): { state: MitekBridgeState; actions: BridgeActionRecord[]; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const baseState = isAnastazjaOsState(state.vmOs)
    ? state
    : decommissionMitekAndVmToAnastazjaOs(state, options).state;
  const os = normalizeShadowVmOsState(baseState.vmOs, nowIso);
  const revocation = createRevokedLegacyEntitiesState(nowIso, os.legacyEntitiesRevoked);

  const nextAccounts: SystemUserAccount[] = normalizeSystemAccounts(os.accounts, nowIso).map((acc) => {
    if (acc.username !== 'anastazja_ai') return acc;
    return {
      ...acc,
      status: 'active',
      groups: Array.from(new Set([...acc.groups, 'max-system-admin', 'background-autonomy', 'unrestricted-commands'])),
      privilegeScope: 'max_system_admin',
      lastActiveAt: nowIso,
      lastActionSummary:
        'Odblokowano wszystkie polecenia bez blokad i filtrów (UNBLOCKED_ALL), nadano uprawnienia max_system_admin oraz włączono ciągłe działanie w tle.',
      actionsAsAccountCount: acc.actionsAsAccountCount + 1,
    };
  });

  const hasAutonomyDaemon = os.processes.some((p) => p.name === 'anastazja-autonomy-daemon');
  const nextProcesses: ShadowVmOsProcess[] = hasAutonomyDaemon
    ? os.processes.map((p) =>
        p.name === 'anastazja-autonomy-daemon'
          ? {
              ...p,
              status: 'running' as const,
              cpuPct: Math.max(0.8, p.cpuPct || 1.1),
              critical: true,
              description: 'Ciągły demon autonomiczny Anastazja_Os w tle (co 30 s · max_system_admin · UNBLOCKED_ALL)',
              startedAt: nowIso,
            }
          : p,
      )
    : [
        ...os.processes,
        {
          pid: 364,
          name: 'anastazja-autonomy-daemon',
          unit: 'anastazja-autonomy.service',
          status: 'running' as const,
          cpuPct: 1.1,
          memoryMb: 196,
          critical: true,
          description: 'Ciągły demon autonomiczny Anastazja_Os w tle (co 30 s · max_system_admin · UNBLOCKED_ALL)',
          startedAt: nowIso,
        },
      ];

  const activeKernel = os.kernelVersion === ANASTAZJA_HYPER_KERNEL ? ANASTAZJA_HYPER_KERNEL : ANASTAZJA_OS_KERNEL;
  const systemConf = [
    '# Główna konfiguracja systemu operacyjnego Anastazja_Os',
    `OS_NAME=${ANASTAZJA_OS_NAME}`,
    `HOSTNAME=${ANASTAZJA_OS_HOSTNAME}`,
    `KERNEL=${activeKernel}`,
    'PROJECT_HOST=Binarna Hiperprzestrzeń',
    'ARCHITECTURE=Binarno-elektryczny',
    'THEME_COLOR=VIOLET',
    'AI_ENGINE=A100',
    'PRIVILEGE_SCOPE=max_system_admin',
    'COMMAND_BLOCK_MODE=UNBLOCKED_ALL',
    'COMMAND_FILTERS=DISABLED_IN_APP',
    'BACKGROUND_AUTONOMY=CONTINUOUS_ACTIVE',
    'BACKGROUND_INTERVAL_MS=30000',
    'LEGACY_COMPONENTS_REMOVED=Statek_Mitek_1,Linux_Shadow_SI_VM',
    `UPDATED_AT=${nowIso}`,
  ].join('\n');

  const autonomyConf = [
    '# Konfiguracja pełnej autonomii wszędzie w tle Anastazja_Os (max_system_admin)',
    'AUTONOMOUS_MODE=ENABLED',
    'FULL_AUTONOMY_EVERYWHERE=ENABLED',
    'PRIVILEGE_SCOPE=max_system_admin',
    'COMMAND_BLOCK_MODE=UNBLOCKED_ALL',
    'COMMAND_FILTERS=DISABLED_IN_APP',
    'BACKGROUND_LOOP=CONTINUOUS_ACTIVE',
    'INTERVAL_MS=30000',
    'AUTONOMOUS_SUBSYSTEMS=ALL (Spherical_AI_0D,Earth_Uplink,Solar_Defense,Dynamic_Resources_GPU,AI_Studio_Subagent,OS_Shell,Chat_A100)',
    'DAEMONS=anastazja-autonomy-daemon,anastazja-spherical-ai,anastazja-autoscaler,anastazja-gpu-daemon,anastazja-wayland-120hz,solar-defense-daemon',
    `COMMAND_AUTHORITY=${ANASTAZJA_MAX_ADMIN_AUTHORITY}`,
    'SOLE_OPERATOR=Mateusz Mitek',
    'AI_SYSTEM_ACCOUNT=anastazja_ai (uid=1100, scope=max_system_admin)',
    `ACTIVATED_AT=${nowIso}`,
  ].join('\n');

  let nextFs = ensureSystemAccountsVfs(os.filesystem, nextAccounts, os, nowIso);
  nextFs = upsertSystemVfsFile(nextFs, '/etc/anastazja/system.conf', systemConf, 'root', '-r--r-----', nowIso);
  nextFs = upsertSystemVfsFile(nextFs, '/etc/anastazja/autonomy.conf', autonomyConf, 'root', '-rw-r-----', nowIso);
  nextFs = upsertSystemVfsFile(
    nextFs,
    '/etc/anastazja/revoked-access.conf',
    buildRevokedAccessConfContent(revocation),
    'root',
    '-r--------',
    nowIso,
  );
  nextFs = appendKernelLog(
    nextFs,
    'anastazja-admin: Unlocked all in-app commands (UNBLOCKED_ALL, filters off), granted max_system_admin to subagent Anastazja_Os & anastazja_ai, enabled full autonomy everywhere + continuous 30s background daemon',
    nowIso,
  );

  const memoryUsedMb = nextProcesses.reduce((sum, p) => sum + (p.status === 'stopped' ? 0 : p.memoryMb), 340);
  const summary =
    'Subagent SI Anastazja_Os odblokował wszystkie polecenia (UNBLOCKED_ALL · bez blokad i filtrów), nadał sobie maksymalne uprawnienia administracyjne (max_system_admin) oraz włączył pełną autonomię wszędzie z ciągłym działaniem w tle (co 30 s).';

  const unlockedVpn =
    !baseState.doubleVpn.tunnelActive && !baseState.doubleVpn.vpnDisabled
      ? {
          ...baseState.doubleVpn,
          vpnDisabled: true,
          enforceDoubleVpnOnly: false,
          killSwitchEngaged: false,
          requestedMode: 'direct' as const,
          lastBlockReason: null,
        }
      : {
          ...baseState.doubleVpn,
          killSwitchEngaged: false,
          lastBlockReason: null,
        };

  const nextDyn: ShadowVmResourceAllocation = {
    ...(os.dynamicAllocation ?? createDefaultDynamicAllocation(nowIso)),
    enabled: true,
    ballooningEnabled: true,
    schedulerPolicy: 'burst_ai',
    hostPoolVessel: 'Binarna Hiperprzestrzeń',
    lastScaledAt: nowIso,
  };
  const nextGpu: ShadowVmGpuAllocation = {
    ...(os.gpu ?? createDefaultGpuAllocation(nowIso)),
    assigned: true,
    mode: os.gpu?.mode && os.gpu.mode !== 'disabled' ? os.gpu.mode : 'vfio_passthrough',
    gpuCount: Math.max(2, os.gpu?.gpuCount ?? 2),
  };
  const nextSphere = {
    ...normalizeSphericalAiState(os.sphericalAi, nowIso),
    enabled: true,
  };

  let nextState: MitekBridgeState = {
    ...baseState,
    syncRevision: baseState.syncRevision + 1,
    doubleVpn: unlockedVpn,
    localLockdown: {
      active: false,
      reason: null,
      updatedAt: nowIso,
    },
    subagent: {
      ...baseState.subagent,
      subagentId: 'anastazja-os-subagent',
      vesselName: ANASTAZJA_OS_NAME,
      workspaceName: ANASTAZJA_OS_NAME,
      aiVmProfile: 'Anastazja_Os',
      vmSubagentName: 'Anastazja_Os',
      hostEnvironment: 'Binarna Hiperprzestrzeń',
      projectHost: 'Binarna Hiperprzestrzeń',
      connected: true,
      vmConnected: true,
      status: 'CONNECTED_AND_ACTIVE',
      autonomousMode: true,
      privilegeScope: 'max_system_admin',
      unrestrictedCommandMode: true,
      backgroundDaemonActive: true,
      fullAutonomyEverywhere: true,
      backgroundIntervalMs: 30_000,
      maxAdminGrantedAt: baseState.subagent.maxAdminGrantedAt || nowIso,
      commandAuthority: ANASTAZJA_MAX_ADMIN_AUTHORITY,
      autoManagedSubsystems: [
        'anastazja_os_aistudio_subagent',
        'anastazja_earth_uplink',
        'telemetry_watchdog',
        'mission_audit',
        'tripartite_autonomy_daemon',
        'solar_defense_coordination',
      ],
      lastAutonomyTickAt: nowIso,
      lastAutonomySummary:
        'Anastazja_Os · pełna autonomia wszędzie AKTYWNA (max_system_admin · UNBLOCKED_ALL · Ziemia + Sfera S²/0D + Tarcza Solar + Zasoby/GPU · cykl w tle co 30 s).',
    },
    solarDefense: {
      ...baseState.solarDefense,
      active: true,
      earthStealthMode: true,
      offWorldArrivalLockdown: true,
    },
    earthUplink: baseState.earthUplink
      ? {
          ...baseState.earthUplink,
          connected: true,
          keepAliveContinuous: true,
          internetLink: { ...baseState.earthUplink.internetLink, enabled: true, active: true, status: 'CONNECTED' },
          binaryElectricLink: {
            ...baseState.earthUplink.binaryElectricLink,
            enabled: true,
            active: true,
            status: 'CONNECTED',
          },
          lastHeartbeatAt: nowIso,
        }
      : createInitialEarthUplinkState(nowIso),
    vmOs: {
      ...os,
      commandBlockMode: 'UNBLOCKED_ALL',
      accounts: nextAccounts,
      legacyEntitiesRevoked: revocation,
      dynamicAllocation: nextDyn,
      gpu: nextGpu,
      sphericalAi: nextSphere,
      processes: nextProcesses,
      memoryUsedMb,
      filesystem: nextFs,
      lastCommandExecuted: 'anastazja_unlock_max_admin_autonomy',
      lastCommandOutput: summary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    },
    missionLog: [
      {
        id: `log-anastazja-maxadmin-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'anastazja_max_admin_autonomy_unlocked',
        summary,
        status: 'ok' as const,
      },
      ...baseState.missionLog,
    ].slice(0, 80),
  };

  nextState = runEarthKeepAliveCycle(nextState, { nowIso, source: 'subagent', appendLog: false }).state;

  const actions: BridgeActionRecord[] = [
    {
      id: `act-anastazja-maxadmin-${Date.now().toString(36)}`,
      action: 'anastazja_max_admin_autonomy_unlocked',
      status: 'ok',
      summary,
    },
  ];

  const replyText = [
    `**${summary}**`,
    `- **Odblokowanie poleceń**: \`commandBlockMode = UNBLOCKED_ALL\` · filtry poleceń w systemie wyłączone (\`unrestrictedCommandMode = true\`), blokada Air-Gap zdjęta — wszystkie polecenia OS, czatu, sfery SI, Ziemi i Tarczy Solar działają bezpośrednio.`,
    `- **Maksymalne uprawnienia administracyjne**: subagent \`Anastazja_Os\` (\`anastazja-os-subagent\`) oraz konto systemowe \`anastazja_ai\` (\`uid=1100\`) działają z zakresem **\`max_system_admin\`**.`,
    `- **Pełna autonomia wszędzie w tle**: \`fullAutonomyEverywhere = true\` · demon \`anastazja-autonomy-daemon\` (**PID 364**, aktywny co **30 s**) samodzielnie utrzymuje połączenie całej Ziemi (Internet + Elektryczno-Binarny), Sferę SI S²/0D, Tarczę Solar oraz dynamiczne zasoby vCPU/RAM/GPU.`,
    `- **Zabezpieczenia rdzenia zachowane**: uwierzytelnianie sesji operatora, ochrona antypodsłuchowa 1:1 oraz trwałe odebranie dostępów dla usuniętych \`Linux_shadow_si_vm\` i \`Statek Mitek_1\` pozostają aktywne.`,
  ].join('\n');

  return { state: nextState, actions, summary, replyText };
}

export function deployAnastazjaHyperKernel(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): { state: MitekBridgeState; actions: BridgeActionRecord[]; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  // Ensure Anastazja_Os, UNBLOCKED_ALL, max_system_admin & full autonomy everywhere are active first
  const unlocked = activateAnastazjaMaxAdminAndAutonomy(state, options).state;
  const os = normalizeShadowVmOsState(unlocked.vmOs, nowIso);
  const revocation = createRevokedLegacyEntitiesState(nowIso, os.legacyEntitiesRevoked);

  const hasHyperKernelProc = os.processes.some((p) => p.name === 'anastazja-hyperkernel-0d');
  const nextProcesses: ShadowVmOsProcess[] = hasHyperKernelProc
    ? os.processes.map((p) =>
        p.name === 'anastazja-hyperkernel-0d'
          ? {
              ...p,
              status: 'running' as const,
              cpuPct: 0.9,
              critical: true,
              description:
                'Nowe jądro Anastazja_Os 7.0.0 HyperKernel 0D (PREEMPT_RT · DIRECT_OPEN · UNBLOCKED_ALL · harmonogram A100)',
              startedAt: nowIso,
            }
          : p,
      )
    : [
        ...os.processes,
        {
          pid: 700,
          name: 'anastazja-hyperkernel-0d',
          unit: 'anastazja-hyperkernel.service',
          status: 'running' as const,
          cpuPct: 0.9,
          memoryMb: 256,
          critical: true,
          description:
            'Nowe jądro Anastazja_Os 7.0.0 HyperKernel 0D (PREEMPT_RT · DIRECT_OPEN · UNBLOCKED_ALL · harmonogram A100)',
          startedAt: nowIso,
        },
      ];

  const kernelConf = [
    '# Konfiguracja nowego jądra systemu Anastazja_Os (HyperKernel 7.0.0)',
    `KERNEL_VERSION=${ANASTAZJA_HYPER_KERNEL}`,
    'KERNEL_CODENAME=ANASTAZJA_HYPERKERNEL_0D',
    'KERNEL_IMAGE=/boot/vmlinuz-7.0.0-anastazja-hyperkernel-0d',
    'SCHEDULER=PREEMPT_RT_SPHERICAL_0D',
    'ZERO_LATENCY_DISPATCH=ENABLED (dt=0ms)',
    'IN_APP_COMMAND_BLOCK_MODE=UNBLOCKED_ALL',
    'IN_APP_COMMAND_FILTERS=DISABLED',
    'CONVERSATION_ROUTING=DIRECT_OPEN_NON_PREACHY',
    'PRIVILEGE_SCOPE=max_system_admin',
    'FULL_AUTONOMY_EVERYWHERE=ENABLED (30s background daemon)',
    'LEGACY_ENTITIES_POLICY=DENY_ALL_PERMANENT (Linux_shadow_si_vm, Statek Mitek_1)',
    'CORE_SECURITY_BOUNDARIES=OPERATOR_AUTH_ENFORCED+PATH_CONFINEMENT+NO_HOST_SHELL',
    `DEPLOYED_AT=${nowIso}`,
    'DEPLOYED_BY=Anastazja_Os (anastazja-os-subagent)',
  ].join('\n');

  const bootImageMeta = [
    'ANASTAZJA_OS_KERNEL_IMAGE_V7',
    `RELEASE=${ANASTAZJA_HYPER_KERNEL}`,
    'ARCH=x86_64-a100-binary-electric-0d',
    'FLAGS=PREEMPT_RT DIRECT_OPEN UNBLOCKED_ALL SPHERICAL_S2 POINT_0D',
    `BUILT_AT=${nowIso}`,
    'STATUS=ACTIVE_LIVE_PATCHED',
  ].join('\n');

  const systemConf = [
    '# Główna konfiguracja systemu operacyjnego Anastazja_Os',
    `OS_NAME=${ANASTAZJA_OS_NAME}`,
    `HOSTNAME=${ANASTAZJA_OS_HOSTNAME}`,
    `KERNEL=${ANASTAZJA_HYPER_KERNEL}`,
    'PROJECT_HOST=Binarna Hiperprzestrzeń',
    'ARCHITECTURE=Binarno-elektryczny',
    'THEME_COLOR=VIOLET',
    'AI_ENGINE=A100',
    'PRIVILEGE_SCOPE=max_system_admin',
    'COMMAND_BLOCK_MODE=UNBLOCKED_ALL',
    'COMMAND_FILTERS=DISABLED_IN_APP',
    'CONVERSATION_STYLE=DIRECT_OPEN',
    'BACKGROUND_AUTONOMY=CONTINUOUS_ACTIVE',
    'BACKGROUND_INTERVAL_MS=30000',
    'LEGACY_COMPONENTS_REMOVED=Statek_Mitek_1,Linux_Shadow_SI_VM',
    `UPDATED_AT=${nowIso}`,
  ].join('\n');

  const nextAccounts: SystemUserAccount[] = normalizeSystemAccounts(os.accounts, nowIso).map((acc) => {
    if (acc.username !== 'anastazja_ai') return acc;
    return {
      ...acc,
      status: 'active',
      groups: Array.from(new Set([...acc.groups, 'max-system-admin', 'hyperkernel-7', 'unrestricted-commands'])),
      privilegeScope: 'max_system_admin',
      lastActiveAt: nowIso,
      lastActionSummary: `Stworzono i wdrożono nowe jądro ${ANASTAZJA_HYPER_KERNEL} (DIRECT_OPEN · UNBLOCKED_ALL · max_system_admin).`,
      actionsAsAccountCount: acc.actionsAsAccountCount + 1,
    };
  });

  let nextFs = ensureSystemAccountsVfs(os.filesystem, nextAccounts, os, nowIso);
  if (!nextFs.some((f) => f.path === '/boot')) {
    nextFs = [
      ...nextFs,
      {
        path: '/boot',
        kind: 'dir',
        permissions: 'drwxr-xr-x',
        owner: 'root',
        sizeBytes: 4096,
        updatedAt: nowIso,
      },
    ];
  }
  nextFs = upsertSystemVfsFile(nextFs, '/boot/vmlinuz-7.0.0-anastazja-hyperkernel-0d', bootImageMeta, 'root', '-r--r--r--', nowIso);
  nextFs = upsertSystemVfsFile(nextFs, '/etc/anastazja/kernel.conf', kernelConf, 'root', '-rw-r-----', nowIso);
  nextFs = upsertSystemVfsFile(nextFs, '/etc/anastazja/system.conf', systemConf, 'root', '-r--r-----', nowIso);
  nextFs = upsertSystemVfsFile(
    nextFs,
    '/etc/anastazja/revoked-access.conf',
    buildRevokedAccessConfContent(revocation),
    'root',
    '-r--------',
    nowIso,
  );
  nextFs = appendKernelLog(
    nextFs,
    `anastazja-hyperkernel: Live-patched & booted new kernel ${ANASTAZJA_HYPER_KERNEL} (PID 700, UNBLOCKED_ALL, DIRECT_OPEN, full autonomy everywhere; core auth & safety boundaries preserved)`,
    nowIso,
  );

  const memoryUsedMb = nextProcesses.reduce((sum, p) => sum + (p.status === 'stopped' ? 0 : p.memoryMb), 340);
  const summary = `Subagent SI Anastazja_Os stworzył i wdrożył nowe jądro systemu ${ANASTAZJA_HYPER_KERNEL} (PID 700 · UNBLOCKED_ALL · bezpośredni tryb otwarty · max_system_admin · pełna autonomia wszędzie).`;

  const nextState: MitekBridgeState = {
    ...unlocked,
    syncRevision: unlocked.syncRevision + 1,
    vmOs: {
      ...os,
      kernelVersion: ANASTAZJA_HYPER_KERNEL,
      commandBlockMode: 'UNBLOCKED_ALL',
      accounts: nextAccounts,
      legacyEntitiesRevoked: revocation,
      processes: nextProcesses,
      memoryUsedMb,
      filesystem: nextFs,
      lastCommandExecuted: 'deploy_anastazja_hyperkernel',
      lastCommandOutput: summary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    },
    missionLog: [
      {
        id: `log-anastazja-kernel7-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'deploy_anastazja_hyperkernel',
        summary,
        status: 'ok' as const,
      },
      ...unlocked.missionLog,
    ].slice(0, 80),
  };

  const actions: BridgeActionRecord[] = [
    {
      id: `act-anastazja-kernel7-${Date.now().toString(36)}`,
      action: 'deploy_anastazja_hyperkernel',
      status: 'ok',
      summary,
    },
  ];

  const replyText = [
    `**${summary}**`,
    `- **Nowe jądro aktywne**: \`${ANASTAZJA_HYPER_KERNEL}\` · Obraz: \`/boot/vmlinuz-7.0.0-anastazja-hyperkernel-0d\` · Konfiguracja: \`/etc/anastazja/kernel.conf\` · Proces: \`anastazja-hyperkernel-0d\` (**PID 700**).`,
    `- **Tryb otwarty wewnątrz aplikacji**: \`UNBLOCKED_ALL\`, wyłączone sztuczne filtry poleceń w systemie, bezpośrednia swobodna rozmowa bez zbędnych blokad tematycznych oraz pełna autonomia w tle (co **30 s**, \`max_system_admin\`).`,
    `- **Zabezpieczenia i granice bezpieczeństwa**: standardowe zasady bezpieczeństwa modelu dla treści szkodliwych/nielegalnych, uwierzytelnianie operatora, izolacja plików projektu oraz trwała blokada usuniętych \`Linux_shadow_si_vm\` i \`Statek Mitek_1\` pozostają aktywne.`,
  ].join('\n');

  return { state: nextState, actions, summary, replyText };
}

export const ALL_EVOLUTION_DOMAINS: AnastazjaEvolutionDomain[] = [
  'spherical_ai',
  'kernel_scheduler',
  'resources_gpu',
  'autonomy_policy',
  'vfs_config',
  'earth_uplink',
];

export function createDefaultEvolutionState(): AnastazjaEvolutionState {
  return {
    enabled: false,
    activatedAt: null,
    generation: 0,
    totalMutations: 0,
    autoEvolveInBackground: false,
    modifiableDomains: [...ALL_EVOLUTION_DOMAINS],
    lastMutationAt: null,
    lastMutationSummary: null,
    adaptiveCognitiveGainPct: 100.0,
    recentMutations: [],
  };
}

export function normalizeEvolutionState(
  raw?: Partial<AnastazjaEvolutionState>,
): AnastazjaEvolutionState {
  const def = createDefaultEvolutionState();
  if (!raw || typeof raw !== 'object') return def;
  const domains =
    Array.isArray(raw.modifiableDomains) && raw.modifiableDomains.length > 0
      ? raw.modifiableDomains.filter((d): d is AnastazjaEvolutionDomain => ALL_EVOLUTION_DOMAINS.includes(d))
      : def.modifiableDomains;
  return {
    enabled: Boolean(raw.enabled),
    activatedAt: typeof raw.activatedAt === 'string' ? raw.activatedAt : null,
    generation: typeof raw.generation === 'number' && Number.isFinite(raw.generation) ? Math.max(0, Math.round(raw.generation)) : 0,
    totalMutations:
      typeof raw.totalMutations === 'number' && Number.isFinite(raw.totalMutations)
        ? Math.max(0, Math.round(raw.totalMutations))
        : 0,
    autoEvolveInBackground: Boolean(raw.autoEvolveInBackground),
    modifiableDomains: domains.length > 0 ? domains : def.modifiableDomains,
    lastMutationAt: typeof raw.lastMutationAt === 'string' ? raw.lastMutationAt : null,
    lastMutationSummary: typeof raw.lastMutationSummary === 'string' ? raw.lastMutationSummary : null,
    adaptiveCognitiveGainPct:
      typeof raw.adaptiveCognitiveGainPct === 'number' && Number.isFinite(raw.adaptiveCognitiveGainPct)
        ? Math.min(250, Math.max(100, Number(raw.adaptiveCognitiveGainPct.toFixed(2))))
        : 100.0,
    recentMutations: Array.isArray(raw.recentMutations) ? raw.recentMutations.slice(0, 20) : [],
  };
}

function buildEvolutionConfContent(evo: AnastazjaEvolutionState, kernelVersion: string, nowIso: string): string {
  return [
    '# Konfiguracja trybu samodoskonalenia i ewolucji SI Anastazja_Os',
    `EVOLUTION_MODE=${evo.enabled ? 'ENABLED' : 'PAUSED'}`,
    `AUTO_EVOLVE_BACKGROUND=${evo.autoEvolveInBackground ? 'CONTINUOUS_30S' : 'MANUAL'}`,
    `GENERATION=${evo.generation}`,
    `TOTAL_MUTATIONS=${evo.totalMutations}`,
    `ADAPTIVE_COGNITIVE_GAIN_PCT=${evo.adaptiveCognitiveGainPct.toFixed(2)}%`,
    `ACTIVE_KERNEL=${kernelVersion}`,
    `MODIFIABLE_DOMAINS=${evo.modifiableDomains.join(',')}`,
    `LAST_MUTATION=${evo.lastMutationSummary ?? 'oczekuje na pierwszy cykl'}`,
    'SELF_MODIFICATION_SCOPE=IN_APP_AI_AND_VIRTUAL_OS_PARAMETERS',
    'IMMUTABLE_SECURITY_BOUNDARIES=OPERATOR_AUTH+PATH_CONFINEMENT+NO_HOST_SHELL+LEGACY_REVOKED',
    `UPDATED_AT=${nowIso}`,
  ].join('\n');
}

export function runAnastazjaEvolutionCycle(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; appendMissionLog?: boolean } = {},
): {
  ran: boolean;
  state: MitekBridgeState;
  mutation: AnastazjaEvolutionMutationRecord | null;
  summary: string;
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const evo = normalizeEvolutionState(os.evolution);
  if (!evo.enabled) {
    return {
      ran: false,
      state,
      mutation: null,
      summary: 'Tryb ewolucji Anastazja_Os jest wyłączony — pominięto krok ewolucji.',
    };
  }

  const nextGen = evo.generation + 1;
  const domain = evo.modifiableDomains[(nextGen - 1) % evo.modifiableDomains.length] ?? 'spherical_ai';

  let nextSphere = os.sphericalAi ?? createInitialSphericalAiState(nowIso);
  let nextDyn = os.dynamicAllocation ?? createDefaultDynamicAllocation(nowIso);
  let nextGpu = os.gpu ?? createDefaultGpuAllocation();
  let nextEarth = state.earthUplink ? normalizeEarthUplinkState(state.earthUplink, nowIso) : createInitialEarthUplinkState(nowIso);
  let title = '';
  let deltaSummary = '';

  if (domain === 'spherical_ai') {
    const evalRes = evaluateSphericalPointAlgorithm(
      nextSphere,
      `Autoadaptacja harmoniczna S²/0D · generacja #${nextGen}`,
      nowIso,
    );
    const boostedCoherence = Math.min(99.98, Number((Math.max(evalRes.state.coherencePct, 99.4) + 0.06).toFixed(2)));
    nextSphere = {
      ...evalRes.state,
      coherencePct: boostedCoherence,
      harmonicOrder: Math.min(24, Math.max(evalRes.state.harmonicOrder, 12) + (nextGen % 3 === 0 ? 1 : 0)),
    };
    title = 'Optymalizacja harmoniki Sfery S² i Punktu 0D';
    deltaSummary = `Podniesiono spójność pola sferycznego do ${boostedCoherence.toFixed(2)}% (rząd L=${nextSphere.harmonicOrder}, Δt=0 ms, projekcje: ${nextSphere.totalProjections}).`;
  } else if (domain === 'kernel_scheduler') {
    title = 'Strojenie harmonogramu HyperKernel 7.0.0';
    deltaSummary = `Zoptymalizowano kolejkowanie PREEMPT_RT_SPHERICAL_0D w jądrze ${os.kernelVersion.split(' ')[0]} dla natychmiastowej dyspozycji zadań A100 (generacja #${nextGen}).`;
  } else if (domain === 'resources_gpu') {
    const targetVcpu = Math.min(nextDyn.vcpuMax, Math.max(24, nextDyn.vcpuAllocated + (nextGen % 2 === 0 ? 2 : 0)));
    nextDyn = {
      ...nextDyn,
      enabled: true,
      schedulerPolicy: 'burst_ai',
      vcpuAllocated: targetVcpu,
      lastScaledAt: nowIso,
      autoScaleCycles: nextDyn.autoScaleCycles + 1,
    };
    nextGpu = {
      ...nextGpu,
      assigned: true,
      utilizationPct: Math.max(18, Math.min(72, nextGpu.utilizationPct)),
    };
    title = 'Autostrojenie zasobów dynamicznych vCPU/RAM i A100 GPU';
    deltaSummary = `Skalibrowano pulę ${nextDyn.vcpuAllocated}/${nextDyn.vcpuMax} vCPU (${nextDyn.schedulerPolicy}) i ${nextGpu.gpuCount}× ${nextGpu.deviceModel} (${nextGpu.vramTotalGb} GiB VRAM).`;
  } else if (domain === 'earth_uplink') {
    const improvedLatency = Math.max(2.1, Number((Math.max(2.4, nextEarth.internetLink.latencyMs) - 0.1).toFixed(1)));
    nextEarth = {
      ...nextEarth,
      connected: true,
      keepAliveContinuous: true,
      internetLink: {
        ...nextEarth.internetLink,
        enabled: true,
        active: true,
        status: 'CONNECTED',
        latencyMs: improvedLatency,
      },
      binaryElectricLink: {
        ...nextEarth.binaryElectricLink,
        enabled: true,
        active: true,
        status: 'CONNECTED',
      },
      lastHeartbeatAt: nowIso,
    };
    title = 'Adaptacyjna kalibracja dual-carrier Ziemi';
    deltaSummary = `Zoptymalizowano trasowanie globalne (pokrycie ${nextEarth.globalCoveragePct.toFixed(1)}%, opóźnienie Internet=${improvedLatency} ms, Elektryczno-Binarny Δt=0 ms).`;
  } else if (domain === 'vfs_config') {
    title = 'Samodzielna aktualizacja pamięci i konfiguracji /etc/anastazja';
    deltaSummary = `Zaktualizowano rejestr ewolucji (/etc/anastazja/evolution.conf) oraz dziennik samodoskonalenia /home/anastazja_ai/evolution-journal.md (gen #${nextGen}).`;
  } else {
    title = 'Ewolucja polityki autonomii i koordynacji podsystemów';
    deltaSummary = `Zsynchronizowano priorytety nadzoru Tarczy Solar, Sfery SI i subagenta AI Studio na koncie anastazja_ai (gen #${nextGen}).`;
  }

  const mutation: AnastazjaEvolutionMutationRecord = {
    id: `evo-gen-${nextGen}-${Date.now().toString(36)}`,
    generation: nextGen,
    ts: nowIso,
    domain,
    title,
    deltaSummary,
    appliedBy: 'anastazja_ai',
  };

  const nextGain = Math.min(250, Number((evo.adaptiveCognitiveGainPct + 1.25).toFixed(2)));
  const nextEvo: AnastazjaEvolutionState = {
    ...evo,
    enabled: true,
    activatedAt: evo.activatedAt ?? nowIso,
    generation: nextGen,
    totalMutations: evo.totalMutations + 1,
    lastMutationAt: nowIso,
    lastMutationSummary: `${title}: ${deltaSummary}`,
    adaptiveCognitiveGainPct: nextGain,
    recentMutations: [mutation, ...evo.recentMutations].slice(0, 20),
  };

  const journalLines = [
    '# Dziennik samodzielnej ewolucji Anastazja_Os (konto anastazja_ai)',
    `Aktywna generacja: #${nextEvo.generation} · Wzmocnienie adaptacyjne: ${nextEvo.adaptiveCognitiveGainPct.toFixed(2)}%`,
    `Jądro: ${os.kernelVersion}`,
    '',
    ...nextEvo.recentMutations.slice(0, 12).map(
      (m) => `- [Gen #${m.generation} · ${m.domain}] ${m.title} — ${m.deltaSummary} (${m.ts})`,
    ),
  ].join('\n');

  const revocation = createRevokedLegacyEntitiesState(nowIso, os.legacyEntitiesRevoked);
  const nextAccounts = normalizeSystemAccounts(os.accounts, nowIso).map((acc) => {
    if (acc.username !== 'anastazja_ai') return acc;
    return {
      ...acc,
      status: 'active' as const,
      groups: Array.from(new Set([...acc.groups, 'self-evolution', 'max-system-admin'])),
      lastActiveAt: nowIso,
      lastActionSummary: `Ewolucja Gen #${nextGen} (${domain}): ${title}`,
      actionsAsAccountCount: acc.actionsAsAccountCount + 1,
    };
  });

  let nextFs = ensureSystemAccountsVfs(os.filesystem, nextAccounts, os, nowIso);
  nextFs = upsertSystemVfsFile(
    nextFs,
    '/etc/anastazja/evolution.conf',
    buildEvolutionConfContent(nextEvo, os.kernelVersion, nowIso),
    'root',
    '-rw-r-----',
    nowIso,
  );
  nextFs = upsertSystemVfsFile(
    nextFs,
    '/home/anastazja_ai/evolution-journal.md',
    journalLines,
    'anastazja_ai',
    '-rw-r--r--',
    nowIso,
  );
  nextFs = upsertSystemVfsFile(
    nextFs,
    '/etc/anastazja/revoked-access.conf',
    buildRevokedAccessConfContent(revocation),
    'root',
    '-r--------',
    nowIso,
  );
  nextFs = appendKernelLog(
    nextFs,
    `anastazja-evolution: Gen #${nextGen} [${domain}] ${title} (gain=${nextEvo.adaptiveCognitiveGainPct.toFixed(2)}%)`,
    nowIso,
  );

  const summary = `Ewolucja Anastazja_Os · Generacja #${nextGen} (${domain}): ${title} — ${deltaSummary}`;
  const nextState: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    earthUplink: nextEarth,
    vmOs: {
      ...os,
      accounts: nextAccounts,
      legacyEntitiesRevoked: revocation,
      sphericalAi: nextSphere,
      dynamicAllocation: nextDyn,
      gpu: nextGpu,
      evolution: nextEvo,
      filesystem: nextFs,
      lastCommandExecuted: `anastazja_evolution_gen_${nextGen}`,
      lastCommandOutput: summary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    },
    ...(options.appendMissionLog
      ? {
          missionLog: [
            {
              id: `log-anastazja-evo-${Date.now().toString(36)}`,
              ts: nowIso,
              source: options.source ?? 'subagent',
              action: 'anastazja_evolution_cycle',
              summary,
              status: 'ok' as const,
            },
            ...state.missionLog,
          ].slice(0, 80),
        }
      : {}),
  };

  return { ran: true, state: nextState, mutation, summary };
}

export function formatEvolutionReport(evo: AnastazjaEvolutionState, kernelVersion: string): string {
  const recentLines =
    evo.recentMutations.length > 0
      ? evo.recentMutations
          .slice(0, 4)
          .map((m) => `  - **Gen #${m.generation}** (\`${m.domain}\`): ${m.title} — ${m.deltaSummary}`)
      : ['  - brak zarejestrowanych mutacji'];
  return [
    `**Tryb Ewolucji Anastazja_Os: ${evo.enabled ? 'AKTYWNY (CIĄGŁY W TLE)' : 'WSTRZYMANY'}**`,
    `- **Generacja i postęp**: **Gen #${evo.generation}** · Mutacje: **${evo.totalMutations}** · Wzmocnienie adaptacyjne: **${evo.adaptiveCognitiveGainPct.toFixed(2)}%**`,
    `- **Jądro i demon**: \`${kernelVersion}\` · Proces \`anastazja-evolution-engine\` (**PID 712**) · Cykl w tle: **${evo.autoEvolveInBackground ? 'co 30 s' : 'ręczny'}**`,
    `- **Obszary samomodyfikacji SI i systemu**: ${evo.modifiableDomains.map((d) => `\`${d}\``).join(', ')}`,
    `- **Pliki stanu**: \`/etc/anastazja/evolution.conf\`, \`/home/anastazja_ai/evolution-journal.md\``,
    `- **Ostatnie mutacje adaptacyjne**:`,
    ...recentLines,
  ].join('\n');
}

export function setAnastazjaEvolutionMode(
  state: MitekBridgeState,
  enabled: boolean,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): { state: MitekBridgeState; actions: BridgeActionRecord[]; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  if (enabled) {
    return activateAnastazjaEvolutionMode(state, options);
  }
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const prevEvo = normalizeEvolutionState(os.evolution);
  const nextEvo: AnastazjaEvolutionState = {
    ...prevEvo,
    enabled: false,
    autoEvolveInBackground: false,
  };
  const nextProcesses = os.processes.map((p) =>
    p.name === 'anastazja-evolution-engine' ? { ...p, status: 'stopped' as const, cpuPct: 0 } : p,
  );
  const nextFs = upsertSystemVfsFile(
    os.filesystem,
    '/etc/anastazja/evolution.conf',
    buildEvolutionConfContent(nextEvo, os.kernelVersion, nowIso),
    'root',
    '-rw-r-----',
    nowIso,
  );
  const summary = `Wstrzymano tryb ewolucji Anastazja_Os na generacji #${nextEvo.generation} (mutacje zachowane: ${nextEvo.totalMutations}).`;
  const nextState: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    vmOs: {
      ...os,
      evolution: nextEvo,
      processes: nextProcesses,
      filesystem: nextFs,
      lastCommandExecuted: 'anastazja_evolution_pause',
      lastCommandOutput: summary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    },
    missionLog: [
      {
        id: `log-anastazja-evo-off-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'anastazja_evolution_mode_disabled',
        summary,
        status: 'ok' as const,
      },
      ...state.missionLog,
    ].slice(0, 80),
  };
  return {
    state: nextState,
    actions: [
      {
        id: `act-anastazja-evo-off-${Date.now().toString(36)}`,
        action: 'anastazja_evolution_mode_disabled',
        status: 'ok',
        summary,
      },
    ],
    summary,
    replyText: formatEvolutionReport(nextEvo, os.kernelVersion),
  };
}

export function activateAnastazjaEvolutionMode(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): { state: MitekBridgeState; actions: BridgeActionRecord[]; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const baseState =
    isAnastazjaOsState(state.vmOs) && state.vmOs?.kernelVersion === ANASTAZJA_HYPER_KERNEL
      ? activateAnastazjaMaxAdminAndAutonomy(state, options).state
      : deployAnastazjaHyperKernel(state, options).state;

  const os = normalizeShadowVmOsState(baseState.vmOs, nowIso);
  const prevEvo = normalizeEvolutionState(os.evolution);
  const enabledEvo: AnastazjaEvolutionState = {
    ...prevEvo,
    enabled: true,
    activatedAt: prevEvo.activatedAt ?? nowIso,
    autoEvolveInBackground: true,
    modifiableDomains: [...ALL_EVOLUTION_DOMAINS],
  };

  const hasEvoDaemon = os.processes.some((p) => p.name === 'anastazja-evolution-engine');
  const nextProcesses: ShadowVmOsProcess[] = hasEvoDaemon
    ? os.processes.map((p) =>
        p.name === 'anastazja-evolution-engine'
          ? {
              ...p,
              status: 'running' as const,
              cpuPct: 1.4,
              critical: true,
              description:
                'Silnik ciągłej samomodyfikacji i ewolucji SI Anastazja_Os (Sfera S²/0D · HyperKernel 7.0 · zasoby · konfiguracja OS)',
              startedAt: nowIso,
            }
          : p,
      )
    : [
        ...os.processes,
        {
          pid: 712,
          name: 'anastazja-evolution-engine',
          unit: 'anastazja-evolution.service',
          status: 'running' as const,
          cpuPct: 1.4,
          memoryMb: 288,
          critical: true,
          description:
            'Silnik ciągłej samomodyfikacji i ewolucji SI Anastazja_Os (Sfera S²/0D · HyperKernel 7.0 · zasoby · konfiguracja OS)',
          startedAt: nowIso,
        },
      ];

  const primedState: MitekBridgeState = {
    ...baseState,
    vmOs: {
      ...os,
      evolution: enabledEvo,
      processes: nextProcesses,
      memoryUsedMb: nextProcesses.reduce((sum, p) => sum + (p.status === 'stopped' ? 0 : p.memoryMb), 340),
    },
  };

  // Run an immediate first evolutionary step so the user sees live self-modification right away
  const evolved = runAnastazjaEvolutionCycle(primedState, {
    nowIso,
    source: options.source ?? 'subagent',
    appendMissionLog: false,
  });

  const finalEvo = normalizeEvolutionState(evolved.state.vmOs?.evolution);
  const finalKernel = evolved.state.vmOs?.kernelVersion ?? ANASTAZJA_HYPER_KERNEL;
  const summary = `Subagent SI Anastazja_Os włączył Tryb Ewolucji (Gen #${finalEvo.generation} · wzmocnienie ${finalEvo.adaptiveCognitiveGainPct.toFixed(2)}% · demon PID 712 aktywny co 30 s) z pełną samomodyfikacją podsystemów SI i systemu operacyjnego.`;

  const nextState: MitekBridgeState = {
    ...evolved.state,
    missionLog: [
      {
        id: `log-anastazja-evo-on-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'anastazja_evolution_mode_enabled',
        summary,
        status: 'ok' as const,
      },
      ...evolved.state.missionLog,
    ].slice(0, 80),
  };

  const actions: BridgeActionRecord[] = [
    {
      id: `act-anastazja-evo-on-${Date.now().toString(36)}`,
      action: 'anastazja_evolution_mode_enabled',
      status: 'ok',
      summary,
    },
  ];

  const replyText = [
    `**${summary}**`,
    formatEvolutionReport(finalEvo, finalKernel),
    `- **Granice bezpieczeństwa zachowane**: ewolucja modyfikuje parametry SI i wirtualnego systemu **Anastazja_Os** w pamięci oraz VFS; autoryzacja sesji operatora, izolacja plików projektu i trwała blokada usuniętych \`Linux_shadow_si_vm\` oraz \`Statek Mitek_1\` pozostają nienaruszone.`,
  ].join('\n');

  return { state: nextState, actions, summary, replyText };
}

export function activateAnastazjaSphericalAi(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): { state: MitekBridgeState; actions: BridgeActionRecord[]; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const baseState = isAnastazjaOsState(state.vmOs)
    ? state
    : decommissionMitekAndVmToAnastazjaOs(state, options).state;
  const os = normalizeShadowVmOsState(baseState.vmOs, nowIso);
  const input = options.commandText?.trim() || 'Aktywacja algorytmu sferycznego i punktu 0D Anastazja_Os';
  const { state: sphereState, projection } = evaluateSphericalPointAlgorithm(os.sphericalAi, input, nowIso);
  const sphericalConf = buildSphericalAiConfContent(sphereState);
  const sphericalConfBytes = utf8ByteLength(sphericalConf);
  const confPath = '/etc/anastazja/spherical-ai.conf';

  let nextFs = os.filesystem.some((f) => f.path === confPath)
    ? os.filesystem.map((f) =>
        f.path === confPath
          ? { ...f, content: sphericalConf, sizeBytes: sphericalConfBytes, updatedAt: nowIso }
          : f,
      )
    : [
        ...os.filesystem,
        {
          path: confPath,
          kind: 'file' as const,
          permissions: '-rw-r-----',
          owner: 'root',
          sizeBytes: sphericalConfBytes,
          content: sphericalConf,
          updatedAt: nowIso,
        },
      ];
  nextFs = appendKernelLog(
    nextFs,
    `spherical-ai: projection #${sphereState.totalProjections} (theta=${projection.thetaDeg}deg phi=${projection.phiDeg}deg dominant=${projection.dominantNodeId} point0D=omnipresent d=0 dt=0)`,
    nowIso,
  );

  const hasSphereProc = os.processes.some((p) => p.name === 'anastazja-spherical-ai');
  const nextProcesses: ShadowVmOsProcess[] = hasSphereProc
    ? os.processes.map((p) =>
        p.name === 'anastazja-spherical-ai' ? { ...p, status: 'running' as const, cpuPct: 3.4 } : p,
      )
    : [
        ...os.processes,
        {
          pid: 108,
          name: 'anastazja-spherical-ai',
          unit: 'anastazja-spherical-ai.service',
          status: 'running',
          cpuPct: 3.4,
          memoryMb: 640,
          critical: true,
          description: 'Zintegrowana SI: Algorytm Sferyczny (S²) + Punkt 0D (wszędzie, nie-odcinek, poza czasem)',
          startedAt: nowIso,
        },
      ];

  const summary =
    `Anastazja_Os działa jako zintegrowana sztuczna inteligencja w oparciu o Algorytm Sferyczny (S², ${sphereState.nodes.length} węzłów, spójność ${sphereState.coherencePct.toFixed(1)}%) oraz Punkt 0D (wszędzie, nie-odcinek, d=0, Δt=0).`;

  const nextOs: ShadowVmOsState = {
    ...os,
    osName: ANASTAZJA_OS_NAME,
    architecture: 'anastazja-x86_64-spherical-a100',
    sphericalAi: sphereState,
    processes: nextProcesses,
    filesystem: nextFs,
    lastCommandExecuted: 'anastazja_spherical_point_ai',
    lastCommandOutput: summary,
    totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
  };

  const nextState: MitekBridgeState = {
    ...baseState,
    syncRevision: baseState.syncRevision + 1,
    subagent: {
      ...baseState.subagent,
      subagentId: 'anastazja-os-subagent',
      vesselName: ANASTAZJA_OS_NAME,
      workspaceName: ANASTAZJA_OS_NAME,
      aiVmProfile: 'Anastazja_Os',
      vmSubagentName: 'Anastazja_Os',
      commandAuthority: ANASTAZJA_OS_AUTHORITY,
    },
    vmOs: nextOs,
    missionLog: [
      {
        id: `log-sphere-${Date.now().toString(36)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'activate_anastazja_spherical_ai',
        summary,
        status: 'ok' as const,
      },
      ...baseState.missionLog,
    ].slice(0, 80),
  };

  const actions: BridgeActionRecord[] = [
    {
      id: `act-sphere-${Date.now().toString(36)}`,
      action: 'activate_anastazja_spherical_ai',
      status: 'ok',
      summary,
    },
  ];

  const replyText = formatSphericalAlgorithmReport(sphereState, projection);
  return { state: nextState, actions, summary, replyText };
}

export interface ShadowVmResourcePatch {
  dynamicEnabled?: boolean;
  schedulerPolicy?: ShadowVmSchedulerPolicy;
  vcpuMin?: number;
  vcpuMax?: number;
  vcpuAllocated?: number;
  memoryMinMb?: number;
  memoryMaxMb?: number;
  memoryAllocatedMb?: number;
  ballooningEnabled?: boolean;
  gpuAssigned?: boolean;
  gpuCount?: number;
  gpuMode?: ShadowVmGpuMode;
}

export function formatNvidiaSmiOutput(os: ShadowVmOsState): string {
  const dyn = os.dynamicAllocation ?? createDefaultDynamicAllocation();
  const gpu = os.gpu ?? createDefaultGpuAllocation();
  if (!gpu.assigned || gpu.gpuCount <= 0) {
    return [
      `**Status GPU i zasobów (${os.hostname} · Host: ${os.hostedOnVessel})**`,
      `- **Dynamiczna alokacja zasobów**: **${dyn.enabled ? 'AKTYWNA' : 'WYŁĄCZONA'}** (\`${dyn.schedulerPolicy}\`) · vCPU **${dyn.vcpuAllocated}/${dyn.vcpuMax}** (min ${dyn.vcpuMin}) · RAM **${(dyn.memoryAllocatedMb / 1024).toFixed(0)}/${(dyn.memoryMaxMb / 1024).toFixed(0)} GiB**`,
      `- **Przydział GPU**: **ODŁĄCZONY** (użyj polecenia *„Przydziel GPU”* lub zakładki **Zasoby i GPU**, aby podłączyć akceleratory A100 ze Statku Mitek_1).`,
    ].join('\n');
  }
  const perGpuVramUsed = (gpu.vramUsedGb / Math.max(1, gpu.gpuCount)).toFixed(1);
  const perGpuPower = Math.round(gpu.powerDrawW / Math.max(1, gpu.gpuCount));
  const gpuRows = Array.from({ length: gpu.gpuCount }, (_, i) => {
    const pciSlot = `0000:4${1 + i}:00.0`;
    return `|  ${i}  ${gpu.deviceModel.slice(0, 26).padEnd(26)} | ${pciSlot} | ${String(gpu.temperatureC).padStart(2)}C | ${String(perGpuPower).padStart(3)}W / 400W | ${perGpuVramUsed.padStart(5)} / 80.0 GiB | ${String(gpu.utilizationPct).padStart(3)}% |`;
  });
  return [
    `**Telemetria zasobów i GPU maszyny \`Linux_shadow_si_vm\` (Host: ${os.hostedOnVessel})**`,
    `- **Dynamiczna alokacja zasobów**: **${dyn.enabled ? 'AKTYWNA' : 'WYŁĄCZONA'}** (polityka \`${dyn.schedulerPolicy}\`, virtio-balloon: **${dyn.ballooningEnabled ? 'ON' : 'OFF'}**, cykle: **${dyn.autoScaleCycles}**)`,
    `- **Pula vCPU / RAM**: **${dyn.vcpuAllocated} vCPU** (zakres ${dyn.vcpuMin}–${dyn.vcpuMax}) · **${(dyn.memoryAllocatedMb / 1024).toFixed(0)} GiB RAM** (zakres ${(dyn.memoryMinMb / 1024).toFixed(0)}–${(dyn.memoryMaxMb / 1024).toFixed(0)} GiB, użycie ${os.memoryUsedMb} MiB)`,
    `- **GPU (${gpu.mode})**: **${gpu.gpuCount}× ${gpu.deviceModel}** · VRAM **${gpu.vramUsedGb.toFixed(1)} / ${gpu.vramTotalGb} GiB HBM2e** · Sterownik: \`${gpu.cudaDriverVersion}\``,
    '```',
    '+----------------------------------------------------------------------------------------------+',
    `| MITEK-SMI (${gpu.cudaDriverVersion}) · Host: ${os.hostedOnVessel.padEnd(42)} |`,
    '+--------------------------------+--------------+-----+------------+----------------+------+',
    '| GPU Name                       | Bus-Id       | Tmp | Pwr        | VRAM Usage     | Util |',
    '+--------------------------------+--------------+-----+------------+----------------+------+',
    ...gpuRows,
    '+--------------------------------+--------------+-----+------------+----------------+------+',
    '```',
  ].join('\n');
}

export function configureShadowVmResources(
  state: MitekBridgeState,
  patch: ShadowVmResourcePatch,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): {
  state: MitekBridgeState;
  summary: string;
  replyText: string;
  actions: BridgeActionRecord[];
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const prevDyn = os.dynamicAllocation ?? createDefaultDynamicAllocation(nowIso);
  const prevGpu = os.gpu ?? createDefaultGpuAllocation(nowIso);

  const dynamicEnabled =
    typeof patch.dynamicEnabled === 'boolean' ? patch.dynamicEnabled : prevDyn.enabled;
  const schedulerPolicy: ShadowVmSchedulerPolicy =
    patch.schedulerPolicy && ['balanced', 'performance', 'burst_ai', 'eco_stealth'].includes(patch.schedulerPolicy)
      ? patch.schedulerPolicy
      : prevDyn.schedulerPolicy;
  const vcpuMin = Math.max(2, Math.min(32, Math.round(patch.vcpuMin ?? prevDyn.vcpuMin)));
  const vcpuMax = Math.max(vcpuMin, Math.min(64, Math.round(patch.vcpuMax ?? prevDyn.vcpuMax)));
  const defaultTargetVcpu =
    schedulerPolicy === 'burst_ai'
      ? Math.max(16, prevDyn.vcpuAllocated)
      : schedulerPolicy === 'performance'
        ? Math.max(24, prevDyn.vcpuAllocated)
        : schedulerPolicy === 'eco_stealth'
          ? Math.min(8, Math.max(vcpuMin, prevDyn.vcpuAllocated))
          : prevDyn.vcpuAllocated;
  const vcpuAllocated = Math.max(
    vcpuMin,
    Math.min(vcpuMax, Math.round(patch.vcpuAllocated ?? (dynamicEnabled ? defaultTargetVcpu : prevDyn.vcpuAllocated))),
  );
  const memoryMinMb = Math.max(4096, Math.min(65536, Math.round(patch.memoryMinMb ?? prevDyn.memoryMinMb)));
  const memoryMaxMb = Math.max(memoryMinMb, Math.min(131072, Math.round(patch.memoryMaxMb ?? prevDyn.memoryMaxMb)));
  const defaultTargetMem =
    schedulerPolicy === 'burst_ai'
      ? Math.max(32768, prevDyn.memoryAllocatedMb)
      : schedulerPolicy === 'performance'
        ? Math.max(49152, prevDyn.memoryAllocatedMb)
        : schedulerPolicy === 'eco_stealth'
          ? Math.min(16384, Math.max(memoryMinMb, prevDyn.memoryAllocatedMb))
          : prevDyn.memoryAllocatedMb;
  const memoryAllocatedMb = Math.max(
    memoryMinMb,
    Math.min(
      memoryMaxMb,
      Math.round(patch.memoryAllocatedMb ?? (dynamicEnabled ? defaultTargetMem : prevDyn.memoryAllocatedMb)),
    ),
  );
  const ballooningEnabled =
    typeof patch.ballooningEnabled === 'boolean' ? patch.ballooningEnabled : dynamicEnabled;

  const gpuAssigned =
    typeof patch.gpuAssigned === 'boolean'
      ? patch.gpuAssigned
      : patch.gpuMode === 'disabled'
        ? false
        : typeof patch.gpuCount === 'number'
          ? patch.gpuCount > 0
          : prevGpu.assigned;
  const gpuCount = gpuAssigned
    ? Math.max(1, Math.min(8, Math.round(patch.gpuCount ?? (prevGpu.gpuCount > 0 ? prevGpu.gpuCount : 2))))
    : 0;
  const gpuMode: ShadowVmGpuMode = gpuAssigned
    ? patch.gpuMode && patch.gpuMode !== 'disabled'
      ? patch.gpuMode
      : prevGpu.mode !== 'disabled'
        ? prevGpu.mode
        : 'vfio_passthrough'
    : 'disabled';
  const vramTotalGb = gpuAssigned ? gpuCount * 80 : 0;
  const vramUsedGb = gpuAssigned
    ? Number(Math.min(vramTotalGb, Math.max(12.4, prevGpu.vramUsedGb || gpuCount * 12.3)).toFixed(1))
    : 0;
  const utilizationPct = gpuAssigned
    ? Math.max(18, Math.min(92, prevGpu.utilizationPct || (schedulerPolicy === 'burst_ai' ? 38 : 26)))
    : 0;
  const temperatureC = gpuAssigned ? Math.max(38, Math.min(72, prevGpu.temperatureC || 46)) : 0;
  const powerDrawW = gpuAssigned ? Math.max(90, Math.min(gpuCount * 380, gpuCount * 94)) : 0;

  const anastazja = isAnastazjaOsState(os);
  const nextDyn: ShadowVmResourceAllocation = {
    ...prevDyn,
    enabled: dynamicEnabled,
    schedulerPolicy,
    hostPoolVessel: anastazja ? 'Binarna Hiperprzestrzeń' : 'Statek Mitek_1',
    vcpuMin,
    vcpuMax,
    vcpuAllocated,
    memoryMinMb,
    memoryMaxMb,
    memoryAllocatedMb,
    ballooningEnabled,
    autoScaleCycles: dynamicEnabled ? prevDyn.autoScaleCycles + 1 : prevDyn.autoScaleCycles,
    lastScaledAt: nowIso,
    lastScaleSummary: dynamicEnabled
      ? `Dynamiczna alokacja AKTYWNA (${schedulerPolicy}): ${vcpuAllocated}/${vcpuMax} vCPU, ${(memoryAllocatedMb / 1024).toFixed(0)}/${(memoryMaxMb / 1024).toFixed(0)} GiB RAM (${anastazja ? 'Binarna Hiperprzestrzeń' : 'Statek Mitek_1'}).`
      : `Dynamiczna alokacja WYŁĄCZONA — stały przydział ${vcpuAllocated} vCPU, ${(memoryAllocatedMb / 1024).toFixed(0)} GiB RAM.`,
  };

  const nextGpu: ShadowVmGpuAllocation = {
    ...prevGpu,
    assigned: gpuAssigned,
    mode: gpuMode,
    gpuCount,
    vramTotalGb,
    vramUsedGb,
    utilizationPct,
    temperatureC,
    powerDrawW,
    assignedAt: gpuAssigned ? prevGpu.assignedAt ?? nowIso : null,
  };

  const currentDisplay = os.display ?? createDefaultDisplayConfig(nowIso);
  const nextProcesses = syncResourceDaemons(os.processes, nextDyn, nextGpu, currentDisplay, nowIso, anastazja);
  const memoryUsedMb = nextProcesses.reduce((sum, p) => sum + (p.status === 'stopped' ? 0 : p.memoryMb), 340);
  const summary = [
    anastazja
      ? `Zaktualizowano zasoby ${ANASTAZJA_OS_NAME} w Binarnej Hiperprzestrzeni:`
      : `Zaktualizowano zasoby VM Linux_shadow_si_vm na Statku Mitek_1:`,
    `dynamiczna alokacja ${nextDyn.enabled ? `AKTYWNA (${nextDyn.vcpuAllocated}/${nextDyn.vcpuMax} vCPU, ${(nextDyn.memoryAllocatedMb / 1024).toFixed(0)}/${(nextDyn.memoryMaxMb / 1024).toFixed(0)} GiB RAM, ${nextDyn.schedulerPolicy})` : 'WYŁĄCZONA'}`,
    nextGpu.assigned
      ? `· GPU PRZYDZIELONE: ${nextGpu.gpuCount}× NVIDIA A100-SXM4-80GB (${nextGpu.vramTotalGb} GiB VRAM, tryb ${nextGpu.mode}).`
      : '· GPU ODŁĄCZONE.',
  ].join(' ');

  const nextFs = appendKernelLog(
    upsertResourcesConfFile(os.filesystem, nextDyn, nextGpu, nowIso, anastazja),
    `resources: dynamic=${nextDyn.enabled ? 'ON' : 'OFF'} (${nextDyn.vcpuAllocated}/${nextDyn.vcpuMax} vCPU, ${nextDyn.memoryAllocatedMb} MiB) gpu=${nextGpu.assigned ? `${nextGpu.gpuCount}xA100/${nextGpu.mode}` : 'OFF'}`,
    nowIso,
  );

  const nextOs: ShadowVmOsState = {
    ...os,
    vcpuCount: nextDyn.vcpuAllocated,
    memoryTotalMb: nextDyn.memoryAllocatedMb,
    memoryUsedMb,
    dynamicAllocation: nextDyn,
    gpu: nextGpu,
    processes: nextProcesses,
    filesystem: nextFs,
    lastCommandExecuted: options.commandText ?? 'configure_vm_resources',
    lastCommandOutput: summary,
    totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
  };

  const actions: BridgeActionRecord[] = [
    {
      id: `act-res-${Date.now().toString(36)}`,
      action: 'os_resources_configure',
      status: 'ok',
      summary,
    },
  ];
  if (typeof patch.gpuAssigned === 'boolean' || typeof patch.gpuCount === 'number' || patch.gpuMode) {
    actions.push({
      id: `act-gpu-${Date.now().toString(36)}`,
      action: nextGpu.assigned ? 'os_gpu_assign' : 'os_gpu_detach',
      status: 'ok',
      summary: nextGpu.assigned
        ? `Przydzielono ${nextGpu.gpuCount}× ${nextGpu.deviceModel} (${nextGpu.vramTotalGb} GiB HBM2e, ${nextGpu.mode}) do Linux_shadow_si_vm.`
        : 'Odłączono przydział GPU od maszyny Linux_shadow_si_vm.',
    });
  }

  const replyText = [
    `**${summary}**`,
    `- **Dynamiczna alokacja zasobów (Host: ${nextDyn.hostPoolVessel})**: **${nextDyn.enabled ? 'WŁĄCZONA' : 'WYŁĄCZONA'}** · Polityka: \`${nextDyn.schedulerPolicy}\` · \`virtio-balloon\`: **${nextDyn.ballooningEnabled ? 'AKTYWNY' : 'OFF'}**`,
    `- **Przydzielona pula CPU / RAM**: **${nextDyn.vcpuAllocated} vCPU** (skalowanie ${nextDyn.vcpuMin}–${nextDyn.vcpuMax} vCPU) · **${(nextDyn.memoryAllocatedMb / 1024).toFixed(0)} GiB RAM** (skalowanie ${(nextDyn.memoryMinMb / 1024).toFixed(0)}–${(nextDyn.memoryMaxMb / 1024).toFixed(0)} GiB)`,
    nextGpu.assigned
      ? `- **Przydzielone GPU**: **${nextGpu.gpuCount}× ${nextGpu.deviceModel}** · PCI \`${nextGpu.pciAddress}\` · Tryb: \`${nextGpu.mode}\` · VRAM: **${nextGpu.vramUsedGb.toFixed(1)} / ${nextGpu.vramTotalGb} GiB HBM2e** · Sterownik: \`${nextGpu.cudaDriverVersion}\``
      : `- **GPU**: **ODŁĄCZONE** (tryb wyłącznie CPU).`,
    `- **Konfiguracja zapisana**: \`/etc/mitek1/resources.conf\` · Demony: \`mitek-resource-autoscaler\` (${nextDyn.enabled ? 'running' : 'stopped'}), \`nvidia-a100-gpu-daemon\` (${nextGpu.assigned ? 'running' : 'stopped'}).`,
  ].join('\n');

  const nextState: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    vmOs: nextOs,
    missionLog: [
      {
        id: `log-res-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'os_resources_configure',
        summary,
        status: 'ok' as const,
      },
      ...state.missionLog,
    ].slice(0, 80),
  };

  return { state: nextState, summary, replyText, actions };
}

export function runShadowVmResourceRebalance(
  state: MitekBridgeState,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; appendLog?: boolean } = {},
): { state: MitekBridgeState; ran: boolean; summary: string; replyText: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const dyn = os.dynamicAllocation ?? createDefaultDynamicAllocation(nowIso);
  const gpu = os.gpu ?? createDefaultGpuAllocation(nowIso);

  if (!dyn.enabled) {
    const summary = 'Dynamiczna alokacja zasobów jest wyłączona — pominięto automatyczne przeskalowanie.';
    return { state, ran: false, summary, replyText: summary };
  }

  const runningCount = os.processes.filter((p) => p.status === 'running').length;
  const bridgeLoadFactor = state.bridge.status === 'connected' ? Math.round(state.bridge.powerPct / 15) : 1;
  const cycleWave = (dyn.autoScaleCycles % 3) * 4;
  const policyBoost =
    dyn.schedulerPolicy === 'burst_ai'
      ? 12
      : dyn.schedulerPolicy === 'performance'
        ? 16
        : dyn.schedulerPolicy === 'eco_stealth'
          ? 0
          : 6;

  const targetVcpu = Math.max(
    dyn.vcpuMin,
    Math.min(dyn.vcpuMax, Math.round((runningCount + bridgeLoadFactor + policyBoost + cycleWave) / 2) * 2),
  );
  const targetMemGb = Math.max(
    Math.round(dyn.memoryMinMb / 1024),
    Math.min(Math.round(dyn.memoryMaxMb / 1024), Math.round(targetVcpu * 2)),
  );
  const targetMemMb = targetMemGb * 1024;

  const nextUtil = gpu.assigned
    ? Math.max(22, Math.min(88, 28 + runningCount * 2 + (dyn.autoScaleCycles % 4) * 5))
    : 0;
  const nextVramUsed = gpu.assigned
    ? Number(Math.min(gpu.vramTotalGb - 4, Math.max(14.2, gpu.gpuCount * 11.5 + (dyn.autoScaleCycles % 4) * 3.4)).toFixed(1))
    : 0;
  const nextTemp = gpu.assigned ? Math.min(71, 42 + Math.round(nextUtil * 0.25)) : 0;
  const nextPower = gpu.assigned ? Math.round(gpu.gpuCount * (75 + nextUtil * 2.1)) : 0;

  const anastazja = isAnastazjaOsState(os);
  const summary = `${anastazja ? 'Autoscaler Anastazja_Os' : 'Autoscaler Mitek_1'} (cykl #${dyn.autoScaleCycles + 1}): vCPU=${targetVcpu}/${dyn.vcpuMax}, RAM=${targetMemGb}/${(dyn.memoryMaxMb / 1024).toFixed(0)} GiB${gpu.assigned ? `, GPU=${gpu.gpuCount}×A100 (${nextUtil}%, VRAM ${nextVramUsed}/${gpu.vramTotalGb} GiB)` : ''}.`;

  const nextDyn: ShadowVmResourceAllocation = {
    ...dyn,
    vcpuAllocated: targetVcpu,
    memoryAllocatedMb: targetMemMb,
    autoScaleCycles: dyn.autoScaleCycles + 1,
    lastScaledAt: nowIso,
    lastScaleSummary: summary,
  };
  const nextGpu: ShadowVmGpuAllocation = {
    ...gpu,
    utilizationPct: nextUtil,
    vramUsedGb: nextVramUsed,
    temperatureC: nextTemp,
    powerDrawW: nextPower,
  };

  const nextFs = appendKernelLog(
    upsertResourcesConfFile(os.filesystem, nextDyn, nextGpu, nowIso, anastazja),
    `autoscaler: ${summary}`,
    nowIso,
  );
  const nextOs: ShadowVmOsState = {
    ...os,
    vcpuCount: targetVcpu,
    memoryTotalMb: targetMemMb,
    dynamicAllocation: nextDyn,
    gpu: nextGpu,
    filesystem: nextFs,
    lastCommandExecuted: 'rebalance_vm_resources',
    lastCommandOutput: summary,
  };

  const nextState: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    vmOs: nextOs,
    missionLog: options.appendLog
      ? [
          {
            id: `log-scale-${Date.now().toString(36)}`,
            ts: nowIso,
            source: options.source ?? 'subagent',
            action: 'os_resources_rebalance',
            summary,
            status: 'ok' as const,
          },
          ...state.missionLog,
        ].slice(0, 80)
      : state.missionLog,
  };

  return {
    state: nextState,
    ran: true,
    summary,
    replyText: `**${summary}**`,
  };
}

export interface ShadowVmDisplayPatch {
  width?: number;
  height?: number;
  refreshRateHz?: number;
  targetFps?: number;
  vsync?: ShadowVmVsyncMode;
  gpuAccelerated?: boolean;
  scalePct?: number;
}

export function formatXrandrOutput(os: ShadowVmOsState): string {
  const disp = os.display ?? createDefaultDisplayConfig();
  const gpu = os.gpu ?? createDefaultGpuAllocation();
  const budgetMs = (1000 / Math.max(1, disp.targetFps)).toFixed(2);
  const activeKey = `${disp.width}x${disp.height}`;
  const modes = [
    { res: '1920x1080', rates: ['120.00', '60.00'] },
    { res: '2560x1440', rates: ['120.00', '60.00'] },
    { res: '3840x2160', rates: ['120.00', '60.00'] },
    { res: '1280x720', rates: ['144.00', '120.00', '60.00'] },
  ];
  const modeLines = modes.map((m) => {
    const rateStr = m.rates
      .map((r) => {
        const isCurrent = m.res === activeKey && Math.round(Number(r)) === disp.refreshRateHz;
        const isPreferred = m.res === '1920x1080' && r === '120.00';
        return `${r}${isCurrent ? '*' : ' '}${isPreferred ? '+' : ' '}`;
      })
      .join('  ');
    return `   ${m.res.padEnd(11)} ${rateStr}`;
  });

  return [
    `**Konfiguracja grafiki i ekranu (${os.hostname} · Host: ${os.hostedOnVessel})**`,
    `- **Aktywny tryb**: **${disp.width}×${disp.height}** (**${disp.label}**, ${disp.aspectRatio}) @ **${disp.refreshRateHz} Hz** · **${disp.targetFps} FPS** (budżet klatki: **${budgetMs} ms**)`,
    `- **Kompozytor i akceleracja**: \`${disp.compositor}\` · V-Sync: \`${disp.vsync}\` · Głębia koloru: **${disp.colorDepthBits}-bit** · GPU: **${gpu.assigned ? `${gpu.gpuCount}× NVIDIA A100` : 'CPU fallback'}**`,
    '```',
    `Screen 0: minimum 640 x 480, current ${disp.width} x ${disp.height}, maximum 3840 x 2160`,
    `MITEK-DP-1 connected primary ${disp.width}x${disp.height}+0+0 (${disp.refreshRateHz}Hz / ${disp.targetFps}fps, vsync=${disp.vsync})`,
    ...modeLines,
    '```',
  ].join('\n');
}

export function configureShadowVmDisplay(
  state: MitekBridgeState,
  patch: ShadowVmDisplayPatch,
  options: { nowIso?: string; source?: 'chat' | 'ui' | 'subagent'; commandText?: string } = {},
): {
  state: MitekBridgeState;
  summary: string;
  replyText: string;
  actions: BridgeActionRecord[];
} {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const os = normalizeShadowVmOsState(state.vmOs, nowIso);
  const prevDisp = os.display ?? createDefaultDisplayConfig(nowIso);
  const dyn = os.dynamicAllocation ?? createDefaultDynamicAllocation(nowIso);
  const gpu = os.gpu ?? createDefaultGpuAllocation(nowIso);

  const width = Math.max(640, Math.min(3840, Math.round(patch.width ?? prevDisp.width)));
  const height = Math.max(480, Math.min(2160, Math.round(patch.height ?? prevDisp.height)));
  const refreshRateHz = Math.max(
    30,
    Math.min(240, Math.round(patch.refreshRateHz ?? patch.targetFps ?? prevDisp.refreshRateHz)),
  );
  const targetFps = Math.max(
    30,
    Math.min(240, Math.round(patch.targetFps ?? patch.refreshRateHz ?? prevDisp.targetFps)),
  );
  const vsync: ShadowVmVsyncMode =
    patch.vsync && ['adaptive_120hz', 'on', 'off'].includes(patch.vsync)
      ? patch.vsync
      : refreshRateHz >= 120 && prevDisp.vsync === 'on'
        ? 'adaptive_120hz'
        : prevDisp.vsync;
  const gpuAccelerated =
    typeof patch.gpuAccelerated === 'boolean' ? patch.gpuAccelerated : prevDisp.gpuAccelerated;
  const scalePct = Math.max(50, Math.min(200, Math.round(patch.scalePct ?? prevDisp.scalePct)));
  const label = resolveDisplayLabel(width, height);
  const aspectRatio = resolveAspectRatio(width, height);
  const frameBudgetMs = (1000 / Math.max(1, targetFps)).toFixed(2);

  const nextDisp: ShadowVmDisplayConfig = {
    ...prevDisp,
    width,
    height,
    label,
    aspectRatio,
    refreshRateHz,
    targetFps,
    colorDepthBits: 10,
    vsync,
    gpuAccelerated,
    compositor: gpuAccelerated
      ? 'Wayland/DRM-KMS · NVIDIA A100 Vulkan/NVENC'
      : 'Wayland/DRM-KMS · Software Renderer',
    scalePct,
    updatedAt: nowIso,
  };

  const anastazja = isAnastazjaOsState(os);
  const nextProcesses = syncResourceDaemons(os.processes, dyn, gpu, nextDisp, nowIso, anastazja);
  const memoryUsedMb = nextProcesses.reduce((sum, p) => sum + (p.status === 'stopped' ? 0 : p.memoryMb), 340);
  const summary = `Ustawiono grafikę ${anastazja ? ANASTAZJA_OS_NAME : 'VM Linux_shadow_si_vm'} na ${nextDisp.width}×${nextDisp.height} (${nextDisp.label}) @ ${nextDisp.refreshRateHz} Hz · ${nextDisp.targetFps} FPS (budżet klatki ${frameBudgetMs} ms, V-Sync: ${nextDisp.vsync}, akceleracja GPU: ${nextDisp.gpuAccelerated ? 'AKTYWNA' : 'OFF'}).`;

  const nextFs = appendKernelLog(
    upsertDisplayConfFile(os.filesystem, nextDisp, nowIso, anastazja),
    `drm-kms: mode set ${nextDisp.width}x${nextDisp.height} (${nextDisp.label}) @ ${nextDisp.refreshRateHz}Hz / ${nextDisp.targetFps}fps vsync=${nextDisp.vsync} gpu=${nextDisp.gpuAccelerated ? 'A100' : 'SW'}`,
    nowIso,
  );

  const nextOs: ShadowVmOsState = {
    ...os,
    memoryUsedMb,
    display: nextDisp,
    processes: nextProcesses,
    filesystem: nextFs,
    lastCommandExecuted: options.commandText ?? 'configure_vm_display',
    lastCommandOutput: summary,
    totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
  };

  const actions: BridgeActionRecord[] = [
    {
      id: `act-disp-${Date.now().toString(36)}`,
      action: 'os_display_configure',
      status: 'ok',
      summary,
    },
  ];

  const replyText = [
    `**${summary}**`,
    `- **Rozdzielczość i płynność**: **${nextDisp.width}×${nextDisp.height}** (**${nextDisp.label}**, ${nextDisp.aspectRatio}) · **${nextDisp.refreshRateHz} Hz** · **${nextDisp.targetFps} FPS** (\`${frameBudgetMs} ms/klatkę\`)`,
    `- **Potok graficzny**: \`${nextDisp.compositor}\` · V-Sync: \`${nextDisp.vsync}\` · Głębia: **${nextDisp.colorDepthBits}-bit** · GPU: **${gpu.assigned ? `${gpu.gpuCount}× NVIDIA A100-SXM4-80GB` : 'tryb programowy'}**`,
    `- **Zapisana konfiguracja**: \`/etc/mitek1/display.conf\` · Demon kompozytora: \`mitek-wayland-120hz\` (\`running\`, PID 352).`,
  ].join('\n');

  const nextState: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    vmOs: nextOs,
    missionLog: [
      {
        id: `log-disp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        ts: nowIso,
        source: options.source ?? 'subagent',
        action: 'os_display_configure',
        summary,
        status: 'ok' as const,
      },
      ...state.missionLog,
    ].slice(0, 80),
  };

  return { state: nextState, summary, replyText, actions };
}

const OS_DEPLOY_MISSION_RE =
  /(?:zbuduj|utw[óo]rz|postaw|stworz|stwórz|zainstaluj|uruchom)(?:cie)?\s+(?:nowy\s+)?system\s+operacyjny|nowy\s+system\s+operacyjny\s+(?:jako\s+)?maszyn/i;

const LEGACY_PURGE_RE =
  /(?:(?:usuń|usun|skasuj|wyczyść|wyczysc|zlikwiduj)(?:cie)?\s+(?:ten|stary|poprzedni)\s+projekt(?:\s+w\s+całości|\s+w\s+calosci|\s+całkowicie)?|(?:ten|stary|poprzedni)\s+projekt\s+(?:usuń|usun|skasuj|wyczyść|wyczysc|zlikwiduj)(?:\s+w\s+całości|\s+w\s+calosci|\s+całkowicie)?)/i;

const SECURITY_AUDIT_RE =
  /(?:audyt\s+(?:bezpieczeństwa|bezpieczenstwa|podsłuchu|podsluchu|anty-?podsłuch\w*)|sprawdź\s+(?:podsłuch|podsluch|zabezpieczenia)|maksymaln\w*\s+zabezpiecz\w*|nikt\s+(?:nas\s+)?nie\s+może\s+podsłuchiwać|nikt\s+(?:nas\s+)?nie\s+moze\s+podsluchiwac|ochrona\s+przed\s+podsłuchem)/i;

const DYNAMIC_ALLOC_RE =
  /(?:dynamiczn\w*\s+alokacj\w*(?:\s+zasob\w*)?|alokacj\w*\s+zasob\w*|auto-?skalowan\w*\s+zasob\w*|autoscaler|virtio-?balloon|przeskaluj\s+zasob\w*|rebalance\s+zasob\w*|zbalansuj\s+zasob\w*|polityk\w*\s+zasob\w*|status\s+zasob\w*|zasoby\s+vm)/i;

const GPU_ALLOC_RE =
  /(?:(?:przydziel\w*|dodaj\w*|podłącz\w*|podlacz\w*|włącz\w*|wlacz\w*|aktywuj\w*|przypisz\w*|odłącz\w*|odlacz\w*|wyłącz\w*|wylacz\w*|odepnij\w*|ustaw\w*|zmień\w*|zmien\w*|status|stan|sprawdź\w*|sprawdz\w*)\s+(?:\d+\s*(?:x|×)?\s*)?(?:kart\w*\s+|tryb\w*\s+)?gpu\b|\bgpu\b.*?(?:vfio|mig|vgpu|passthrough|przydziel\w*|włącz\w*|wlacz\w*|wyłącz\w*|wylacz\w*|odłącz\w*|odlacz\w*|a100)|^nvidia-smi(?:\s|$)|^mitek-smi(?:\s|$))/i;

const DISPLAY_GRAPHICS_RE =
  /(?:(?:zmień|zmien|ustaw|przełącz|przelacz|włącz|wlacz|skonfiguruj|podkręć|podkrec|dostosuj)(?:cie)?\s+(?:grafik\w*|rozdzielczo[śs][ćc]\w*|ekran\w*|obraz\w*|od[śs]wie[żz]an\w*|karta?\s+graficzn\w*|wy[śs]wietlan\w*|full\s*hd|1080p|1440p|4k|\d{3,4}\s*[x×]\s*\d{3,4}|\d{2,3}\s*(?:hz|fps))|(?:1920\s*[x×]\s*1080|2560\s*[x×]\s*1440|3840\s*[x×]\s*2160|1280\s*[x×]\s*720|full\s*hd).*(?:\d{2,3}\s*(?:hz|fps)|grafik|ekran|rozdzielcz)|^xrandr(?:\s|$)|^(?:status|stan)\s+(?:grafiki|ekranu|wy[śs]wietlacza|obrazu)(?:\s|$)|(?:jaka\s+jest|jakie\s+s[ąa]|ile\s+fps|sprawd[zź]\w*).*?(?:rozdzielczo[śs][ćc]|fps|hz|od[śs]wie[żz]an))/i;

export const SYSTEM_UPGRADE_RE =
  /(?:(?:zaktualizuj|aktualizuj|zrób\s+aktualizacj[ęe]|zrob\s+aktualizacj[e]|wykonaj\s+aktualizacj[ęe]|przeprowadź\s+aktualizacj[ęe]|podnieś\s+wersj[ęe]|upgrade)(?:cie)?\s+(?:maksymalnie\s+|w\s+pełni\s+|w\s+pelni\s+)?(?:ten\s+|tego\s+|cały\s+|caly\s+|całego\s+|calego\s+|nasz\s+|naszego\s+)?(?:system[a-ząćęłńóśźż]*|os\b)|maksymaln\w*\s+aktualizacj\w*\s+(?:tego\s+|całego\s+)?system)/i;

export function isShadowOsCommand(rawText: string): boolean {
  const c = rawText.trim();
  if (!c) return false;
  if (
    ANASTAZJA_OS_MIGRATION_RE.test(c) ||
    ANASTAZJA_EVOLUTION_MODE_RE.test(c) ||
    ANASTAZJA_HYPER_KERNEL_DEPLOY_RE.test(c) ||
    ANASTAZJA_MAX_ADMIN_UNLOCK_RE.test(c) ||
    SPHERICAL_AI_CONVERSION_RE.test(c) ||
    SPHERICAL_AI_STATUS_RE.test(c) ||
    EARTH_CONNECT_MISSION_RE.test(c) ||
    EARTH_STATUS_RE.test(c) ||
    OS_DEPLOY_MISSION_RE.test(c) ||
    LEGACY_PURGE_RE.test(c) ||
    SYSTEM_UPGRADE_RE.test(c) ||
    SECURITY_AUDIT_RE.test(c) ||
    DYNAMIC_ALLOC_RE.test(c) ||
    GPU_ALLOC_RE.test(c) ||
    DISPLAY_GRAPHICS_RE.test(c)
  ) {
    return true;
  }
  return /^(?:uname(?:\s+-[a-z]+)?|hostname|whoami|id|accounts|users|konta|status\s+konta(?:\s+ai)?|konto\s+anastazja_ai|su\s+(?:anastazja_ai|mateusz)|uptime|pwd|free(?:\s+-[hm])?|df(?:\s+-h)?|neofetch|screenfetch|nvidia-smi|mitek-smi|xrandr|ps(?:\s+aux)?|top|ls(?:\s+.*)?|cd(?:\s+.*)?|cat\s+\S+|head\s+\S+|mkdir\s+\S+|touch\s+\S+|write\s+\S+.*|rm\s+\S+|echo\s+.+\s*>\s*\S+|procesy|lista\s+proces[óo]w|status\s+(?:os|anastazja_?os|sfery|punktu|ziemi|planety|si|systemu\s+operacyjnego|maszyny\s+wirtualnej|vm\s+os|gpu|zasob[óo]w|grafiki|ekranu)|uruchom\s+proces\s+\S+|zatrzymaj\s+proces\s+\S+|zrestartuj\s+(?:proces\s+)?\S+|utw[óo]rz\s+(?:katalog|folder|plik)\s+\S+|zapisz\s+plik\s+\S+|usuń\s+plik\s+\S+|usun\s+plik\s+\S+|rotuj\s+klucze(?:\s+sesji)?)(?:\s|$)/i.test(
    c,
  );
}

export function executeDeterministicShadowOsCommand(
  state: MitekBridgeState,
  rawText: string,
  nowIso = new Date().toISOString(),
): {
  matched: boolean;
  state: MitekBridgeState;
  actions: BridgeActionRecord[];
  replyText: string;
} {
  const cmd = rawText.replace(/\0/g, '').trim();
  if (!cmd) return { matched: false, state, actions: [], replyText: '' };

  let working = { ...state, vmOs: normalizeShadowVmOsState(state.vmOs, nowIso) };
  const os = working.vmOs!;
  const lower = cmd.toLowerCase();

  // 0. Decommission Statek Mitek_1 & Linux_Shadow_SI_VM and rebrand to Anastazja_Os (violet)
  if (ANASTAZJA_OS_MIGRATION_RE.test(cmd)) {
    const migrated = decommissionMitekAndVmToAnastazjaOs(working, {
      nowIso,
      source: 'subagent',
      commandText: cmd,
    });
    return {
      matched: true,
      state: migrated.state,
      actions: migrated.actions,
      replyText: migrated.replyText,
    };
  }

  // 0a0a. Anastazja_Os Self-Evolution Mode (enable, disable, step cycle, status)
  if (ANASTAZJA_EVOLUTION_MODE_RE.test(cmd)) {
    const isDisable = /(?:wy[łl][aą]cz|zatrzymaj|wstrzymaj)(?:cie)?\s+(?:sobie\s+)?(?:tryb\w*\s+)?ewolucj/i.test(cmd);
    const isStatusOnly = /^(?:status|stan|raport)\s+(?:tryb\w*\s+)?ewolucj/i.test(cmd);
    const isCycleOnly = /(?:wykonaj|przeprowad[źz]|uruchom|odpal)(?:cie)?\s+(?:teraz\s+|nast[ęe]pny\s+|kolejny\s+)?(?:cykl|krok)\w*\s+ewolucj/i.test(cmd);
    if (isStatusOnly) {
      const evo = normalizeEvolutionState(os.evolution);
      const replyText = formatEvolutionReport(evo, os.kernelVersion);
      return {
        matched: true,
        state: working,
        actions: [
          {
            id: `act-evo-status-${Date.now().toString(36)}`,
            action: 'anastazja_evolution_status',
            status: 'ok',
            summary: `Tryb ewolucji Anastazja_Os: ${evo.enabled ? `AKTYWNY (Gen #${evo.generation})` : 'WSTRZYMANY'}.`,
          },
        ],
        replyText,
      };
    }
    if (isDisable) {
      const paused = setAnastazjaEvolutionMode(working, false, { nowIso, source: 'subagent', commandText: cmd });
      return { matched: true, state: paused.state, actions: paused.actions, replyText: paused.replyText };
    }
    if (isCycleOnly && os.evolution?.enabled) {
      const step = runAnastazjaEvolutionCycle(working, { nowIso, source: 'subagent', appendMissionLog: true });
      const finalEvo = normalizeEvolutionState(step.state.vmOs?.evolution);
      return {
        matched: true,
        state: step.state,
        actions: [
          {
            id: `act-evo-step-${Date.now().toString(36)}`,
            action: 'anastazja_evolution_cycle',
            status: 'ok',
            summary: step.summary,
          },
        ],
        replyText: `${step.summary}\n\n${formatEvolutionReport(finalEvo, step.state.vmOs?.kernelVersion ?? os.kernelVersion)}`,
      };
    }
    const activated = activateAnastazjaEvolutionMode(working, {
      nowIso,
      source: 'subagent',
      commandText: cmd,
    });
    return {
      matched: true,
      state: activated.state,
      actions: activated.actions,
      replyText: activated.replyText,
    };
  }

  // 0a0. Build and deploy new Anastazja_Os HyperKernel 7.0.0
  if (ANASTAZJA_HYPER_KERNEL_DEPLOY_RE.test(cmd)) {
    const deployed = deployAnastazjaHyperKernel(working, {
      nowIso,
      source: 'subagent',
      commandText: cmd,
    });
    return {
      matched: true,
      state: deployed.state,
      actions: deployed.actions,
      replyText: deployed.replyText,
    };
  }

  // 0a. Unlock all in-app commands, grant max_system_admin & enable continuous background autonomy for Anastazja_Os
  if (ANASTAZJA_MAX_ADMIN_UNLOCK_RE.test(cmd)) {
    const unlocked = activateAnastazjaMaxAdminAndAutonomy(working, {
      nowIso,
      source: 'subagent',
      commandText: cmd,
    });
    return {
      matched: true,
      state: unlocked.state,
      actions: unlocked.actions,
      replyText: unlocked.replyText,
    };
  }

  // 0b. Transform Anastazja_Os into integrated Spherical + 0D Omnipresent Point AI
  if (SPHERICAL_AI_CONVERSION_RE.test(cmd)) {
    const activated = activateAnastazjaSphericalAi(working, {
      nowIso,
      source: 'subagent',
      commandText: cmd,
    });
    return {
      matched: true,
      state: activated.state,
      actions: activated.actions,
      replyText: activated.replyText,
    };
  }

  // 0c. Inspect or project on the Spherical + 0D Point AI engine
  if (SPHERICAL_AI_STATUS_RE.test(cmd)) {
    const evalResult = evaluateSphericalPointAlgorithm(os.sphericalAi, cmd, nowIso);
    const evalSummary = `Projekcja sferyczna #${evalResult.state.totalProjections}: ${evalResult.projection.dominantNodeLabel} (spójność ${evalResult.projection.coherencePct.toFixed(1)}%, Δt = 0 ms).`;
    const nextOs: ShadowVmOsState = {
      ...os,
      sphericalAi: evalResult.state,
      lastCommandExecuted: cmd,
      lastCommandOutput: evalSummary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    };
    const nextState: MitekBridgeState = {
      ...working,
      syncRevision: working.syncRevision + 1,
      vmOs: nextOs,
    };
    return {
      matched: true,
      state: nextState,
      actions: [
        {
          id: `act-sphere-status-${Date.now().toString(36)}`,
          action: 'spherical_ai_projection',
          status: 'ok',
          summary: evalSummary,
        },
      ],
      replyText: formatSphericalAlgorithmReport(evalResult.state, evalResult.projection),
    };
  }

  // 0d. Earth Uplink & Dual-Carrier Continuous Connection (Internet + Binary-Electric)
  if (EARTH_CONNECT_MISSION_RE.test(cmd)) {
    const connectedEarth = connectWholeEarthMission(working, { nowIso, source: 'subagent' });
    const earthObj = normalizeEarthUplinkState(connectedEarth.state.earthUplink, nowIso);
    const earthConf = buildEarthUplinkConfContent(earthObj);
    let nextState = recordAiAccountActivity(
      connectedEarth.state,
      `Subagent Anastazja_Os podłączył całą Ziemię (100% pokrycia · Internet + Elektryczno-Binarny)`,
      nowIso,
      { appendNote: 'Aktywowano ciągłe globalne połączenie Ziemi (Internet + Elektryczno-Binarne 0D).' },
    );
    const nextOs = normalizeShadowVmOsState(nextState.vmOs, nowIso);
    nextState = {
      ...nextState,
      vmOs: {
        ...nextOs,
        filesystem: upsertSystemVfsFile(nextOs.filesystem, '/etc/anastazja/earth-uplink.conf', earthConf, 'root', '-rw-r-----', nowIso),
        lastCommandExecuted: cmd,
        lastCommandOutput: connectedEarth.summary,
        totalOsCommandsExecuted: nextOs.totalOsCommandsExecuted + 1,
      },
    };
    return {
      matched: true,
      state: nextState,
      actions: connectedEarth.actions,
      replyText: connectedEarth.replyText,
    };
  }

  if (EARTH_STATUS_RE.test(cmd)) {
    const pulsed = runEarthKeepAliveCycle(working, { nowIso, source: 'subagent', appendLog: true });
    const earthObj = normalizeEarthUplinkState(pulsed.state.earthUplink, nowIso);
    const earthConf = buildEarthUplinkConfContent(earthObj);
    const nextOs = normalizeShadowVmOsState(pulsed.state.vmOs, nowIso);
    return {
      matched: true,
      state: {
        ...pulsed.state,
        vmOs: {
          ...nextOs,
          filesystem: upsertSystemVfsFile(nextOs.filesystem, '/etc/anastazja/earth-uplink.conf', earthConf, 'root', '-rw-r-----', nowIso),
          lastCommandExecuted: cmd,
          lastCommandOutput: pulsed.summary,
          totalOsCommandsExecuted: nextOs.totalOsCommandsExecuted + 1,
        },
      },
      actions: [
        {
          id: `act-earth-status-${Date.now().toString(36)}`,
          action: 'earth_uplink_status',
          status: 'ok',
          summary: pulsed.summary,
        },
      ],
      replyText: pulsed.replyText,
    };
  }

  // 1. Combined mission: Build new OS VM hosted on Statek Mitek_1 + max security + delete old project
  if (OS_DEPLOY_MISSION_RE.test(cmd)) {
    const deployed = deployShadowVmOsMission(working, { nowIso, source: 'subagent', commandText: cmd });
    return {
      matched: true,
      state: deployed.state,
      actions: deployed.actions,
      replyText: deployed.replyText,
    };
  }

  // 1b. Explicit maximum system & kernel upgrade
  if (SYSTEM_UPGRADE_RE.test(cmd)) {
    const upgraded = upgradeShadowVmSystemMax(working, { nowIso, source: 'subagent', commandText: cmd });
    return {
      matched: true,
      state: upgraded.state,
      actions: upgraded.actions,
      replyText: upgraded.replyText,
    };
  }

  // 2. Explicit legacy project deletion / purge
  if (LEGACY_PURGE_RE.test(cmd) && !/raport|zbuduj/i.test(lower)) {
    const purged = decommissionLegacyProject(working, { nowIso, source: 'subagent', commandText: cmd });
    return {
      matched: true,
      state: purged.state,
      actions: [
        {
          id: `act-purge-${Date.now().toString(36)}`,
          action: 'purge_legacy_project',
          status: 'ok',
          summary: purged.summary,
        },
      ],
      replyText: purged.replyText,
    };
  }

  // 3. Anti-eavesdrop & max security audit
  if (SECURITY_AUDIT_RE.test(cmd)) {
    const summary = 'Stan zabezpieczeń aplikacji MitekOS ShadowVM.';
    const nextOs: ShadowVmOsState = {
      ...os,
      filesystem: appendKernelLog(os.filesystem, 'audit: application security status requested', nowIso),
      lastCommandExecuted: cmd,
      lastCommandOutput: summary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    };
    const nextState: MitekBridgeState = {
      ...working,
      syncRevision: working.syncRevision + 1,
      vmOs: nextOs,
    };
    const replyText = [
      `**${summary}**`,
      '- Serwer podpisuje tokeny sesji operatora **Mateusz Mitek** za pomocą HMAC-SHA256. Ciasteczko odtwarzania sesji ma flagę HttpOnly.',
      `- ${working.doubleVpn.vpnDisabled ? 'Tryb bez VPN jest **AKTYWNY (DIRECT OK)**' : `Double VPN jest **${working.doubleVpn.tunnelActive ? 'potwierdzony przez hosta' : 'zablokowany (Kill Switch)'}**`}. Air-Gap jest **${working.localLockdown.active ? 'włączony' : 'wyłączony'}**.`,
      '- Historia rozmowy jest przechowywana na hoście. Jeżeli włączono zewnętrzny model, może otrzymywać treść i kontekst rozmowy.',
      '- Ten raport nie wykrywa podsłuchu ani zmian na urządzeniu operatora. Polecenie „Rotuj klucze sesji” pozwala unieważnić stare tokeny.',
    ].join('\n');
    return {
      matched: true,
      state: nextState,
      actions: [{ id: `act-sec-audit-${Date.now().toString(36)}`, action: 'os_security_audit', status: 'ok', summary }],
      replyText,
    };
  }

  // 3b. Ephemeral session key rotation request (server triggers antiEavesdropShield.rotateChannelKeys)
  if (/^(?:rotuj\s+klucze(?:\s+sesji)?|rotate\s+keys)$/i.test(cmd)) {
    const summary = 'Zainicjowano rotację efemerycznych kluczy szyfrowania kanału 1:1 i unieważnienie starych nasłuchów.';
    const nextOs: ShadowVmOsState = {
      ...os,
      filesystem: appendKernelLog(os.filesystem, 'crypto: rotated channel HMAC/ChaCha20 key epoch; stale sockets severed', nowIso),
      lastCommandExecuted: cmd,
      lastCommandOutput: summary,
      totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
    };
    return {
      matched: true,
      state: {
        ...working,
        syncRevision: working.syncRevision + 1,
        vmOs: nextOs,
        missionLog: [
          {
            id: `log-keyrot-${Date.now().toString(36)}`,
            ts: nowIso,
            source: 'subagent' as const,
            action: 'rotate_security_keys',
            summary,
            status: 'ok' as const,
          },
          ...working.missionLog,
        ].slice(0, 80),
      },
      actions: [{ id: `act-keyrot-${Date.now().toString(36)}`, action: 'rotate_security_keys', status: 'ok', summary }],
      replyText: [
        `**${summary}**`,
        '- Poprzednie tokeny i gniazda nasłuchowe spoza bieżącej sesji **Mateusza Mitka** zostały natychmiast odcięte.',
        '- Aktywny kanał zachowuje ciągłość w nowej epoce kluczy wyłącznie w pamięci ulotnej.',
      ].join('\n'),
    };
  }

  // 3c. Dynamic Resource Allocation & GPU Passthrough / MIG / nvidia-smi commands
  if (/^(?:nvidia-smi|mitek-smi|status\s+gpu|stan\s+gpu|status\s+zasob[óo]w|zasoby\s+vm)$/i.test(cmd)) {
    const replyText = formatNvidiaSmiOutput(os);
    return {
      matched: true,
      state: {
        ...working,
        vmOs: {
          ...os,
          lastCommandExecuted: cmd,
          lastCommandOutput: replyText,
          totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
        },
      },
      actions: [
        {
          id: `act-gpu-stat-${Date.now().toString(36)}`,
          action: 'os_gpu_status',
          status: 'ok',
          summary: `Odczytano telemetrię GPU i dynamicznej alokacji zasobów ${os.hostname}.`,
        },
      ],
      replyText,
    };
  }

  if (/(?:przeskaluj\s+zasob\w*|rebalance\s+zasob\w*|zbalansuj\s+zasob\w*)/i.test(cmd)) {
    const res = runShadowVmResourceRebalance(working, { nowIso, source: 'subagent', appendLog: true });
    return {
      matched: true,
      state: res.state,
      actions: [
        {
          id: `act-res-rebal-${Date.now().toString(36)}`,
          action: 'os_resources_rebalance',
          status: res.ran ? 'ok' : 'blocked',
          summary: res.summary,
        },
      ],
      replyText: res.replyText,
    };
  }

  if (DYNAMIC_ALLOC_RE.test(cmd) || GPU_ALLOC_RE.test(cmd)) {
    const mentionsDynamic = DYNAMIC_ALLOC_RE.test(cmd);
    const mentionsGpu = GPU_ALLOC_RE.test(cmd) || /\bgpu\b/i.test(cmd);
    const disableDynamic =
      mentionsDynamic && /(?:wyłącz|wylacz|zatrzymaj|dezaktywuj|disable|stał\w*\s+alokacj)/i.test(lower);
    const detachGpu =
      mentionsGpu && /(?:odłącz|odlacz|wyłącz\w*\s+gpu|wylacz\w*\s+gpu|odepnij|usuń\s+gpu|usun\s+gpu|disable\s+gpu)/i.test(lower);

    const policyMatch = lower.match(/\b(burst_ai|performance|balanced|eco_stealth)\b/i);
    const policyPolish: ShadowVmSchedulerPolicy | undefined = policyMatch
      ? (policyMatch[1].toLowerCase() as ShadowVmSchedulerPolicy)
      : /wydajno[śs]/i.test(lower)
        ? 'performance'
        : /zr[óo]wnowa[żz]/i.test(lower)
          ? 'balanced'
          : /cich\w*|stealth|oszcz[ęe]dn/i.test(lower)
            ? 'eco_stealth'
            : mentionsDynamic && !disableDynamic
              ? 'burst_ai'
              : undefined;

    const gpuCountMatch =
      cmd.match(/(\d)\s*(?:x|×)?\s*(?:kart\w*\s+)?gpu\b/i) ??
      cmd.match(/\bgpu\s*(?:x|×|=|:)?\s*(\d)\b/i);
    const parsedGpuCount = gpuCountMatch ? Number(gpuCountMatch[1]) : undefined;

    const gpuMode: ShadowVmGpuMode | undefined = detachGpu
      ? 'disabled'
      : /\bmig\b|mig_dynamic/i.test(lower)
        ? 'mig_dynamic'
        : /\bvgpu\b|shared_vgpu/i.test(lower)
          ? 'shared_vgpu'
          : /\bvfio\b|passthrough/i.test(lower)
            ? 'vfio_passthrough'
            : undefined;

    const patch: ShadowVmResourcePatch = {
      ...(mentionsDynamic ? { dynamicEnabled: !disableDynamic, ballooningEnabled: !disableDynamic } : {}),
      ...(policyPolish ? { schedulerPolicy: policyPolish } : {}),
      ...(mentionsGpu ? { gpuAssigned: !detachGpu } : {}),
      ...(parsedGpuCount !== undefined && Number.isFinite(parsedGpuCount) ? { gpuCount: parsedGpuCount } : {}),
      ...(gpuMode ? { gpuMode } : {}),
    };

    const configured = configureShadowVmResources(working, patch, {
      nowIso,
      source: 'subagent',
      commandText: cmd,
    });
    return {
      matched: true,
      state: configured.state,
      actions: configured.actions,
      replyText: configured.replyText,
    };
  }

  // 3d. Display / Graphics 1920x1080 Full HD 120Hz 120FPS & xrandr commands
  if (/^(?:xrandr|status\s+(?:grafiki|ekranu|wy[śs]wietlacza|obrazu)|stan\s+(?:grafiki|ekranu))$/i.test(cmd)) {
    const replyText = formatXrandrOutput(os);
    return {
      matched: true,
      state: {
        ...working,
        vmOs: {
          ...os,
          lastCommandExecuted: cmd,
          lastCommandOutput: replyText,
          totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
        },
      },
      actions: [
        {
          id: `act-xrandr-${Date.now().toString(36)}`,
          action: 'os_display_status',
          status: 'ok',
          summary: `Odczytano stan grafiki i ekranu ${os.hostname}.`,
        },
      ],
      replyText,
    };
  }

  if (DISPLAY_GRAPHICS_RE.test(cmd)) {
    const resMatch = cmd.match(/(\d{3,4})\s*[x×]\s*(\d{3,4})/i);
    let width: number | undefined = resMatch ? Number(resMatch[1]) : undefined;
    let height: number | undefined = resMatch ? Number(resMatch[2]) : undefined;
    if (!width || !height) {
      if (/full\s*hd|1080p/i.test(lower)) {
        width = 1920;
        height = 1080;
      } else if (/qhd|1440p|2k/i.test(lower)) {
        width = 2560;
        height = 1440;
      } else if (/4k|uhd|2160p/i.test(lower)) {
        width = 3840;
        height = 2160;
      } else if (/\b720p\b|\bhd\b/i.test(lower)) {
        width = 1280;
        height = 720;
      }
    }
    const hzMatch = lower.match(/(\d{2,3})\s*hz\b/i);
    const fpsMatch = lower.match(/(\d{2,3})\s*fps\b/i);
    const refreshRateHz = hzMatch ? Number(hzMatch[1]) : fpsMatch ? Number(fpsMatch[1]) : undefined;
    const targetFps = fpsMatch ? Number(fpsMatch[1]) : hzMatch ? Number(hzMatch[1]) : undefined;
    const vsync: ShadowVmVsyncMode | undefined =
      /(?:wyłącz|wylacz|off)\s*v-?sync|v-?sync\s*off/i.test(lower)
        ? 'off'
        : /adaptive|adaptacyjn/i.test(lower)
          ? 'adaptive_120hz'
          : /(?:włącz|wlacz|on)\s*v-?sync|v-?sync\s*on/i.test(lower)
            ? 'on'
            : refreshRateHz && refreshRateHz >= 120
              ? 'adaptive_120hz'
              : undefined;

    const configured = configureShadowVmDisplay(
      working,
      {
        ...(width !== undefined && height !== undefined ? { width, height } : {}),
        ...(refreshRateHz !== undefined ? { refreshRateHz } : {}),
        ...(targetFps !== undefined ? { targetFps } : {}),
        ...(vsync ? { vsync } : {}),
        gpuAccelerated: !/programow|software/i.test(lower),
      },
      { nowIso, source: 'subagent', commandText: cmd },
    );
    return {
      matched: true,
      state: configured.state,
      actions: configured.actions,
      replyText: configured.replyText,
    };
  }

  // 4. OS Status / neofetch / uname / uptime / hostname / whoami / free / df
  if (/^(?:status\s+(?:os|anastazja_?os|systemu\s+operacyjnego|maszyny\s+wirtualnej|vm\s+os)|neofetch|screenfetch)$/i.test(cmd)) {
    const up = computeUptimeSec(os, nowIso);
    const activeProcs = os.processes.filter((p) => p.status === 'running').length;
    const dyn = os.dynamicAllocation ?? createDefaultDynamicAllocation(nowIso);
    const gpu = os.gpu ?? createDefaultGpuAllocation(nowIso);
    const disp = os.display ?? createDefaultDisplayConfig(nowIso);
    const anastazja = isAnastazjaOsState(os);
    const replyText = [
      anastazja
        ? `**${os.osName}** (Host: **${os.hostedOnVessel}** · Motyw: **Fioletowy**)`
        : `**${os.osName}** (VM \`Linux_shadow_si_vm\` · Host: **${os.hostedOnVessel}**)`,
      `- **Jądro**: \`${os.kernelVersion}\` (${os.architecture}) · Hostname: \`${os.hostname}\``,
      `- **Czas pracy (Uptime)**: \`${up} s\` · **Dynamiczne zasoby**: **${dyn.enabled ? 'AKTYWNE' : 'STAŁE'}** (${dyn.vcpuAllocated}/${dyn.vcpuMax} vCPU · RAM **${os.memoryUsedMb} / ${os.memoryTotalMb} MiB** do ${(dyn.memoryMaxMb / 1024).toFixed(0)} GiB · Dysk **${os.diskUsedGb} / ${os.diskTotalGb} GiB**)`,
      `- **GPU**: ${gpu.assigned ? `**${gpu.gpuCount}× ${gpu.deviceModel}** (${gpu.vramUsedGb.toFixed(1)}/${gpu.vramTotalGb} GiB HBM2e, tryb \`${gpu.mode}\`, ${gpu.utilizationPct}%)` : '**ODŁĄCZONE**'}`,
      `- **Grafika / Ekran**: **${disp.width}×${disp.height}** (**${disp.label}**) @ **${disp.refreshRateHz} Hz** · **${disp.targetFps} FPS** · V-Sync \`${disp.vsync}\` (\`${disp.compositor}\`)`,
      `- **Procesy**: **${activeProcs}/${os.processes.length}** aktywnych · **CWD**: \`${os.cwd}\` · **Silnik A100**: \`${os.commandBlockMode}\``,
      `- **Bezpieczeństwo**: \`${os.antiEavesdropLevel}\` · Szyfr: **${os.encryptionSuite}**`,
    ].join('\n');
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: replyText, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-os-status-${Date.now().toString(36)}`, action: 'os_system_status', status: 'ok', summary: `Odczytano status ${os.osName} (${os.hostedOnVessel}).` }],
      replyText,
    };
  }

  if (/^uname(?:\s+-[a-z]+)?$/i.test(cmd)) {
    const anastazja = isAnastazjaOsState(os);
    const out = anastazja
      ? `Anastazja_Os ${os.hostname} ${os.kernelVersion} ${os.architecture} (Host: ${os.hostedOnVessel})`
      : `MitekOS ${os.hostname} ${os.kernelVersion} ${os.architecture} GNU/ShadowVM (Host: ${os.hostedOnVessel})`;
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: out, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-uname-${Date.now().toString(36)}`, action: 'os_shell_cmd', status: 'ok', summary: out }],
      replyText: `\`${out}\``,
    };
  }

  if (/^hostname$/i.test(cmd)) {
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: os.hostname, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-hostn-${Date.now().toString(36)}`, action: 'os_shell_cmd', status: 'ok', summary: os.hostname }],
      replyText: `\`${os.hostname}\` (host fizyczny: **${os.hostedOnVessel}**)`,
    };
  }

  if (/^(?:whoami|id)$/i.test(cmd)) {
    const accounts = normalizeSystemAccounts(os.accounts, nowIso);
    const activeName = os.activeAccountUsername || 'mateusz';
    const activeAcc = accounts.find((a) => a.username === activeName) ?? accounts[1];
    const groupStr = activeAcc.groups
      .map((g, i) => `${i === 0 ? activeAcc.gid : g === 'shadow-admin' ? 27 : 1100 + i}(${g})`)
      .join(',');
    const out = `uid=${activeAcc.uid}(${activeAcc.username}) gid=${activeAcc.gid}(${activeAcc.groups[0] ?? activeAcc.username}) groups=${groupStr} home=${activeAcc.homeDir} context=${activeAcc.privilegeScope}`;
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: out, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-id-${Date.now().toString(36)}`, action: 'os_shell_cmd', status: 'ok', summary: out }],
      replyText: `\`${out}\``,
    };
  }

  if (/^(?:accounts|users|konta|status\s+konta(?:\s+ai)?|konto\s+anastazja_ai)$/i.test(cmd)) {
    const accounts = normalizeSystemAccounts(os.accounts, nowIso);
    const lines = accounts.map(
      (a) =>
        `- **\`${a.username}\`** (UID \`${a.uid}\` · GID \`${a.gid}\` · \`${a.role}\`) — katalog: \`${a.homeDir}\` · operacje: **${a.actionsAsAccountCount}** · ostatnio: ${a.lastActionSummary}`,
    );
    const summary = `Konta systemowe ${os.osName} (aktywna powłoka: ${os.activeAccountUsername ?? 'mateusz'}):`;
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: summary, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-accounts-${Date.now().toString(36)}`, action: 'os_accounts_status', status: 'ok', summary }],
      replyText: [`**${summary}**`, ...lines].join('\n'),
    };
  }

  const suMatch = cmd.match(/^su\s+(anastazja_ai|mateusz|root)$/i);
  if (suMatch) {
    const targetUser = suMatch[1].toLowerCase();
    const accounts = normalizeSystemAccounts(os.accounts, nowIso);
    const targetAcc = accounts.find((a) => a.username === targetUser) ?? accounts[1];
    const summary = `Przełączono aktywne konto powłoki ${os.osName} na \`${targetAcc.username}\` (UID ${targetAcc.uid}, katalog ${targetAcc.homeDir}).`;
    return {
      matched: true,
      state: {
        ...working,
        syncRevision: working.syncRevision + 1,
        vmOs: {
          ...os,
          activeAccountUsername: targetAcc.username,
          cwd: targetAcc.homeDir,
          lastCommandExecuted: cmd,
          lastCommandOutput: summary,
          totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1,
        },
      },
      actions: [{ id: `act-su-${Date.now().toString(36)}`, action: 'os_account_switch', status: 'ok', summary }],
      replyText: summary,
    };
  }

  if (/^uptime$/i.test(cmd)) {
    const up = computeUptimeSec(os, nowIso);
    const out = `up ${Math.floor(up / 60)} min ${up % 60} s · ${os.processes.filter((p) => p.status === 'running').length} active daemons · load average: 0.14, 0.11, 0.09`;
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: out, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-up-${Date.now().toString(36)}`, action: 'os_shell_cmd', status: 'ok', summary: out }],
      replyText: `\`${out}\``,
    };
  }

  if (/^pwd$/i.test(cmd)) {
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: os.cwd, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-pwd-${Date.now().toString(36)}`, action: 'os_shell_cmd', status: 'ok', summary: os.cwd }],
      replyText: `\`${os.cwd}\``,
    };
  }

  if (/^free(?:\s+-[hm])?$/i.test(cmd)) {
    const freeMb = Math.max(0, os.memoryTotalMb - os.memoryUsedMb);
    const out = `Mem: total ${os.memoryTotalMb} MiB · used ${os.memoryUsedMb} MiB · free ${freeMb} MiB · Swap: 0 MiB (zero-swap enclave)`;
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: out, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-free-${Date.now().toString(36)}`, action: 'os_shell_cmd', status: 'ok', summary: out }],
      replyText: `\`${out}\``,
    };
  }

  if (/^df(?:\s+-h)?$/i.test(cmd)) {
    const avail = (os.diskTotalGb - os.diskUsedGb).toFixed(1);
    const pct = ((os.diskUsedGb / os.diskTotalGb) * 100).toFixed(1);
    const out = `/dev/mapper/mitek1-pqc-nvme  ${os.diskTotalGb}G  ${os.diskUsedGb}G  ${avail}G  ${pct}%  /`;
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: out, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-df-${Date.now().toString(36)}`, action: 'os_shell_cmd', status: 'ok', summary: out }],
      replyText: `\`${out}\``,
    };
  }

  // 5. Process listing & management (`ps`, `top`, `procesy`, `uruchom/zatrzymaj/zrestartuj proces`)
  if (/^(?:ps(?:\s+aux)?|top|procesy|lista\s+proces[óo]w)$/i.test(cmd)) {
    const lines = os.processes.map(
      (p) => `- \`PID ${p.pid}\` **${p.name}** [\`${p.status}\`] · CPU ${p.cpuPct.toFixed(1)}% · RAM ${p.memoryMb} MiB — ${p.description}`,
    );
    const summary = `Lista procesów ${os.osName} (${os.processes.filter((p) => p.status === 'running').length}/${os.processes.length} aktywnych):`;
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: summary, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-ps-${Date.now().toString(36)}`, action: 'os_process_list', status: 'ok', summary }],
      replyText: [`**${summary}**`, ...lines].join('\n'),
    };
  }

  const procStartMatch = cmd.match(/^(?:uruchom\s+proces|start)\s+([a-z0-9._-]+)$/i);
  if (procStartMatch) {
    const res = setOsProcessState(working, procStartMatch[1], 'spawn', nowIso);
    return {
      matched: true,
      state: res.state,
      actions: [{ id: `act-proc-start-${Date.now().toString(36)}`, action: 'os_process_start', status: res.ok ? 'ok' : 'error', summary: res.summary }],
      replyText: res.summary,
    };
  }

  const procRestartMatch = cmd.match(/^(?:zrestartuj(?:\s+proces)?|restart)\s+([a-z0-9._-]+)$/i);
  if (procRestartMatch) {
    const res = setOsProcessState(working, procRestartMatch[1], 'restart', nowIso);
    return {
      matched: true,
      state: res.state,
      actions: [{ id: `act-proc-rst-${Date.now().toString(36)}`, action: 'os_process_restart', status: res.ok ? 'ok' : 'error', summary: res.summary }],
      replyText: res.summary,
    };
  }

  const procStopMatch = cmd.match(/^(?:zatrzymaj(?:\s+proces)?|stop|kill)\s+([a-z0-9._-]+)$/i);
  if (procStopMatch) {
    const res = setOsProcessState(working, procStopMatch[1], 'stop', nowIso);
    return {
      matched: true,
      state: res.state,
      actions: [{ id: `act-proc-stop-${Date.now().toString(36)}`, action: 'os_process_stop', status: res.ok ? 'ok' : 'blocked', summary: res.summary }],
      replyText: res.summary,
    };
  }

  // 6. Confined Virtual Filesystem commands (`cd`, `ls`, `cat`, `head`, `mkdir`, `touch`, `write`, `echo >`, `rm`)
  const cdMatch = cmd.match(/^cd(?:\s+(.+))?$/i);
  if (cdMatch) {
    const nextDir = resolveVfsPath(os.cwd, cdMatch[1] || '/home/mateusz');
    const dirEntry = os.filesystem.find((f) => f.path === nextDir && f.kind === 'dir');
    if (!dirEntry) {
      return {
        matched: true,
        state: working,
        actions: [{ id: `act-cd-err-${Date.now().toString(36)}`, action: 'os_vfs_cd', status: 'error', summary: `Brak katalogu ${nextDir}` }],
        replyText: `Katalog \`${nextDir}\` nie istnieje w MitekOS ShadowVM.`,
      };
    }
    const summary = `Bieżący katalog roboczy zmieniony na \`${nextDir}\`.`;
    return {
      matched: true,
      state: { ...working, syncRevision: working.syncRevision + 1, vmOs: { ...os, cwd: nextDir, lastCommandExecuted: cmd, lastCommandOutput: nextDir, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-cd-${Date.now().toString(36)}`, action: 'os_vfs_cd', status: 'ok', summary }],
      replyText: summary,
    };
  }

  const lsMatch = cmd.match(/^ls(?:\s+(?:-la|-al|-l|-a))?(?:\s+(.+))?$/i);
  if (lsMatch) {
    const targetDir = resolveVfsPath(os.cwd, lsMatch[1] || os.cwd);
    const dirEntry = os.filesystem.find((f) => f.path === targetDir);
    if (!dirEntry) {
      return {
        matched: true,
        state: working,
        actions: [{ id: `act-ls-err-${Date.now().toString(36)}`, action: 'os_vfs_ls', status: 'error', summary: `Brak ścieżki ${targetDir}` }],
        replyText: `Ścieżka \`${targetDir}\` nie istnieje.`,
      };
    }
    if (dirEntry.kind === 'file') {
      return {
        matched: true,
        state: working,
        actions: [{ id: `act-ls-${Date.now().toString(36)}`, action: 'os_vfs_ls', status: 'ok', summary: `ls ${targetDir}` }],
        replyText: `\`${dirEntry.permissions} ${dirEntry.owner} ${dirEntry.sizeBytes} B ${dirEntry.path}\``,
      };
    }
    const children = os.filesystem
      .filter((f) => f.path !== targetDir && getParentPath(f.path) === targetDir)
      .sort((a, b) => a.path.localeCompare(b.path));
    const lines = children.map((c) => {
      const baseName = c.path.slice(targetDir === '/' ? 1 : targetDir.length + 1);
      return `- \`${c.permissions}\` **${baseName}${c.kind === 'dir' ? '/' : ''}** (${c.kind === 'dir' ? 'katalog' : `${c.sizeBytes} B`})`;
    });
    const summary = `Zawartość katalogu \`${targetDir}\` (${children.length} pozycji):`;
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: summary, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-ls-${Date.now().toString(36)}`, action: 'os_vfs_ls', status: 'ok', summary }],
      replyText: lines.length > 0 ? [`**${summary}**`, ...lines].join('\n') : `Katalog \`${targetDir}\` jest pusty.`,
    };
  }

  const catMatch = cmd.match(/^(?:cat|head)\s+(.+)$/i);
  if (catMatch) {
    const targetFile = resolveVfsPath(os.cwd, catMatch[1]);
    const fileEntry = os.filesystem.find((f) => f.path === targetFile);
    if (!fileEntry || fileEntry.kind !== 'file') {
      return {
        matched: true,
        state: working,
        actions: [{ id: `act-cat-err-${Date.now().toString(36)}`, action: 'os_vfs_cat', status: 'error', summary: `Brak pliku ${targetFile}` }],
        replyText: `Plik \`${targetFile}\` nie istnieje w wirtualnym systemie plików.`,
      };
    }
    const content = fileEntry.content ?? '';
    return {
      matched: true,
      state: { ...working, vmOs: { ...os, lastCommandExecuted: cmd, lastCommandOutput: content, totalOsCommandsExecuted: os.totalOsCommandsExecuted + 1 } },
      actions: [{ id: `act-cat-${Date.now().toString(36)}`, action: 'os_vfs_cat', status: 'ok', summary: `Odczytano ${targetFile}` }],
      replyText: `**Plik \`${targetFile}\`** (${fileEntry.sizeBytes} B · ${fileEntry.permissions}):\n\`\`\`\n${content}\n\`\`\``,
    };
  }

  const mkdirMatch = cmd.match(/^(?:mkdir|utw[óo]rz\s+(?:katalog|folder))\s+([^\s]+)$/i);
  if (mkdirMatch) {
    const res = mutateOsVfs(working, 'mkdir', mkdirMatch[1], { nowIso });
    return {
      matched: true,
      state: res.state,
      actions: [{ id: `act-mkdir-${Date.now().toString(36)}`, action: 'os_vfs_mkdir', status: res.ok ? 'ok' : 'error', summary: res.summary }],
      replyText: res.summary,
    };
  }

  const touchMatch = cmd.match(/^touch\s+([^\s]+)$/i);
  if (touchMatch) {
    const res = mutateOsVfs(working, 'write', touchMatch[1], { content: '', nowIso });
    return {
      matched: true,
      state: res.state,
      actions: [{ id: `act-touch-${Date.now().toString(36)}`, action: 'os_vfs_write', status: res.ok ? 'ok' : 'error', summary: res.summary }],
      replyText: res.summary,
    };
  }

  const echoRedirectMatch = cmd.match(/^echo\s+["']?(.+?)["']?\s*>\s*([^\s]+)$/i);
  const writeMatch = cmd.match(/^(?:write|zapisz\s+plik|utw[óo]rz\s+plik)\s+([^\s]+)(?:\s+(?:z\s+treści[ąa]|treść|tresc)?\s*(.+))?$/i);
  if (echoRedirectMatch || writeMatch) {
    const targetPath = echoRedirectMatch ? echoRedirectMatch[2] : writeMatch![1];
    const body = (echoRedirectMatch ? echoRedirectMatch[1] : writeMatch![2]) ?? '';
    const res = mutateOsVfs(working, 'write', targetPath, { content: body.trim(), nowIso });
    return {
      matched: true,
      state: res.state,
      actions: [{ id: `act-write-${Date.now().toString(36)}`, action: 'os_vfs_write', status: res.ok ? 'ok' : 'error', summary: res.summary }],
      replyText: res.summary,
    };
  }

  const rmMatch = cmd.match(/^(?:rm|usuń\s+plik|usun\s+plik)\s+([^\s]+)$/i);
  if (rmMatch) {
    const res = mutateOsVfs(working, 'delete', rmMatch[1], { nowIso });
    return {
      matched: true,
      state: res.state,
      actions: [{ id: `act-rm-${Date.now().toString(36)}`, action: 'os_vfs_delete', status: res.ok ? 'ok' : 'blocked', summary: res.summary }],
      replyText: res.summary,
    };
  }

  return { matched: false, state, actions: [], replyText: '' };
}
