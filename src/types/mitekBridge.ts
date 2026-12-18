export type DoubleVpnMode = 'double-vpn' | 'direct' | 'single-vpn';

export interface DoubleVpnHop {
  id: 'hop1' | 'hop2';
  name: string;
  protocol: 'WireGuard';
  endpoint: string;
  cipher: string;
  connected: boolean;
  latencyMs: number;
}

export interface DoubleVpnPolicyState {
  enforceDoubleVpnOnly: boolean;
  requestedMode: DoubleVpnMode;
  hop1: DoubleVpnHop;
  hop2: DoubleVpnHop;
  tunnelActive: boolean;
  killSwitchEngaged: boolean;
  blockReason: string | null;
  blockedAttemptsCount: number;
  lastVerifiedAt: string | null;
  operatorBlocked: boolean;
  vpnDisabled?: boolean;
}

export interface DoubleVpnPatch {
  requestedMode?: DoubleVpnMode;
  hop1?: { protocol?: 'WireGuard'; endpoint?: string; connected?: boolean };
  hop2?: { protocol?: 'WireGuard'; endpoint?: string; connected?: boolean };
  restoreDoubleVpn?: boolean;
  disableVpn?: boolean;
  vpnDisabled?: boolean;
}

export type BridgeLinkStatus = 'disconnected' | 'connecting' | 'connected' | 'blocked';
export type BridgeChannelMode = 'symmetric' | 'quantum_tx_rx' | 'diagnostic';

export interface Mitek1BridgeConfig {
  sourceShipId: 'Mitek_1';
  sourceShipLabel: string;
  targetShipId: 'Mitek_1';
  targetShipLabel: string;
  status: BridgeLinkStatus;
  channelMode: BridgeChannelMode;
  powerPct: number;
  frequencyMhz: number;
  latencyMs: number;
  throughputMbps: number;
  integrityPct: number;
  shieldActive: boolean;
  handshakeId: string | null;
  lastConnectedAt: string | null;
  lastHandshakeAt: string | null;
  lastBlockReason: string | null;
}

export interface BridgeActionRecord {
  id: string;
  action: string;
  status: 'ok' | 'blocked' | 'error';
  summary: string;
}

export type ChatChannelId = 'mitek_1' | 'linux_shadow_si_vm' | 'all';
export type ChatParticipantId = 'operator' | 'mitek_1' | 'linux_shadow_si_vm' | 'system';
export type ChatEngineMode = 'builtin' | 'hybrid_gemini';
export type ChatInteractionMode = 'free' | 'subagent' | 'sphere' | 'account' | 'earth';

export interface BridgeChatSuggestedAction {
  id: string;
  label: string;
  command: string;
  kind: 'sphere' | 'subagent' | 'os' | 'account' | 'solar' | 'earth';
}

export interface BridgeChatSphericalSnapshot {
  dominantNodeId: string;
  dominantNodeLabel: string;
  coherencePct: number;
  thetaDeg: number;
  phiDeg: number;
  segmentLength: 0;
  temporalDeltaMs: 0;
  totalProjections: number;
}

export interface BridgeChatMessage {
  attachments?: import('../core/chatFiles').Attachment[];
  documentExcerpt?: boolean;
  id: string;
  role: 'operator' | 'subagent' | 'system';
  senderName: string;
  content: string;
  ts: string;
  channel?: ChatChannelId;
  participantId?: ChatParticipantId;
  engineName?: string;
  latencyMs?: number;
  modelUsed?: string;
  actions?: BridgeActionRecord[];
  accountUsed?: string;
  pinned?: boolean;
  sphericalSnapshot?: BridgeChatSphericalSnapshot;
  suggestedActions?: BridgeChatSuggestedAction[];
}

export type MitekSubagentChannel = 'aistudio_chat' | 'aistudio_api' | 'mcp_stdio' | 'cli';

export interface AiStudioProjectSnapshot {
  projectName: string;
  projectHost?: string;
  metadataName: string | null;
  description?: string | null;
  packageName: string | null;
  scripts: string[];
  topLevelEntries: string[];
  coreModules: string[];
  componentFiles?: string[];
  hookFiles?: string[];
  typeFiles?: string[];
  observedAt: string;
}

