import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Activity,
  Bot,
  Cpu,
  Dna,
  FolderOpen,
  FolderPlus,
  Gauge,
  HardDrive,
  KeyRound,
  Monitor,
  Orbit,
  Play,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  AiStudioProjectSnapshot,
  MitekSubagentState,
  SecurityAuditSnapshot,
  ShadowVmGpuMode,
  ShadowVmOsFileEntry,
  ShadowVmOsState,
  ShadowVmSchedulerPolicy,
  ShadowVmVsyncMode,
} from '../types/mitekBridge';
import {
  createDefaultDisplayConfig,
  createDefaultDynamicAllocation,
  createDefaultGpuAllocation,
  normalizeEvolutionState,
} from '../core/mitekShadowOsEngine';
import { sanitizeMarkdownUrl } from '../core/safeMarkdownUrl';
import { AnastazjaSphereCard } from './AnastazjaSphereCard';
import { DisplayCompositorCard } from './DisplayCompositorCard';

type OsSectionTab = 'sphere' | 'resources' | 'terminal' | 'processes' | 'vfs' | 'security';

interface AnastazjaOsPanelProps {
  vmOs: ShadowVmOsState;
  subagent: MitekSubagentState;
  projectSnapshot: AiStudioProjectSnapshot | null;
  doubleVpnActive: boolean;
  vpnDisabled?: boolean;
  airGapActive: boolean;
  securityAudit: SecurityAuditSnapshot | null;
  lastOsOutput: string | null;
  busyAction: string | null;
  onRunOsCommand: (command: string) => Promise<boolean>;
  onConnectSubagent: () => Promise<boolean>;
  onExecuteSubagent: (command: string) => Promise<boolean>;
  onToggleAutonomy: (enabled: boolean) => Promise<boolean>;
  onRunAutonomyCycle: () => Promise<boolean>;
  onEvolutionAction: (action: 'enable' | 'disable' | 'cycle') => Promise<boolean>;
  onProjectInSphere: (input: string) => Promise<boolean>;
  onManageProcess: (identifier: string, operation: 'start' | 'stop' | 'restart' | 'spawn') => Promise<boolean>;
  onMutateVfs: (action: 'mkdir' | 'write' | 'delete', targetPath: string, content?: string) => Promise<boolean>;
  onRotateKeys: () => Promise<boolean>;
  onPurgeLegacyProject: () => Promise<boolean>;
  onRefreshAudit: () => Promise<void>;
  onConfigureResources: (patch: {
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
  }) => Promise<boolean>;
  onRebalanceResources: () => Promise<boolean>;
  onConfigureDisplay: (patch: {
    width?: number;
    height?: number;
    refreshRateHz?: number;
    targetFps?: number;
    vsync?: ShadowVmVsyncMode;
    gpuAccelerated?: boolean;
    scalePct?: number;
  }) => Promise<boolean>;
}

const OS_SHELL_PRESETS = [
  'Status sfery i punktu 0D',
  'xrandr',
  'nvidia-smi',
  'uname -a',
  'ps',
  'ls /',
  'cat /etc/anastazja/spherical-ai.conf',
  'cat /etc/anastazja/evolution.conf',
  'cat /etc/anastazja/kernel.conf',
  'cat /etc/anastazja/autonomy.conf',
  'cat /etc/anastazja/revoked-access.conf',
  'cat /etc/anastazja/system.conf',
  'Przeskaluj zasoby',
  'free -h',
  'Pełny raport systemu',
];

const SUBAGENT_PRESETS = [
  'Status subagenta Anastazja_Os',
  'Wykonaj cykl ewolucji Anastazja_Os',
  'Wdróż nowe jądro HyperKernel 7.0',
  'Włącz pełną autonomię wszędzie dla Anastazja_Os',
  'Struktura projektu AI Studio',
  'Odczytaj metadata.json',
  'Status sfery i punktu 0D',
  'Pełny raport systemu',
];

const SCHEDULER_POLICY_LABELS: Record<ShadowVmSchedulerPolicy, string> = {
  burst_ai: 'Burst SI Sferycznej A100 (dynamiczny priorytet)',
  performance: 'Wysoka wydajność (szybkie skalowanie)',
  balanced: 'Zrównoważony (adaptacyjny)',
  eco_stealth: 'Cichy Stealth (minimalna sygnatura)',
};

const GPU_MODE_LABELS: Record<Exclude<ShadowVmGpuMode, 'disabled'>, string> = {
  vfio_passthrough: 'VFIO Direct Passthrough (pełny dostęp PCIe)',
  mig_dynamic: 'Dynamic MIG (partycjonowanie A100)',
  shared_vgpu: 'Shared vGPU (współdzielona pula Binarnej Hiperprzestrzeni)',
};

