import type {
  AiStudioProjectSnapshot,
  BridgeActionRecord,
  MitekBridgeState,
  MitekSubagentChannel,
  MitekSubagentCommandRecord,
  MitekSubagentState,
} from '../types/mitekBridge.ts';
import {
  createInitialMitekSubagentState,
  executeAutonomyCycleStep,
  executeDeterministicChatBridgeCommand,
  isBridgeOperationPermitted,
  splitCompoundOperationalClauses,
} from './mitekBridgeEngine.ts';
import { runA100ChannelTurn } from './a100Engine.ts';
import {
  isSolarDefenseCommand,
  normalizeSolarDefensePlan,
  runSolarDefensePatrolCycle,
} from './solarDefenseEngine.ts';
import { buildDefaultChannelWelcomeMessages } from './builtInAiEngines.ts';
import {
  activateAnastazjaMaxAdminAndAutonomy,
  ANASTAZJA_EVOLUTION_MODE_RE,
  ANASTAZJA_HYPER_KERNEL_DEPLOY_RE,
  ANASTAZJA_MAX_ADMIN_AUTHORITY,
  ANASTAZJA_MAX_ADMIN_UNLOCK_RE,
  ANASTAZJA_OS_AUTHORITY,
  ANASTAZJA_OS_MIGRATION_RE,
  ANASTAZJA_OS_NAME,
  buildAnastazjaWelcomeMessage,
  decommissionMitekAndVmToAnastazjaOs,
  deployAnastazjaHyperKernel,
  executeDeterministicShadowOsCommand,
  isAnastazjaOsState,
  isLegacyEntitiesRevoked,
  isShadowOsCommand,
  normalizeShadowVmOsState,
  runAnastazjaEvolutionCycle,
} from './mitekShadowOsEngine.ts';
import { disableVpnCompletely } from './doubleVpnGuard.ts';
import { evaluateSphericalPointAlgorithm } from './anastazjaSphericalEngine.ts';
import { readSafeProjectFilePreview } from './projectWorkspaceInspector.ts';
import { normalizeEarthUplinkState } from './earthUplinkEngine.ts';
import { classifyNeuralApiError, generateA100NeuralMissionTurn, neuralReply } from './a100NeuralClient.ts';

export const VM_SUBAGENT_NAME = 'Linux_shadow_si_vm' as const;
export const ANASTAZJA_SUBAGENT_NAME = 'Anastazja_Os' as const;
export const ANASTAZJA_SUBAGENT_ID = 'anastazja-os-subagent' as const;

export function deriveSubagentStatus(state: MitekBridgeState): MitekSubagentState['status'] {
  if (state.localLockdown?.active) return 'PAUSED_LOCKDOWN';
  if (!state.doubleVpn?.tunnelActive && !state.doubleVpn?.vpnDisabled) return 'BLOCKED_VPN';
  return 'CONNECTED_AND_ACTIVE';
}