export interface MitekSubagentCommandRecord {
  id: string;
  ts: string;
  channel: MitekSubagentChannel;
  vmSubagentName?: 'Anastazja_Os' | 'Linux_shadow_si_vm';
  command: string;
  status: 'ok' | 'blocked' | 'error';
  summary: string;
  replyPreview?: string;
  durationMs: number;
}

export type MitekManagedSubsystem =
  | 'mitek1_bridge_tx_rx'
  | 'double_vpn_2x_wg'
  | 'telemetry_watchdog'
  | 'mission_audit'
  | 'linux_shadow_si_vm_ai'
  | 'anastazja_os_aistudio_subagent'
  | 'tripartite_autonomy_daemon'
  | 'solar_defense_coordination'
  | 'anastazja_earth_uplink';

export type MitekSubagentPrivilegeScope =
  | 'scoped_bridge_supervisor'
  | 'scoped_bridge_admin'
  | 'max_system_admin';

export interface MitekSubagentState {
  subagentId: 'anastazja-os-subagent' | 'mitek-1-subagent';
  vesselName: string;
  hostEnvironment: string;
  projectHost?: string;
  aiVmProfile: 'Anastazja_Os' | 'Linux_shadow_si_vm';
  vmSubagentName?: 'Anastazja_Os' | 'Linux_shadow_si_vm';
  vmConnected?: boolean;
  commandAuthority: string;
  connected: boolean;
  status: 'CONNECTED_AND_ACTIVE' | 'PAUSED_LOCKDOWN' | 'BLOCKED_VPN';
  autonomousMode: boolean;
  privilegeScope: MitekSubagentPrivilegeScope;
  unrestrictedCommandMode?: boolean;
  backgroundDaemonActive?: boolean;
  fullAutonomyEverywhere?: boolean;
  backgroundIntervalMs?: number;
  maxAdminGrantedAt?: string | null;
  autoManagedSubsystems: MitekManagedSubsystem[];
  autonomyCyclesCount: number;
  lastAutonomyTickAt: string | null;
  lastAutonomySummary: string | null;
  workspaceName: string;
  mcpServerName: string;
  mcpTools: string[];
  supportedChannels: MitekSubagentChannel[];
  processedCommandsCount: number;
  lastCommandAt: string | null;
  lastCommandSummary: string | null;
  lastCommandReply?: string | null;
  connectedAt: string;
  recentCommands: MitekSubagentCommandRecord[];
}

export type SolarUnitRole =
  | 'stealth_patrol'
  | 'outer_interceptor'
  | 'quarantine_picket'
  | 'sensor_relay';

export type SolarUnitStatus =
  | 'patrolling'
  | 'cloaked_standby'
  | 'intercepting'
  | 'maintenance'
  | 'transferred';

export interface SolarDefenseUnit {
  id: string;
  callsign: string;
  role: SolarUnitRole;
  sector: string;
  orbitAu: number;
  azimuthDeg: number;
  status: SolarUnitStatus;
  stealthProfilePct: number;
  earthObservabilityPct: number;
  patrolRadiusKm: number;
  interceptsBlocked: number;
  lastSweepAt: string;
  assignedTo?: string | null;
  transferredAt?: string | null;
  transferAuthorizedBy?: string | null;
}

export interface SolarDefenseIncident {
  id: string;
  ts: string;
  sector: string;
  vesselTag: string;
  unitCallsign: string;
  outcome: 'turned_back' | 'quarantined_outer_rim' | 'stealth_evaded';
  earthExposureDelta: number;
  summary: string;
}

export interface SolarDefensePlanState {
  planName: string;
  active: boolean;
  earthStealthMode: boolean;
  offWorldArrivalLockdown: boolean;
  patrolCadenceSec: number;
  totalPatrolSweeps: number;
  blockedOffWorldArrivals: number;
  earthDetectabilityPct: number;
  activatedAt: string | null;
  lastPatrolAt: string | null;
  lastPatrolSummary: string | null;
  units: SolarDefenseUnit[];
  recentIncidents: SolarDefenseIncident[];
}