export const AnastazjaOsPanel: React.FC<AnastazjaOsPanelProps> = ({
  vmOs,
  subagent,
  projectSnapshot,
  doubleVpnActive,
  vpnDisabled = false,
  airGapActive,
  securityAudit,
  lastOsOutput,
  busyAction,
  onRunOsCommand,
  onConnectSubagent,
  onExecuteSubagent,
  onToggleAutonomy,
  onRunAutonomyCycle,
  onEvolutionAction,
  onProjectInSphere,
  onManageProcess,
  onMutateVfs,
  onRotateKeys,
  onPurgeLegacyProject,
  onRefreshAudit,
  onConfigureResources,
  onRebalanceResources,
  onConfigureDisplay,
}) => {
  const [section, setSection] = useState<OsSectionTab>('sphere');
  const [shellInput, setShellInput] = useState('');
  const [subagentInput, setSubagentInput] = useState('');
  const [newProcessName, setNewProcessName] = useState('');
  const [selectedFilePath, setSelectedFilePath] = useState<string>('/etc/anastazja/spherical-ai.conf');
  const [newFilePath, setNewFilePath] = useState('/home/mateusz/notatka.txt');
  const [newFileContent, setNewFileContent] = useState('');
  const [vfsActionType, setVfsActionType] = useState<'write' | 'mkdir'>('write');

  const activeProcessCount = useMemo(
    () => vmOs.processes.filter((p) => p.status === 'running').length,
    [vmOs.processes],
  );

  const selectedEntry: ShadowVmOsFileEntry | undefined = useMemo(
    () =>
      vmOs.filesystem.find((f) => f.path === selectedFilePath) ??
      vmOs.filesystem.find((f) => f.path === '/etc/anastazja/system.conf') ??
      vmOs.filesystem.find((f) => f.kind === 'file'),
    [vmOs.filesystem, selectedFilePath],
  );

  const blockedTotal =
    (securityAudit?.unauthorizedConnectionsBlocked ?? 0) +
    (securityAudit?.impersonationAttemptsBlocked ?? 0) +
    (securityAudit?.intrusionProbesBlocked ?? 0) +
    (securityAudit?.prototypePollutionBlocked ?? 0);

  const hostVesselLabel =
    vmOs.hostedOnVessel && !/mitek_1/i.test(vmOs.hostedOnVessel)
      ? vmOs.hostedOnVessel
      : 'Binarna Hiperprzestrzeń';

  const displayedOutput =
    lastOsOutput ??
    vmOs.lastCommandOutput ??
    `System **Anastazja_Os** (Zintegrowana SI · Sfera S² + Punkt 0D) działa w enklawie **${hostVesselLabel}** (CWD: \`${vmOs.cwd}\`). Subagent **Anastazja_Os** jest podłączony do przetwarzania poleceń w AI Studio.`;

  const dynamicAlloc = useMemo(
    () => vmOs.dynamicAllocation ?? createDefaultDynamicAllocation(),
    [vmOs.dynamicAllocation],
  );
  const gpuAlloc = useMemo(
    () => vmOs.gpu ?? createDefaultGpuAllocation(),
    [vmOs.gpu],
  );
  const displayConfig = useMemo(
    () => vmOs.display ?? createDefaultDisplayConfig(),
    [vmOs.display],
  );

  const vcpuBarPct = Math.min(100, Math.round((dynamicAlloc.vcpuAllocated / Math.max(1, dynamicAlloc.vcpuMax)) * 100));
  const ramBarPct = Math.min(100, Math.round((dynamicAlloc.memoryAllocatedMb / Math.max(1, dynamicAlloc.memoryMaxMb)) * 100));
  const vramBarPct = gpuAlloc.vramTotalGb > 0 ? Math.min(100, Math.round((gpuAlloc.vramUsedGb / gpuAlloc.vramTotalGb) * 100)) : 0;
  const coherencePct = vmOs.sphericalAi?.coherencePct ?? 99.4;

  return (
    <div className="space-y-3">
      {/* Top 4 Anastazja_Os KPI Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>System ze zintegrowaną SI</span>
            <Orbit className="h-3.5 w-3.5 text-violet-400" />
          </div>
          <div className="mt-1 font-display text-sm font-semibold text-slate-100 sm:text-base">
            Anastazja_Os
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-violet-300 tabular-nums">
            Sfera S² ({coherencePct.toFixed(1)}%) · Punkt 0D · {hostVesselLabel}
          </div>
          <div className="mt-0.5 truncate font-mono text-[10.5px] text-emerald-300 tabular-nums">
            Jądro: {vmOs.kernelVersion.split(' ')[0]}
          </div>
        </div>

        <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Zasoby dynamiczne i GPU</span>
            <HardDrive className="h-3.5 w-3.5 text-violet-400" />
          </div>
          <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums sm:text-base">
            {dynamicAlloc.vcpuAllocated}/{dynamicAlloc.vcpuMax} vCPU · {(dynamicAlloc.memoryAllocatedMb / 1024).toFixed(0)}/{(dynamicAlloc.memoryMaxMb / 1024).toFixed(0)} GiB
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-emerald-300 tabular-nums">
            {gpuAlloc.assigned
              ? `GPU: ${gpuAlloc.gpuCount}× A100 (${gpuAlloc.vramTotalGb} GiB) · ${dynamicAlloc.enabled ? 'Auto ON' : 'Stałe'}`
              : `GPU: OFF · ${dynamicAlloc.enabled ? 'Auto-skalowanie ON' : 'Stałe'}`}
          </div>
        </div>

        <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Subagent AI Studio</span>
            <Bot className="h-3.5 w-3.5 text-violet-400" />
          </div>
          <div
            className={`mt-1 font-mono text-sm font-semibold sm:text-base ${
              subagent.status === 'CONNECTED_AND_ACTIVE'
                ? 'text-emerald-400'
                : subagent.status === 'PAUSED_LOCKDOWN'
                  ? 'text-red-400'
                  : 'text-amber-300'
            }`}
          >
            {subagent.status === 'CONNECTED_AND_ACTIVE'
              ? 'PODŁĄCZONY'
              : subagent.status === 'PAUSED_LOCKDOWN'
                ? 'WSTRZYMANY (AIR-GAP)'
                : 'WYMAGA POŁĄCZENIA'}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
            ID: {subagent.subagentId} · Polecenia: {subagent.processedCommandsCount} · Autonomia:{' '}
            {subagent.fullAutonomyEverywhere ? 'PEŁNA (TŁO 30s)' : subagent.autonomousMode ? 'ON' : 'OFF'}
          </div>
          {subagent.privilegeScope === 'max_system_admin' && (
            <div className="mt-0.5 font-mono text-[10.5px] text-emerald-300 tabular-nums">
              MAX ADMIN · {subagent.unrestrictedCommandMode ? 'UNBLOCKED_ALL (bez blokad)' : 'ODBLOKOWANY'}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Grafika i ekran OS</span>
            <Monitor className="h-3.5 w-3.5 text-violet-400" />
          </div>
          <div className="mt-1 font-mono text-sm font-semibold text-violet-300 tabular-nums sm:text-base">
            {displayConfig.width}×{displayConfig.height} · {displayConfig.refreshRateHz} Hz
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-emerald-300 tabular-nums">
            {displayConfig.label} · {displayConfig.targetFps} FPS · Epoka #{securityAudit?.keyEpoch ?? 1}
          </div>
        </div>
      </div>

      {/* Anastazja_Os Workspace Module Switcher */}
      <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4">
        <div
          role="tablist"
          aria-label="Moduły systemu Anastazja_Os"
          className="flex flex-wrap items-center gap-1.5 border-b border-violet-900/40 pb-3"
        >
          {[
            { id: 'sphere' as const, label: 'Sfera SI i Subagent', icon: Orbit },
            { id: 'resources' as const, label: 'Zasoby, GPU i Ekran', icon: Gauge },
            { id: 'terminal' as const, label: 'Powłoka OS', icon: Terminal },
            { id: 'processes' as const, label: `Procesy (${activeProcessCount}/${vmOs.processes.length})`, icon: Activity },
            { id: 'vfs' as const, label: `Pliki (${vmOs.filesystem.length})`, icon: FolderOpen },
            { id: 'security' as const, label: 'Antypodsłuch 1:1', icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setSection(tab.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-violet-500/80 bg-[#17112a] text-violet-200'
                    : 'border-violet-900/45 bg-[#0a0715] text-slate-400 hover:border-violet-700/70 hover:text-violet-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Section 0: Integrated Spherical + 0D Point AI & Connected AI Studio Subagent */}
        {section === 'sphere' && (
          <div className="mt-3 space-y-3">
            <AnastazjaSphereCard
              sphericalAi={vmOs.sphericalAi}
              busyAction={busyAction}
              onProjectInSphere={onProjectInSphere}
            />

            {/* Subagent Anastazja_Os · AI Studio Command Processor */}
            <div className="rounded-lg border border-violet-900/45 bg-[#0a0715] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-900/35 pb-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Cpu className="h-4 w-4 text-violet-400" />
                    <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-100 sm:text-sm">
                      Subagent SI Anastazja_Os · Przetwarzanie poleceń w AI Studio
                    </h3>
                    <span
                      className={`font-mono text-[10.5px] font-semibold uppercase ${
                        subagent.status === 'CONNECTED_AND_ACTIVE'
                          ? 'text-emerald-400'
                          : subagent.status === 'PAUSED_LOCKDOWN'
                            ? 'text-red-400'
                            : 'text-amber-300'
                      }`}
                    >
                      · {subagent.status === 'CONNECTED_AND_ACTIVE' ? 'AKTYWNY' : subagent.status}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                    API: <span className="text-violet-300">/api/subagent/anastazja_os/execute</span> · MCP:{' '}
                    <span className="text-violet-300">{subagent.mcpServerName}</span> · Uprawnienia:{' '}
                    <span className={subagent.privilegeScope === 'max_system_admin' ? 'text-emerald-300 font-semibold' : 'text-slate-300'}>
                      {subagent.privilegeScope === 'max_system_admin' ? 'max_system_admin (MAX)' : subagent.privilegeScope}
                    </span>
                    {subagent.unrestrictedCommandMode && (
                      <>
                        {' '}· Polecenia: <span className="text-emerald-300">UNBLOCKED_ALL</span>
                      </>
                    )}
                    {subagent.fullAutonomyEverywhere && (
                      <>
                        {' '}· Tryb: <span className="text-violet-300">Pełna autonomia wszędzie (tło co 30 s)</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(busyAction) || airGapActive}
                    onClick={() => {
                      void onConnectSubagent();
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50 ${
                      subagent.status === 'CONNECTED_AND_ACTIVE'
                        ? 'border-emerald-600/70 bg-emerald-950/35 text-emerald-300 hover:bg-emerald-900/45'
                        : 'border-violet-500 bg-violet-600 text-white hover:bg-violet-500'
                    }`}
                  >
                    <PlugZap className="h-3.5 w-3.5" />
                    <span>
                      {subagent.status === 'CONNECTED_AND_ACTIVE'
                        ? 'Synchronizuj Anastazja_Os'
                        : 'Podłącz Anastazja_Os'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      void onToggleAutonomy(!subagent.autonomousMode);
                    }}
                    className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-50 ${
                      subagent.autonomousMode
                        ? 'border-emerald-600/70 bg-emerald-950/35 text-emerald-300 hover:bg-emerald-900/40'
                        : 'border-violet-700/70 bg-violet-950/45 text-violet-200 hover:bg-violet-900/45'
                    }`}
                  >
                    {subagent.autonomousMode ? 'Autonomia: AKTYWNA' : 'Włącz autonomię'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      void onRunAutonomyCycle();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-violet-800/60 bg-[#100b1d] px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:border-violet-500 whitespace-nowrap disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Cykl nadzoru</span>
                  </button>
                </div>
              </div>

              {projectSnapshot && (
                <div className="grid grid-cols-1 gap-2 rounded-md border border-violet-900/40 bg-[#07050f] p-2.5 font-mono text-[11px] sm:grid-cols-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Projekt AI Studio</div>
                    <div className="mt-0.5 truncate text-violet-200">
                      {projectSnapshot.metadataName ?? projectSnapshot.projectName}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Moduły i komponenty</div>
                    <div className="mt-0.5 text-slate-300 tabular-nums">
                      Rdzeń: {projectSnapshot.coreModules.length} · UI: {projectSnapshot.componentFiles?.length ?? 0} · Hooki:{' '}
                      {projectSnapshot.hookFiles?.length ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Skrypty projektu</div>
                    <div className="mt-0.5 truncate text-emerald-300">
                      {projectSnapshot.scripts.slice(0, 6).join(', ') || 'brak'}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {SUBAGENT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      void onExecuteSubagent(preset);
                    }}
                    className="cursor-pointer rounded border border-violet-900/45 bg-[#100b1d] px-2.5 py-1 text-[11px] text-slate-300 hover:border-violet-500/70 hover:text-violet-200 whitespace-nowrap disabled:opacity-50"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <form
                className="flex items-center gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cmd = subagentInput.trim();
                  if (!cmd || busyAction) return;
                  const ok = await onExecuteSubagent(cmd);
                  if (ok) setSubagentInput('');
                }}
              >
                <label htmlFor="anastazja-subagent-cmd" className="sr-only">
                  Polecenie dla subagenta Anastazja_Os w AI Studio
                </label>
                <input
                  id="anastazja-subagent-cmd"
                  type="text"
                  value={subagentInput}
                  onChange={(e) => setSubagentInput(e.target.value)}
                  placeholder="Wyślij polecenie do subagenta Anastazja_Os (np. Struktura projektu AI Studio, Odczytaj package.json)…"
                  className="min-w-0 flex-1 rounded-md border border-violet-900/60 bg-[#07050f] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={Boolean(busyAction) || !subagentInput.trim()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Wykonaj</span>
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400 tabular-nums">
                <span>
                  Przetworzone polecenia: <strong className="text-violet-200">{subagent.processedCommandsCount}</strong> · Cykle autonomii:{' '}
                  <strong className="text-violet-200">{subagent.autonomyCyclesCount}</strong>
                </span>
                {(subagent.lastCommandSummary ?? subagent.lastAutonomySummary) && (
                  <span className="truncate text-violet-300">
                    {subagent.lastCommandSummary ?? subagent.lastAutonomySummary}
                  </span>
                )}
              </div>

              {lastOsOutput && (
                <div className="max-h-52 overflow-y-auto rounded border border-violet-900/40 bg-[#07050f] p-2.5 text-xs text-slate-200 [&_code]:font-mono [&_code]:text-violet-300 [&_pre]:overflow-x-auto [&_pre]:rounded [&_pre]:border [&_pre]:border-violet-900/40 [&_pre]:bg-[#100b1d] [&_pre]:p-2 [&_pre]:font-mono [&_strong]:text-slate-100 [&_ul]:list-disc [&_ul]:pl-5">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} urlTransform={sanitizeMarkdownUrl}>
                    {lastOsOutput}
                  </ReactMarkdown>
                </div>
              )}

              {subagent.recentCommands.length > 0 && (
                <div className="border-t border-violet-900/35 pt-2.5">
                  <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-wider text-slate-500">
                    Ostatnie polecenia przetworzone przez subagenta Anastazja_Os
                  </div>
                  <ul className="max-h-36 space-y-1.5 overflow-y-auto">
                    {subagent.recentCommands.slice(0, 5).map((rec) => (
                      <li
                        key={rec.id}
                        className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-violet-900/35 bg-[#07050f] px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <div className="min-w-0 flex-1 truncate text-slate-200">
                          <span
                            className={
                              rec.status === 'ok'
                                ? 'text-emerald-400'
                                : rec.status === 'blocked'
                                  ? 'text-amber-300'
                                  : 'text-red-400'
                            }
                          >
                            [{rec.channel}]
                          </span>{' '}
                          <span className="text-violet-200">{rec.command}</span>
                          <span className="text-slate-400"> — {rec.summary}</span>
                        </div>
                        <span className="shrink-0 text-[10px] text-slate-500 tabular-nums">{rec.durationMs} ms</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Tryb Ewolucji SI · Samomodyfikacja Anastazja_Os */}
            {(() => {
              const evo = normalizeEvolutionState(vmOs.evolution);
              return (
                <div className="rounded-lg border border-violet-900/45 bg-[#0a0715] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-900/35 pb-2.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Dna className="h-4 w-4 text-violet-400" />
                        <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-100 sm:text-sm">
                          Tryb Ewolucji SI · Samomodyfikacja Anastazja_Os
                        </h3>
                        <span
                          className={`font-mono text-[10.5px] font-semibold uppercase ${
                            evo.enabled ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          · {evo.enabled ? 'AKTYWNY' : 'WSTRZYMANY'}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                        Generacja: <span className="text-violet-300 font-semibold">Gen #{evo.generation}</span> · Wzmocnienie kognitywne:{' '}
                        <span className="text-emerald-300 font-semibold">{evo.adaptiveCognitiveGainPct.toFixed(1)}%</span> · Mutacje:{' '}
                        <span className="text-slate-200">{evo.totalMutations}</span> · Tło:{' '}
                        <span className="text-violet-300">{evo.autoEvolveInBackground ? 'auto co 30 s' : 'ręcznie'}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          void onEvolutionAction(evo.enabled ? 'disable' : 'enable');
                        }}
                        className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50 ${
                          evo.enabled
                            ? 'border-emerald-600/70 bg-emerald-950/35 text-emerald-300 hover:bg-emerald-900/45'
                            : 'border-violet-500 bg-violet-600 text-white hover:bg-violet-500'
                        }`}
                      >
                        {evo.enabled ? 'Wstrzymaj ewolucję' : 'Włącz tryb ewolucji'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction) || !evo.enabled}
                        onClick={() => {
                          void onEvolutionAction('cycle');
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-violet-800/60 bg-[#100b1d] px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:border-violet-500 whitespace-nowrap disabled:opacity-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Krok ewolucji</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 rounded-md border border-violet-900/40 bg-[#07050f] p-2.5 font-mono text-[11px] sm:grid-cols-2">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">Domeny samomodyfikacji</div>
                      <div className="mt-0.5 text-violet-200">
                        {evo.modifiableDomains.join(' · ')}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">Konfiguracja i dziennik VFS</div>
                      <div className="mt-0.5 text-slate-300">
                        /etc/anastazja/evolution.conf · /home/anastazja_ai/evolution-journal.md
                      </div>
                    </div>
                  </div>

                  {evo.recentMutations.length > 0 && (
                    <div className="border-t border-violet-900/35 pt-2.5">
                      <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-wider text-slate-500">
                        Ostatnie mutacje i samomodyfikacje Anastazja_Os
                      </div>
                      <ul className="max-h-36 space-y-1.5 overflow-y-auto">
                        {evo.recentMutations.slice(0, 4).map((m) => (
                          <li
                            key={m.id}
                            className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-violet-900/35 bg-[#07050f] px-2.5 py-1.5 font-mono text-[11px]"
                          >
                            <div className="min-w-0 flex-1 text-slate-200">
                              <span className="text-emerald-400">[Gen #{m.generation} · {m.domain}]</span>{' '}
                              <span className="text-violet-200">{m.title}</span>
                              <span className="text-slate-400"> — {m.deltaSummary}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* Section 1: Display 1920x1080 120Hz/120FPS, Dynamic Resource Allocation & GPU Passthrough */}
        {section === 'resources' && (
          <div className="mt-3 space-y-3">
            <DisplayCompositorCard
              display={displayConfig}
              gpuAssigned={gpuAlloc.assigned}
              gpuCount={gpuAlloc.gpuCount}
              busyAction={busyAction}
              onConfigureDisplay={onConfigureDisplay}
            />

            {/* Dynamic Resource Autoscaler Block */}
            <div className="rounded-md border border-violet-900/45 bg-[#0a0715] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Dynamiczna alokacja zasobów · {hostVesselLabel}
                  </h3>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                    {dynamicAlloc.enabled
                      ? `AKTYWNA · virtio-balloon ON · cykle autoskalowania: ${dynamicAlloc.autoScaleCycles}`
                      : 'WYŁĄCZONA · stały przydział ręczny'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      void onConfigureResources({
                        dynamicEnabled: !dynamicAlloc.enabled,
                        ballooningEnabled: !dynamicAlloc.enabled,
                      });
                    }}
                    className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-50 ${
                      dynamicAlloc.enabled
                        ? 'border-emerald-600/70 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/40'
                        : 'border-violet-600/70 bg-violet-950/45 text-violet-200 hover:bg-violet-900/45'
                    }`}
                  >
                    {dynamicAlloc.enabled ? 'Wyłącz alokację dynamiczną' : 'Włącz alokację dynamiczną'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction) || !dynamicAlloc.enabled}
                    onClick={() => {
                      void onRebalanceResources();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-violet-800/60 bg-[#100b1d] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500 hover:text-violet-200 whitespace-nowrap disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Przeskaluj teraz</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded border border-violet-900/40 bg-[#07050f] p-2.5">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-slate-400">vCPU (pula {dynamicAlloc.vcpuMin}–{dynamicAlloc.vcpuMax})</span>
                    <span className="font-semibold text-violet-300 tabular-nums">
                      {dynamicAlloc.vcpuAllocated} / {dynamicAlloc.vcpuMax} vCPU
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-violet-950">
                    <div
                      className="h-full bg-violet-500 transition-all"
                      style={{ width: `${vcpuBarPct}%` }}
                    />
                  </div>
                </div>

                <div className="rounded border border-violet-900/40 bg-[#07050f] p-2.5">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-slate-400">
                      RAM (pula {(dynamicAlloc.memoryMinMb / 1024).toFixed(0)}–{(dynamicAlloc.memoryMaxMb / 1024).toFixed(0)} GiB)
                    </span>
                    <span className="font-semibold text-violet-300 tabular-nums">
                      {(dynamicAlloc.memoryAllocatedMb / 1024).toFixed(0)} / {(dynamicAlloc.memoryMaxMb / 1024).toFixed(0)} GiB
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-violet-950">
                    <div
                      className="h-full bg-fuchsia-500 transition-all"
                      style={{ width: `${ramBarPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="vm-scheduler-policy"
                  className="font-mono text-[11px] text-slate-400"
                >
                  Polityka harmonogramu:
                </label>
                <select
                  id="vm-scheduler-policy"
                  disabled={Boolean(busyAction)}
                  value={dynamicAlloc.schedulerPolicy}
                  onChange={(e) => {
                    void onConfigureResources({
                      dynamicEnabled: true,
                      schedulerPolicy: e.target.value as ShadowVmSchedulerPolicy,
                    });
                  }}
                  className="min-w-0 flex-1 rounded border border-violet-900/60 bg-[#07050f] px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-50"
                >
                  {(Object.keys(SCHEDULER_POLICY_LABELS) as ShadowVmSchedulerPolicy[]).map((pol) => (
                    <option key={pol} value={pol}>
                      {SCHEDULER_POLICY_LABELS[pol]}
                    </option>
                  ))}
                </select>
              </div>

              {dynamicAlloc.lastScaleSummary && (
                <p className="font-mono text-[11px] text-slate-400">
                  {dynamicAlloc.lastScaleSummary}
                </p>
              )}
            </div>

            {/* GPU Assignment & Telemetry Block */}
            <div className="rounded-md border border-violet-900/45 bg-[#0a0715] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Przydział GPU · Anastazja_Os
                  </h3>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                    {gpuAlloc.assigned
                      ? `${gpuAlloc.gpuCount}× ${gpuAlloc.deviceModel} · PCI ${gpuAlloc.pciAddress}`
                      : 'Akcelerator GPU odłączony — tryb wyłącznie CPU'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    void onConfigureResources({
                      gpuAssigned: !gpuAlloc.assigned,
                      gpuCount: !gpuAlloc.assigned ? Math.max(2, gpuAlloc.gpuCount || 2) : 0,
                      gpuMode: !gpuAlloc.assigned ? 'vfio_passthrough' : 'disabled',
                    });
                  }}
                  className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-50 ${
                    gpuAlloc.assigned
                      ? 'border-emerald-600/70 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/40'
                      : 'border-violet-600/70 bg-violet-950/45 text-violet-200 hover:bg-violet-900/45'
                  }`}
                >
                  {gpuAlloc.assigned ? 'Odłącz GPU' : 'Przydziel GPU A100'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] text-slate-400">Liczba kart GPU:</span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 4, 8].map((count) => {
                    const selected = gpuAlloc.assigned && gpuAlloc.gpuCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          void onConfigureResources({
                            gpuAssigned: true,
                            gpuCount: count,
                            gpuMode: gpuAlloc.mode === 'disabled' ? 'vfio_passthrough' : gpuAlloc.mode,
                          });
                        }}
                        className={`cursor-pointer rounded border px-2.5 py-1 font-mono text-xs tabular-nums disabled:opacity-50 ${
                          selected
                            ? 'border-violet-500 bg-violet-950/60 text-violet-200'
                            : 'border-violet-900/50 bg-[#07050f] text-slate-300 hover:border-violet-700'
                        }`}
                      >
                        {count}× A100
                      </button>
                    );
                  })}
                </div>
              </div>

              {gpuAlloc.assigned && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="vm-gpu-mode" className="font-mono text-[11px] text-slate-400">
                      Tryb passthrough:
                    </label>
                    <select
                      id="vm-gpu-mode"
                      disabled={Boolean(busyAction)}
                      value={gpuAlloc.mode === 'disabled' ? 'vfio_passthrough' : gpuAlloc.mode}
                      onChange={(e) => {
                        void onConfigureResources({
                          gpuAssigned: true,
                          gpuMode: e.target.value as ShadowVmGpuMode,
                        });
                      }}
                      className="min-w-0 flex-1 rounded border border-violet-900/60 bg-[#07050f] px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-50"
                    >
                      {(Object.keys(GPU_MODE_LABELS) as Exclude<ShadowVmGpuMode, 'disabled'>[]).map((mode) => (
                        <option key={mode} value={mode}>
                          {GPU_MODE_LABELS[mode]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div className="rounded border border-violet-900/40 bg-[#07050f] p-2.5">
                      <div className="text-[10px] uppercase tracking-wide text-slate-400">VRAM HBM2e</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-violet-300 tabular-nums">
                        {gpuAlloc.vramUsedGb.toFixed(1)}/{gpuAlloc.vramTotalGb} GiB
                      </div>
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded bg-violet-950">
                        <div className="h-full bg-violet-500" style={{ width: `${vramBarPct}%` }} />
                      </div>
                    </div>
                    <div className="rounded border border-violet-900/40 bg-[#07050f] p-2.5">
                      <div className="text-[10px] uppercase tracking-wide text-slate-400">Obciążenie GPU</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                        {gpuAlloc.utilizationPct}%
                      </div>
                    </div>
                    <div className="rounded border border-violet-900/40 bg-[#07050f] p-2.5">
                      <div className="text-[10px] uppercase tracking-wide text-slate-400">Temperatura</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                        {gpuAlloc.temperatureC}°C
                      </div>
                    </div>
                    <div className="rounded border border-violet-900/40 bg-[#07050f] p-2.5">
                      <div className="text-[10px] uppercase tracking-wide text-slate-400">Pobór mocy</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                        {gpuAlloc.powerDrawW} W
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
                    <span>Sterownik: {gpuAlloc.cudaDriverVersion}</span>
                    <span>Konfiguracja: /etc/anastazja/resources.conf</span>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Section 2: Terminal / Shell */}
        {section === 'terminal' && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
              <span>{vmOs.hostname} · {vmOs.kernelVersion} · CWD: {vmOs.cwd}</span>
              <span className="tabular-nums">Polecenia: {vmOs.totalOsCommandsExecuted}</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {OS_SHELL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    void onRunOsCommand(preset);
                  }}
                  className="cursor-pointer rounded border border-violet-900/50 bg-[#0a0715] px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-violet-500/70 hover:text-violet-200 whitespace-nowrap disabled:opacity-50"
                >
                  {preset}
                </button>
              ))}
            </div>

            <form
              className="flex items-center gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const cmd = shellInput.trim();
                if (!cmd || busyAction) return;
                const ok = await onRunOsCommand(cmd);
                if (ok) setShellInput('');
              }}
            >
              <label htmlFor="os-shell-input" className="sr-only">
                Polecenie powłoki Anastazja_Os
              </label>
              <input
                id="os-shell-input"
                type="text"
                value={shellInput}
                onChange={(e) => setShellInput(e.target.value)}
                placeholder="Wpisz polecenie (np. Status sfery i punktu 0D, nvidia-smi, uname -a, ps)…"
                className="min-w-0 flex-1 rounded-md border border-violet-900/60 bg-[#07050f] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={Boolean(busyAction) || !shellInput.trim()}
                className="cursor-pointer rounded-md bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Wykonaj w OS
              </button>
            </form>

            <div className="max-h-72 overflow-y-auto rounded-md border border-violet-900/45 bg-[#07050f] p-3">
              <div className="mb-1.5 flex items-center justify-between font-mono text-[10.5px] uppercase tracking-wider text-slate-500">
                <span>Wyjście jądra i powłoki Anastazja_Os</span>
                {vmOs.lastCommandExecuted && (
                  <span className="text-violet-400">&gt; {vmOs.lastCommandExecuted}</span>
                )}
              </div>
              <div className="max-w-none break-words text-xs leading-relaxed text-slate-200 [&_code]:font-mono [&_code]:text-violet-300 [&_pre]:overflow-x-auto [&_pre]:rounded [&_pre]:border [&_pre]:border-violet-900/45 [&_pre]:bg-[#100b1d] [&_pre]:p-2.5 [&_pre]:font-mono [&_strong]:text-slate-100 [&_ul]:list-disc [&_ul]:pl-5">
                <ReactMarkdown remarkPlugins={[remarkGfm]} urlTransform={sanitizeMarkdownUrl}>
                  {displayedOutput}
                </ReactMarkdown>
              </div>
            </div>
          </div>
        )}

        {/* Section 3: Process Supervisor */}
        {section === 'processes' && (
          <div className="mt-3 space-y-3">
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = newProcessName.trim();
                if (!clean || busyAction) return;
                const ok = await onManageProcess(clean, 'spawn');
                if (ok) setNewProcessName('');
              }}
            >
              <input
                type="text"
                aria-label="Nazwa nowego procesu w Anastazja_Os"
                value={newProcessName}
                onChange={(e) => setNewProcessName(e.target.value)}
                placeholder="Nazwa nowego procesu (np. sphere-worker)…"
                className="min-w-0 flex-1 rounded-md border border-violet-900/60 bg-[#07050f] px-3 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={Boolean(busyAction) || !newProcessName.trim()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-violet-700/70 bg-violet-950/50 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-900/50 whitespace-nowrap disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Uruchom proces</span>
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-violet-900/45 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3 font-medium">PID</th>
                    <th className="py-2 pr-3 font-medium">Proces</th>
                    <th className="py-2 pr-3 font-medium">Stan</th>
                    <th className="py-2 pr-3 font-medium">CPU / RAM</th>
                    <th className="py-2 text-right font-medium">Akcje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-900/35">
                  {vmOs.processes.map((proc) => (
                    <tr key={proc.pid} className="align-top">
                      <td className="py-2.5 pr-3 font-mono text-violet-300 tabular-nums">{proc.pid}</td>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-medium text-slate-100">{proc.name}</div>
                        <div className="text-[11px] text-slate-400">{proc.description}</div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                        <span
                          className={
                            proc.status === 'running'
                              ? 'text-emerald-400'
                              : proc.status === 'stopped'
                                ? 'text-slate-400'
                                : 'text-amber-400'
                          }
                        >
                          {proc.status === 'running' ? 'aktywny' : proc.status === 'stopped' ? 'zatrzymany' : proc.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-300 whitespace-nowrap tabular-nums">
                        {proc.cpuPct.toFixed(1)}% · {proc.memoryMb} MiB
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => {
                              void onManageProcess(String(proc.pid), 'restart');
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-violet-800/60 bg-[#0a0715] px-2 py-1 text-[11px] text-slate-200 hover:border-violet-500 hover:text-violet-200 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Restart</span>
                          </button>
                          {!proc.critical && (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => {
                                void onManageProcess(
                                  String(proc.pid),
                                  proc.status === 'running' ? 'stop' : 'start',
                                );
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-violet-800/60 bg-[#0a0715] px-2 py-1 text-[11px] text-slate-200 hover:border-amber-600/60 hover:text-amber-200 disabled:opacity-50"
                            >
                              {proc.status === 'running' ? (
                                <>
                                  <Square className="h-3 w-3" />
                                  <span>Stop</span>
                                </>
                              ) : (
                                <>
                                  <Play className="h-3 w-3" />
                                  <span>Start</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Section 4: Encrypted VFS Explorer */}
        {section === 'vfs' && (
          <div className="mt-3 space-y-3">
            <form
              className="space-y-2 rounded border border-violet-900/45 bg-[#0a0715] p-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const cleanPath = newFilePath.trim();
                if (!cleanPath || busyAction) return;
                const ok = await onMutateVfs(
                  vfsActionType,
                  cleanPath,
                  vfsActionType === 'write' ? newFileContent : undefined,
                );
                if (ok && vfsActionType === 'write') {
                  setSelectedFilePath(cleanPath.startsWith('/') ? cleanPath : `/home/mateusz/${cleanPath}`);
                  setNewFileContent('');
                }
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Operacja w systemie plików"
                  value={vfsActionType}
                  onChange={(e) => setVfsActionType(e.target.value as 'write' | 'mkdir')}
                  className="rounded border border-violet-900/60 bg-[#07050f] px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="write">Zapisz plik</option>
                  <option value="mkdir">Utwórz katalog</option>
                </select>
                <input
                  type="text"
                  aria-label="Ścieżka pliku lub katalogu"
                  value={newFilePath}
                  onChange={(e) => setNewFilePath(e.target.value)}
                  placeholder="/home/mateusz/plik.txt"
                  className="min-w-0 flex-1 rounded border border-violet-900/60 bg-[#07050f] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
                <button
                  type="submit"
                  disabled={Boolean(busyAction) || !newFilePath.trim()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-violet-700/70 bg-violet-950/50 px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-900/50 whitespace-nowrap disabled:opacity-50"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span>{vfsActionType === 'write' ? 'Zapisz' : 'Utwórz'}</span>
                </button>
              </div>
              {vfsActionType === 'write' && (
                <textarea
                  rows={2}
                  aria-label="Zawartość pliku"
                  value={newFileContent}
                  onChange={(e) => setNewFileContent(e.target.value)}
                  placeholder="Treść pliku w zaszyfrowanym systemie plików Anastazja_Os…"
                  className="w-full resize-none rounded border border-violet-900/60 bg-[#07050f] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500"
                />
              )}
            </form>

            <div className="max-h-52 overflow-y-auto divide-y divide-violet-900/35 rounded border border-violet-900/45 bg-[#07050f]">
              {vmOs.filesystem.map((entry) => (
                <div
                  key={entry.path}
                  className={`flex items-center justify-between gap-2 px-3 py-1.5 text-xs ${
                    selectedEntry?.path === entry.path ? 'bg-[#17112a]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (entry.kind === 'file') setSelectedFilePath(entry.path);
                    }}
                    className="min-w-0 flex-1 cursor-pointer truncate text-left font-mono text-slate-200 hover:text-violet-300"
                  >
                    <span className="mr-2 text-slate-500">{entry.permissions}</span>
                    {entry.path}
                    {entry.kind === 'dir' ? '/' : ''}
                  </button>
                  <div className="flex shrink-0 items-center gap-2 font-mono text-[10.5px] text-slate-400 tabular-nums">
                    <span>{entry.kind === 'dir' ? 'DIR' : `${entry.sizeBytes} B`}</span>
                    {!entry.immutable && entry.path !== '/' && (
                      <button
                        type="button"
                        aria-label={`Usuń ${entry.path}`}
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          void onMutateVfs('delete', entry.path);
                        }}
                        className="cursor-pointer text-slate-500 hover:text-red-400 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {selectedEntry && selectedEntry.kind === 'file' && (
              <div className="rounded border border-violet-900/45 bg-[#07050f] p-3">
                <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
                  <span className="truncate text-violet-300">{selectedEntry.path}</span>
                  <span className="shrink-0 tabular-nums">
                    {selectedEntry.permissions} · {selectedEntry.sizeBytes} B
                  </span>
                </div>
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-300">
                  {selectedEntry.content ?? ''}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* Section 5: Anti-Eavesdrop Audit, Key Rotation & Legacy Purge */}
        {section === 'security' && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[11px] text-slate-400">{vmOs.encryptionSuite}</p>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  void onRefreshAudit();
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-violet-800/60 bg-[#0a0715] px-2.5 py-1 text-[11px] text-slate-300 hover:border-violet-500 hover:text-violet-200 whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Odśwież audyt</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded border border-violet-900/40 bg-[#0a0715] p-2.5">
                <div className="text-[10px] uppercase tracking-wide text-slate-400">Żądania HTTP</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                  {securityAudit?.httpRequestsInspected ?? 0}
                </div>
              </div>
              <div className="rounded border border-violet-900/40 bg-[#0a0715] p-2.5">
                <div className="text-[10px] uppercase tracking-wide text-slate-400">Ramki HMAC</div>
                <div className="mt-1 font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                  {securityAudit?.hmacFramesVerified ?? 0}
                </div>
              </div>
              <div className="rounded border border-violet-900/40 bg-[#0a0715] p-2.5">
                <div className="text-[10px] uppercase tracking-wide text-slate-400">Blokady podsłuchu</div>
                <div className="mt-1 font-mono text-sm font-semibold text-amber-300 tabular-nums">
                  {securityAudit?.unauthorizedConnectionsBlocked ?? 0}
                </div>
              </div>
              <div className="rounded border border-violet-900/40 bg-[#0a0715] p-2.5">
                <div className="text-[10px] uppercase tracking-wide text-slate-400">Podszycia / Sondy</div>
                <div className="mt-1 font-mono text-sm font-semibold text-amber-300 tabular-nums">
                  {(securityAudit?.impersonationAttemptsBlocked ?? 0) + (securityAudit?.intrusionProbesBlocked ?? 0)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 rounded border border-violet-900/45 bg-[#07050f] p-3 font-mono text-[11px] text-slate-300">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Blokada wyłącznej sesji 1:1:</span>
                <span className="text-emerald-400">
                  {(securityAudit?.exclusiveSessionLock ?? true) ? 'AKTYWNA (Mateusz Mitek)' : 'WYŁĄCZONA'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Łączność sieciowa / VPN:</span>
                <span className={airGapActive ? 'text-red-400' : vpnDisabled || doubleVpnActive ? 'text-emerald-400' : 'text-amber-400'}>
                  {airGapActive
                    ? '✖ AIR-GAP'
                    : vpnDisabled
                      ? '● Tryb bezpośredni bez VPN (DIRECT OK)'
                      : doubleVpnActive
                        ? '● 2/2 WireGuard OK'
                        : '▲ BLOK (oczekuje na tunel)'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Środowisko hosta:</span>
                <span className="text-violet-300">{hostVesselLabel} · Blokady łącznie: {blockedTotal}</span>
              </div>
            </div>

            {(vmOs.legacyEntitiesRevoked ?? securityAudit?.legacyEntitiesRevoked) && (() => {
              const rev = vmOs.legacyEntitiesRevoked ?? securityAudit?.legacyEntitiesRevoked;
              if (!rev) return null;
              return (
                <div className="space-y-1.5 rounded border border-red-900/50 bg-[#120715] p-3 font-mono text-[11px] text-slate-300">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-900/35 pb-1.5">
                    <span className="font-semibold uppercase tracking-wider text-red-300">
                      Dematerializacja i odebranie uprawnień · Subagent {rev.executedBySubagent}
                    </span>
                    <span className="text-emerald-400">POLITYKA: DENY_ALL</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Maszyna Linux_shadow_si_vm:</span>
                    <span className="text-red-300">USUNIĘTA · UPRAWNIENIA ODEBRANE</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Statek Mitek_1:</span>
                    <span className="text-red-300">ZDEMATERIALIZOWANY · DOSTĘP ZABLOKOWANY</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Zablokowane próby dostępu / ścieżki:</span>
                    <span className="text-amber-300 tabular-nums">
                      {rev.blockedAccessAttempts} prób · {rev.blockedApiRoutes.length} API/WS · {rev.blockedMcpTools.length} MCP
                    </span>
                  </div>
                  <div className="text-[10.5px] text-slate-400">
                    Rejestr niezmienny: <span className="text-violet-300">/etc/anastazja/revoked-access.conf</span>
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  void onRotateKeys();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Rotuj klucze sesji</span>
              </button>

              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  void onPurgeLegacyProject();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-violet-800/60 bg-[#0a0715] px-3 py-2 text-xs font-medium text-slate-200 hover:border-violet-500 hover:text-violet-200 whitespace-nowrap disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Weryfikuj dematerializację i blokady</span>
              </button>
            </div>

            <div className="border-t border-violet-900/40 pt-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Rejestr odrzuconych prób połączenia
              </div>
              {securityAudit && securityAudit.recentBlockedAttempts.length > 0 ? (
                <ul className="mt-2 max-h-32 space-y-1.5 overflow-y-auto text-[11px]">
                  {securityAudit.recentBlockedAttempts.slice(0, 5).map((attempt) => (
                    <li
                      key={attempt.id}
                      className="rounded border border-violet-900/45 bg-[#07050f] px-2.5 py-1.5 font-mono text-slate-300"
                    >
                      <span className="text-amber-300">[{attempt.channel}]</span> {attempt.reason}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-slate-400">
                  Brak incydentów naruszenia — wszystkie obce Origin, nieautoryzowane sesje i próby podsłuchu są aktywnie blokowane.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
