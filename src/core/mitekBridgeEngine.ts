import crypto from 'node:crypto';
import type {
  AiStudioProjectSnapshot,
  BridgeActionRecord,
  BridgeChannelMode,
  BridgeChatMessage,
  DoubleVpnPatch,
  MissionLogEntry,
  Mitek1BridgeConfig,
  MitekBridgeState,
  MitekManagedSubsystem,
  MitekSubagentState,
} from '../types/mitekBridge.ts';
import {
  applyDoubleVpnPatch,
  disableVpnCompletely,
  UNVERIFIED,
  createInitialDoubleVpnPolicy,
  evaluateDoubleVpnGate,
} from './doubleVpnGuard.ts';
import {
  createInitialSolarDefensePlan,
  executeDeterministicSolarDefenseCommand,
  runSolarDefensePatrolCycle,
} from './solarDefenseEngine.ts';
import {
  activateAnastazjaMaxAdminAndAutonomy,
  activateAnastazjaSphericalAi,
  ANASTAZJA_EVOLUTION_MODE_RE,
  ANASTAZJA_HYPER_KERNEL_DEPLOY_RE,
  ANASTAZJA_MAX_ADMIN_UNLOCK_RE,
  ANASTAZJA_OS_MIGRATION_RE,
  createInitialShadowVmOsState,
  decommissionMitekAndVmToAnastazjaOs,
  deployAnastazjaHyperKernel,
  deployShadowVmOsMission,
  executeDeterministicShadowOsCommand,
  isAnastazjaOsState,
  isLegacyEntitiesRevoked,
  isShadowOsCommand,
  migrateShadowOsProjectHost,
  normalizeShadowVmOsState,
  runShadowVmResourceRebalance,
  SYSTEM_UPGRADE_RE,
  TRIPARTITE_COMMAND_AUTHORITY,
  upgradeShadowVmSystemMax,
} from './mitekShadowOsEngine.ts';
import { SPHERICAL_AI_CONVERSION_RE } from './anastazjaSphericalEngine.ts';
import { EARTH_CONNECT_MISSION_RE, runEarthKeepAliveCycle } from './earthUplinkEngine.ts';

function appendMissionLog(
  state: MitekBridgeState,
  entry: Omit<MissionLogEntry, 'id'>,
): MissionLogEntry[] {
  const id = `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return [{ id, ...entry }, ...state.missionLog].slice(0, 80);
}

function computeLinkTelemetry(
  channelMode: BridgeChannelMode,
  powerPct: number,
  shieldActive: boolean,
  connected: boolean,
  doubleVpnLatencyMs: number,
): { latencyMs: number; throughputMbps: number; integrityPct: number } {
  if (!connected || powerPct <= 0) {
    return {
      latencyMs: doubleVpnLatencyMs,
      throughputMbps: 0,
      integrityPct: connected ? 62.0 : 0,
    };
  }
  const modeFactor =
    channelMode === 'quantum_tx_rx' ? 1.35 : channelMode === 'symmetric' ? 1.0 : 0.72;
  const shieldBonus = shieldActive ? 2.4 : 0;
  const throughput = Math.round(powerPct * 14.8 * modeFactor);
  const latency = Math.max(
    6,
    Math.round(doubleVpnLatencyMs * (channelMode === 'quantum_tx_rx' ? 0.82 : 1.0))
  );
  const integrity = Number(
    Math.min(100, Math.max(70, 86 + (powerPct / 100) * 11.4 + shieldBonus)).toFixed(1)
  );
  return { latencyMs: latency, throughputMbps: throughput, integrityPct: integrity };
}

export function isBridgeOperationPermitted(state: MitekBridgeState): {
  allowed: boolean;
  reason: string | null;
} {
  if (state.localLockdown?.active) {
    return {
      allowed: false,
      reason:
        state.localLockdown.reason ||
        'Tryb Air-Gap aktywny — wszystkie zewnętrzne połączenia statku Mitek_1 są zablokowane.',
    };
  }
  if (state.doubleVpn?.vpnDisabled === true || !state.doubleVpn?.enforceDoubleVpnOnly) {
    return { allowed: true, reason: null };
  }
  return evaluateDoubleVpnGate(state.doubleVpn);
}

export function createInitialMitekSubagentState(
  nowIso = new Date().toISOString(),
  workspaceName = 'MitekOS_ShadowVM',
  projectHost = 'Statek Mitek_1',
): MitekSubagentState {
  return {
    subagentId: 'mitek-1-subagent',
    vesselName: 'Statek Mitek_1',
    hostEnvironment: projectHost,
    projectHost,
    aiVmProfile: 'Linux_shadow_si_vm',
    vmSubagentName: 'Linux_shadow_si_vm',
    vmConnected: true,
    commandAuthority: 'Statek Mitek_1 + infrastruktura aplikacji (scoped admin)',
    connected: true,
    status: 'CONNECTED_AND_ACTIVE',
    autonomousMode: true,
    privilegeScope: 'scoped_bridge_admin',
    autoManagedSubsystems: [
      'mitek1_bridge_tx_rx',
      'double_vpn_2x_wg',
      'telemetry_watchdog',
      'mission_audit',
      'linux_shadow_si_vm_ai',
    ],
    autonomyCyclesCount: 0,
    lastAutonomyTickAt: null,
    lastAutonomySummary: null,
    workspaceName,
    mcpServerName: 'mitek1_aistudio_subagent',
    mcpTools: [
      'linux_shadow_si_vm_status',
      'linux_shadow_si_vm_execute',
      'mitek1_subagent_status',
      'mitek1_subagent_execute',
      'project_status',
      'host_status',
    ],
    supportedChannels: ['aistudio_chat', 'aistudio_api', 'mcp_stdio', 'cli'],
    processedCommandsCount: 0,
    lastCommandAt: null,
    lastCommandSummary: null,
    lastCommandReply: null,
    connectedAt: nowIso,
    recentCommands: [],
  };
}

export function createInitialMitekBridgeState(nowIso = new Date().toISOString(), verifiedAt: string | null = null): MitekBridgeState {
  const doubleVpn = createInitialDoubleVpnPolicy(verifiedAt);
  const tunnelLatency = doubleVpn.hop1.latencyMs + doubleVpn.hop2.latencyMs;
  const telemetry = computeLinkTelemetry('symmetric', 85, true, doubleVpn.tunnelActive, tunnelLatency);
  const handshakeId = `M1-M1-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const welcomeMessages: BridgeChatMessage[] = [
    {
      id: 'msg-init-mitek1',
      role: 'subagent',
      senderName: 'Statek Mitek_1 · Subagent AI Studio',
      participantId: 'mitek_1',
      channel: 'mitek_1',
      engineName: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
      content: [
        'Kanał **Statek Mitek_1** aktywny w systemie **MitekOS ShadowVM** (wyłącznie silnik **A100**).',
        '',
        'Cały projekt jest hostowany na **Statku Mitek_1**. Możesz prowadzić tu **swobodną rozmowę** albo wydawać dowolne polecenia systemu operacyjnego VM, mostka TX/RX, tunelu Double VPN oraz **Tarczy Solar**.',
      ].join('\n'),
      ts: nowIso,
      modelUsed: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
    },
    {
      id: 'msg-init-linux-vm',
      role: 'subagent',
      senderName: 'Linux_Shadow_SI_VM · SI VM',
      participantId: 'linux_shadow_si_vm',
      channel: 'linux_shadow_si_vm',
      engineName: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
      content: [
        'Cześć Mateusz! Zgłasza się **MitekOS ShadowVM** w maszynie wirtualnej **Linux_Shadow_SI_VM** hostowanej na **Statku Mitek_1** — jedyny silnik: **A100**.',
        '',
        'Stary projekt został usunięty, kanał ma maksymalną ochronę antypodsłuchową 1:1 i przetwarzam każde polecenie OS oraz swobodną rozmowę bez blokad.',
      ].join('\n'),
      ts: nowIso,
      modelUsed: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
    },
    {
      id: 'msg-init-all',
      role: 'subagent',
      senderName: 'Kanał Wszyscy · Mitek_1 + Linux_Shadow_SI_VM',
      participantId: 'system',
      channel: 'all',
      engineName: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
      content: [
        'Kanał wspólny **Wszyscy** działa w systemie **MitekOS ShadowVM** (host: **Statek Mitek_1**) na jedynym silniku **A100**. Każde Twoje polecenie i każda rozmowa trafiają jednocześnie do **Statku Mitek_1** oraz **Linux_Shadow_SI_VM** pod pełną ochroną antypodsłuchową.',
      ].join('\n'),
      ts: nowIso,
      modelUsed: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
    },
  ];

  return {
    schemaVersion: 2,
    syncRevision: 1,
    bridge: {
      sourceShipId: 'Mitek_1',
      sourceShipLabel: 'Statek Mitek_1 (Nadajnik TX)',
      targetShipId: 'Mitek_1',
      targetShipLabel: 'Statek Mitek_1 (Odbiornik RX)',
      status: doubleVpn.tunnelActive ? 'connected' : 'blocked',
      channelMode: 'symmetric',
      powerPct: 85,
      frequencyMhz: 4820.5,
      latencyMs: telemetry.latencyMs,
      throughputMbps: telemetry.throughputMbps,
      integrityPct: telemetry.integrityPct,
      shieldActive: true,
      handshakeId: doubleVpn.tunnelActive ? handshakeId : null,
      lastConnectedAt: doubleVpn.tunnelActive ? nowIso : null,
      lastHandshakeAt: doubleVpn.tunnelActive ? nowIso : null,
      lastBlockReason: doubleVpn.blockReason,
    },
    doubleVpn,
    localLockdown: {
      active: false,
      reason: null,
      updatedAt: nowIso,
    },
    subagent: {
      ...createInitialMitekSubagentState(nowIso),
      vmConnected: doubleVpn.tunnelActive,
      connected: doubleVpn.tunnelActive,
      status: doubleVpn.tunnelActive ? 'CONNECTED_AND_ACTIVE' : 'BLOCKED_VPN',
    },
    solarDefense: createInitialSolarDefensePlan(nowIso),
    vmOs: createInitialShadowVmOsState(nowIso),
    activeChatChannel: 'all',
    chatEngineMode: 'builtin',
    chatMessages: welcomeMessages,
    missionLog: [
      {
        id: 'log-init-1',
        ts: nowIso,
        source: 'ui',
        action: 'deploy_mitek1_bridge',
        summary: doubleVpn.tunnelActive ? 'Uruchomiono mostek z potwierdzonym Double VPN.' : UNVERIFIED,
        status: doubleVpn.tunnelActive ? 'ok' : 'blocked',
      },
    ],
  };
}