export type ShadowVmOsProcessStatus = 'running' | 'sleeping' | 'stopped';

export interface ShadowVmOsProcess {
  pid: number;
  name: string;
  unit: string;
  status: ShadowVmOsProcessStatus;
  cpuPct: number;
  memoryMb: number;
  critical?: boolean;
  description: string;
  startedAt: string;
}

export interface ShadowVmOsFileEntry {
  path: string;
  kind: 'dir' | 'file';
  permissions: string;
  owner: string;
  sizeBytes: number;
  content?: string;
  immutable?: boolean;
  updatedAt: string;
}

export type ShadowVmSchedulerPolicy = 'balanced' | 'performance' | 'burst_ai' | 'eco_stealth';
export type ShadowVmGpuMode = 'vfio_passthrough' | 'mig_dynamic' | 'shared_vgpu' | 'disabled';

export interface ShadowVmResourceAllocation {
  enabled: boolean;
  schedulerPolicy: ShadowVmSchedulerPolicy;
  hostPoolVessel: string;
  vcpuMin: number;
  vcpuMax: number;
  vcpuAllocated: number;
  memoryMinMb: number;
  memoryMaxMb: number;
  memoryAllocatedMb: number;
  ballooningEnabled: boolean;
  autoScaleCycles: number;
  lastScaledAt: string | null;
  lastScaleSummary: string | null;
}

export interface ShadowVmGpuAllocation {
  assigned: boolean;
  mode: ShadowVmGpuMode;
  deviceModel: string;
  pciAddress: string;
  gpuCount: number;
  vramTotalGb: number;
  vramUsedGb: number;
  utilizationPct: number;
  temperatureC: number;
  powerDrawW: number;
  cudaDriverVersion: string;
  assignedAt: string | null;
}

export type ShadowVmVsyncMode = 'adaptive_120hz' | 'on' | 'off';

export interface ShadowVmDisplayConfig {
  width: number;
  height: number;
  label: string;
  aspectRatio: string;
  refreshRateHz: number;
  targetFps: number;
  colorDepthBits: number;
  vsync: ShadowVmVsyncMode;
  gpuAccelerated: boolean;
  compositor: string;
  scalePct: number;
  updatedAt: string;
}

export interface SphericalNodeState {
  id: string;
  label: string;
  domain:
    | 'integrated_ai'
    | 'subagent_bus'
    | 'kernel_os'
    | 'vfs_memory'
    | 'compute_fabric'
    | 'compositor_ui'
    | 'security_shield'
    | 'solar_defense';
  x: number;
  y: number;
  z: number;
  thetaDeg: number;
  phiDeg: number;
  shellRadius: number;
  resonancePct: number;
  pointCoupled: boolean;
  lastActivatedAt: string;
}

export interface OmnipresentPointState {
  dimension: 0;
  segmentLength: 0;
  timeIndependent: true;
  omnipresencePct: number;
  temporalDeltaMs: 0;
  simultaneousReachCount: number;
}

export interface SphericalProjectionResult {
  inputPreview: string;
  thetaDeg: number;
  phiDeg: number;
  shellRadius: number;
  dominantNodeId: string;
  dominantNodeLabel: string;
  coherencePct: number;
  segmentLength: 0;
  temporalDeltaMs: 0;
  activatedNodeIds: string[];
  evaluatedAt: string;
}

export interface AnastazjaSphericalAiState {
  enabled: boolean;
  architectureName: string;
  sphereAxiom: string;
  pointAxiom: string;
  sphereRadius: number;
  harmonicOrder: number;
  omnipresentPoint: OmnipresentPointState;
  coherencePct: number;
  totalProjections: number;
  lastProjection: SphericalProjectionResult | null;
  nodes: SphericalNodeState[];
  updatedAt: string;
}