export function syncSubagentState(
  state: MitekBridgeState,
  nowIso = new Date().toISOString(),
  workspaceName = 'MitekOS_ShadowVM',
  defaultHost = 'Statek Mitek_1',
): MitekBridgeState {
  const base = state.subagent ?? createInitialMitekSubagentState(nowIso, workspaceName, defaultHost);
  const nextStatus = deriveSubagentStatus(state);
  const vmConnected = nextStatus === 'CONNECTED_AND_ACTIVE';
  const autonomousMode = typeof base.autonomousMode === 'boolean' ? base.autonomousMode : true;
  const anastazjaMode = isAnastazjaOsState(state.vmOs);
  const preserveMaxAdmin = anastazjaMode && base.privilegeScope === 'max_system_admin';
  const privilegeScope = autonomousMode
    ? preserveMaxAdmin
      ? 'max_system_admin'
      : 'scoped_bridge_admin'
    : 'scoped_bridge_supervisor';
  const resolvedWorkspaceName = anastazjaMode
    ? ANASTAZJA_OS_NAME
    : !base.workspaceName ||
        base.workspaceName === 'Statek_Mitek_1_AI_Studio' ||
        base.workspaceName === 'Linux_shadow_si_vm'
      ? workspaceName
      : base.workspaceName;
  const resolvedProjectHost =
    typeof base.projectHost === 'string' && base.projectHost.trim()
      ? base.projectHost.trim()
      : anastazjaMode
        ? 'Binarna Hiperprzestrzeń'
        : defaultHost;

  let seededMessages: typeof state.chatMessages;
  if (anastazjaMode) {
    const existingMsgs = Array.isArray(state.chatMessages) ? state.chatMessages : [];
    seededMessages = (
      existingMsgs.length > 0 ? existingMsgs : [buildAnastazjaWelcomeMessage(nowIso)]
    ).slice(-120);
  } else {
    const defaultWelcomes = buildDefaultChannelWelcomeMessages(nowIso);
    const upgradedMessages = (Array.isArray(state.chatMessages) ? state.chatMessages : []).map((m) => {
      if (
        (m.id === 'msg-init-mitek1' ||
          m.id === 'msg-init-linux-vm' ||
          m.id === 'msg-init-all' ||
          m.id === 'msg-init-all-vm') &&
        (!/A100/.test(m.engineName ?? '') || !/MitekOS ShadowVM/.test(m.content))
      ) {
        return defaultWelcomes.find((w) => w.id === m.id) ?? m;
      }
      return m;
    });
    const hasLinuxVmWelcome = upgradedMessages.some((m) => m.channel === 'linux_shadow_si_vm');
    const hasAllWelcome = upgradedMessages.some((m) => m.channel === 'all');
    seededMessages = [
      ...upgradedMessages,
      ...(hasLinuxVmWelcome ? [] : defaultWelcomes.filter((m) => m.channel === 'linux_shadow_si_vm')),
      ...(hasAllWelcome ? [] : defaultWelcomes.filter((m) => m.channel === 'all')),
    ].slice(-120);
  }

  return {
    ...state,
    activeChatChannel: anastazjaMode ? 'linux_shadow_si_vm' : state.activeChatChannel ?? 'all',
    chatEngineMode: state.chatEngineMode ?? 'builtin',
    chatMessages: seededMessages,
    subagent: {
      ...base,
      subagentId: anastazjaMode ? ANASTAZJA_SUBAGENT_ID : 'mitek-1-subagent',
      vesselName: anastazjaMode ? ANASTAZJA_OS_NAME : 'Statek Mitek_1',
      hostEnvironment: resolvedProjectHost,
      projectHost: resolvedProjectHost,
      aiVmProfile: anastazjaMode ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME,
      vmSubagentName: anastazjaMode ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME,
      vmConnected,
      commandAuthority: autonomousMode
        ? anastazjaMode
          ? preserveMaxAdmin
            ? ANASTAZJA_MAX_ADMIN_AUTHORITY
            : ANASTAZJA_OS_AUTHORITY
          : base.commandAuthority && base.commandAuthority !== 'Tryb ręczny operatora'
            ? base.commandAuthority
            : 'Statek Mitek_1 + infrastruktura aplikacji (scoped admin)'
        : 'Tryb ręczny operatora',
      connected: vmConnected,
      status: nextStatus,
      autonomousMode,
      privilegeScope,
      unrestrictedCommandMode: anastazjaMode ? Boolean(base.unrestrictedCommandMode || preserveMaxAdmin) : base.unrestrictedCommandMode,
      backgroundDaemonActive: autonomousMode && vmConnected && Boolean(base.backgroundDaemonActive || preserveMaxAdmin),
      fullAutonomyEverywhere: autonomousMode && anastazjaMode && Boolean(base.fullAutonomyEverywhere || preserveMaxAdmin),
      backgroundIntervalMs: base.backgroundIntervalMs ?? 30_000,
      maxAdminGrantedAt: base.maxAdminGrantedAt ?? null,
      autoManagedSubsystems: anastazjaMode
        ? Array.from(
            new Set([
              'anastazja_os_aistudio_subagent',
              'anastazja_earth_uplink',
              'telemetry_watchdog',
              'mission_audit',
              'tripartite_autonomy_daemon',
              'solar_defense_coordination',
            ]),
          )
        : Array.isArray(base.autoManagedSubsystems) && base.autoManagedSubsystems.length > 0
          ? Array.from(
              new Set([
                'mitek1_bridge_tx_rx',
                'double_vpn_2x_wg',
                'telemetry_watchdog',
                'mission_audit',
                'linux_shadow_si_vm_ai',
                ...base.autoManagedSubsystems,
              ]),
            )
          : [
              'mitek1_bridge_tx_rx',
              'double_vpn_2x_wg',
              'telemetry_watchdog',
              'mission_audit',
              'linux_shadow_si_vm_ai',
            ],
      autonomyCyclesCount: typeof base.autonomyCyclesCount === 'number' ? base.autonomyCyclesCount : 0,
      lastAutonomyTickAt: base.lastAutonomyTickAt ?? null,
      lastAutonomySummary: base.lastAutonomySummary ?? null,
      workspaceName: resolvedWorkspaceName,
      mcpServerName: anastazjaMode ? 'anastazja_os_aistudio_subagent' : 'mitek1_aistudio_subagent',
      mcpTools: anastazjaMode
        ? [
            'anastazja_os_status',
            'anastazja_os_execute',
            'project_status',
            'host_status',
          ]
        : [
            'linux_shadow_si_vm_status',
            'linux_shadow_si_vm_execute',
            'mitek1_subagent_status',
            'mitek1_subagent_execute',
            'project_status',
            'host_status',
          ],
      supportedChannels: ['aistudio_chat', 'aistudio_api', 'mcp_stdio', 'cli'],
      lastCommandReply: base.lastCommandReply ?? null,
      recentCommands: Array.isArray(base.recentCommands) ? base.recentCommands.slice(0, 25) : [],
    },
    solarDefense: normalizeSolarDefensePlan(state.solarDefense, nowIso),
    earthUplink: anastazjaMode || state.earthUplink ? normalizeEarthUplinkState(state.earthUplink, nowIso) : state.earthUplink,
    vmOs: normalizeShadowVmOsState(state.vmOs, nowIso),
  };
}