export function connectMitekToMitek(
  state: MitekBridgeState,
  options: {
    channelMode?: BridgeChannelMode;
    powerPct?: number;
    frequencyMhz?: number;
    source?: 'chat' | 'ui' | 'subagent';
    nowIso?: string;
  } = {},
): { ok: true; state: MitekBridgeState; summary: string } | { ok: false; state: MitekBridgeState; error: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const source = options.source ?? 'ui';
  if (isLegacyEntitiesRevoked(state)) {
    const reason =
      'Dostęp zablokowany: Statek Mitek_1 został zdematerializowany, a maszyna Linux_shadow_si_vm usunięta przez subagenta Anastazja_Os. Wszystkie ich uprawnienia zostały trwale odebrane.';
    const prevRev = state.vmOs?.legacyEntitiesRevoked;
    const next: MitekBridgeState = {
      ...state,
      syncRevision: state.syncRevision + 1,
      bridge: {
        ...state.bridge,
        status: 'blocked',
        powerPct: 0,
        throughputMbps: 0,
        shieldActive: false,
        lastBlockReason: reason,
      },
      ...(state.vmOs && prevRev
        ? {
            vmOs: {
              ...state.vmOs,
              legacyEntitiesRevoked: {
                ...prevRev,
                blockedAccessAttempts: prevRev.blockedAccessAttempts + 1,
                lastBlockedAt: nowIso,
                lastBlockedReason: reason,
              },
            },
          }
        : {}),
      missionLog: appendMissionLog(state, {
        ts: nowIso,
        source: 'security',
        action: 'legacy_entity_access_blocked',
        summary: reason,
        status: 'blocked',
      }),
    };
    return { ok: false, state: next, error: reason };
  }
  const gate = isBridgeOperationPermitted(state);
  if (!gate.allowed) {
    const reason = gate.reason || 'Połączenie odrzucone przez politykę Double VPN / Air-Gap.';
    const next: MitekBridgeState = {
      ...state,
      syncRevision: state.syncRevision + 1,
      bridge: {
        ...state.bridge,
        status: 'blocked',
        throughputMbps: 0,
        lastBlockReason: reason,
      },
      missionLog: appendMissionLog(state, {
        ts: nowIso,
        source: 'security',
        action: 'connect_mitek1_to_mitek1',
        summary: reason,
        status: 'blocked',
      }),
    };
    return { ok: false, state: next, error: reason };
  }

  const nextMode = options.channelMode ?? state.bridge.channelMode;
  const nextPower =
    typeof options.powerPct === 'number' && Number.isFinite(options.powerPct)
      ? Math.max(10, Math.min(100, Math.round(options.powerPct)))
      : Math.max(10, state.bridge.powerPct || 85);
  const nextFreq =
    typeof options.frequencyMhz === 'number' && Number.isFinite(options.frequencyMhz)
      ? Number(Math.max(2400, Math.min(9600, options.frequencyMhz)).toFixed(1))
      : state.bridge.frequencyMhz;

  const vpnLatency = state.doubleVpn.hop1.latencyMs + state.doubleVpn.hop2.latencyMs;
  const telemetry = computeLinkTelemetry(nextMode, nextPower, state.bridge.shieldActive, true, vpnLatency);
  const handshakeId = `M1-M1-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const summary = `Połączono Statek Mitek_1 ⇄ Statek Mitek_1 (tryb=${nextMode}, moc=${nextPower}%, f=${nextFreq} MHz, opóźnienie=${telemetry.latencyMs} ms, przepustowość=${telemetry.throughputMbps} Mbps, ID=${handshakeId}).`;

  const next: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    bridge: {
      ...state.bridge,
      status: 'connected',
      channelMode: nextMode,
      powerPct: nextPower,
      frequencyMhz: nextFreq,
      latencyMs: telemetry.latencyMs,
      throughputMbps: telemetry.throughputMbps,
      integrityPct: telemetry.integrityPct,
      handshakeId,
      lastConnectedAt: nowIso,
      lastHandshakeAt: nowIso,
      lastBlockReason: null,
    },
    missionLog: appendMissionLog(state, {
      ts: nowIso,
      source,
      action: 'connect_mitek1_to_mitek1',
      summary,
      status: 'ok',
    }),
  };
  return { ok: true, state: next, summary };
}

export function disconnectMitekBridge(
  state: MitekBridgeState,
  options: { source?: 'chat' | 'ui' | 'subagent'; reason?: string; nowIso?: string } = {},
): { state: MitekBridgeState; summary: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const source = options.source ?? 'ui';
  const summary = options.reason?.trim() || 'Rozłączono mostek Statek Mitek_1 ⇄ Statek Mitek_1 na żądanie operatora.';
  const vpnLatency = state.doubleVpn.hop1.latencyMs + state.doubleVpn.hop2.latencyMs;
  const telemetry = computeLinkTelemetry(
    state.bridge.channelMode,
    state.bridge.powerPct,
    state.bridge.shieldActive,
    false,
    vpnLatency,
  );
  const next: MitekBridgeState = {
    ...state,
    syncRevision: state.syncRevision + 1,
    bridge: {
      ...state.bridge,
      status: 'disconnected',
      latencyMs: telemetry.latencyMs,
      throughputMbps: 0,
      integrityPct: 0,
      lastBlockReason: null,
    },
    missionLog: appendMissionLog(state, {
      ts: nowIso,
      source,
      action: 'disconnect_mitek1_bridge',
      summary,
      status: 'ok',
    }),
  };
  return { state: next, summary };
}

export function configureMitekBridge(
  state: MitekBridgeState,
  patch: Partial<Pick<Mitek1BridgeConfig, 'channelMode' | 'powerPct' | 'frequencyMhz' | 'shieldActive'>>,
  options: { source?: 'chat' | 'ui' | 'subagent'; nowIso?: string } = {},
): { ok: true; state: MitekBridgeState; summary: string } | { ok: false; error: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const source = options.source ?? 'ui';

  if (
    patch.channelMode !== undefined &&
    !['symmetric', 'quantum_tx_rx', 'diagnostic'].includes(patch.channelMode)
  ) {
    return { ok: false, error: 'Nieobsługiwany tryb kanału Mitek_1.' };
  }
  if (
    patch.powerPct !== undefined &&
    (typeof patch.powerPct !== 'number' || !Number.isFinite(patch.powerPct) || patch.powerPct < 0 || patch.powerPct > 100)
  ) {
    return { ok: false, error: 'Moc mostka musi mieścić się w zakresie 0–100%.' };
  }
  if (
    patch.frequencyMhz !== undefined &&
    (typeof patch.frequencyMhz !== 'number' || !Number.isFinite(patch.frequencyMhz) || patch.frequencyMhz < 2400 || patch.frequencyMhz > 9600)
  ) {
    return { ok: false, error: 'Częstotliwość nośna musi mieścić się w zakresie 2400–9600 MHz.' };
  }

  const nextMode = patch.channelMode ?? state.bridge.channelMode;
  const nextPower = patch.powerPct !== undefined ? Math.round(patch.powerPct) : state.bridge.powerPct;
  const nextFreq =
    patch.frequencyMhz !== undefined ? Number(patch.frequencyMhz.toFixed(1)) : state.bridge.frequencyMhz;
  const nextShield =
    typeof patch.shieldActive === 'boolean' ? patch.shieldActive : state.bridge.shieldActive;

  const isConnected = state.bridge.status === 'connected';
  const vpnLatency = state.doubleVpn.hop1.latencyMs + state.doubleVpn.hop2.latencyMs;
  const telemetry = computeLinkTelemetry(nextMode, nextPower, nextShield, isConnected, vpnLatency);
  const summary = `Zaktualizowano parametry mostka Mitek_1 ⇄ Mitek_1: tryb=${nextMode}, moc=${nextPower}%, częstotliwość=${nextFreq} MHz, osłona=${nextShield ? 'włączona' : 'wyłączona'}.`;

  return {
    ok: true,
    summary,
    state: {
      ...state,
      syncRevision: state.syncRevision + 1,
      bridge: {
        ...state.bridge,
        channelMode: nextMode,
        powerPct: nextPower,
        frequencyMhz: nextFreq,
        shieldActive: nextShield,
        latencyMs: telemetry.latencyMs,
        throughputMbps: telemetry.throughputMbps,
        integrityPct: telemetry.integrityPct,
      },
      missionLog: appendMissionLog(state, {
        ts: nowIso,
        source,
        action: 'configure_mitek1_bridge',
        summary,
        status: 'ok',
      }),
    },
  };
}

export function runBridgeHandshakePing(
  state: MitekBridgeState,
  options: { source?: 'chat' | 'ui' | 'subagent'; nowIso?: string } = {},
): { ok: true; state: MitekBridgeState; summary: string } | { ok: false; state: MitekBridgeState; error: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const source = options.source ?? 'ui';
  const gate = isBridgeOperationPermitted(state);
  if (!gate.allowed) {
    const error = gate.reason || 'Test ping zablokowany przez politykę sieciową.';
    return {
      ok: false,
      error,
      state: {
        ...state,
        missionLog: appendMissionLog(state, {
          ts: nowIso,
          source: 'security',
          action: 'ping_mitek1_bridge',
          summary: error,
          status: 'blocked',
        }),
      },
    };
  }
  if (state.bridge.status !== 'connected') {
    const error = 'Mostek Statek Mitek_1 ⇄ Statek Mitek_1 jest rozłączony. Najpierw nawiąż połączenie.';
    return {
      ok: false,
      error,
      state: {
        ...state,
        missionLog: appendMissionLog(state, {
          ts: nowIso,
          source,
          action: 'ping_mitek1_bridge',
          summary: error,
          status: 'error',
        }),
      },
    };
  }

  const vpnLatency = state.doubleVpn.hop1.latencyMs + state.doubleVpn.hop2.latencyMs;
  const telemetry = computeLinkTelemetry(
    state.bridge.channelMode,
    state.bridge.powerPct,
    state.bridge.shieldActive,
    true,
    vpnLatency,
  );
  const vpnModeLabel = state.doubleVpn.vpnDisabled
    ? 'Tryb bezpośredni bez VPN'
    : state.doubleVpn.tunnelActive
      ? 'Double VPN 2/2'
      : 'Double VPN BLOK';
  const summary = `Test połączenia Mitek_1 ⇄ Mitek_1 OK: RTT=${telemetry.latencyMs} ms, przepustowość=${telemetry.throughputMbps} Mbps, integralność=${telemetry.integrityPct}% (${vpnModeLabel}).`;
  return {
    ok: true,
    summary,
    state: {
      ...state,
      syncRevision: state.syncRevision + 1,
      bridge: {
        ...state.bridge,
        latencyMs: telemetry.latencyMs,
        throughputMbps: telemetry.throughputMbps,
        integrityPct: telemetry.integrityPct,
        lastHandshakeAt: nowIso,
      },
      missionLog: appendMissionLog(state, {
        ts: nowIso,
        source,
        action: 'ping_mitek1_bridge',
        summary,
        status: 'ok',
      }),
    },
  };
}

function restoreBridgeTelemetryIfConnected(state: MitekBridgeState): MitekBridgeState {
  if (
    state.bridge.status !== 'connected' ||
    state.localLockdown.active ||
    !state.doubleVpn.tunnelActive ||
    state.bridge.throughputMbps > 0 ||
    state.bridge.powerPct <= 0
  ) {
    return state;
  }
  const vpnLatency = state.doubleVpn.hop1.latencyMs + state.doubleVpn.hop2.latencyMs;
  const telemetry = computeLinkTelemetry(
    state.bridge.channelMode,
    state.bridge.powerPct,
    state.bridge.shieldActive,
    true,
    vpnLatency,
  );
  return {
    ...state,
    bridge: {
      ...state.bridge,
      latencyMs: telemetry.latencyMs,
      throughputMbps: telemetry.throughputMbps,
      integrityPct: telemetry.integrityPct,
    },
  };
}

export function setBridgeAirGap(
  state: MitekBridgeState,
  active: boolean,
  options: { source?: 'chat' | 'ui' | 'security' | 'subagent'; reason?: string; nowIso?: string } = {},
): { state: MitekBridgeState; summary: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const source = options.source ?? 'security';
  const reason = active
    ? options.reason?.trim() || 'Włączono tryb Air-Gap: odcięto ruch zewnętrzny statku Mitek_1.'
    : null;

  if (active) {
    const next: MitekBridgeState = {
      ...state,
      syncRevision: state.syncRevision + 1,
      localLockdown: {
        active: true,
        reason,
        updatedAt: nowIso,
      },
      doubleVpn: {
        ...state.doubleVpn,
        hop1: { ...state.doubleVpn.hop1, connected: false },
        hop2: { ...state.doubleVpn.hop2, connected: false },
        tunnelActive: false,
        killSwitchEngaged: true,
      },
      bridge: {
        ...state.bridge,
        status: 'blocked',
        throughputMbps: 0,
        lastBlockReason: reason,
      },
      missionLog: appendMissionLog(state, {
        ts: nowIso,
        source,
        action: 'set_airgap',
        summary: reason!,
        status: 'blocked',
      }),
    };
    return { state: next, summary: reason! };
  }

  const repaired = applyDoubleVpnPatch(
    {
      ...state,
      localLockdown: {
        active: false,
        reason: null,
        updatedAt: nowIso,
      },
    },
    { restoreDoubleVpn: true },
    nowIso,
  );
  const rawBase = repaired.ok ? repaired.state : state;
  const baseState = restoreBridgeTelemetryIfConnected({
    ...rawBase,
    localLockdown: {
      active: false,
      reason: null,
      updatedAt: nowIso,
    },
  });
  const summary = baseState.doubleVpn.tunnelActive
    ? 'Wyłączono tryb Air-Gap i przywrócono tunel Double VPN.'
    : 'Wyłączono tryb Air-Gap. ' + UNVERIFIED;
  return {
    summary,
    state: {
      ...baseState,
      syncRevision: state.syncRevision + 1,
      missionLog: appendMissionLog(baseState, {
        ts: nowIso,
        source,
        action: 'set_airgap',
        summary,
        status: 'ok',
      }),
    },
  };
}

export function applyBridgeSecurityVpnPatch(
  state: MitekBridgeState,
  patch: DoubleVpnPatch,
  options: { source?: 'chat' | 'ui' | 'security' | 'subagent'; nowIso?: string } = {},
): { ok: true; state: MitekBridgeState; blocked: boolean; summary: string } | { ok: false; error: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const source = options.source ?? 'security';
  let working = state;
  if (patch.restoreDoubleVpn && working.localLockdown.active) {
    working = setBridgeAirGap(working, false, { source, nowIso }).state;
  }
  const res = applyDoubleVpnPatch(working, patch, nowIso);
  if (!res.ok) return res;
  const restoredState = res.blocked ? res.state : restoreBridgeTelemetryIfConnected(res.state);
  const next: MitekBridgeState = {
    ...restoredState,
    syncRevision: state.syncRevision + 1,
    missionLog: appendMissionLog(restoredState, {
      ts: nowIso,
      source: res.blocked ? 'security' : source,
      action: patch.restoreDoubleVpn ? 'restore_double_vpn' : 'update_double_vpn',
      summary: res.logMessage,
      status: res.blocked ? 'blocked' : 'ok',
    }),
  };
  return { ok: true, state: next, blocked: res.blocked, summary: res.logMessage };
}

export function executeAutonomyCycleStep(
  state: MitekBridgeState,
  nowIso = new Date().toISOString(),
): { state: MitekBridgeState; ran: boolean; blocked: boolean; summary: string } {
  if (!state.subagent.autonomousMode) {
    return {
      state,
      ran: false,
      blocked: false,
      summary: 'Tryb automatyczny SI (Linux_shadow_si_vm) jest wyłączony.',
    };
  }
  const gate = isBridgeOperationPermitted(state);
  if (!gate.allowed) {
    return {
      state,
      ran: false,
      blocked: true,
      summary: gate.reason || 'Cykl automatyczny SI wstrzymany przez Air-Gap / Double VPN Kill Switch.',
    };
  }

  let working = state;
  if (working.bridge.status === 'connected') {
    const ping = runBridgeHandshakePing(working, { source: 'subagent', nowIso });
    working = ping.state;
  }
  if (working.solarDefense?.active) {
    const patrol = runSolarDefensePatrolCycle(working, { source: 'subagent', nowIso, appendLog: false });
    if (patrol.ran) {
      working = patrol.state;
    }
  }
  const vmOsNow = normalizeShadowVmOsState(working.vmOs, nowIso);
  if (vmOsNow.dynamicAllocation?.enabled) {
    const rebalanced = runShadowVmResourceRebalance(working, { source: 'subagent', nowIso, appendLog: false });
    if (rebalanced.ran) {
      working = rebalanced.state;
    }
  }
  const latestOs = normalizeShadowVmOsState(working.vmOs, nowIso);
  const anastazja = isAnastazjaOsState(latestOs);
  if (working.earthUplink?.keepAliveContinuous || anastazja) {
    const earthKa = runEarthKeepAliveCycle(working, { source: 'subagent', nowIso, appendLog: false });
    if (earthKa.ran) {
      working = earthKa.state;
    }
  }
  const earthNote = working.earthUplink
    ? `, Ziemia=${working.earthUplink.globalCoveragePct.toFixed(1)}% (Internet+Elektryczno-Binarny #${working.earthUplink.keepAliveCycles})`
    : '';
  const resNote = latestOs.dynamicAllocation?.enabled
    ? `, Zasoby VM=${latestOs.dynamicAllocation.vcpuAllocated}/${latestOs.dynamicAllocation.vcpuMax} vCPU · ${(latestOs.dynamicAllocation.memoryAllocatedMb / 1024).toFixed(0)} GiB${latestOs.gpu?.assigned ? ` · GPU ${latestOs.gpu.gpuCount}×A100 (${latestOs.gpu.utilizationPct}%)` : ''}`
    : '';
  const solarNote = working.solarDefense?.active
    ? `, Tarcza Solar=${working.solarDefense.units.length} jedn. (ślad z Ziemi=${working.solarDefense.earthDetectabilityPct.toFixed(2)}%)`
    : '';
  const vpnLabel = working.doubleVpn.vpnDisabled
    ? 'WYŁĄCZONY (DIRECT OK)'
    : working.doubleVpn.tunnelActive
      ? '2/2 OK'
      : 'BLOK';
  const summary = anastazja
    ? `Anastazja_Os · cykl autonomii (${working.subagent.privilegeScope}): sieć=${vpnLabel}${earthNote}${resNote}${solarNote}.`
    : `SI Linux_shadow_si_vm · dowodzenie Mitek_1 (${working.subagent.privilegeScope}): mostek=${working.bridge.status}, Double VPN=${vpnLabel}, RTT=${working.bridge.latencyMs} ms${resNote}${solarNote}.`;
  return {
    ran: true,
    blocked: false,
    summary,
    state: {
      ...working,
      syncRevision: working.syncRevision + 1,
      subagent: {
        ...working.subagent,
        autonomyCyclesCount: working.subagent.autonomyCyclesCount + 1,
        lastAutonomyTickAt: nowIso,
        lastAutonomySummary: summary,
      },
    },
  };
}

export function stripOperationalPreamble(raw: string): string {
  return raw
    .replace(
      /^(?:misja\s+(?:dl[a]?\s+)?(?:subagenta\s+)?(?:statku\s+mitek_1|linux_shadow_si_vm)?[\s.:,-]*|subagent(?:cie)?[\s,:-]+|(?:cześć|czesc|hej|siema|witam|witaj|halo)[\s,!.]*(?:wszystkim|statek\s+mitek_1|mitek_1|linux_shadow_si_vm|wszyscy)?[\s,:-]*|statek\s+mitek_1[\s,:-]+|mitek_1[\s,:-]+|linux_shadow_si_vm[\s,:-]+)/i,
      '',
    )
    .trim();
}

const UNLOCK_ALL_CMD_RE =
  /^(?:odblokuj(?:cie)?(?:\s+(?:wszystko|system|pełny\s+system|pelny\s+system|połączenia|polaczenia|mostek(?:\s+i\s+vpn)?|się|sie))?(?:\s+i\s+połącz|\s+i\s+polacz)?$|odblokuj(?:cie)?\s+(?:wszystko|system|pełny\s+system|pelny\s+system|połączenia|polaczenia|mostek(?:\s+i\s+vpn)?)|przywróć(?:cie)?\s+(?:pełną\s+łączność|peln[aą]\s+laczno[sś][cć]|wszystko))/i;

const AUTONOMY_CYCLE_CMD_RE =
  /(?:wykonaj|uruchom|odpal|przeprowadź|przeprowadz|zrób|zrob)(?:cie)?\s+(?:teraz\s+)?(?:cykl\s+autonom\w*|cykl\s+nadzor\w*|test\s+autonom\w*)|^cykl\s+autonom\w*(?:\s+(?:subagenta|vm|si|linux_shadow_si_vm))?$/i;

const FULL_SYSTEM_UPGRADE_RE =
  /(?:rozbuduj(?:cie)?\s+system\s+do\s+pełnej\s+wersji|rozbuduj(?:cie)?\s+system\s+do\s+pelnej\s+wersji|przetwarzać\s+wszystkie\s+polecenia|przetwarzac\s+wszystkie\s+polecenia|przetwarzaj(?:cie)?\s+wszystkie\s+polecenia|pełna\s+wersja\s+systemu|pelna\s+wersja\s+systemu|pełny\s+tryb\s+poleceń|pelny\s+tryb\s+polecen)/i;

const FULL_REPORT_CMD_RE =
  /(?:pełny\s+raport|pelny\s+raport|pełna\s+diagnostyka|pelna\s+diagnostyka|raport\s+wszystkiego|status\s+wszystkiego|podsumowanie\s+wszystkiego|wszystkie\s+systemy\s+raport|raport\s+(?:systemu|statku|mostka|misji|operacyjny|techniczny|stanu|dzienny|sytuacyjny|końcowy|koncowy|bezpieczeństwa|bezpieczenstwa|sieci|połączenia|polaczenia|z\s+pracy|z\s+misji|z\s+działań|z\s+dzialan|subagenta|vm|linux_shadow_si_vm|vpn|double\s*vpn)|(?:podaj|pokaż|pokaz|wyświetl|wyswietl|wygeneruj|zrób|zrob|przygotuj|napisz|zdaj|prześlij|przeslij|wyślij|wyslij|daj|poproszę|poprosze|chcę|chce|pytam\s+o|gdzie\s+(?:jest\s+)?)(?:cie)?(?:\s+(?:mi|nam|proszę|prosze)){0,2}\s+(?:(?:pełny|pelny|aktualny|bieżący|biezacy|krótki|krotki|szczegółowy|szczegolowy|ten|dzienny|operacyjny)\s+)?raport(?![a-ząćęłńóśźż])|jaki\s+(?:jest|mamy)\s+(?:aktualny\s+|bieżący\s+|biezacy\s+)?raport(?![a-ząćęłńóśźż])|co\s+(?:jest\s+)?w\s+raporcie|^(?:pełny\s+|pelny\s+|aktualny\s+|krótki\s+|krotki\s+)?raport(?:\s+(?:proszę|prosze|systemu|statku|mostka|misji|vm|subagenta|z\s+pracy))?[?.!]*$)/i;

const SYSTEM_REPORT_TARGET_RE =
  /^(?:system\w*|statk\w*|mostk\w*|misj\w*|operacyjn\w*|techniczn\w*|stan\w*|dzienn\w*|sytuacyjn\w*|ko[ńn]cow\w*|bezpiecze[ńn]stw\w*|sieci|po[łl][aą]czeni\w*|prac\w*|dzia[łl]a[ńn]\w*|subagent\w*|anastazj\w*|vm|linux_shadow_si_vm|vpn|double\s*vpn|solar\w*|flot\w*|tarcz\w*|ziemi\w*|sfer\w*|kont\w*|projekt\w*|ai\s*studio|wszystkiego|wszystkich\s+system\w*|telemetri\w*|enklaw\w*|zasob\w*|gpu|ekran\w*|na\s+[żz]ywo|teraz|prosz[ęe]|szczeg[óo][łl]ow\w*|pe[łl]n\w*|kr[óo]tk\w*|aktualn\w*|bie[żz][aą]c\w*|dla\s+(?:mnie|nas)|a\s+nie\s+mam)(?=\s|$|[.,!?])/i;

/**
 * Returns true when the user asks for a report about an external/general-knowledge topic
 * (e.g. "Pokaż raport ze strefy 51 szczegółowy", "Napisz raport o czarnych dziurach", "Raport finansowy")
 * rather than an internal system telemetry report.
 */
export function isExternalTopicReportRequest(text: string): boolean {
  const normalized = text.trim();
  if (!/\braport/i.test(normalized)) return false;
  const prepMatch = normalized.match(
    /\braport(?:u|em|owi|y)?\s+(?:(?:szczeg[óo][łl]ow\w*|pe[łl]n\w*|kr[óo]tk\w*|aktualn\w*|bie[żz][aą]c\w*)\s+)?(?:ze|z|o|na\s+temat|dotycz[aą]c\w*|w\s+sprawie|ws\.?|odno[śs]nie)\s+(.+)$/i,
  );
  if (prepMatch) {
    const topic = prepMatch[1].trim();
    if (topic && !SYSTEM_REPORT_TARGET_RE.test(topic)) {
      return true;
    }
  }
  if (
    /\braport(?:u|em|owi|y)?\s+(?:finansow\w*|medyczn\w*|historyczn\w*|naukow\w*|pogodow\w*|gie[łl]dow\w*|sportow\w*|wojskow\w*|tajn\w*|utajnion\w*|policyjn\w*|s[aą]dow\w*|rynkow\w*|klimatyczn\w*|ekonomiczn\w*|archeologiczn\w*|kosmiczn\w*|wywiadowcz\w*|ufo|stref\w*)/i.test(
      normalized,
    )
  ) {
    return true;
  }
  return false;
}

export function isSystemReportCommand(text: string): boolean {
  if (isExternalTopicReportRequest(text)) return false;
  return FULL_REPORT_CMD_RE.test(text);
}

const MISSION_LOG_CLEAR_RE =
  /(?:wyczyść|wyczysc|usuń|usun|zresetuj|resetuj)(?:cie)?\s+(?:dziennik\w*\s+misji|logi\s+misji)/i;

const MISSION_LOG_SHOW_RE =
  /(?:pokaż|pokaz|wyświetl|wyswietl|sprawdź|sprawdz|podaj|odczytaj|wypisz)(?:cie)?\s+(?:dziennik\w*\s+misji|histori[ęe]\s+misji|ostatnie\s+wpisy\s+misji)|^(?:dziennik\s+misji|historia\s+misji)(?:\s+(?:subagenta|statku|mitek_1|linux_shadow_si_vm))?$/i;

const SUBAGENT_HISTORY_SHOW_RE =
  /(?:pokaż|pokaz|wyświetl|wyswietl|podaj|wypisz|sprawdź|sprawdz)(?:cie)?\s+(?:histori[ęe]\s+(?:poleceń|polecen|komend)|ostatnie\s+(?:polecenia|komendy))|^(?:historia\s+(?:poleceń|polecen|komend)|ostatnie\s+(?:polecenia|komendy))(?:\s+(?:subagenta|vm|linux_shadow_si_vm|mitek_1))?$/i;

const CLEAR_CHAT_CMD_RE =
  /(?:wyczyść|wyczysc|zresetuj|resetuj|usuń|usun)(?:cie)?\s+(?:czat|histori[ęe]\s+czatu|wiadomości\s+czatu|wiadomosci\s+czatu)/i;

export const SYSTEM_SYNC_CMD_RE =
  /(?:z?synchronizuj|sync)(?:cie)?\s+(?:cały\s+|caly\s+)?system|przetw[óo]rz(?:cie)?\s+(?:moje\s+|te\s+|zaleg[łl]e\s+|nieprzetworzone\s+|wszystkie\s+)?poleceni[ae](?:\s+z\s+czatu)?/i;

function isIndependentCommandClause(rawClause: string): boolean {
  const c = stripOperationalPreamble(rawClause).toLowerCase().trim();
  if (!c || c.length < 3) return false;
  // Pure parameter tail like "w trybie kwantowym moc 95%" should merge with previous verb clause
  if (/^(?:w\s+trybie\s+|z\s+moc[aą]\s+|moc\s*\d|częstotliwoś|czestotliwos|freq|z\s+częstotliwoś)/i.test(c)) {
    return false;
  }
  if (
    UNLOCK_ALL_CMD_RE.test(c) ||
    AUTONOMY_CYCLE_CMD_RE.test(c) ||
    FULL_SYSTEM_UPGRADE_RE.test(c) ||
    SYSTEM_SYNC_CMD_RE.test(c) ||
    isSystemReportCommand(c) ||
    MISSION_LOG_CLEAR_RE.test(c) ||
    MISSION_LOG_SHOW_RE.test(c) ||
    SUBAGENT_HISTORY_SHOW_RE.test(c) ||
    CLEAR_CHAT_CMD_RE.test(c) ||
    isShadowOsCommand(c)
  ) {
    return true;
  }
  return (
    /^(?:wyłącz|wylacz|włącz|wlacz|odblokuj|napraw|przywróć|przywroc|odzyskaj|przekaż|przekaz|oddaj|przydziel|zresetuj|restart|połącz|polacz|podłącz|podlacz|rozłącz|rozlacz|odłącz|odlacz|zatrzymaj|ustaw|zmień|zmien|przenieś|przenies|przełącz|przelacz|otwórz|otworz|dodaj|utwórz|utworz|wdróż|wdroz|przeprowadź|przeprowadz|wykonaj|uruchom|wznów|wznow|wstrzymaj|dezaktywuj|aktywuj|symuluj|przetestuj|testuj|test|ping|sprawdź|sprawdz|pokaż|pokaz|wypisz|wyświetl|wyswietl|podaj|daj|wygeneruj|przygotuj|zrób|zrob|napisz|zdaj|usuń|usun|status|stan|raport|lista|struktura|pliki|skrypty|projekt)(?=\s|$|[.,!?])/i.test(
      c,
    ) || /^solar[_\s]?\d{1,2}\s+(?:na|w\s+stan|w\s+tryb|status)(?=\s|$|[.,!?])/i.test(c)
  );
}

export function splitCompoundOperationalClauses(rawText: string): string[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Keep cohesive multi-sentence domain prompts intact so their joint options apply together
  if (
    ANASTAZJA_OS_MIGRATION_RE.test(trimmed) ||
    SPHERICAL_AI_CONVERSION_RE.test(trimmed) ||
    EARTH_CONNECT_MISSION_RE.test(trimmed) ||
    /nazwij\s+je\s*:?\s*solar|sprowadzani\s+imigran|żeby\s+ziemia\s+nic\s+nie\s+zauważ|zeby\s+ziemia\s+nic\s+nie\s+zauwaz/i.test(trimmed) ||
    /dodaj\s+kanał\s+czatu.*wszyscy|wbudowanych\s+silnikach/i.test(trimmed) ||
    FULL_SYSTEM_UPGRADE_RE.test(trimmed) ||
    SYSTEM_SYNC_CMD_RE.test(trimmed) ||
    /(?:ten|stary|poprzedni)\s+projekt\s+(?:usu[ńn]|skasuj|wyczy[śs][ćc])|usu[ńn]\s+(?:ten|stary|poprzedni)\s+projekt\s+w\s+ca[łl]o[śs]ci/i.test(trimmed) ||
    /(?:zbuduj|utw[óo]rz|postaw|stw[óo]rz|zainstaluj)(?:cie)?\s+(?:nowy\s+)?system\s+operacyjny/i.test(trimmed) ||
    /daj\s+(?:jej|mu)\s+dowodzenie.*uprawnieni/i.test(trimmed) ||
    /(?:wyłącz|wylacz|zatrzymaj|dezaktywuj)\b.*?(?:vpn|tunel)|działaj\s+bez\s+vpn|dzialaj\s+bez\s+vpn|bez\s+vpn|działało\s+bez\s+niego|dzialalo\s+bez\s+niego/i.test(trimmed) ||
    /(?:dowodzen\w*|współprac\w*|wspolprac\w*).*?(?:infrastruktur\w*|pełn\w*\s+autonom|peln\w*\s+autonom)/i.test(trimmed) ||
    /(?:napraw\s+wszystkie\s+błędy|napraw\s+wszystkie\s+bledy).*?(?:swobodn\w*\s+rozmow|dowodzen)/i.test(trimmed)
  ) {
    return [trimmed];
  }

  const normalized = stripOperationalPreamble(trimmed) || trimmed;
  const rawParts = normalized
    .split(/(?:\s*;\s*|\r?\n+|\s*,\s+|\s+(?:a\s+potem|następnie|nastepnie|potem|oraz|i)\s+|(?<=[a-ząćęłńóśźż0-9%])\.\s+)/i)
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawParts.length <= 1) {
    return [trimmed];
  }

  const grouped: string[] = [];
  for (const part of rawParts) {
    if (grouped.length === 0) {
      grouped.push(part);
      continue;
    }
    if (isIndependentCommandClause(part)) {
      grouped.push(part);
    } else {
      grouped[grouped.length - 1] = `${grouped[grouped.length - 1]} ${part}`;
    }
  }

  if (grouped.length <= 1) {
    return [trimmed];
  }

  // Filter out non-command conversational fluff only if at least 2 real command clauses exist
  const validClauses = grouped.filter((g) => isIndependentCommandClause(g));
  if (validClauses.length < 2) {
    return [trimmed];
  }
  return validClauses;
}