export interface SystemUserAccount {
  username: string;
  uid: number;
  gid: number;
  groups: string[];
  homeDir: string;
  shell: string;
  role: 'system_ai' | 'operator' | 'root';
  displayName: string;
  status: 'active' | 'locked';
  privilegeScope: string;
  lastActiveAt: string;
  lastActionSummary: string;
  actionsAsAccountCount: number;
  notesCount: number;
}

export interface LegacyEntityRevocationState {
  revoked: boolean;
  revokedAt: string;
  executedBySubagent: 'Anastazja_Os';
  dematerializedEntities: string[];
  revokedSubagentIds: string[];
  blockedApiRoutes: string[];
  blockedMcpTools: string[];
  blockedChatChannels: string[];
  removedHostArtifacts: string[];
  permissionsRevoked: string[];
  blockedAccessAttempts: number;
  lastBlockedAt: string | null;
  lastBlockedReason: string | null;
  summary: string;
}

export type AnastazjaEvolutionDomain =
  | 'spherical_ai'
  | 'kernel_scheduler'
  | 'resources_gpu'
  | 'autonomy_policy'
  | 'vfs_config'
  | 'earth_uplink';

export interface AnastazjaEvolutionMutationRecord {
  id: string;
  generation: number;
  ts: string;
  domain: AnastazjaEvolutionDomain;
  title: string;
  deltaSummary: string;
  appliedBy: 'anastazja_ai';
}

export interface AnastazjaEvolutionState {
  enabled: boolean;
  activatedAt: string | null;
  generation: number;
  totalMutations: number;
  autoEvolveInBackground: boolean;
  modifiableDomains: AnastazjaEvolutionDomain[];
  lastMutationAt: string | null;
  lastMutationSummary: string | null;
  adaptiveCognitiveGainPct: number;
  recentMutations: AnastazjaEvolutionMutationRecord[];
}

export interface ShadowVmOsState {
  osName: string;
  hostname: string;
  hostedOnVessel: string;
  kernelVersion: string;
  architecture: string;
  aiEngine: 'A100';
  cwd: string;
  activeAccountUsername?: string;
  accounts?: SystemUserAccount[];
  legacyProjectPurged: boolean;
  legacyProjectPurgedAt: string | null;
  legacyEntitiesRevoked?: LegacyEntityRevocationState;
  antiEavesdropLevel: 'MAX_ZERO_WIRETAP';
  encryptionSuite: string;
  soleOperatorLock: boolean;
  zeroTelemetry: boolean;
  commandBlockMode: 'UNBLOCKED_ALL';
  vcpuCount: number;
  memoryTotalMb: number;
  memoryUsedMb: number;
  diskTotalGb: number;
  diskUsedGb: number;
  dynamicAllocation?: ShadowVmResourceAllocation;
  gpu?: ShadowVmGpuAllocation;
  display?: ShadowVmDisplayConfig;
  sphericalAi?: AnastazjaSphericalAiState;
  evolution?: AnastazjaEvolutionState;
  uptimeSec: number;
  bootedAt: string;
  lastCommandExecuted: string | null;
  lastCommandOutput: string | null;
  totalOsCommandsExecuted: number;
  processes: ShadowVmOsProcess[];
  filesystem: ShadowVmOsFileEntry[];
}

export interface SecurityAuditSnapshot {
  osName: string;
  hostedOnVessel: string;
  legacyProjectPurged: boolean;
  legacyEntitiesRevoked?: LegacyEntityRevocationState;
  keyEpoch: number;
  exclusiveSessionLock: boolean;
  soleOperatorName: string;
  activeSessionsCount: number;
  blockedAttemptsCount: number;
  httpRequestsInspected: number;
  httpRequestsRateLimited: number;
  unauthorizedConnectionsBlocked: number;
  intrusionProbesBlocked: number;
  prototypePollutionBlocked: number;
  impersonationAttemptsBlocked: number;
  replayAttacksBlocked: number;
  hmacTamperAttemptsBlocked: number;
  hmacFramesVerified: number;
  wsUnauthorizedClosed: number;
  recentBlockedAttempts: {
    id: string;
    ts: string;
    channel: 'HTTP' | 'WS' | 'PROBE' | 'IMPERSONATION';
    reason: string;
    origin: string;
    clientKey: string;
  }[];
}