export function setSubagentAutonomousMode(
  state: MitekBridgeState,
  enabled: boolean,
  options: { source?: 'chat' | 'ui' | 'subagent'; nowIso?: string } = {},
): { state: MitekBridgeState; summary: string } {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const synced = syncSubagentState(state, nowIso);
  const anastazjaMode = isAnastazjaOsState(synced.vmOs);
  const hadMaxAdmin = anastazjaMode && synced.subagent.privilegeScope === 'max_system_admin';
  const scope = enabled ? (hadMaxAdmin ? 'max_system_admin' : 'scoped_bridge_admin') : 'scoped_bridge_supervisor';
  const summary = anastazjaMode
    ? enabled
      ? `Włączono automatyczne działanie w tle subagenta Anastazja_Os w Binarnej Hiperprzestrzeni i projekcie AI Studio (zakres: ${scope}).`
      : 'Wyłączono tryb automatyczny subagenta Anastazja_Os — operacje wyłącznie ręczne.'
    : enabled
      ? 'Włączono automatyczne działanie SI (Linux_shadow_si_vm) z dowodzeniem nad statkiem Mitek_1 i infrastrukturą aplikacji (zakres: scoped_bridge_admin).'
      : 'Wyłączono tryb automatyczny SI (Linux_shadow_si_vm) — operacje wyłącznie ręczne.';
  return {
    summary,
    state: {
      ...synced,
      syncRevision: synced.syncRevision + 1,
      subagent: {
        ...synced.subagent,
        aiVmProfile: anastazjaMode ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME,
        vmSubagentName: anastazjaMode ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME,
        commandAuthority: enabled
          ? anastazjaMode
            ? hadMaxAdmin
              ? ANASTAZJA_MAX_ADMIN_AUTHORITY
              : ANASTAZJA_OS_AUTHORITY
            : synced.subagent.commandAuthority && /MitekOS/i.test(synced.subagent.commandAuthority)
              ? synced.subagent.commandAuthority
              : 'Statek Mitek_1 + infrastruktura aplikacji (scoped admin)'
          : 'Tryb ręczny operatora',
        autonomousMode: enabled,
        privilegeScope: scope,
        backgroundDaemonActive: enabled && synced.subagent.status === 'CONNECTED_AND_ACTIVE',
        fullAutonomyEverywhere: enabled && anastazjaMode && Boolean(synced.subagent.fullAutonomyEverywhere || hadMaxAdmin),
      },
      missionLog: [
        {
          id: `log-auto-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          ts: nowIso,
          source: options.source ?? 'subagent',
          action: 'set_autonomous_mode',
          summary,
          status: 'ok' as const,
        },
        ...synced.missionLog,
      ].slice(0, 80),
    },
  };
}

export function runSubagentAutonomyCycle(
  state: MitekBridgeState,
  nowIso = new Date().toISOString(),
): { state: MitekBridgeState; ran: boolean; summary: string } {
  const synced = syncSubagentState(state, nowIso);
  const step = executeAutonomyCycleStep(synced, nowIso);
  if (step.ran && step.state.vmOs?.evolution?.enabled && step.state.vmOs?.evolution?.autoEvolveInBackground) {
    const evoStep = runAnastazjaEvolutionCycle(step.state, {
      nowIso,
      source: 'subagent',
      appendMissionLog: false,
    });
    if (evoStep.ran) {
      return {
        state: syncSubagentState(evoStep.state, nowIso),
        ran: true,
        summary: `${step.summary} · ${evoStep.summary}`,
      };
    }
  }
  return { state: step.state, ran: step.ran, summary: step.summary };
}

export function recordSubagentExecution(
  state: MitekBridgeState,
  entry: {
    channel: MitekSubagentChannel;
    command: string;
    status: 'ok' | 'blocked' | 'error';
    summary: string;
    reply?: string;
    durationMs: number;
    nowIso?: string;
    appendMissionLogEntry?: boolean;
  },
): MitekBridgeState {
  const nowIso = entry.nowIso ?? new Date().toISOString();
  const synced = syncSubagentState(state, nowIso);
  const activeAgentName = isAnastazjaOsState(synced.vmOs) ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME;
  const fullReply = (entry.reply ?? entry.summary).slice(0, 2000);
  const record: MitekSubagentCommandRecord = {
    id: `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    ts: nowIso,
    channel: entry.channel,
    vmSubagentName: activeAgentName,
    command: entry.command.slice(0, 240),
    status: entry.status,
    summary: entry.summary.slice(0, 320),
    replyPreview: fullReply.slice(0, 480),
    durationMs: Math.max(1, Math.round(entry.durationMs)),
  };

  const missionLog = entry.appendMissionLogEntry
    ? [
        {
          id: `log-sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          ts: nowIso,
          source: 'subagent' as const,
          action: `subagent:${activeAgentName}:${entry.channel}`,
          summary: `${entry.command.slice(0, 80)} → ${entry.summary}`,
          status: entry.status,
        },
        ...synced.missionLog,
      ].slice(0, 80)
    : synced.missionLog;

  return {
    ...synced,
    syncRevision: synced.syncRevision + 1,
    subagent: {
      ...synced.subagent,
      processedCommandsCount: synced.subagent.processedCommandsCount + 1,
      lastCommandAt: nowIso,
      lastCommandSummary: entry.summary.slice(0, 240),
      lastCommandReply: fullReply,
      recentCommands: [record, ...synced.subagent.recentCommands].slice(0, 25),
    },
    missionLog,
  };
}

function formatAiStudioProjectReport(
  state: MitekBridgeState,
  snapshot?: AiStudioProjectSnapshot,
): { summary: string; reply: string } {
  const s = state.subagent;
  const anastazjaMode = isAnastazjaOsState(state.vmOs);
  const activeAgent = anastazjaMode ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME;
  const projectLabel = snapshot?.projectName || s.workspaceName || activeAgent;
  const projectHost =
    s.projectHost || s.hostEnvironment || snapshot?.projectHost || (anastazjaMode ? 'Binarna Hiperprzestrzeń' : 'Statek Mitek_1');
  const summary = anastazjaMode
    ? `Inspekcja projektu ${projectLabel} w AI Studio (host: ${projectHost}) wykonana przez subagenta Anastazja_Os.`
    : `Inspekcja projektu ${projectLabel} (host: ${projectHost}) wykonana przez subagenta VM ${VM_SUBAGENT_NAME} ze statku ${s.vesselName}.`;

  if (!snapshot) {
    return {
      summary,
      reply: [
        `**${summary}**`,
        anastazjaMode
          ? `- Projekt: \`${projectLabel}\` · Host projektu: **${projectHost}** · Subagent AI Studio: \`${ANASTAZJA_SUBAGENT_NAME}\` (\`${ANASTAZJA_SUBAGENT_ID}\`)`
          : `- Projekt: \`${projectLabel}\` · Host projektu: **${projectHost}** · Subagent VM: \`${VM_SUBAGENT_NAME}\` (${s.vesselName})`,
        `- Stan połączenia: \`${s.status}\` · Silnik przetwarzania: **A100** · Zakres: \`${s.privilegeScope}\``,
        `- Kanały przetwarzania: ${s.supportedChannels.map((c) => `\`${c}\``).join(', ')}`,
      ].join('\n'),
    };
  }

  const componentSummary =
    snapshot.componentFiles && snapshot.componentFiles.length > 0
      ? [
          `- Komponenty UI (${snapshot.componentFiles.length}): ${snapshot.componentFiles
            .slice(0, 10)
            .map((c) => `\`${c}\``)
            .join(', ')}`,
        ]
      : [];

  return {
    summary,
    reply: [
      `**${summary}**`,
      `- Projekt: \`${snapshot.projectName}\`${snapshot.metadataName ? ` (${snapshot.metadataName})` : ''} · Host projektu: **${projectHost}**${snapshot.packageName ? ` · pakiet \`${snapshot.packageName}\`` : ''}`,
      `- Skrypty projektu: ${snapshot.scripts.length > 0 ? snapshot.scripts.map((n) => `\`${n}\``).join(', ') : 'brak'}`,
      `- Katalog główny (${snapshot.topLevelEntries.length}): ${snapshot.topLevelEntries.slice(0, 14).map((e) => `\`${e}\``).join(', ')}`,
      `- Moduły rdzenia i skrypty (${snapshot.coreModules.length}): ${snapshot.coreModules.slice(0, 12).map((m) => `\`${m}\``).join(', ')}`,
      ...componentSummary,
    ].join('\n'),
  };
}

export function connectAnastazjaOsSubagent(
  state: MitekBridgeState,
  options: {
    channel?: MitekSubagentChannel;
    projectSnapshot?: AiStudioProjectSnapshot;
    enableDirectModeIfUnverified?: boolean;
    nowIso?: string;
    commandText?: string;
  } = {},
): SubagentCommandExecutionResult {
  const startedAt = Date.now();
  const nowIso = options.nowIso ?? new Date().toISOString();
  const channel: MitekSubagentChannel = options.channel ?? 'aistudio_api';
  const commandText =
    options.commandText?.trim() ||
    'Podłącz subagenta sztucznej inteligencji Anastazja_Os do przetwarzania poleceń w tym projekcie w AI Studio';

  let working = syncSubagentState(state, nowIso);
  if (working.localLockdown?.active) {
    const reason = 'Połączenie subagenta Anastazja_Os wstrzymane — aktywny tryb izolacji Air-Gap.';
    const actions: BridgeActionRecord[] = [
      {
        id: `act-anastazja-conn-blocked-${Date.now().toString(36)}`,
        action: 'anastazja_os_connect',
        status: 'blocked',
        summary: reason,
      },
    ];
    working = recordSubagentExecution(working, {
      channel,
      command: commandText,
      status: 'blocked',
      summary: reason,
      reply: reason,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: true,
    });
    return {
      ok: false,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName: working.subagent.vmSubagentName ?? ANASTAZJA_SUBAGENT_NAME,
      channel,
      reply: reason,
      actions,
      state: working,
    };
  }

  if (!isAnastazjaOsState(working.vmOs)) {
    const migrated = decommissionMitekAndVmToAnastazjaOs(working, {
      nowIso,
      source: 'subagent',
      commandText,
    });
    working = migrated.state;
  }

  if (
    options.enableDirectModeIfUnverified &&
    !working.doubleVpn?.tunnelActive &&
    !working.doubleVpn?.vpnDisabled
  ) {
    working = disableVpnCompletely(working, { source: 'subagent', nowIso }).state;
  }

  working = syncSubagentState(working, nowIso);
  if (working.vmOs) {
    const projected = evaluateSphericalPointAlgorithm(working.vmOs.sphericalAi, commandText, nowIso);
    working = {
      ...working,
      vmOs: {
        ...working.vmOs,
        sphericalAi: projected.state,
      },
    };
  }

  const s = working.subagent;
  const projectLabel = options.projectSnapshot?.metadataName || options.projectSnapshot?.projectName || ANASTAZJA_OS_NAME;
  const projectHost = s.projectHost || s.hostEnvironment || 'Binarna Hiperprzestrzeń';
  const summary = `Subagent SI Anastazja_Os (${ANASTAZJA_SUBAGENT_ID}) jest PODŁĄCZONY i aktywny do przetwarzania poleceń w projekcie AI Studio „${projectLabel}” (host: ${projectHost}).`;
  const reply = [
    `**${summary}**`,
    `- Subagent AI Studio: \`${ANASTAZJA_SUBAGENT_NAME}\` (\`${s.subagentId}\`) · Host: **${projectHost}** · Status: \`${s.status}\` · Silnik: **A100 (S² + Punkt 0D)**`,
    `- Punkty końcowe przetwarzania: \`POST /api/subagent/anastazja_os/execute\`, \`POST /api/subagent/anastazja_os/connect\`, \`GET /api/subagent/anastazja_os/status\`, MCP \`${s.mcpServerName}\``,
    `- Kanały sterowania: ${s.supportedChannels.map((c) => `\`${c}\``).join(', ')} · Autonomia: **${s.autonomousMode ? 'AKTYWNA' : 'RĘCZNA'}**`,
    ...(options.projectSnapshot
      ? [
          `- Projekt AI Studio: \`${options.projectSnapshot.metadataName ?? options.projectSnapshot.projectName}\` · Skrypty: ${options.projectSnapshot.scripts.slice(0, 6).map((n) => `\`${n}\``).join(', ')}`,
        ]
      : []),
  ].join('\n');

  const actions: BridgeActionRecord[] = [
    {
      id: `act-anastazja-conn-${Date.now().toString(36)}`,
      action: 'anastazja_os_connect',
      status: 'ok',
      summary,
    },
  ];

  working = recordSubagentExecution(working, {
    channel,
    command: commandText,
    status: 'ok',
    summary,
    reply,
    durationMs: Date.now() - startedAt,
    nowIso,
    appendMissionLogEntry: true,
  });

  return {
    ok: true,
    subagentId: working.subagent.subagentId,
    vesselName: working.subagent.vesselName,
    vmSubagentName: working.subagent.vmSubagentName ?? ANASTAZJA_SUBAGENT_NAME,
    channel,
    reply,
    actions,
    state: working,
  };
}

export interface SubagentCommandExecutionResult {
  ok: boolean;
  subagentId: 'anastazja-os-subagent' | 'mitek-1-subagent';
  vesselName: string;
  vmSubagentName: 'Anastazja_Os' | 'Linux_shadow_si_vm';
  channel: MitekSubagentChannel;
  reply: string;
  actions: BridgeActionRecord[];
  state: MitekBridgeState;
}

export async function executeMitek1SubagentCommand(
  state: MitekBridgeState,
  rawCommand: string,
  options: {
    channel: MitekSubagentChannel;
    apiKey?: string;
    projectSnapshot?: AiStudioProjectSnapshot;
    workspaceRoot?: string;
    onNetworkStateChange?: (next: MitekBridgeState) => void;
    nowIso?: string;
  },
): Promise<SubagentCommandExecutionResult> {
  const startedAt = Date.now();
  const nowIso = options.nowIso ?? new Date().toISOString();
  const command = rawCommand.replace(/\0/g, '').trim();
  const initialAnastazja = isAnastazjaOsState(state.vmOs);

  if (!command || command.length > 4096) {
    return {
      ok: false,
      subagentId: initialAnastazja ? ANASTAZJA_SUBAGENT_ID : 'mitek-1-subagent',
      vesselName: initialAnastazja ? ANASTAZJA_OS_NAME : 'Statek Mitek_1',
      vmSubagentName: initialAnastazja ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME,
      channel: options.channel,
      reply: initialAnastazja
        ? 'Polecenie dla subagenta Anastazja_Os musi mieć od 1 do 4096 znaków.'
        : `Polecenie dla subagenta ${VM_SUBAGENT_NAME} (Statek Mitek_1) musi mieć od 1 do 4096 znaków.`,
      actions: [],
      state: syncSubagentState(state, nowIso),
    };
  }

  let working = syncSubagentState(state, nowIso);
  const lower = command.toLowerCase();

  // 0. Priority atomic mission: delete Linux_shadow_si_vm, dematerialize Statek Mitek_1, purge artifacts & revoke all permissions via Anastazja_Os
  if (ANASTAZJA_OS_MIGRATION_RE.test(command)) {
    const migrated = decommissionMitekAndVmToAnastazjaOs(working, {
      nowIso,
      source: 'subagent',
      commandText: command,
    });
    working = syncSubagentState(migrated.state, nowIso);
    working = recordSubagentExecution(working, {
      channel: options.channel,
      command,
      status: 'ok',
      summary: migrated.summary,
      reply: migrated.replyText,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: false,
    });
    options.onNetworkStateChange?.(working);
    return {
      ok: true,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName: ANASTAZJA_SUBAGENT_NAME,
      channel: options.channel,
      reply: migrated.replyText,
      actions: migrated.actions,
      state: working,
    };
  }

  // 0b. Block attempts to connect or invoke dematerialized Linux_shadow_si_vm or Statek Mitek_1 once revoked
  const targetsLegacyOnly =
    isLegacyEntitiesRevoked(working) &&
    /(?:linux_shadow_si_vm|mitek_1|statek\s+mitek)/i.test(lower) &&
    !/anastazj[aęiy]?_?os/i.test(lower) &&
    /(?:połącz|polacz|podłącz|podlacz|uruchom|aktywuj|connect|nadaj\s+uprawnieni|przywr[óo][ćc]\s+(?:dost[ęe]p|uprawnieni|statek|maszyn)|status\s+(?:linux_shadow_si_vm|mitek_1)|^linux_shadow_si_vm(?:\s+status)?$)/i.test(
      lower,
    );
  if (targetsLegacyOnly) {
    const reason =
      'Dostęp odrzucony: maszyna Linux_shadow_si_vm została usunięta, statek Mitek_1 zdematerializowany, a wszystkie ich dostępy i uprawnienia trwale odebrane przez subagenta Anastazja_Os.';
    const prevRev = working.vmOs?.legacyEntitiesRevoked;
    if (working.vmOs && prevRev) {
      working = {
        ...working,
        vmOs: {
          ...working.vmOs,
          legacyEntitiesRevoked: {
            ...prevRev,
            blockedAccessAttempts: prevRev.blockedAccessAttempts + 1,
            lastBlockedAt: nowIso,
            lastBlockedReason: reason,
          },
        },
      };
    }
    const actions: BridgeActionRecord[] = [
      {
        id: `act-legacy-blocked-${Date.now().toString(36)}`,
        action: 'legacy_entity_access_blocked',
        status: 'blocked',
        summary: reason,
      },
    ];
    working = recordSubagentExecution(working, {
      channel: options.channel,
      command,
      status: 'blocked',
      summary: reason,
      reply: reason,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: true,
    });
    options.onNetworkStateChange?.(working);
    return {
      ok: false,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName: ANASTAZJA_SUBAGENT_NAME,
      channel: options.channel,
      reply: reason,
      actions,
      state: working,
    };
  }

  // 0b1. Priority atomic mission: Anastazja_Os Self-Evolution Mode (enable, disable, step cycle, status)
  if (ANASTAZJA_EVOLUTION_MODE_RE.test(command)) {
    const evoResult = executeDeterministicShadowOsCommand(working, command, nowIso);
    if (evoResult.matched) {
      working = syncSubagentState(evoResult.state, nowIso);
      const summary = evoResult.actions[0]?.summary ?? 'Wykonano polecenie trybu ewolucji Anastazja_Os.';
      working = recordSubagentExecution(working, {
        channel: options.channel,
        command,
        status: 'ok',
        summary,
        reply: evoResult.replyText,
        durationMs: Date.now() - startedAt,
        nowIso,
        appendMissionLogEntry: false,
      });
      options.onNetworkStateChange?.(working);
      return {
        ok: true,
        subagentId: working.subagent.subagentId,
        vesselName: working.subagent.vesselName,
        vmSubagentName: ANASTAZJA_SUBAGENT_NAME,
        channel: options.channel,
        reply: evoResult.replyText,
        actions: evoResult.actions,
        state: working,
      };
    }
  }

  // 0b2. Priority atomic mission: build and deploy new Anastazja_Os HyperKernel 7.0.0
  if (ANASTAZJA_HYPER_KERNEL_DEPLOY_RE.test(command)) {
    const deployed = deployAnastazjaHyperKernel(working, {
      nowIso,
      source: 'subagent',
      commandText: command,
    });
    working = syncSubagentState(deployed.state, nowIso);
    working = recordSubagentExecution(working, {
      channel: options.channel,
      command,
      status: 'ok',
      summary: deployed.summary,
      reply: deployed.replyText,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: false,
    });
    options.onNetworkStateChange?.(working);
    return {
      ok: true,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName: ANASTAZJA_SUBAGENT_NAME,
      channel: options.channel,
      reply: deployed.replyText,
      actions: deployed.actions,
      state: working,
    };
  }

  // 0c. Priority atomic mission: unlock all in-app commands (without blocks/filters), grant max_system_admin & enable continuous background autonomy
  if (ANASTAZJA_MAX_ADMIN_UNLOCK_RE.test(command)) {
    const unlocked = activateAnastazjaMaxAdminAndAutonomy(working, {
      nowIso,
      source: 'subagent',
      commandText: command,
    });
    working = syncSubagentState(unlocked.state, nowIso);
    working = recordSubagentExecution(working, {
      channel: options.channel,
      command,
      status: 'ok',
      summary: unlocked.summary,
      reply: unlocked.replyText,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: false,
    });
    options.onNetworkStateChange?.(working);
    return {
      ok: true,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName: ANASTAZJA_SUBAGENT_NAME,
      channel: options.channel,
      reply: unlocked.replyText,
      actions: unlocked.actions,
      state: working,
    };
  }

  const isCompoundMission = splitCompoundOperationalClauses(command).length > 1;

  // Scoped autonomous mission mode toggle (skip when compound mission or command targets Solar Defense or chat channels)
  if (
    !isCompoundMission &&
    !isSolarDefenseCommand(command) &&
    !/(?:kanał|kanal).*?(?:czat|wszyscy|linux_shadow_si_vm|wbudowan|a100)/i.test(lower) &&
    !/(?:wbudowan\w*\s+silnik|nowy\s+silnik|\ba100\b)/i.test(lower) &&
    !/(?:cykl\s+autonom|cykl\s+nadzor)/i.test(lower) &&
    /(?:włącz|wlacz|wyłącz|wylacz|uruchom|zatrzymaj|dezaktywuj|aktywuj|daj|nadaj|odbierz|ustaw|disable)\b.*?(?:autonom|automatyczn|dowodzen|uprawnieni|administrator)/i.test(
      lower,
    )
  ) {
    const disable = /wyłącz|wylacz|zatrzymaj|dezaktywuj|disable|stop|odbierz/.test(lower);
    const res = setSubagentAutonomousMode(working, !disable, { source: 'subagent', nowIso });
    working = res.state;
    const isAnastazja = isAnastazjaOsState(working.vmOs);
    const reply = isAnastazja
      ? [
          res.summary,
          `- Subagent: \`${ANASTAZJA_SUBAGENT_NAME}\` (\`${ANASTAZJA_SUBAGENT_ID}\`) · Zakres uprawnień: \`${working.subagent.privilegeScope}\` (Binarna Hiperprzestrzeń · AI Studio · silnik A100 · Tarcza Solar).`,
          `- Zabezpieczenia bez zmian: autoryzacja jedynego operatora (\`Mateusz Mitek\`), brak telemetrii zewnętrznej i ochrona antypodsłuchowa 1:1.`,
        ].join('\n')
      : [
          res.summary,
          `- Profil SI / VM: \`${VM_SUBAGENT_NAME}\` · Zakres uprawnień: \`${working.subagent.privilegeScope}\` (dowodzenie mostkiem **Statek Mitek_1 ⇄ Statek Mitek_1**, telemetrią, osłoną TX/RX oraz nadzorem tunelu Double VPN **2/2**).`,
          `- Zabezpieczenia bez zmian: autoryzacja jedynego operatora (\`Mateusz Mitek\`), brak dostępu do powłoki / root systemu operacyjnego i twarda blokada \`Double VPN Kill Switch / Air-Gap\`.`,
        ].join('\n');
    const actions: BridgeActionRecord[] = [
      {
        id: `act-auto-${Date.now().toString(36)}`,
        action: 'set_autonomous_mode',
        status: 'ok',
        summary: res.summary,
      },
    ];
    working = recordSubagentExecution(working, {
      channel: options.channel,
      command,
      status: 'ok',
      summary: res.summary,
      reply,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: false,
    });
    options.onNetworkStateChange?.(working);
    return {
      ok: true,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName: working.subagent.vmSubagentName ?? (isAnastazja ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME),
      channel: options.channel,
      reply,
      actions,
      state: working,
    };
  }

  // Dedicated subagent connection / status command for Anastazja_Os or Linux_shadow_si_vm in AI Studio
  const isBridgeSpecificParam =
    /(?:mostek|tryb\w*\s+kwant|moc\s*\d|mhz|częstotliw|czestotliw|air-?gap|double\s*vpn|solar|system\w*\s+operacyjn|proces\s+|alokac|zasob|\bgpu\b|vram|vcpu|nvidia-smi|grafik|rozdzielcz|1920|1080|full\s*hd|\d+\s*hz|\d+\s*fps|xrandr|ekran)/i.test(lower);
  const mentionsAnastazjaSubagent =
    !isShadowOsCommand(command) &&
    /anastazj[aęiy]?_?os/i.test(lower) &&
    /(?:subagent\w*|połącz|polacz|podłącz|podlacz|aktywuj|uruchom|connect|przetwarzani\w*|polece\w*|ai\s*studio|status|stan)/i.test(lower);
  const mentionsVmOrSubagent = /(?:anastazj[aęiy]?_?os|linux_shadow_si_vm|maszyn\w*\s+wirtualn\w*|subagent\w*)/i.test(lower);
  const isVmConnectIntent =
    mentionsVmOrSubagent &&
    !isBridgeSpecificParam &&
    !isShadowOsCommand(command) &&
    /(?:połącz|polacz|podłącz|podlacz|aktywuj|uruchom|connect)/i.test(lower);
  const isVmStatusIntent =
    /(?:^(?:status|stan|raport|diagnostyk\w*|sprawdź|sprawdz)\s+(?:subagent\w*|anastazj\w*|linux_shadow_si_vm|maszyn\w*\s+wirtualn\w*|ai\s*studio)|(?:status|stan|diagnostyk\w*)\s+(?:subagent\w*|vm)\s+(?:anastazj\w*|mitek_1|linux_shadow_si_vm|w\s+ai\s*studio)|^(?:subagent|anastazja_os|linux_shadow_si_vm)(?:\s+status)?$)/i.test(
      lower,
    );

  if (!isCompoundMission && (isVmConnectIntent || isVmStatusIntent || mentionsAnastazjaSubagent)) {
    const gate = isBridgeOperationPermitted(working);
    if ((isVmConnectIntent || mentionsAnastazjaSubagent) && !gate.allowed) {
      const anastazjaActive = isAnastazjaOsState(working.vmOs) || /anastazj[aęiy]?_?os/i.test(lower);
      const agentLabel = anastazjaActive ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME;
      const reason = gate.reason || `Połączenie subagenta ${agentLabel} wstrzymane przez Air-Gap / Double VPN.`;
      const actions: BridgeActionRecord[] = [
        {
          id: `act-vm-blocked-${Date.now().toString(36)}`,
          action: anastazjaActive ? 'anastazja_os_connect' : 'linux_shadow_si_vm_connect',
          status: 'blocked',
          summary: reason,
        },
      ];
      working = recordSubagentExecution(working, {
        channel: options.channel,
        command,
        status: 'blocked',
        summary: reason,
        reply: reason,
        durationMs: Date.now() - startedAt,
        nowIso,
        appendMissionLogEntry: true,
      });
      options.onNetworkStateChange?.(working);
      return {
        ok: false,
        subagentId: working.subagent.subagentId,
        vesselName: working.subagent.vesselName,
        vmSubagentName: working.subagent.vmSubagentName ?? (anastazjaActive ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME),
        channel: options.channel,
        reply: reason,
        actions,
        state: working,
      };
    }

    // If explicitly connecting subagent Anastazja_Os while state hasn't yet switched to Anastazja_Os, migrate cleanly
    if (mentionsAnastazjaSubagent && isVmConnectIntent && !isAnastazjaOsState(working.vmOs)) {
      const migrated = decommissionMitekAndVmToAnastazjaOs(working, {
        nowIso,
        source: 'subagent',
        commandText: command,
      });
      working = syncSubagentState(migrated.state, nowIso);
    }

    const isAnastazja = isAnastazjaOsState(working.vmOs);
    const s = working.subagent;
    const b = working.bridge;
    const activeAgent = isAnastazja ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME;
    const projectLabel = options.projectSnapshot?.projectName || s.workspaceName || activeAgent;
    const projectHost =
      s.projectHost || s.hostEnvironment || options.projectSnapshot?.projectHost || (isAnastazja ? 'Binarna Hiperprzestrzeń' : 'Statek Mitek_1');
    const summary = !gate.allowed
      ? `Subagent ${activeAgent} działa lokalnie. Brak potwierdzenia połączenia. ${gate.reason ?? ''}`
      : isAnastazja
        ? isVmConnectIntent
          ? `Subagent Anastazja_Os (${s.subagentId}) jest PODŁĄCZONY do przetwarzania poleceń w projekcie „${projectLabel}” w AI Studio (host: ${projectHost}).`
          : `Subagent Anastazja_Os (${s.subagentId}) jest PODŁĄCZONY i aktywny w projekcie AI Studio „${projectLabel}” (host: ${projectHost}).`
        : isVmConnectIntent
          ? `Subagent maszyna wirtualna ${VM_SUBAGENT_NAME} ze statku ${s.vesselName} jest PODŁĄCZONY do przetwarzania poleceń w projekcie „${projectLabel}” (host: ${projectHost}).`
          : `Subagent VM ${VM_SUBAGENT_NAME} (${s.vesselName} / ${s.subagentId}) jest PODŁĄCZONY na hoście ${projectHost} (projekt: ${projectLabel}).`;

    const reply = isAnastazja
      ? [
          `**${summary}**`,
          `- Subagent AI Studio: \`${ANASTAZJA_SUBAGENT_NAME}\` (\`${s.subagentId}\`) · Host: **${projectHost}** · Stan pracy: \`${s.status}\` · Silnik: **A100**`,
          `- Punkty końcowe przetwarzania: \`POST /api/subagent/anastazja_os/execute\`, \`GET /api/subagent/anastazja_os/status\`, MCP \`${s.mcpServerName}\` (\`anastazja_os_execute\`, \`anastazja_os_status\`)`,
          `- Tryb autonomiczny: **${s.autonomousMode ? 'AKTYWNY' : 'WYŁĄCZONY'}** (\`${s.privilegeScope}\`) · Przetworzone polecenia: **${s.processedCommandsCount + 1}**`,
          `- Kanały sterowania: ${s.supportedChannels.map((c) => `\`${c}\``).join(', ')}`,
          ...(options.projectSnapshot
            ? [
                `- Projekt AI Studio: \`${options.projectSnapshot.projectName}\` · Skrypty: ${options.projectSnapshot.scripts.slice(0, 6).map((n) => `\`${n}\``).join(', ')}`,
              ]
            : []),
          `- Sieć: ${working.doubleVpn.vpnDisabled ? 'Tryb bezpośredni (VPN wyłączony · DIRECT OK)' : `Double VPN ${working.doubleVpn.tunnelActive ? '2/2 OK' : 'BLOK'}`}`,
        ].join('\n')
      : [
          `**${summary}**`,
          `- Maszyna wirtualna VM: \`${VM_SUBAGENT_NAME}\` · Host projektu: **${projectHost}** · Stan pracy: \`${s.status}\` · Silnik: **A100**`,
          `- Tryb autonomiczny: **${s.autonomousMode ? 'AKTYWNY' : 'WYŁĄCZONY'}** (\`${s.privilegeScope}\`) · Przetworzone polecenia: **${s.processedCommandsCount + 1}**`,
          `- Kanały sterowania: ${s.supportedChannels.map((c) => `\`${c}\``).join(', ')}`,
          ...(options.projectSnapshot
            ? [
                `- Projekt: \`${options.projectSnapshot.projectName}\` · Skrypty: ${options.projectSnapshot.scripts.slice(0, 6).map((n) => `\`${n}\``).join(', ')}`,
              ]
            : []),
          `- Mostek: **${b.sourceShipLabel} ⇄ ${b.targetShipLabel}** (\`${b.status}\`, ${b.powerPct}%, ${b.frequencyMhz} MHz, ${working.doubleVpn.vpnDisabled ? 'Tryb bez VPN DIRECT OK' : `Double VPN ${working.doubleVpn.tunnelActive ? '2/2 OK' : 'BLOK'}`})`,
        ].join('\n');

    const actions: BridgeActionRecord[] = [
      {
        id: `act-sub-${Date.now().toString(36)}`,
        action: isAnastazja
          ? isVmConnectIntent
            ? 'anastazja_os_connect'
            : 'anastazja_os_status'
          : isVmConnectIntent
            ? 'linux_shadow_si_vm_connect'
            : 'linux_shadow_si_vm_status',
        status: 'ok',
        summary,
      },
    ];

    working = recordSubagentExecution(working, {
      channel: options.channel,
      command,
      status: 'ok',
      summary,
      reply,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: true,
    });
    options.onNetworkStateChange?.(working);
    return {
      ok: true,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName: working.subagent.vmSubagentName ?? activeAgent,
      channel: options.channel,
      reply,
      actions,
      state: working,
    };
  }

  // Read-only AI Studio project file preview command (strictly confined)
  const filePreviewMatch = !isCompoundMission
    ? command.match(
        /^(?:poka[zż]|odczytaj|wy[sś]wietl|sprawd[zź]|podgl[aą]d|read|inspect)\s+(?:plik(?:u)?\s+)?(?:projektu\s+)?([a-z0-9_./-]+\.(?:ts|tsx|js|mjs|json|html|css))$/i,
      )
    : null;
  if (filePreviewMatch?.[1]) {
    const requestedPath = filePreviewMatch[1];
    const preview = readSafeProjectFilePreview(options.workspaceRoot ?? process.cwd(), requestedPath);
    const isAnastazja = isAnastazjaOsState(working.vmOs);
    const activeAgent = isAnastazja ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME;
    const summary = preview.ok
      ? `Subagent ${activeAgent} odczytał plik projektu AI Studio: ${preview.relativePath} (${preview.sizeBytes} B).`
      : preview.error;
    const reply = preview.ok
      ? [
          `**${summary}**${preview.truncated ? ' *(skrócono podgląd do 8 KB)*' : ''}`,
          '```',
          preview.content,
          '```',
        ].join('\n')
      : preview.error;
    const actions: BridgeActionRecord[] = [
      {
        id: `act-proj-file-${Date.now().toString(36)}`,
        action: isAnastazja ? 'anastazja_os_project_file_read' : 'linux_shadow_si_vm_project_file_read',
        status: preview.ok ? 'ok' : 'blocked',
        summary,
      },
    ];
    working = recordSubagentExecution(working, {
      channel: options.channel,
      command,
      status: preview.ok ? 'ok' : 'blocked',
      summary,
      reply,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: true,
    });
    options.onNetworkStateChange?.(working);
    return {
      ok: preview.ok,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName: working.subagent.vmSubagentName ?? activeAgent,
      channel: options.channel,
      reply,
      actions,
      state: working,
    };
  }

  // Read-only AI Studio project inspection command
  if (
    !isCompoundMission &&
    !isSolarDefenseCommand(command) &&
    (/(?:status|stan|struktur\w*|plik\w*|skrypt\w*|komponent\w*|modu[lł]\w*|audyt\w*|diagnostyk\w*|lista\s+plików|podsumowanie|pokaż|pokaz|sprawdź|sprawdz)\s+(?:tego\s+)?(?:projektu|repozytorium|ai\s*studio|workspace)/i.test(
      lower,
    ) ||
      /^(?:projekt|struktura\s+projektu|pliki\s+projektu|skrypty\s+projektu|komponenty\s+projektu)$/i.test(lower))
  ) {
    const isAnastazja = isAnastazjaOsState(working.vmOs);
    const report = formatAiStudioProjectReport(working, options.projectSnapshot);
    const actions: BridgeActionRecord[] = [
      {
        id: `act-proj-${Date.now().toString(36)}`,
        action: isAnastazja ? 'anastazja_os_project_inspect' : 'linux_shadow_si_vm_project_inspect',
        status: 'ok',
        summary: report.summary,
      },
    ];
    working = recordSubagentExecution(working, {
      channel: options.channel,
      command,
      status: 'ok',
      summary: report.summary,
      reply: report.reply,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: true,
    });
    options.onNetworkStateChange?.(working);
    return {
      ok: true,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName: working.subagent.vmSubagentName ?? (isAnastazja ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME),
      channel: options.channel,
      reply: report.reply,
      actions,
      state: working,
    };
  }

  // Deterministic single & compound OS, Solar, and security control commands
  const deterministic = executeDeterministicChatBridgeCommand(
    working,
    command,
    nowIso,
    options.projectSnapshot,
  );
  if (deterministic.matched) {
    working = syncSubagentState(deterministic.state, nowIso);
    const blocked = deterministic.actions.some((a) => a.status === 'blocked');
    const errored = deterministic.actions.some((a) => a.status === 'error');
    const execStatus: 'ok' | 'blocked' | 'error' = errored ? 'error' : blocked ? 'blocked' : 'ok';
    const summary = deterministic.actions[0]?.summary || deterministic.replyText;

    const clearedLog = deterministic.actions.some((a) => a.action === 'clear_mission_log');
    working = recordSubagentExecution(working, {
      channel: options.channel,
      command,
      status: execStatus,
      summary,
      reply: deterministic.replyText,
      durationMs: Date.now() - startedAt,
      nowIso,
      appendMissionLogEntry: !clearedLog && options.channel !== 'aistudio_chat',
    });
    options.onNetworkStateChange?.(working);

    return {
      ok: !errored && !blocked,
      subagentId: working.subagent.subagentId,
      vesselName: working.subagent.vesselName,
      vmSubagentName:
        working.subagent.vmSubagentName ??
        (isAnastazjaOsState(working.vmOs) ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME),
      channel: options.channel,
      reply: deterministic.replyText,
      actions: deterministic.actions,
      state: working,
    };
  }

  // Natural-language mission or conversation processed on unified A100 engine
  // without polluting interactive chatMessages history.
  const isAnastazja = isAnastazjaOsState(working.vmOs);
  const activeAgent = isAnastazja ? ANASTAZJA_SUBAGENT_NAME : VM_SUBAGENT_NAME;
  const apiKey = options.apiKey?.trim() || '';
  const canUseNeural =
    Boolean(apiKey) &&
    !working.localLockdown?.active &&
    (Boolean(working.doubleVpn?.tunnelActive) ||
      Boolean(working.doubleVpn?.vpnDisabled) ||
      working.doubleVpn?.enforceDoubleVpnOnly === false);

  let replyText = '';
  let actions: BridgeActionRecord[] = [];

  if (canUseNeural) {
    const neural = await generateA100NeuralMissionTurn(working, command, {
      apiKey,
      nowIso,
      channelLabel: `Subagent ${activeAgent} (${options.channel})`,
      projectSnapshot: options.projectSnapshot,
    });
    replyText = neuralReply(neural, 'linuxVm');
  } else {
    const turn = runA100ChannelTurn(working, command, 'linux_shadow_si_vm', nowIso, options.projectSnapshot);
    working = turn.state;
    replyText =
      turn.replies.map((r) => r.content).filter(Boolean).join('\n\n') ||
      `Subagent ${activeAgent} (A100) przetworzył polecenie.`;
    actions = turn.replies.flatMap((r) => r.actions ?? []);
  }

  const blocked = actions.some((a) => a.status === 'blocked');
  const summary =
    actions[0]?.summary ||
    replyText.split('\n')[0] ||
    `Przetworzono polecenie przez subagenta ${activeAgent}.`;
  const finalState = recordSubagentExecution(working, {
    channel: options.channel,
    command,
    status: blocked ? 'blocked' : 'ok',
    summary,
    reply: replyText,
    durationMs: Date.now() - startedAt,
    nowIso,
    appendMissionLogEntry: true,
  });
  options.onNetworkStateChange?.(finalState);
  return {
    ok: !blocked,
    subagentId: finalState.subagent.subagentId,
    vesselName: finalState.subagent.vesselName,
    vmSubagentName: finalState.subagent.vmSubagentName ?? activeAgent,
    channel: options.channel,
    reply: replyText,
    actions,
    state: finalState,
  };
}