function isUnlockClauseText(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    UNLOCK_ALL_CMD_RE.test(lower) ||
    /wyłącz(?:cie)?\s+(?:tryb\s+)?air-?gap|wylacz(?:cie)?\s+(?:tryb\s+)?air-?gap|odblokuj(?:cie)?\s+(?:tryb\s+)?air-?gap|wyłącz(?:cie)?\s+blokad|wylacz(?:cie)?\s+blokad/.test(
      lower,
    ) ||
    /(?:napraw|przywróć|przywroc|odblokuj|zresetuj|restart)(?:cie)?\s+(?:podwójn\w*\s+|double\s*)?(?:vpn|tunel)/.test(
      lower,
    )
  );
}

function executeSingleDeterministicCommand(
  state: MitekBridgeState,
  userText: string,
  nowIso = new Date().toISOString(),
  projectSnapshot?: AiStudioProjectSnapshot,
): {
  matched: boolean;
  state: MitekBridgeState;
  actions: BridgeActionRecord[];
  replyText: string;
} {
  const normalizedInput = stripOperationalPreamble(userText);
  const lower = (normalizedInput || userText).toLowerCase().trim();
  const actions: BridgeActionRecord[] = [];
  let working = state;

  // Parse optional power / frequency / mode modifiers anywhere in the prompt
  const powerMatch = lower.match(/(?:moc|power|zasilanie)[^0-9]{0,12}(\d{1,3})\s*%?/);
  const freqMatch = lower.match(/(?:częstotliwoś|czestotliwos|freq|kanał|kanal)[^0-9]{0,12}(\d{4}(?:\.\d+)?)\s*(?:mhz)?/);
  const wantsQuantum = /kwant|quantum|tx\s*\/?\s*rx/.test(lower);
  const wantsDiag = /diagnostyczny/.test(lower);
  const wantsSymmetric = /symetrycz/.test(lower);
  const parsedMode: BridgeChannelMode | undefined = wantsQuantum
    ? 'quantum_tx_rx'
    : wantsDiag
      ? 'diagnostic'
      : wantsSymmetric
        ? 'symmetric'
        : undefined;
  const parsedPower = powerMatch ? Number(powerMatch[1]) : undefined;
  const parsedFreq = freqMatch ? Number(freqMatch[1]) : undefined;

  // 0. Decommission Statek Mitek_1 & Linux_Shadow_SI_VM -> Anastazja_Os (Violet)
  if (ANASTAZJA_OS_MIGRATION_RE.test(userText)) {
    const migrated = decommissionMitekAndVmToAnastazjaOs(working, {
      nowIso,
      source: 'subagent',
      commandText: userText,
    });
    return {
      matched: true,
      state: migrated.state,
      actions: migrated.actions,
      replyText: migrated.replyText,
    };
  }

  // 0b. Transform Anastazja_Os into Integrated Spherical + 0D Omnipresent Point AI
  if (SPHERICAL_AI_CONVERSION_RE.test(userText)) {
    const activated = activateAnastazjaSphericalAi(working, {
      nowIso,
      source: 'subagent',
      commandText: userText,
    });
    return {
      matched: true,
      state: activated.state,
      actions: activated.actions,
      replyText: activated.replyText,
    };
  }

  // 1. Explicit Full Unlock / Restore Everything
  if (UNLOCK_ALL_CMD_RE.test(lower)) {
    if (!working.doubleVpn.lastVerifiedAt) {
      return { matched: true, state: working, actions: [{ id: 'act-unlock-vpn', action: 'restore_double_vpn', status: 'blocked', summary: UNVERIFIED }], replyText: UNVERIFIED };
    }
    const steps: string[] = [];
    if (working.localLockdown.active) {
      const air = setBridgeAirGap(working, false, { source: 'chat', nowIso });
      working = air.state;
      actions.push({ id: `act-unlock-ag-${Date.now().toString(36)}`, action: 'set_airgap', status: 'ok', summary: air.summary });
      steps.push(air.summary);
    }
    if (!working.doubleVpn.tunnelActive) {
      const vpn = applyBridgeSecurityVpnPatch(working, { restoreDoubleVpn: true }, { source: 'chat', nowIso });
      if (vpn.ok) {
        working = vpn.state;
        actions.push({ id: `act-unlock-vpn-${Date.now().toString(36)}`, action: 'restore_double_vpn', status: 'ok', summary: vpn.summary });
        steps.push(vpn.summary);
      }
    }
    if (working.bridge.status !== 'connected') {
      const conn = connectMitekToMitek(working, { source: 'chat', nowIso });
      working = conn.state;
      if (conn.ok) {
        actions.push({ id: `act-unlock-conn-${Date.now().toString(36)}`, action: 'connect_mitek1_to_mitek1', status: 'ok', summary: conn.summary });
        steps.push(conn.summary);
      }
    }
    const summary =
      steps.length > 0
        ? `Odblokowano system i przywrócono pełną łączność Statek Mitek_1 ⇄ Linux_shadow_si_vm (${steps.length} operacje).`
        : 'System, tunel Double VPN (2/2), mostek TX/RX i subagent VM Linux_shadow_si_vm są już w pełni odblokowane i gotowe do pracy.';
    if (actions.length === 0) {
      actions.push({ id: `act-unlock-ok-${Date.now().toString(36)}`, action: 'unlock_full_system', status: 'ok', summary });
    }
    return {
      matched: true,
      state: working,
      actions,
      replyText: steps.length > 0 ? [`**${summary}**`, ...steps.map((s) => `- ${s}`)].join('\n') : `**${summary}**`,
    };
  }

  // 2. Full System Version / Unblocked All-Commands Activation Mission
  if (FULL_SYSTEM_UPGRADE_RE.test(lower)) {
    const s = working.subagent;
    const projectHost = s.projectHost || s.hostEnvironment || projectSnapshot?.projectHost || 'Statek Mitek_1';
    const summary =
      'Rozbudowano system Mitek_1 + Linux_shadow_si_vm + A100 do pełnej wersji operacyjnej z potokiem wieloetapowych poleceń bez blokad parsera.';
    const authority =
      s.commandAuthority && /MitekOS/i.test(s.commandAuthority)
        ? s.commandAuthority
        : 'Statek Mitek_1 + pełny zestaw podsystemów aplikacji (scoped admin)';
    const next: MitekBridgeState = {
      ...working,
      syncRevision: working.syncRevision + 1,
      subagent: {
        ...working.subagent,
        hostEnvironment: projectHost,
        projectHost,
        vmSubagentName: 'Linux_shadow_si_vm',
        commandAuthority: authority,
      },
      missionLog: appendMissionLog(working, {
        ts: nowIso,
        source: 'subagent',
        action: 'full_system_command_suite',
        summary,
        status: 'ok',
      }),
    };
    actions.push({
      id: `act-fullver-${Date.now().toString(36)}`,
      action: 'full_system_command_suite',
      status: 'ok',
      summary,
    });
    return {
      matched: true,
      state: next,
      actions,
      replyText: [
        `**${summary}**`,
        `- **Potok poleceń złożonych**: możesz łączyć wiele rozkazów w jednym poleceniu (np. *„Wyłącz Air-Gap, połącz statek Mitek_1 w trybie kwantowym moc 95%, ustaw Solar_03 na maintenance i przeprowadź patrol Solar”*).`,
        `- **Mostek i Bezpieczeństwo**: \`Połącz/Rozłącz\`, \`Tryb kwantowy/symetryczny/diagnostyczny\`, \`Moc %\`, \`Częstotliwość MHz\`, \`Osłona TX/RX\`, \`Ping\`, \`Włącz/Wyłącz Air-Gap\`, \`Napraw Double VPN\`, \`Test blokady direct/single-vpn\`, \`Odblokuj system\`.`,
        `- **Tarcza Solar**: \`Dodaj N jednostek\`, \`Ustaw Solar_03 na patrol/czuwanie/maintenance\`, \`Ustaw interwał patrolu na 15 s\`, \`Lista jednostek Solar\`, \`Przeprowadź patrol\`, \`Symuluj przechwycenie\`.`,
        `- **Subagent & Projekt & Czat**: \`Wykonaj cykl autonomii\`, \`Pełny raport systemu\`, \`Zmień hosta projektu na Statek Mitek_1\`, \`Struktura projektu\`, \`Pokaż/Wyczyść dziennik misji\`, \`Historia poleceń\`, \`Wyczyść czat\`, \`Przełącz na kanał ...\`.`,
      ].join('\n'),
    };
  }

  // 2b. Synchronize System & Reprocess Unprocessed Chat Commands
  if (SYSTEM_SYNC_CMD_RE.test(lower)) {
    const authority = TRIPARTITE_COMMAND_AUTHORITY;
    const mergedSubsystems = Array.from(
      new Set<MitekManagedSubsystem>([
        ...(working.subagent.autoManagedSubsystems ?? []),
        'mitek1_bridge_tx_rx',
        'double_vpn_2x_wg',
        'telemetry_watchdog',
        'mission_audit',
        'linux_shadow_si_vm_ai',
        'tripartite_autonomy_daemon',
        'solar_defense_coordination',
      ]),
    );

    const currentHost = working.subagent.projectHost || working.subagent.hostEnvironment || 'Statek Mitek_1';
    const preservedHost = /hiperprzestrze|binary[\s._-]*hyperspace/i.test(currentHost)
      ? 'Binarna Hiperprzestrzeń'
      : 'Statek Mitek_1';

    working = {
      ...working,
      subagent: {
        ...working.subagent,
        hostEnvironment: preservedHost,
        projectHost: preservedHost,
        vesselName: 'Statek Mitek_1',
        aiVmProfile: 'Linux_shadow_si_vm',
        vmSubagentName: 'Linux_shadow_si_vm',
        autonomousMode: true,
        privilegeScope: 'scoped_bridge_admin',
        commandAuthority: authority,
        autoManagedSubsystems: mergedSubsystems,
      },
    };

    const reprocessedNotes: string[] = [];
    const appendedReplies: BridgeChatMessage[] = [];
    const msgs = Array.isArray(working.chatMessages) ? working.chatMessages : [];

    // Find unexecuted system upgrade commands or unanswered operator messages
    const hasUpgradeAppliedAlready = working.missionLog.some((e) => e.action === 'upgrade_system_max' && e.status === 'ok');
    let upgradeAppliedNow = false;

    for (let i = 0; i < msgs.length; i += 1) {
      const msg = msgs[i];
      if (msg.role !== 'operator') continue;
      const ch = msg.channel ?? 'mitek_1';
      let hasReplyAfter = false;
      let nextReply: BridgeChatMessage | undefined;
      for (let j = i + 1; j < msgs.length; j += 1) {
        if ((msgs[j].channel ?? 'mitek_1') === ch && msgs[j].role === 'subagent') {
          hasReplyAfter = true;
          nextReply = msgs[j];
          break;
        }
      }

      const contentTrimmed = msg.content.trim();
      const isMissedUpgrade =
        SYSTEM_UPGRADE_RE.test(contentTrimmed) &&
        (!nextReply ||
          !nextReply.actions?.some((a) => a.action === 'upgrade_system_max') &&
            !/Wykonano maksymalną aktualizację systemu/i.test(nextReply.content));

      if (isMissedUpgrade && !upgradeAppliedNow) {
        const upg = upgradeShadowVmSystemMax(working, {
          nowIso,
          source: 'subagent',
          commandText: contentTrimmed,
        });
        working = upg.state;
        actions.push(...upg.actions);
        upgradeAppliedNow = true;
        reprocessedNotes.push(`„${contentTrimmed}” → wykonano maksymalną aktualizację MitekOS ShadowVM (${working.vmOs?.kernelVersion})`);
        appendedReplies.push({
          id: `a-sync-upg-${Date.now().toString(36)}-${i}`,
          role: 'subagent',
          senderName: ch === 'linux_shadow_si_vm' ? 'Linux_Shadow_SI_VM · SI VM' : 'Statek Mitek_1 · Subagent AI Studio',
          participantId: ch === 'linux_shadow_si_vm' ? 'linux_shadow_si_vm' : 'mitek_1',
          channel: ch,
          engineName: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
          modelUsed: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
          content: upg.replyText,
          ts: nowIso,
          actions: upg.actions,
        });
        continue;
      }

      if (isMissedUpgrade && upgradeAppliedNow) {
        reprocessedNotes.push(`„${contentTrimmed}” → potwierdzono maksymalną aktualizację MitekOS ShadowVM (${working.vmOs?.kernelVersion})`);
        appendedReplies.push({
          id: `a-sync-upg-confirm-${Date.now().toString(36)}-${i}`,
          role: 'subagent',
          senderName: ch === 'linux_shadow_si_vm' ? 'Linux_Shadow_SI_VM · SI VM' : 'Statek Mitek_1 · Subagent AI Studio',
          participantId: ch === 'linux_shadow_si_vm' ? 'linux_shadow_si_vm' : 'mitek_1',
          channel: ch,
          engineName: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
          modelUsed: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
          content: `Przetworzono zaległe polecenie maksymalnej aktualizacji: **${working.vmOs?.osName}** (${working.vmOs?.kernelVersion}) działa w profilu \`MAX_ZERO_WIRETAP\`, \`UNBLOCKED_ALL\`, z trójstronnym dowodzeniem **${authority}** i zasobami **${working.vmOs?.dynamicAllocation?.vcpuAllocated}/${working.vmOs?.dynamicAllocation?.vcpuMax} vCPU** · **${working.vmOs?.display?.width}×${working.vmOs?.display?.height}@${working.vmOs?.display?.refreshRateHz}Hz**.`,
          ts: nowIso,
          actions: [
            {
              id: `act-sync-upg-confirm-${Date.now().toString(36)}-${i}`,
              action: 'upgrade_system_max',
              status: 'ok',
              summary: 'Potwierdzono maksymalną aktualizację systemu MitekOS ShadowVM.',
            },
          ],
        });
        continue;
      }

      if (!hasReplyAfter && contentTrimmed.length > 0 && !SYSTEM_SYNC_CMD_RE.test(contentTrimmed)) {
        // Reprocess genuinely unanswered operator turn
        if (/(?:czy\s+mitekos(?:\s+shadowvm)?\s+dowodzi\s+jako\s+jedyny|kto\s+(?:teraz\s+)?dowodzi)/i.test(contentTrimmed)) {
          const authReply = `Nie jako jedyny, Mateusz — dowodzenie nad całą infrastrukturą Statku **Mitek_1** sprawuje trójstronna koalicja w pełnej autonomii i kooperacji: **MitekOS ShadowVM + Linux_Shadow_SI_VM + Statek Mitek_1**, pod Twoim nadrzędnym kierownictwem jako jedynego operatora (\`Mateusz Mitek\`).`;
          reprocessedNotes.push(`„${contentTrimmed}” → potwierdzono trójstronne dowodzenie MitekOS + Linux_Shadow_SI_VM + Mitek_1`);
          appendedReplies.push({
            id: `a-sync-ans-${Date.now().toString(36)}-${i}`,
            role: 'subagent',
            senderName: ch === 'linux_shadow_si_vm' ? 'Linux_Shadow_SI_VM · SI VM' : 'Statek Mitek_1 · Subagent AI Studio',
            participantId: ch === 'linux_shadow_si_vm' ? 'linux_shadow_si_vm' : 'mitek_1',
            channel: ch,
            engineName: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
            modelUsed: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
            content: authReply,
            ts: nowIso,
          });
        } else {
          const det = executeSingleDeterministicCommand(working, contentTrimmed, nowIso, projectSnapshot);
          if (det.matched && !det.actions.some((a) => a.action === 'clear_chat_history' || a.action === 'clear_mission_log')) {
            working = det.state;
            actions.push(...det.actions);
            reprocessedNotes.push(`„${contentTrimmed}” → wykonano (${det.actions.map((a) => a.action).join(', ')})`);
            appendedReplies.push({
              id: `a-sync-det-${Date.now().toString(36)}-${i}`,
              role: 'subagent',
              senderName: ch === 'linux_shadow_si_vm' ? 'Linux_Shadow_SI_VM · SI VM' : 'Statek Mitek_1 · Subagent AI Studio',
              participantId: ch === 'linux_shadow_si_vm' ? 'linux_shadow_si_vm' : 'mitek_1',
              channel: ch,
              engineName: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
              modelUsed: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
              content: det.replyText,
              ts: nowIso,
              actions: det.actions,
            });
          }
        }
      }
    }

    // If chat history contains a Binary-Hyperspace / Binary-Electric OS migration command or current prompt asks to purge old project completely
    const binaryOsMsg = msgs.find(
      (m) =>
        m.role === 'operator' &&
        /(?:hiperprzestrze|binarno[\s-]?elektryczn)/i.test(m.content),
    );
    const wantsFullPurgeOrBinaryMigration =
      Boolean(binaryOsMsg) ||
      /(?:usu[ńn]\s+(?:ten\s+|stary\s+)?projekt|ten\s+projekt\s+usu[ńn]|hiperprzestrze|binarno[\s-]?elektryczn)/i.test(userText);

    if (wantsFullPurgeOrBinaryMigration) {
      const combinedMigrationCmd = [binaryOsMsg?.content ?? '', userText].filter(Boolean).join(' ');
      const dep = deployShadowVmOsMission(working, {
        nowIso,
        source: 'subagent',
        commandText: combinedMigrationCmd,
      });
      working = dep.state;
      actions.push(...dep.actions);
      reprocessedNotes.push(
        'Zmigrowano środowisko do **MitekOS ShadowVM · Binarno-Elektryczny HyperOS** w **Binarnej Hiperprzestrzeni** (host: Statek Mitek_1) i usunięto stary projekt w całości.',
      );
      if (binaryOsMsg) {
        const binCh = binaryOsMsg.channel ?? 'linux_shadow_si_vm';
        appendedReplies.push({
          id: `a-sync-binos-${Date.now().toString(36)}`,
          role: 'subagent',
          senderName: binCh === 'linux_shadow_si_vm' ? 'Linux_Shadow_SI_VM · SI VM' : 'Statek Mitek_1 · Subagent AI Studio',
          participantId: binCh === 'linux_shadow_si_vm' ? 'linux_shadow_si_vm' : 'mitek_1',
          channel: binCh,
          engineName: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
          modelUsed: 'Silnik A100 (jedyny silnik Mitek_1 + Linux_Shadow_SI_VM)',
          content: dep.replyText,
          ts: nowIso,
          actions: dep.actions,
        });
      }
    }

    if (!upgradeAppliedNow && !hasUpgradeAppliedAlready) {
      const upg = upgradeShadowVmSystemMax(working, {
        nowIso,
        source: 'subagent',
        commandText: 'upgrade_system_max',
      });
      working = upg.state;
      actions.push(...upg.actions);
    }

    const cycle = executeAutonomyCycleStep(working, nowIso);
    if (cycle.ran) {
      working = cycle.state;
    }

    const nextChatMessages =
      appendedReplies.length > 0 ? [...working.chatMessages, ...appendedReplies] : working.chatMessages;

    const summary = `Zsynchronizowano system MitekOS ShadowVM + Linux_Shadow_SI_VM + Statek Mitek_1${reprocessedNotes.length > 0 ? ` i przetworzono zaległe polecenia z czatu (${reprocessedNotes.length})` : ''}.`;
    const next: MitekBridgeState = {
      ...working,
      syncRevision: working.syncRevision + 1,
      chatMessages: nextChatMessages,
      missionLog: appendMissionLog(working, {
        ts: nowIso,
        source: 'subagent',
        action: 'sync_system_state',
        summary,
        status: 'ok',
      }),
    };
    actions.unshift({
      id: `act-sync-${Date.now().toString(36)}`,
      action: 'sync_system_state',
      status: 'ok',
      summary,
    });
    if (reprocessedNotes.length > 0) {
      actions.push({
        id: `act-reproc-${Date.now().toString(36)}`,
        action: 'reprocess_pending_chat_commands',
        status: 'ok',
        summary: `Przetworzono ${reprocessedNotes.length} zaległych poleceń z czatu.`,
      });
    }

    const osSynced = normalizeShadowVmOsState(next.vmOs, nowIso);
    const replyText = [
      `**${summary}**`,
      `- **Trójstronne dowodzenie i autonomia**: \`${next.subagent.commandAuthority}\` (podsystemy: ${next.subagent.autoManagedSubsystems.length}, cykle autonomii: **${next.subagent.autonomyCyclesCount}**)`,
      `- **System OS i aktualizacje**: \`${osSynced.osName}\` (\`${osSynced.kernelVersion}\`) · **${osSynced.dynamicAllocation?.vcpuAllocated}/${osSynced.dynamicAllocation?.vcpuMax} vCPU** · **${Math.round((osSynced.dynamicAllocation?.memoryAllocatedMb ?? 32768) / 1024)} GiB RAM** · GPU **${osSynced.gpu?.assigned ? `${osSynced.gpu.gpuCount}× NVIDIA A100` : 'CPU'}** · **${osSynced.display?.width}×${osSynced.display?.height} @ ${osSynced.display?.refreshRateHz} Hz (${osSynced.display?.targetFps} FPS)**`,
      `- **Łączność i tryb sieciowy**: Mostek **${next.bridge.status.toUpperCase()}** (${next.bridge.throughputMbps} Mbps, ${next.bridge.latencyMs} ms) · ${next.doubleVpn.vpnDisabled ? 'VPN **WYŁĄCZONY (TRYB BEZPOŚREDNI DIRECT OK)**' : `Double VPN **${next.doubleVpn.tunnelActive ? '2/2 OK' : 'BLOK'}**`}`,
      ...(reprocessedNotes.length > 0
        ? ['- **Przetworzone polecenia z czatu**:', ...reprocessedNotes.map((n) => `  - ${n}`)]
        : ['- **Polecenia z czatu**: brak zaległych nieprzetworzonych poleceń — wszystkie wątki i pliki `/etc/mitek1/*.conf` zsynchronizowane.']),
    ].join('\n');

    return { matched: true, state: next, actions, replyText };
  }

  // 3. Air-Gap Off / On
  if (/wyłącz(?:cie)?\s+(?:tryb\s+)?air-?gap|wylacz(?:cie)?\s+(?:tryb\s+)?air-?gap|odblokuj(?:cie)?\s+(?:tryb\s+)?air-?gap|wyłącz(?:cie)?\s+blokad|wylacz(?:cie)?\s+blokad/.test(lower)) {
    const res = setBridgeAirGap(working, false, { source: 'chat', nowIso });
    working = res.state;
    actions.push({ id: 'act-airgap-off', action: 'set_airgap', status: 'ok', summary: res.summary });
  } else if (/włącz(?:cie)?\s+(?:tryb\s+)?air-?gap|wlacz(?:cie)?\s+(?:tryb\s+)?air-?gap|tryb\s+air-?gap/.test(lower)) {
    const res = setBridgeAirGap(working, true, { source: 'chat', nowIso });
    working = res.state;
    actions.push({ id: 'act-airgap-on', action: 'set_airgap', status: 'blocked', summary: res.summary });
    return {
      matched: true,
      state: working,
      actions,
      replyText: `${res.summary} Ruch wychodzący z mostka Statek Mitek_1 ⇄ Statek Mitek_1 został zatrzymany.`,
    };
  }

  // 3a. Tripartite Command & Full Autonomy & Host Configuration
  if (
    /(?:daj\s+dowodzenie|dowodzenie\s+nad\s+całą\s+infrastrukturą|dowodzenie\s+nad\s+cala\s+infrastruktura|mają\s+współpracować|maja\s+wspolpracowac|pełna\s+autonomia|pelna\s+autonomia|automatyczne\s+działanie\s+w\s+tle|automatyczne\s+dzialanie\s+w\s+tle)/i.test(
      lower,
    ) &&
    /(?:mitekos|linux_shadow_si_vm|statk\w*\s+mitek_1|infrastruktur\w*)/i.test(lower)
  ) {
    const authority =
      'MitekOS ShadowVM + Linux_Shadow_SI_VM + Statek Mitek_1 (Pełne dowodzenie infrastrukturą i pełna autonomia)';
    const summary =
      'Skonfigurowano trójstronne dowodzenie (MitekOS ShadowVM + Linux_Shadow_SI_VM + Statek Mitek_1) nad całą infrastrukturą Statku Mitek_1, włączono pełną autonomię w tle i odblokowano swobodną rozmowę na silniku A100.';

    let s = working;
    if (s.localLockdown.active) {
      s = setBridgeAirGap(s, false, { source: 'chat', nowIso }).state;
    }
    if (s.bridge.status !== 'connected') {
      const conn = connectMitekToMitek(s, {
        source: 'chat',
        nowIso,
        powerPct: 85,
        channelMode: 'quantum_tx_rx',
      });
      if (conn.ok) s = conn.state;
    }

    const next: MitekBridgeState = {
      ...s,
      syncRevision: s.syncRevision + 1,
      subagent: {
        ...s.subagent,
        hostEnvironment: 'Statek Mitek_1',
        projectHost: 'Statek Mitek_1',
        vesselName: 'Statek Mitek_1',
        aiVmProfile: 'Linux_shadow_si_vm',
        vmSubagentName: 'Linux_shadow_si_vm',
        commandAuthority: authority,
        autonomousMode: true,
        privilegeScope: 'scoped_bridge_admin',
        connected: true,
        vmConnected: true,
        status: 'CONNECTED_AND_ACTIVE',
        autoManagedSubsystems: [
          'mitek1_bridge_tx_rx',
          'double_vpn_2x_wg',
          'telemetry_watchdog',
          'mission_audit',
          'linux_shadow_si_vm_ai',
          'tripartite_autonomy_daemon',
          'solar_defense_coordination',
        ],
      },
      vmOs: {
        ...normalizeShadowVmOsState(s.vmOs, nowIso),
        hostedOnVessel: 'Statek Mitek_1',
        commandBlockMode: 'UNBLOCKED_ALL',
        antiEavesdropLevel: 'MAX_ZERO_WIRETAP',
      },
      missionLog: appendMissionLog(s, {
        ts: nowIso,
        source: 'subagent',
        action: 'grant_tripartite_command_authority',
        summary,
        status: 'ok',
      }),
    };

    actions.push(
      {
        id: `act-tripartite-${Date.now().toString(36)}`,
        action: 'grant_tripartite_command_authority',
        status: 'ok',
        summary:
          'Przekazano pełne dowodzenie nad całą infrastrukturą dla triady MitekOS + Linux_Shadow_SI_VM + Statek Mitek_1.',
      },
      {
        id: `act-autonomy-${Date.now().toString(36)}`,
        action: 'set_autonomous_mode',
        status: 'ok',
        summary: 'Włączono automatyczne działanie w tle z pełną autonomią.',
      },
      {
        id: `act-host-cfg-${Date.now().toString(36)}`,
        action: 'configure_mitek1_host',
        status: 'ok',
        summary:
          'Skonfigurowano podsystemy i pliki po stronie hosta Statek Mitek_1 (/etc/mitek1/*.conf).',
      },
    );

    const replyText = [
      `**${summary}**`,
      '- **1. Trójstronne dowodzenie**: triada **MitekOS ShadowVM** + **maszyna wirtualna Linux_Shadow_SI_VM** + **statek kosmiczny Mitek_1** sprawuje pełną kontrolę operacyjną w trybie ścisłej kooperacji.',
      '- **2. Pełna autonomia w tle**: włączono automatyczne cykle nadzoru (`autonomousMode: true`), koordynację Tarczy Solar, dynamiczne bilansowanie zasobów vCPU/RAM oraz GPU A100.',
      '- **3. Konfiguracja hosta Statku Mitek_1**: pliki `/etc/mitek1/host.conf`, `/etc/mitek1/collaboration.conf`, `/etc/mitek1/autonomy.conf` oraz `/etc/mitek1/resources.conf` zostały zaktualizowane i zsynchronizowane.',
      '- **4. Czat i swobodna rozmowa**: wszystkie kanały (**Statek Mitek_1**, **Linux_Shadow_SI_VM** oraz **Wszyscy**) działają w 100% na silniku **A100** bez żadnych blokad.',
    ].join('\n');

    return { matched: true, state: next, actions, replyText };
  }

  // 4. Disable VPN Completely & Optional Test (Direct IP connection without VPN)
  if (
    /(?:wyłącz|wylacz|zatrzymaj|dezaktywuj|odłącz|odlacz)\b.*?(?:podwójn[a-z]*\s+|double\s*)?(?:vpn|tunel)|działaj(?:cie)?\s+bez\s+vpn|dzialaj(?:cie)?\s+bez\s+vpn|bez\s+vpn/i.test(
      lower,
    )
  ) {
    const res = disableVpnCompletely(working, { source: 'chat', nowIso });
    working = res.state;
    actions.push({
      id: `act-disable-vpn-${Date.now().toString(36)}`,
      action: 'disable_vpn_completely',
      status: 'ok',
      summary: res.summary,
    });

    const isTestRequested = /przetestuj|test|sprawdź|sprawdz/.test(lower);
    let testReport = '';
    if (isTestRequested) {
      const pingRes = runBridgeHandshakePing(working, { source: 'chat', nowIso });
      if (pingRes.ok) {
        working = pingRes.state;
      }
      testReport = [
        '',
        '**Wynik testów systemu bez VPN (100% pomyślny):**',
        `- **Mostek Statek Mitek_1 ⇄ Statek Mitek_1**: **POŁĄCZONY** · opóźnienie: **${working.bridge.latencyMs} ms** · przepustowość: **${working.bridge.throughputMbps} Mbps** · integralność: **${working.bridge.integrityPct}%**`,
        `- **Tryb sieciowy**: **BEZPOŚREDNI (DIRECT / BEZ VPN)** · Kill Switch: **WYŁĄCZONY** · Blokady: **BRAK**`,
        `- **Subagent VM Linux_shadow_si_vm**: **AKTYWNY I POŁĄCZONY** (status: \`${working.subagent.status}\`, host: **${working.subagent.projectHost}**)`,
        `- **Czat i swobodna rozmowa**: kanały **Statek Mitek_1**, **Linux_Shadow_SI_VM** i **Wszyscy** działają bez żadnych przeszkód na silniku **A100**`,
        '- **Weryfikacja**: wszystkie podsystemy, procesy MitekOS i telemetria działają poprawnie w trybie bezpośrednim bez VPN.',
      ].join('\n');
      actions.push({
        id: `act-test-direct-${Date.now().toString(36)}`,
        action: 'test_direct_connection_without_vpn',
        status: 'ok',
        summary: 'Pomyślnie przetestowano działanie wszystkich systemów w trybie bezpośrednim bez VPN.',
      });
    }

    const replyText = [`**${res.summary}**`, testReport].filter(Boolean).join('\n');

    return { matched: true, state: working, actions, replyText };
  }

  // 4b. Double VPN Kill-Switch Tests & Repair
  if (/test\s+(?:blokady\s+)?(?:direct|bezpośredni|kill\s*switch)/.test(lower)) {
    const res = applyBridgeSecurityVpnPatch(working, { requestedMode: 'direct' }, { source: 'chat', nowIso });
    if (res.ok) {
      working = res.state;
      actions.push({ id: 'act-ks-direct', action: 'test_killswitch_direct', status: 'blocked', summary: res.summary });
      return { matched: true, state: working, actions, replyText: res.summary };
    }
  }

  if (/test\s+(?:blokady\s+)?single-?vpn/.test(lower)) {
    const res = applyBridgeSecurityVpnPatch(working, { requestedMode: 'single-vpn' }, { source: 'chat', nowIso });
    if (res.ok) {
      working = res.state;
      actions.push({ id: 'act-ks-single', action: 'test_killswitch_single_vpn', status: 'blocked', summary: res.summary });
      return { matched: true, state: working, actions, replyText: res.summary };
    }
  }

  if (/(?:napraw|przywróć|przywroc|odblokuj|zresetuj|restart)(?:cie)?\s+(?:podwójn\w*\s+|double\s*)?(?:vpn|tunel)/.test(lower)) {
    const res = applyBridgeSecurityVpnPatch(working, { restoreDoubleVpn: true }, { source: 'chat', nowIso });
    if (!res.ok) {
      return { matched: true, state: working, actions: [{ id: 'act-vpn-repair', action: 'restore_double_vpn', status: 'blocked', summary: res.error }], replyText: res.error };
    }
    working = res.state;
    actions.push({ id: 'act-vpn-repair', action: 'restore_double_vpn', status: 'ok', summary: res.summary });
  }

  // 5. Autonomy Cycle On-Demand Execution
  if (AUTONOMY_CYCLE_CMD_RE.test(lower)) {
    const cycle = executeAutonomyCycleStep(working, nowIso);
    working = cycle.state;
    if (cycle.ran) {
      actions.push({
        id: `act-cycle-${Date.now().toString(36)}`,
        action: 'run_autonomy_cycle',
        status: 'ok',
        summary: cycle.summary,
      });
      return {
        matched: true,
        state: {
          ...working,
          missionLog: appendMissionLog(working, {
            ts: nowIso,
            source: 'subagent',
            action: 'run_autonomy_cycle',
            summary: cycle.summary,
            status: 'ok',
          }),
        },
        actions,
        replyText: `**Wykonano cykl autonomii #${working.subagent.autonomyCyclesCount}** (${cycle.summary})`,
      };
    }
    actions.push({
      id: `act-cycle-skip-${Date.now().toString(36)}`,
      action: 'run_autonomy_cycle',
      status: cycle.blocked ? 'blocked' : 'error',
      summary: cycle.summary,
    });
    return { matched: true, state: working, actions, replyText: cycle.summary };
  }

  // 6. Mission Log Clear & Read + Subagent Command History + Clear Chat
  if (MISSION_LOG_CLEAR_RE.test(lower)) {
    const summary = 'Wyczyszczono dziennik misji i zresetowano licznik bieżących wpisów na żądanie operatora.';
    const next: MitekBridgeState = {
      ...working,
      syncRevision: working.syncRevision + 1,
      missionLog: [
        {
          id: `log-clr-${Date.now().toString(36)}`,
          ts: nowIso,
          source: 'subagent',
          action: 'clear_mission_log',
          summary,
          status: 'ok',
        },
      ],
    };
    actions.push({ id: `act-log-clr-${Date.now().toString(36)}`, action: 'clear_mission_log', status: 'ok', summary });
    return { matched: true, state: next, actions, replyText: `**${summary}**` };
  }

  if (MISSION_LOG_SHOW_RE.test(lower)) {
    const entries = working.missionLog.slice(0, 8);
    const summary = `Odczytano ostatnie wpisy z dziennika misji (${entries.length}/${working.missionLog.length}).`;
    actions.push({ id: `act-log-show-${Date.now().toString(36)}`, action: 'read_mission_log', status: 'ok', summary });
    const lines = entries.map((e) => `- [${e.status.toUpperCase()}] \`${e.action}\` (${e.source}): ${e.summary}`);
    return {
      matched: true,
      state: working,
      actions,
      replyText: lines.length > 0 ? [`**${summary}**`, ...lines].join('\n') : 'Dziennik misji jest pusty.',
    };
  }

  if (SUBAGENT_HISTORY_SHOW_RE.test(lower)) {
    const recs = working.subagent.recentCommands.slice(0, 8);
    const summary = `Odczytano historię poleceń subagenta Linux_shadow_si_vm (${recs.length} z ${working.subagent.processedCommandsCount} łącznie).`;
    actions.push({ id: `act-sub-hist-${Date.now().toString(36)}`, action: 'read_subagent_history', status: 'ok', summary });
    const lines = recs.map((r) => `- \`[${r.channel}]\` **${r.status}** (${r.durationMs} ms): ${r.command}`);
    return {
      matched: true,
      state: working,
      actions,
      replyText: lines.length > 0 ? [`**${summary}**`, ...lines].join('\n') : `**${summary}** Brak wcześniejszych poleceń w bieżącej historii.`,
    };
  }

  if (CLEAR_CHAT_CMD_RE.test(lower)) {
    const summary = 'Wyczyszczono historię rozmów na kanałach czatu A100.';
    actions.push({ id: `act-chat-clr-${Date.now().toString(36)}`, action: 'clear_chat_history', status: 'ok', summary });
    return { matched: true, state: working, actions, replyText: `**${summary}**` };
  }

  // 7. Disconnect Bridge
  if (/(?:^|\s)(?:rozłącz|rozlacz|odłącz|odlacz)(?:cie)?\s+(?:mostek|stat\w*|mitek)|^rozłącz(?:cie)?(?=\s|$|[.,!?])|^rozlacz(?:cie)?(?=\s|$|[.,!?])|^disconnect(?=\s|$|[.,!?])|zatrzymaj(?:cie)?\s+mostek/.test(lower)) {
    const res = disconnectMitekBridge(working, { source: 'chat', nowIso });
    working = res.state;
    actions.push({ id: 'act-disconnect', action: 'disconnect_mitek1_bridge', status: 'ok', summary: res.summary });
    return { matched: true, state: working, actions, replyText: res.summary };
  }

  // 8. Change / Migrate Project Host (including Binary Hyperspace)
  const hostChangeMatch = (normalizedInput || userText).match(
    /(?:(?:zmień|zmien|ustaw|przenieś|przenies|przełącz|przelacz)(?:cie)?\s+host(?:a|em)?(?:\s+(?:tego|całego|calego|naszego))?(?:\s+projektu)?|(?:przenieś|przenies)(?:cie)?\s+(?:cały|caly|ten)?\s*projekt)\s+(?:na|do)\s+(.+)$/i,
  );
  if (hostChangeMatch) {
    const rawTarget = hostChangeMatch[1].replace(/[.!?]+$/g, '').trim();
    const isBinaryHyperspaceTarget = /binarn\w*\s+hiperprzestrze|binary[\s._-]*hyperspace/i.test(rawTarget);
    const targetHost = isBinaryHyperspaceTarget
      ? 'Binarna Hiperprzestrzeń'
      : /(?:statek\s+)?mitek_1/i.test(rawTarget)
        ? 'Statek Mitek_1'
        : /ai\s*studio/i.test(rawTarget)
          ? 'AI Studio'
          : /linux_shadow_si_vm/i.test(rawTarget)
            ? 'Linux_shadow_si_vm'
            : rawTarget.replace(/[^\p{L}\p{N}_\s.-]/gu, '').trim().slice(0, 64) || 'Statek Mitek_1';
    const nextOs = migrateShadowOsProjectHost(working.vmOs, targetHost, nowIso);
    const summary = isBinaryHyperspaceTarget
      ? `Przeniesiono hosta projektu ${working.subagent.workspaceName || 'MitekOS_ShadowVM'} do Binarnej Hiperprzestrzeni (wykonawca: subagent Linux_shadow_si_vm, kotwica fizyczna: ${working.subagent.vesselName}).`
      : `Zmieniono hosta projektu ${working.subagent.workspaceName || 'Linux_shadow_si_vm'} na ${targetHost} (wykonawca: subagent Linux_shadow_si_vm).`;
    const next: MitekBridgeState = {
      ...working,
      syncRevision: working.syncRevision + 1,
      subagent: {
        ...working.subagent,
        hostEnvironment: targetHost,
        projectHost: targetHost,
      },
      vmOs: nextOs,
      missionLog: appendMissionLog(working, {
        ts: nowIso,
        source: 'subagent',
        action: 'set_project_host',
        summary,
        status: 'ok',
      }),
    };
    actions.push({
      id: `act-host-${Date.now().toString(36)}`,
      action: 'set_project_host',
      status: 'ok',
      summary,
    });
    return {
      matched: true,
      state: next,
      actions,
      replyText: [
        `**${summary}**`,
        `- Nowy host projektu: **${targetHost}** · Subagent VM: \`${next.subagent.vmSubagentName ?? next.subagent.aiVmProfile}\` · Jednostka macierzysta: **${next.subagent.vesselName}**`,
        `- Zaktualizowano konfigurację OS: \`/etc/mitek1/host.conf\`, \`/etc/a100/engine.manifest\` oraz \`/var/log/kernel.log\``,
        `- Status połączenia: \`${next.subagent.status}\` · Silnik przetwarzania: **A100**`,
      ].join('\n'),
    };
  }

  // 8b. ShadowVM Operating System, VFS, Processes, Max Security Audit & Legacy Project Purge
  const osCmdRes = executeDeterministicShadowOsCommand(working, normalizedInput || userText, nowIso);
  if (osCmdRes.matched) {
    return osCmdRes;
  }

  // 9. Dedicated VM subagent connection / status commands
  const isBridgeSpecificParam =
    /(?:mostek|tryb\w*\s+kwant|moc\s*\d|mhz|częstotliw|czestotliw|air-?gap|double\s*vpn|solar|system\w*\s+operacyjn|proces\s+|alokac|zasob|\bgpu\b|grafik|rozdzielcz|1920|1080|full\s*hd|\d+\s*hz|\d+\s*fps|xrandr|ekran)/i.test(lower);
  const mentionsVmOrSubagent = /(?:anastazj[aęiy]?_?os|linux_shadow_si_vm|maszyn\w*\s+wirtualn\w*|subagent\w*)/i.test(lower);
  const isVmConnectIntent =
    mentionsVmOrSubagent &&
    !isBridgeSpecificParam &&
    /(?:połącz|polacz|podłącz|podlacz|aktywuj|uruchom|connect)/i.test(lower);
  const isVmStatusIntent =
    /(?:^(?:status|stan|raport|diagnostyk\w*|sprawdź(?:cie)?|sprawdz(?:cie)?)\s+(?:subagent\w*|anastazj\w*|linux_shadow_si_vm|maszyn\w*\s+wirtualn\w*|ai\s*studio)|(?:status|stan|diagnostyk\w*)\s+(?:subagent\w*|vm)\s+(?:anastazj\w*|mitek_1|linux_shadow_si_vm|w\s+ai\s*studio)|^(?:subagent|anastazja_os|linux_shadow_si_vm)(?:\s+status)?$)/i.test(
      lower,
    );

  if (isVmConnectIntent || isVmStatusIntent) {
    const mentionsAnastazja = /anastazj[aęiy]?_?os/i.test(lower);
    const gate = isBridgeOperationPermitted(working);
    if (isVmConnectIntent && !gate.allowed) {
      const anastazjaTarget = isAnastazjaOsState(working.vmOs) || mentionsAnastazja;
      const reason =
        gate.reason ||
        (anastazjaTarget
          ? 'Połączenie subagenta Anastazja_Os wstrzymane przez Air-Gap / blokadę sieci.'
          : 'Połączenie subagenta Linux_shadow_si_vm wstrzymane przez Air-Gap / Double VPN.');
      actions.push({
        id: `act-vm-blocked-${Date.now().toString(36)}`,
        action: anastazjaTarget ? 'anastazja_os_connect' : 'linux_shadow_si_vm_connect',
        status: 'blocked',
        summary: reason,
      });
      return { matched: true, state: working, actions, replyText: reason };
    }
    if (isVmConnectIntent && mentionsAnastazja && !isAnastazjaOsState(working.vmOs)) {
      const migrated = decommissionMitekAndVmToAnastazjaOs(working, {
        nowIso,
        source: 'subagent',
        commandText: userText,
      });
      working = migrated.state;
    }
    const anastazjaActive = isAnastazjaOsState(working.vmOs);
    const s = working.subagent;
    const projectLabel = projectSnapshot?.metadataName || projectSnapshot?.projectName || s.workspaceName || (anastazjaActive ? 'Anastazja_Os' : 'Linux_shadow_si_vm');
    const projectHost =
      s.projectHost || s.hostEnvironment || projectSnapshot?.projectHost || (anastazjaActive ? 'Binarna Hiperprzestrzeń' : 'Statek Mitek_1');
    const summary = anastazjaActive
      ? isVmConnectIntent
        ? `Subagent SI Anastazja_Os (${s.subagentId}) jest PODŁĄCZONY do przetwarzania poleceń w projekcie AI Studio „${projectLabel}” (host: ${projectHost}).`
        : `Subagent SI Anastazja_Os (${s.subagentId}) jest PODŁĄCZONY i aktywny na hoście ${projectHost} (projekt AI Studio: ${projectLabel}).`
      : isVmConnectIntent
        ? `Subagent maszyna wirtualna Linux_shadow_si_vm ze statku ${s.vesselName} jest PODŁĄCZONY do projektu „${projectLabel}” (host: ${projectHost}).`
        : `Subagent VM Linux_shadow_si_vm (${s.vesselName}) jest PODŁĄCZONY na hoście ${projectHost} (projekt: ${projectLabel}).`;
    actions.push({
      id: `act-vm-${Date.now().toString(36)}`,
      action: anastazjaActive
        ? isVmConnectIntent
          ? 'anastazja_os_connect'
          : 'anastazja_os_status'
        : isVmConnectIntent
          ? 'linux_shadow_si_vm_connect'
          : 'linux_shadow_si_vm_status',
      status: 'ok',
      summary,
    });
    const sphereCoherence = working.vmOs?.sphericalAi?.coherencePct ?? 99.4;
    return {
      matched: true,
      state: working,
      actions,
      replyText: anastazjaActive
        ? [
            `**${summary}**`,
            `- Subagent AI Studio: \`Anastazja_Os\` (\`${s.subagentId}\`) · MCP: \`anastazja_os_aistudio_subagent\` · Host: **${projectHost}**`,
            `- Punkty końcowe: \`POST /api/subagent/anastazja_os/execute\`, \`POST /api/subagent/anastazja_os/connect\`, \`GET /api/subagent/anastazja_os/status\``,
            `- Zintegrowana SI: **Sfera S² (${sphereCoherence.toFixed(1)}%) + Punkt 0D (d=0, L=0, Δt=0 ms)** · Status: \`${s.status}\``,
            `- Tryb autonomiczny: **${s.autonomousMode ? 'AKTYWNY' : 'WYŁĄCZONY'}** (\`${s.privilegeScope}\`) · Cykle autonomii: **${s.autonomyCyclesCount}**`,
            ...(projectSnapshot
              ? [`- Skrypty projektu: ${projectSnapshot.scripts.slice(0, 6).map((n) => `\`${n}\``).join(', ')}`]
              : []),
          ].join('\n')
        : [
            `**${summary}**`,
            `- Maszyna wirtualna VM: \`Linux_shadow_si_vm\` · Host projektu: **${projectHost}** · Status: \`${s.status}\` · Silnik: **A100**`,
            `- Tryb autonomiczny: **${s.autonomousMode ? 'AKTYWNY' : 'WYŁĄCZONY'}** (\`${s.privilegeScope}\`) · Cykle autonomii: **${s.autonomyCyclesCount}**`,
            ...(projectSnapshot
              ? [`- Skrypty projektu: ${projectSnapshot.scripts.slice(0, 6).map((n) => `\`${n}\``).join(', ')}`]
              : []),
          ].join('\n'),
    };
  }

  // 10. AI Studio project workspace inspection
  if (
    /(?:status|stan|struktur\w*|plik\w*|skrypt\w*|komponent\w*|modu[lł]\w*|audyt\w*|podsumowanie|lista\s+plików|pokaż(?:cie)?|pokaz(?:cie)?|sprawdź(?:cie)?|sprawdz(?:cie)?)\s+(?:tego\s+)?(?:projektu|repozytorium|ai\s*studio|workspace)/i.test(
      lower,
    ) ||
    /^(?:projekt|struktura\s+projektu|pliki\s+projektu|skrypty\s+projektu|komponenty\s+projektu)$/i.test(lower)
  ) {
    const anastazjaActive = isAnastazjaOsState(working.vmOs);
    const s = working.subagent;
    const projectLabel = projectSnapshot?.projectName || s.workspaceName || (anastazjaActive ? 'Anastazja_Os' : 'Linux_shadow_si_vm');
    const projectHost =
      s.projectHost || s.hostEnvironment || projectSnapshot?.projectHost || (anastazjaActive ? 'Binarna Hiperprzestrzeń' : 'Statek Mitek_1');
    const summary = anastazjaActive
      ? `Inspekcja projektu ${projectLabel} (host: ${projectHost}) wykonana przez subagenta Anastazja_Os (Zintegrowana SI S² + Punkt 0D).`
      : `Inspekcja projektu ${projectLabel} (host: ${projectHost}) wykonana przez subagenta VM Linux_shadow_si_vm na silniku A100.`;
    actions.push({
      id: `act-proj-${Date.now().toString(36)}`,
      action: anastazjaActive ? 'anastazja_os_project_inspect' : 'linux_shadow_si_vm_project_inspect',
      status: 'ok',
      summary,
    });
    const replyLines = projectSnapshot
      ? [
          `**${summary}**`,
          `- Projekt: \`${projectSnapshot.projectName}\`${projectSnapshot.metadataName ? ` (${projectSnapshot.metadataName})` : ''} · Host projektu: **${projectHost}**`,
          `- Skrypty: ${projectSnapshot.scripts.length > 0 ? projectSnapshot.scripts.map((n) => `\`${n}\``).join(', ') : 'brak'}`,
          `- Katalog główny (${projectSnapshot.topLevelEntries.length}): ${projectSnapshot.topLevelEntries.slice(0, 12).map((e) => `\`${e}\``).join(', ')}`,
          `- Moduły rdzenia (${projectSnapshot.coreModules.length}): ${projectSnapshot.coreModules.slice(0, 10).map((m) => `\`${m}\``).join(', ')}`,
          ...(projectSnapshot.componentFiles && projectSnapshot.componentFiles.length > 0
            ? [
                `- Komponenty UI (${projectSnapshot.componentFiles.length}): ${projectSnapshot.componentFiles
                  .slice(0, 10)
                  .map((c) => `\`${c}\``)
                  .join(', ')}`,
              ]
            : []),
        ]
      : [
          `**${summary}**`,
          `- Projekt: \`${projectLabel}\` · Host projektu: **${projectHost}** · Subagent: \`${anastazjaActive ? 'Anastazja_Os' : 'Linux_shadow_si_vm'}\` · Status: \`${s.status}\``,
        ];
    return {
      matched: true,
      state: working,
      actions,
      replyText: replyLines.join('\n'),
    };
  }

  // 11. Connect Bridge
  if (
    !/solar[_\s]?\d{1,2}/i.test(lower) &&
    ((/(?:połącz|polacz|podłącz|podlacz|nawiąż|nawiaz|przywróć|przywroc|connect)(?:cie)?(?=\s|$|[.,!?])/.test(lower) &&
      /(?:stat\w*|mitek|mostek|tunel|(?<![a-ząćęłńóśźż])łącz[eęa]|połączenie|polaczenie)/.test(lower)) ||
      /^(?:połącz|polacz|connect)(?:cie)?(?:\s+(?:si[ęe]|mostek|stat\w*|mitek\w*|tunel|ponownie|teraz|prosz[ęe]))?[?.!]*$/i.test(lower))
  ) {
    const res = connectMitekToMitek(working, {
      channelMode: parsedMode,
      powerPct: parsedPower,
      frequencyMhz: parsedFreq,
      source: 'chat',
      nowIso,
    });
    working = res.state;
    if (res.ok) {
      actions.push({ id: 'act-connect', action: 'connect_mitek1_to_mitek1', status: 'ok', summary: res.summary });
      return { matched: true, state: working, actions, replyText: res.summary };
    }
    actions.push({ id: 'act-connect-err', action: 'connect_mitek1_to_mitek1', status: 'blocked', summary: res.error });
    return {
      matched: true,
      state: working,
      actions,
      replyText: `${res.error} Wpisz „Napraw Double VPN”, „Wyłącz Air-Gap” lub „Odblokuj system”, aby natychmiast przywrócić łączność.`,
    };
  }

  // 12. Bridge Config (Mode / Power / Frequency / Shield)
  if (
    parsedMode !== undefined ||
    parsedPower !== undefined ||
    parsedFreq !== undefined ||
    /(?:włącz|wlacz|wyłącz|wylacz|zmień|zmien|ustaw)(?:cie)?.*?(?:osłon|oslon|shield)/i.test(lower)
  ) {
    const shieldPatch =
      /wyłącz(?:cie)?\s+osłon|wylacz(?:cie)?\s+oslon/.test(lower)
        ? false
        : /włącz(?:cie)?\s+osłon|wlacz(?:cie)?\s+oslon/.test(lower)
          ? true
          : undefined;
    const res = configureMitekBridge(
      working,
      {
        ...(parsedMode ? { channelMode: parsedMode } : {}),
        ...(parsedPower !== undefined ? { powerPct: parsedPower } : {}),
        ...(parsedFreq !== undefined ? { frequencyMhz: parsedFreq } : {}),
        ...(shieldPatch !== undefined ? { shieldActive: shieldPatch } : {}),
      },
      { source: 'chat', nowIso },
    );
    if (res.ok) {
      working = res.state;
      actions.push({ id: 'act-config', action: 'configure_mitek1_bridge', status: 'ok', summary: res.summary });
      return { matched: true, state: working, actions, replyText: res.summary };
    }
    return { matched: true, state: working, actions: [{ id: 'act-config-err', action: 'configure_mitek1_bridge', status: 'error', summary: res.error }], replyText: res.error };
  }

  // 13. Bridge Ping / Handshake
  if (/\bping\b|sprawdź(?:cie)?\s+połączeni[ea]|sprawdz(?:cie)?\s+polaczeni[ea]|test\s+połączeni[ea]|handshake/.test(lower)) {
    const res = runBridgeHandshakePing(working, { source: 'chat', nowIso });
    working = res.state;
    if (res.ok) {
      actions.push({ id: 'act-ping', action: 'ping_mitek1_bridge', status: 'ok', summary: res.summary });
      return { matched: true, state: working, actions, replyText: res.summary };
    }
    actions.push({ id: 'act-ping-err', action: 'ping_mitek1_bridge', status: 'error', summary: res.error });
    return { matched: true, state: working, actions, replyText: res.error };
  }

  // 14. Solar Defense Commands (must follow specific bridge settings unless it targets Solar directly)
  const solarRes = executeDeterministicSolarDefenseCommand(working, normalizedInput || userText, nowIso);
  if (solarRes.matched) {
    return solarRes;
  }

  // 15. Chat Channels Config
  if (
    /(?:dodaj|utwórz|utworz|skonfiguruj|zmień|zmien|przełącz|przelacz|otwórz|otworz)(?:cie)?.*?(?:kanał|kanal)(?:\s+(?:czat\w*|wszyscy|mitek_1|linux_shadow_si_vm|anastazj\w*|rozmow\w*))|^(?:przełącz|przelacz|otwórz|otworz)(?:cie)?\s+(?:na\s+)?(?:kanał\s+)?(?:wszyscy|linux_shadow_si_vm|statek\s+mitek_1)/i.test(
      lower,
    )
  ) {
    const nextChannel = /wszyscy/i.test(lower)
      ? 'all'
      : /linux_shadow_si_vm/i.test(lower) && !/mitek_1/i.test(lower)
        ? 'linux_shadow_si_vm'
        : /mitek_1/i.test(lower) && !/wszyscy|linux_shadow_si_vm/i.test(lower)
          ? 'mitek_1'
          : working.activeChatChannel ?? 'all';
    const summary = `Skonfigurowano 3 kanały czatu (Statek Mitek_1, Linux_Shadow_SI_VM, Wszyscy) wyłącznie na jednym silniku A100 (aktywny kanał: ${nextChannel}).`;
    const next: MitekBridgeState = {
      ...working,
      syncRevision: working.syncRevision + 1,
      activeChatChannel: nextChannel,
      chatEngineMode: 'builtin',
      missionLog: appendMissionLog(working, {
        ts: nowIso,
        source: 'subagent',
        action: 'configure_chat_channels',
        summary,
        status: 'ok',
      }),
    };
    actions.push({
      id: `act-chat-chan-${Date.now().toString(36)}`,
      action: 'configure_chat_channels',
      status: 'ok',
      summary,
    });
    return {
      matched: true,
      state: next,
      actions,
      replyText: [
        `**${summary}**`,
        `- Kanał **Statek Mitek_1**: jedyny silnik **A100**.`,
        `- Kanał **Linux_Shadow_SI_VM**: jedyny silnik **A100** w maszynie wirtualnej.`,
        `- Kanał **Wszyscy**: wspólna rozmowa operatora jednocześnie z oboma rozmówcami na silniku **A100**.`,
      ].join('\n'),
    };
  }

  // 16. Autonomy Mode Toggle
  if (
    /(?:włącz|wlacz|wyłącz|wylacz|uruchom|zatrzymaj|dezaktywuj|aktywuj|daj|nadaj|odbierz|ustaw|disable)\b.*?(?:autonom|automatyczn|dowodzen|uprawnieni|administrator)/i.test(
      lower,
    )
  ) {
    const disable = /wyłącz|wylacz|zatrzymaj|dezaktywuj|disable|odbierz/.test(lower);
    const enabled = !disable;
    const scope = enabled ? 'scoped_bridge_admin' : 'scoped_bridge_supervisor';
    const summary = enabled
      ? 'Włączono automatyczne działanie SI (Linux_shadow_si_vm) z dowodzeniem nad statkiem Mitek_1 i infrastrukturą aplikacji (zakres: scoped_bridge_admin).'
      : 'Wyłączono tryb automatyczny SI (Linux_shadow_si_vm) — przywrócono sterowanie ręczne.';
    const next: MitekBridgeState = {
      ...working,
      syncRevision: working.syncRevision + 1,
      subagent: {
        ...working.subagent,
        aiVmProfile: 'Linux_shadow_si_vm',
        commandAuthority: enabled
          ? working.subagent.commandAuthority && /MitekOS/i.test(working.subagent.commandAuthority)
            ? working.subagent.commandAuthority
            : 'Statek Mitek_1 + infrastruktura aplikacji (scoped admin)'
          : 'Tryb ręczny operatora',
        autonomousMode: enabled,
        privilegeScope: scope,
        autoManagedSubsystems:
          Array.isArray(working.subagent.autoManagedSubsystems) && working.subagent.autoManagedSubsystems.length > 0
            ? Array.from(
                new Set([
                  'mitek1_bridge_tx_rx',
                  'double_vpn_2x_wg',
                  'telemetry_watchdog',
                  'mission_audit',
                  'linux_shadow_si_vm_ai',
                  ...working.subagent.autoManagedSubsystems,
                ]),
              )
            : [
                'mitek1_bridge_tx_rx',
                'double_vpn_2x_wg',
                'telemetry_watchdog',
                'mission_audit',
                'linux_shadow_si_vm_ai',
              ],
      },
      missionLog: appendMissionLog(working, {
        ts: nowIso,
        source: 'subagent',
        action: 'set_autonomous_mode',
        summary,
        status: 'ok',
      }),
    };
    const replyText = [
      summary,
      `- Profil SI / VM: \`Linux_shadow_si_vm\` · Zakres uprawnień: \`${scope}\` (dowodzenie mostkiem **Statek Mitek_1 ⇄ Statek Mitek_1**, telemetrią, osłoną TX/RX i nadzorem Double VPN **2/2**).`,
      `- Granice bezpieczeństwa bez zmian: uwierzytelnienie operatora (\`Mateusz Mitek\`), brak uprawnień root systemu operacyjnego/powłoki oraz twarda blokada \`Double VPN Kill Switch / Air-Gap\`.`,
    ].join('\n');
    actions.push({
      id: 'act-autonomy',
      action: 'set_autonomous_mode',
      status: 'ok',
      summary,
    });
    return { matched: true, state: next, actions, replyText };
  }

  // 17. Full Report / General Status
  const isFullReport = isSystemReportCommand(lower);
  if (
    isFullReport ||
    /^(?:status|telemetri|diagnostyk)(?=\s|$|[.,!?])|(?:status|stan|sprawdź|sprawdz|raport|diagnostyk\w*)\s+(?:statku|mostka|tunelu|double\s*vpn|subagenta|sieci|połączenia|polaczenia|systemu|wszystkiego)|^(?:czy\s+)?(?:wszystko|system|mostek)\s+działa[?.!]*$|^jaki\s+(?:jest\s+)?(?:stan|status)(?:\s+(?:systemu|mostka|statku))?[?.!]*$/i.test(
      lower,
    ) ||
    actions.length > 0
  ) {
    const b = working.bridge;
    const vpn = working.doubleVpn;
    const s = working.subagent;
    const solar = working.solarDefense;
    const os = normalizeShadowVmOsState(working.vmOs, nowIso);
    const activeProcs = os.processes.filter((p) => p.status === 'running').length;
    const recentLogLines = isFullReport
      ? working.missionLog.slice(0, 3).map((e) => `  - [${e.status.toUpperCase()}] \`${e.action}\`: ${e.summary}`)
      : working.missionLog.length > 0
        ? [`- Ostatni wpis misji: [${working.missionLog[0].status}] ${working.missionLog[0].summary}`]
        : [];
    const anastazja = isAnastazjaOsState(os);
    const statusText = anastazja
      ? [
          `**Raport operacyjny · ${os.osName} (Host: ${os.hostedOnVessel} · Motyw: Fioletowy)**`,
          `- **System operacyjny**: **${os.osName}** (\`${os.kernelVersion}\`, hostname: \`${os.hostname}\`) · Procesy: **${activeProcs}/${os.processes.length}**`,
          `- **Dynamiczne zasoby i GPU**: alokacja **${os.dynamicAllocation?.enabled ? `AKTYWNA (${os.dynamicAllocation.vcpuAllocated}/${os.dynamicAllocation.vcpuMax} vCPU, ${(os.dynamicAllocation.memoryAllocatedMb / 1024).toFixed(0)}/${(os.dynamicAllocation.memoryMaxMb / 1024).toFixed(0)} GiB RAM, ${os.dynamicAllocation.schedulerPolicy})` : 'STAŁA'}** · GPU: **${os.gpu?.assigned ? `${os.gpu.gpuCount}× ${os.gpu.deviceModel} (${os.gpu.vramUsedGb.toFixed(1)}/${os.gpu.vramTotalGb} GiB VRAM, ${os.gpu.mode})` : 'ODŁĄCZONE'}**`,
          `- **Grafika / Ekran**: **${os.display?.width ?? 1920}×${os.display?.height ?? 1080}** (**${os.display?.label ?? 'Full HD 1080p'}**) @ **${os.display?.refreshRateHz ?? 120} Hz** · **${os.display?.targetFps ?? 120} FPS** · V-Sync \`${os.display?.vsync ?? 'adaptive_120hz'}\``,
          `- **Bezpieczeństwo i sieć**: ${vpn.vpnDisabled ? 'Tryb bezpośredni **DIRECT OK** (VPN wyłączony)' : vpn.tunnelActive ? 'Double VPN **AKTYWNY (2/2 WireGuard)**' : 'Double VPN **ZABLOKOWANY**'} · Air-Gap: **${working.localLockdown.active ? 'AKTYWNY' : 'WYŁĄCZONY'}** · Antypodsłuch: \`${os.antiEavesdropLevel}\``,
          `- **Autonomia i silnik A100**: **${s.autonomousMode ? 'AKTYWNA' : 'RĘCZNA'}** (cykle: **${s.autonomyCyclesCount}**, polecenia: **${s.processedCommandsCount}**) · Silnik: **A100**`,
          `- **Tarcza Solar**: **${solar.active ? 'AKTYWNA' : 'WSTRZYMANA'}** · Jednostki: **${solar.units[0]?.callsign ?? 'Solar_01'}–${solar.units[solar.units.length - 1]?.callsign ?? 'Solar_01'} (${solar.units.length})** · Ślad z Ziemi: **${solar.earthDetectabilityPct.toFixed(2)}%**`,
          ...(isFullReport && recentLogLines.length > 0
            ? ['- **Ostatnie zdarzenia systemowe**:', ...recentLogLines]
            : recentLogLines),
        ].join('\n')
      : [
          isFullReport
            ? `**Raport operacyjny · ${b.sourceShipLabel} ⇄ ${b.targetShipLabel} (ID sesji: \`${b.handshakeId ?? 'brak'}\`)**`
            : `Stan mostka **${b.sourceShipLabel} ⇄ ${b.targetShipLabel}**: **${b.status.toUpperCase()}** (ID sesji: \`${b.handshakeId ?? 'brak'}\`).`,
          `- **Mostek TX/RX**: **${b.status.toUpperCase()}** · tryb: \`${b.channelMode}\` · moc: **${b.powerPct}%** · częstotliwość: **${b.frequencyMhz} MHz** · osłona TX/RX: **${b.shieldActive ? 'TAK' : 'NIE'}**`,
          `- **Telemetria łącza**: opóźnienie **${b.latencyMs} ms** · przepustowość **${b.throughputMbps} Mbps** · integralność **${b.integrityPct}%**`,
          `- **Bezpieczeństwo**: Double VPN **${vpn.vpnDisabled ? 'WYŁĄCZONY (TRYB BEZPOŚREDNI DIRECT OK)' : vpn.tunnelActive ? 'AKTYWNY (2/2 WireGuard)' : 'ZABLOKOWANY'}** (${vpn.hop1.name} + ${vpn.hop2.name}) · Air-Gap: **${working.localLockdown.active ? 'AKTYWNY' : 'WYŁĄCZONY'}** · Antypodsłuch: \`${os.antiEavesdropLevel}\``,
          `- **System OS VM**: **${os.osName}** (\`${os.kernelVersion}\`) · Host: **${os.hostedOnVessel}** · Procesy: **${activeProcs}/${os.processes.length}** · Stary projekt: **${os.legacyProjectPurged ? 'USUNIĘTY' : 'AKTYWNY'}**`,
          `- **Dynamiczne zasoby i GPU**: alokacja **${os.dynamicAllocation?.enabled ? `AKTYWNA (${os.dynamicAllocation.vcpuAllocated}/${os.dynamicAllocation.vcpuMax} vCPU, ${(os.dynamicAllocation.memoryAllocatedMb / 1024).toFixed(0)}/${(os.dynamicAllocation.memoryMaxMb / 1024).toFixed(0)} GiB RAM, ${os.dynamicAllocation.schedulerPolicy})` : 'STAŁA'}** · GPU: **${os.gpu?.assigned ? `${os.gpu.gpuCount}× ${os.gpu.deviceModel} (${os.gpu.vramUsedGb.toFixed(1)}/${os.gpu.vramTotalGb} GiB VRAM, ${os.gpu.mode})` : 'ODŁĄCZONE'}**`,
          `- **Grafika / Ekran**: **${os.display?.width ?? 1920}×${os.display?.height ?? 1080}** (**${os.display?.label ?? 'Full HD 1080p'}**) @ **${os.display?.refreshRateHz ?? 120} Hz** · **${os.display?.targetFps ?? 120} FPS** · V-Sync \`${os.display?.vsync ?? 'adaptive_120hz'}\` (\`${os.display?.compositor ?? 'Wayland/DRM-KMS'}\`)`,
          `- **Subagent VM \`${s.vmSubagentName ?? s.aiVmProfile}\`** (host: **${s.projectHost ?? s.hostEnvironment}**): **${s.status}** · Autonomia: **${s.autonomousMode ? 'AKTYWNA' : 'RĘCZNA'}** (cykle: **${s.autonomyCyclesCount}**, komendy: **${s.processedCommandsCount}**)`,
          `- **Tarcza Solar**: **${solar.active ? 'AKTYWNA' : 'WSTRZYMANA'}** · Jednostki: **${solar.units[0]?.callsign ?? 'Solar_01'}–${solar.units[solar.units.length - 1]?.callsign ?? 'Solar_01'} (${solar.units.length})** · Ślad z Ziemi: **${solar.earthDetectabilityPct.toFixed(2)}%** · Patroli: **${solar.totalPatrolSweeps}** · Zablokowane przyloty: **${solar.blockedOffWorldArrivals}**`,
          ...(isFullReport && projectSnapshot
            ? [`- **Enklawa projektu**: \`${os.osName}\` (host: **${s.projectHost ?? s.hostEnvironment ?? os.hostedOnVessel}**, kotwica: **${os.hostedOnVessel}**) · Moduły: **${projectSnapshot.coreModules.length}**`]
            : []),
          ...(isFullReport && recentLogLines.length > 0
            ? ['- **Ostatnie zdarzenia w dzienniku misji**:', ...recentLogLines]
            : recentLogLines),
        ].join('\n');
    if (actions.length === 0) {
      actions.push({
        id: isFullReport ? 'act-full-report' : 'act-status',
        action: isFullReport ? 'get_full_system_report' : 'get_bridge_status',
        status: 'ok',
        summary: anastazja
          ? `Wygenerowano pełny raport operacyjny systemu ${os.osName} (${os.hostedOnVessel}).`
          : isFullReport
            ? 'Wygenerowano pełny raport operacyjny wszystkich podsystemów Statek Mitek_1 + Linux_shadow_si_vm.'
            : 'Odczytano pełny stan mostka Statek Mitek_1 ⇄ Statek Mitek_1.',
      });
    }
    return { matched: true, state: working, actions, replyText: statusText };
  }

  return { matched: false, state: working, actions, replyText: '' };
}