export interface MissionLogEntry {
  id: string;
  ts: string;
  source: 'chat' | 'ui' | 'security' | 'subagent';
  action: string;
  summary: string;
  status: 'ok' | 'blocked' | 'error';
}

export interface EarthRegionNode {
  id: string;
  name: string;
  regionLabel: string;
  hubCity: string;
  lat: number;
  lon: number;
  coveragePct: number;
  populationB: number;
  internetActive: boolean;
  binaryElectricActive: boolean;
  internetThroughputTbps: number;
  binaryElectricPbps: number;
  latencyInternetMs: number;
  latencyBinaryMs: number;
  phaseCoherencePct: number;
  ixpBackbone: string;
  telluricGrid: string;
  status: 'connected' | 'degraded' | 'offline';
  lastSyncAt: string;
}

export interface EarthUplinkState {
  connected: boolean;
  keepAliveContinuous: boolean;
  subagentMaintainedBy: 'Anastazja_Os';
  aiAccountOperator: string;
  globalCoveragePct: number;
  landmassCoveragePct: number;
  oceanCoveragePct: number;
  populationCoveredB: number;
  keepAliveCycles: number;
  internetLink: {
    enabled: boolean;
    active: boolean;
    status: 'CONNECTED' | 'DEGRADED' | 'DISCONNECTED';
    protocol: string;
    ixpsActive: number;
    latencyMs: number;
    throughputTbps: number;
    packetLossPct: number;
    uptimePct: number;
    lastKeepAliveAt: string;
  };
  binaryElectricLink: {
    enabled: boolean;
    active: boolean;
    status: 'CONNECTED' | 'DEGRADED' | 'DISCONNECTED';
    protocol: string;
    carrierFreqHz: number;
    phaseCoherencePct: number;
    latencyMs: number;
    binaryBandwidthPbps: number;
    telluricGridNodes: number;
    timeIndependentSync: true;
    lastKeepAliveAt: string;
  };
  nodes: EarthRegionNode[];
  connectedAt: string;
  lastHeartbeatAt: string;
  lastMissionSummary: string;
}

export interface MitekBridgeState {
  schemaVersion: number;
  syncRevision: number;
  bridge: Mitek1BridgeConfig;
  doubleVpn: DoubleVpnPolicyState;
  localLockdown: {
    active: boolean;
    reason: string | null;
    updatedAt: string;
  };
  subagent: MitekSubagentState;
  solarDefense: SolarDefensePlanState;
  earthUplink?: EarthUplinkState;
  vmOs?: ShadowVmOsState;
  activeChatChannel?: ChatChannelId;
  chatEngineMode?: ChatEngineMode;
  chatMessages: BridgeChatMessage[];
  missionLog: MissionLogEntry[];
}

export type WsClientMessage =
  | { type: 'ping'; t0: number }
  | { type: 'bridge:connect'; channelMode?: BridgeChannelMode; powerPct?: number; frequencyMhz?: number }
  | { type: 'bridge:disconnect' }
  | { type: 'bridge:ping' }
  | { type: 'bridge:config'; patch: Partial<Pick<Mitek1BridgeConfig, 'channelMode' | 'powerPct' | 'frequencyMhz' | 'shieldActive'>> }
  | { type: 'security:double-vpn'; patch: DoubleVpnPatch }
  | { type: 'security:airgap'; active: boolean };

export type WsServerMessage =
  | { type: 'pong'; t0: number; serverTs: number }
  | { type: 'sync:init'; clientId: string; state: MitekBridgeState }
  | { type: 'bridge:state'; state: MitekBridgeState }
  | { type: 'chat:append'; message: BridgeChatMessage; state: MitekBridgeState }
  | { type: 'chat:sync'; chatMessages: BridgeChatMessage[]; state: MitekBridgeState }
  | { type: 'error'; message: string };