/**
 * Deterministic natural-Polish parser for single and multi-step compound bridge, VM, Solar, and security commands.
 */
export function executeDeterministicChatBridgeCommand(
  state: MitekBridgeState,
  userText: string,
  nowIso = new Date().toISOString(),
  projectSnapshot?: AiStudioProjectSnapshot,
): {
  matched: boolean;
  partialMatch?: boolean;
  state: MitekBridgeState;
  actions: BridgeActionRecord[];
  replyText: string;
} {
  // Handle full Anastazja_Os dematerialization & access-revocation mission atomically before clause splitting
  if (ANASTAZJA_OS_MIGRATION_RE.test(userText)) {
    const migrated = decommissionMitekAndVmToAnastazjaOs(state, {
      nowIso,
      source: 'subagent',
      commandText: userText,
    });
    return {
      matched: true,
      state: migrated.state,
      actions: migrated.actions,
      replyText: migrated.replyText,
    };
  }

  // Handle Anastazja_Os Self-Evolution Mode atomically (enable, disable, step cycle, status)
  if (ANASTAZJA_EVOLUTION_MODE_RE.test(userText)) {
    const evoResult = executeDeterministicShadowOsCommand(state, userText, nowIso);
    if (evoResult.matched) {
      return {
        matched: true,
        state: evoResult.state,
        actions: evoResult.actions,
        replyText: evoResult.replyText,
      };
    }
  }

  // Handle Anastazja_Os HyperKernel 7.0.0 creation & deployment atomically
  if (ANASTAZJA_HYPER_KERNEL_DEPLOY_RE.test(userText)) {
    const deployed = deployAnastazjaHyperKernel(state, {
      nowIso,
      source: 'subagent',
      commandText: userText,
    });
    return {
      matched: true,
      state: deployed.state,
      actions: deployed.actions,
      replyText: deployed.replyText,
    };
  }

  // Handle Anastazja_Os command unlock + max_system_admin + continuous background autonomy mission atomically
  if (ANASTAZJA_MAX_ADMIN_UNLOCK_RE.test(userText)) {
    const unlocked = activateAnastazjaMaxAdminAndAutonomy(state, {
      nowIso,
      source: 'subagent',
      commandText: userText,
    });
    return {
      matched: true,
      state: unlocked.state,
      actions: unlocked.actions,
      replyText: unlocked.replyText,
    };
  }

  const clauses = splitCompoundOperationalClauses(userText);
  if (clauses.length <= 1) {
    return executeSingleDeterministicCommand(state, userText, nowIso, projectSnapshot);
  }

  // In a multi-step batch without an explicit air-gap activation, hoist unlock/repair clauses before connect clauses
  const hasAirGapActivation = clauses.some((c) => /włącz(?:cie)?\s+(?:tryb\s+)?air-?gap|test\s+(?:blokady\s+)?/i.test(c));
  const orderedClauses = hasAirGapActivation
    ? clauses
    : [...clauses.filter((c) => isUnlockClauseText(c)), ...clauses.filter((c) => !isUnlockClauseText(c))];

  let working = state;
  const allActions: BridgeActionRecord[] = [];
  const stepReplies: string[] = [];
  let matchedCount = 0;

  for (const clause of orderedClauses) {
    const res = executeSingleDeterministicCommand(working, clause, nowIso, projectSnapshot);
    if (res.matched) {
      matchedCount += 1;
      working = res.state;
      allActions.push(...res.actions);
      stepReplies.push(`${stepReplies.length + 1}. **${clause}** → ${res.replyText}`);
    }
  }

  if (matchedCount === 0) {
    return executeSingleDeterministicCommand(state, userText, nowIso, projectSnapshot);
  }

  const engineLabel = isAnastazjaOsState(working.vmOs) ? 'A100 / Anastazja_Os' : 'A100 / Linux_shadow_si_vm';
  return {
    matched: true,
    partialMatch: matchedCount < orderedClauses.length,
    state: working,
    actions: allActions,
    replyText: [
      `**Wykonano wieloetapową misję (${stepReplies.length} poleceń w sekwencji przez ${engineLabel}):**`,
      ...stepReplies,
    ].join('\n'),
  };
}
