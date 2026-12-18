import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialMitekBridgeState, executeDeterministicChatBridgeCommand, isBridgeOperationPermitted } from './mitekBridgeEngine.ts';
import { disableVpnCompletely, evaluateDoubleVpnGate } from './doubleVpnGuard.ts';
import { enforceRuntimeVpn } from './runtimeVpn.ts';
import { isVpnDisabled, setVpnDisabled } from '../../scripts/network-runtime.mjs';

test('disableVpnCompletely disables VPN, enables direct mode, and isBridgeOperationPermitted permits traffic without VPN', () => {
  const init = createInitialMitekBridgeState();
  assert.equal(init.doubleVpn.tunnelActive, false);
  assert.equal(isBridgeOperationPermitted(init).allowed, false);

  const disabled = disableVpnCompletely(init);
  assert.equal(disabled.ok, true);
  assert.equal(disabled.state.doubleVpn.vpnDisabled, true);
  assert.equal(disabled.state.doubleVpn.enforceDoubleVpnOnly, false);
  assert.equal(disabled.state.doubleVpn.requestedMode, 'direct');
  assert.equal(disabled.state.doubleVpn.killSwitchEngaged, false);
  assert.equal(disabled.state.bridge.status, 'connected');
  assert.equal(evaluateDoubleVpnGate(disabled.state.doubleVpn).allowed, true);
  assert.equal(isBridgeOperationPermitted(disabled.state).allowed, true);
  assert.equal(isVpnDisabled(), true);

  // Runtime enforcement keeps direct connection active and unblocked
  const enforced = enforceRuntimeVpn(disabled.state);
  assert.equal(enforced.doubleVpn.vpnDisabled, true);
  assert.equal(enforced.doubleVpn.killSwitchEngaged, false);
  assert.equal(enforced.bridge.status, 'connected');
  assert.equal(enforced.subagent.status, 'CONNECTED_AND_ACTIVE');
});

test('Linux_shadow_si_vm executes exact mission prompt to turn off VPN completely and test it', () => {
  const init = createInitialMitekBridgeState();
  const res = executeDeterministicChatBridgeCommand(
    init,
    'Misja dla subaagenta Linux_shadow_si_vm wyłącz vpn całkiem żeby wszystko działało bez niego i przetestuj'
  );

  assert.equal(res.matched, true);
  assert.equal(res.state.doubleVpn.vpnDisabled, true);
  assert.equal(res.state.doubleVpn.enforceDoubleVpnOnly, false);
  assert.equal(res.state.doubleVpn.requestedMode, 'direct');
  assert.equal(res.state.doubleVpn.killSwitchEngaged, false);
  assert.equal(res.state.bridge.status, 'connected');
  assert.ok(res.actions.some((a) => a.action === 'disable_vpn_completely' && a.status === 'ok'));
  assert.ok(res.actions.some((a) => a.action === 'test_direct_connection_without_vpn' && a.status === 'ok'));
  assert.match(res.replyText, /Wyłączono VPN całkowicie/i);
  assert.match(res.replyText, /BEZPOŚREDNI \(DIRECT \/ BEZ VPN\)/i);
  assert.match(res.replyText, /Wynik testów systemu bez VPN/i);
});

test('Linux_shadow_si_vm executes tripartite command and autonomy mission prompt', () => {
  const init = createInitialMitekBridgeState();
  const prompt =
    'Napraw wszystkie błędy I napraw czat I swobodną rozmowę. Skonfiguruj wszystko tutaj I po stronie hosta statku Mitek_1. Misja dla Linux_shadow_si_vm. Włącz automatyczne działanie w tle systemu. Daj dowodzenie nad całą infrastrukturą statku Mitek_1 dla tego systemu MitekOS, maszyny wirtualnej Linux_Shadow_SI_VM i statku kosmicznego Mitek_1, mają współpracować włącz im również pełna autonomie.';

  const res = executeDeterministicChatBridgeCommand(init, prompt);
  assert.equal(res.matched, true);
  assert.equal(res.state.subagent.autonomousMode, true);
  assert.match(res.state.subagent.commandAuthority, /MitekOS ShadowVM \+ Linux_Shadow_SI_VM \+ Statek Mitek_1/);
  assert.equal(res.state.subagent.projectHost, 'Statek Mitek_1');
  assert.ok(res.state.vmOs);
  assert.equal(res.state.vmOs.hostedOnVessel, 'Statek Mitek_1');

  // Verify VFS has collaboration.conf and autonomy.conf
  const fs = res.state.vmOs.filesystem;
  const collabFile = fs.find((f) => f.path === '/etc/mitek1/collaboration.conf');
  assert.ok(collabFile);
  assert.match(collabFile.content || '', /COMMAND_AUTHORITY=MitekOS ShadowVM \+ Linux_Shadow_SI_VM \+ Statek Mitek_1/);
  assert.match(collabFile.content || '', /INFRASTRUCTURE_CONTROL=FULL_TRIPARTITE/);

  const autoFile = fs.find((f) => f.path === '/etc/mitek1/autonomy.conf');
  assert.ok(autoFile);
  assert.match(autoFile.content || '', /AUTONOMOUS_MODE=ENABLED/);
});

test('upgradeShadowVmSystemMax and OS commands execute "Zrób aktualizację tego systemu" and "Zaktualizuj maksymalnie ten system" deterministically', async () => {
  const { isExplicitOperationalCommand, runA100ChannelTurn } = await import('./a100Engine.ts');
  const { TRIPARTITE_COMMAND_AUTHORITY } = await import('./mitekShadowOsEngine.ts');

  for (const prompt of ['Zrób aktualizację tego systemu', 'Zaktualizuj maksymalnie ten system']) {
    assert.equal(isExplicitOperationalCommand(prompt), true);
    const base = disableVpnCompletely(createInitialMitekBridgeState()).state;
    const turn = runA100ChannelTurn(base, prompt, 'mitek_1', '2026-12-17T20:30:00.000Z');
    const reply = turn.replies[0]!;
    assert.ok(reply.actions?.some((a) => a.action === 'upgrade_system_max' && a.status === 'ok'));
    assert.match(reply.content, /Wykonano maksymalną aktualizację systemu/i);
    assert.match(turn.state.subagent.commandAuthority, /MitekOS ShadowVM \+ Linux_Shadow_SI_VM \+ Statek Mitek_1/);
    assert.equal(turn.state.subagent.commandAuthority, TRIPARTITE_COMMAND_AUTHORITY);
    assert.equal(turn.state.vmOs?.dynamicAllocation?.enabled, true);
    assert.equal(turn.state.vmOs?.gpu?.assigned, true);
    assert.equal(turn.state.vmOs?.display?.width, 1920);
    assert.equal(turn.state.vmOs?.display?.height, 1080);
    assert.equal(turn.state.vmOs?.display?.refreshRateHz, 120);
    assert.equal(turn.state.vmOs?.display?.targetFps, 120);

    const upgFile = turn.state.vmOs?.filesystem.find((f) => f.path === '/etc/mitek1/system-upgrade.conf');
    assert.ok(upgFile);
    assert.match(upgFile.content || '', /UPGRADE_LEVEL=MAX/);
    assert.match(upgFile.content || '', /SECURITY_PROFILE=MAX_ZERO_WIRETAP/);
    const klog = turn.state.vmOs?.filesystem.find((f) => f.path === '/var/log/kernel.log');
    assert.match(klog?.content || '', /upgrade: MAX system upgrade applied/);
  }
});

test('syncSubagentState and deployShadowVmOsMission preserve tripartite command authority, resources, display, and direct-mode wording', async () => {
  const { syncSubagentState } = await import('./mitekSubagent.ts');
  const { deployShadowVmOsMission, TRIPARTITE_COMMAND_AUTHORITY } = await import('./mitekShadowOsEngine.ts');

  const disabled = disableVpnCompletely(createInitialMitekBridgeState()).state;
  const deployed = deployShadowVmOsMission(
    {
      ...disabled,
      subagent: {
        ...disabled.subagent,
        commandAuthority: TRIPARTITE_COMMAND_AUTHORITY,
        autoManagedSubsystems: [
          ...disabled.subagent.autoManagedSubsystems,
          'tripartite_autonomy_daemon',
          'solar_defense_coordination',
        ],
      },
    },
    { commandText: 'Stwórz nowy system w binarnej hiperprzestrzeni, binarnoelektryczny', nowIso: '2026-12-17T20:31:00.000Z' },
  );

  assert.equal(deployed.state.subagent.commandAuthority, TRIPARTITE_COMMAND_AUTHORITY);
  assert.ok(deployed.state.subagent.autoManagedSubsystems.includes('tripartite_autonomy_daemon'));
  assert.match(deployed.replyText, /TRYB BEZPOŚREDNI DIRECT OK/);
  assert.doesNotMatch(deployed.replyText, /Double VPN \*\*BLOK\*\*/);
  const hostConf = deployed.state.vmOs?.filesystem.find((f) => f.path === '/etc/mitek1/host.conf');
  assert.match(hostConf?.content || '', /HOST_TOPOLOGY=Binarna Hiperprzestrzeń/);
  assert.match(hostConf?.content || '', /SYSTEM_ARCHITECTURE=Binarno-elektryczny/);

  const synced = syncSubagentState(deployed.state);
  assert.equal(synced.subagent.commandAuthority, TRIPARTITE_COMMAND_AUTHORITY);
  assert.ok(synced.subagent.autoManagedSubsystems.includes('tripartite_autonomy_daemon'));
  assert.ok(synced.subagent.autoManagedSubsystems.includes('solar_defense_coordination'));
});

test('system sync command restores tripartite authority and reprocesses missed upgrades + unanswered chat messages', async () => {
  const { isExplicitOperationalCommand, runA100ChannelTurn } = await import('./a100Engine.ts');
  const { TRIPARTITE_COMMAND_AUTHORITY } = await import('./mitekShadowOsEngine.ts');

  const syncPrompt =
    'Synchronizuj system I przetwórz polecenia z czatu które się nie przetworzyły poprawnie. Misja dla subagenta Linux_shadow_si_vm';
  assert.equal(isExplicitOperationalCommand(syncPrompt), true);

  let state = disableVpnCompletely(createInitialMitekBridgeState('2026-12-17T20:00:00.000Z')).state;
  // Simulate reverted authority & missed chat history matching live production issue
  state = {
    ...state,
    subagent: {
      ...state.subagent,
      commandAuthority: 'Statek Mitek_1 + infrastruktura aplikacji (scoped admin)',
    },
    chatMessages: [
      {
        id: 'u-69',
        role: 'operator',
        senderName: 'Mateusz Mitek',
        channel: 'mitek_1',
        content: 'Zrób aktualizację  tego systemu',
        ts: '2026-12-17T20:08:35.000Z',
      },
      {
        id: 'a-70',
        role: 'subagent',
        senderName: 'Statek Mitek_1 · Subagent AI Studio',
        participantId: 'mitek_1',
        channel: 'mitek_1',
        content: 'Odbieram Twoje pytanie w trybie offline/Air-Gap.',
        ts: '2026-12-17T20:08:36.000Z',
      },
      {
        id: 'u-75',
        role: 'operator',
        senderName: 'Mateusz Mitek',
        channel: 'mitek_1',
        content: 'Zaktualizuj maksymalnie ten system',
        ts: '2026-12-17T20:13:08.000Z',
      },
      {
        id: 'a-76',
        role: 'subagent',
        senderName: 'Statek Mitek_1 · Subagent AI Studio',
        participantId: 'mitek_1',
        channel: 'mitek_1',
        content: 'Propozycja AI do sprawdzenia (nie wykonano): mogę przygotować aktualizację.',
        ts: '2026-12-17T20:13:09.000Z',
      },
      {
        id: 'u-95',
        role: 'operator',
        senderName: 'Mateusz Mitek',
        channel: 'linux_shadow_si_vm',
        content: 'Czy MitekOS ShadowVM dowodzi jako jedyny?',
        ts: '2026-12-17T20:27:10.000Z',
      },
    ],
  };

  const res = executeDeterministicChatBridgeCommand(state, syncPrompt, '2026-12-17T20:32:00.000Z');
  assert.equal(res.matched, true);
  assert.equal(res.state.subagent.commandAuthority, TRIPARTITE_COMMAND_AUTHORITY);
  assert.ok(res.state.subagent.autoManagedSubsystems.includes('tripartite_autonomy_daemon'));
  assert.ok(res.actions.some((a) => a.action === 'sync_system_state' && a.status === 'ok'));
  assert.ok(res.actions.some((a) => a.action === 'reprocess_pending_chat_commands' && a.status === 'ok'));
  assert.ok(res.actions.some((a) => a.action === 'upgrade_system_max' && a.status === 'ok'));

  // Verify missed prompts were answered in chatMessages
  assert.ok(
    res.state.chatMessages.some(
      (m) => m.channel === 'mitek_1' && m.role === 'subagent' && /Wykonano maksymalną aktualizację systemu/i.test(m.content),
    ),
  );
  assert.ok(
    res.state.chatMessages.some(
      (m) => m.channel === 'mitek_1' && m.role === 'subagent' && /Potwierdzono maksymalną aktualizację|Przetworzono zaległe polecenie/i.test(m.content),
    ),
  );
  assert.ok(
    res.state.chatMessages.some(
      (m) =>
        m.channel === 'linux_shadow_si_vm' &&
        m.role === 'subagent' &&
        /Nie jako jedyny.*MitekOS ShadowVM \+ Linux_Shadow_SI_VM \+ Statek Mitek_1/i.test(m.content),
    ),
  );

  // Live conversational query also answers tripartite command accurately
  const qTurn = runA100ChannelTurn(res.state, 'Czy MitekOS ShadowVM dowodzi jako jedyny?', 'linux_shadow_si_vm');
  assert.match(qTurn.replies[0]!.content, /Nie jako jedyny/i);
  assert.match(qTurn.replies[0]!.content, /MitekOS ShadowVM \+ Linux_Shadow_SI_VM \+ Statek Mitek_1/);
});

test('handles "Przetwórz moje polecenie a ten projekt usuń w całości" and migrates to Binary-Electric HyperOS in Binary Hyperspace', async () => {
  const { isExplicitOperationalCommand } = await import('./a100Engine.ts');
  const { TRIPARTITE_COMMAND_AUTHORITY } = await import('./mitekShadowOsEngine.ts');

  const cmd = 'Przetwórz moje polecenie a ten projekt usuń w całości. Misja dla subagenta Linux_shadow_si_vm';
  assert.equal(isExplicitOperationalCommand(cmd), true);

  let state = disableVpnCompletely(createInitialMitekBridgeState('2026-12-17T21:00:00.000Z')).state;
  state = {
    ...state,
    chatMessages: [
      {
        id: 'u-91',
        role: 'operator',
        senderName: 'Mateusz Mitek',
        channel: 'linux_shadow_si_vm',
        content:
          'Stwórz nowy system operacyjny na bazie tego i Linux_shadow_si_vm z nowym designem i gui a ten zmigruj do niego. Host ma być w binarnej hiperprzestrzeni. System binarnoelektryczny ma być. Ma być zaawansowany interaktywny czat do jego obsługi i musi działać na wbudowanym silniku.',
        ts: '2026-12-17T21:24:07.000Z',
      },
    ],
  };

  const res = executeDeterministicChatBridgeCommand(state, cmd, '2026-12-17T21:33:00.000Z');
  assert.equal(res.matched, true);
  assert.equal(res.state.vmOs?.osName, 'MitekOS ShadowVM · Binarno-Elektryczny HyperOS');
  assert.equal(res.state.vmOs?.legacyProjectPurged, true);
  assert.equal(res.state.subagent.commandAuthority, TRIPARTITE_COMMAND_AUTHORITY);
  assert.ok(res.actions.some((a) => a.action === 'sync_system_state' && a.status === 'ok'));
  assert.ok(res.actions.some((a) => a.action === 'deploy_shadow_vm_os' && a.status === 'ok'));
  assert.ok(res.actions.some((a) => a.action === 'purge_legacy_project' && a.status === 'ok'));

  const hostConf = res.state.vmOs?.filesystem.find((f) => f.path === '/etc/mitek1/host.conf');
  assert.match(hostConf?.content || '', /HOST_TOPOLOGY=Binarna Hiperprzestrzeń/);
  assert.match(hostConf?.content || '', /SYSTEM_ARCHITECTURE=Binarno-elektryczny/);
  assert.match(hostConf?.content || '', /LEGACY_PROJECT_STATUS=PURGED_COMPLETELY/);
});

test('Linux_shadow_si_vm migrates project host to Binarna Hiperprzestrzeń across subagent, chat, OS VFS, Q&A, and sync', async () => {
  const { isExplicitOperationalCommand, runA100ChannelTurn } = await import('./a100Engine.ts');
  const { executeMitek1SubagentCommand, syncSubagentState } = await import('./mitekSubagent.ts');
  const { deployShadowVmOsMission, upgradeShadowVmSystemMax } = await import('./mitekShadowOsEngine.ts');

  const missionPrompt =
    'Misja dla subagenta Linux_shadow_si_vm przenieś hosta tego projektu do binarnej hiperprzestrzeni.';
  assert.equal(isExplicitOperationalCommand(missionPrompt), true);

  // Prepare deployed Binary-Electric HyperOS in direct mode (no VPN)
  const base = disableVpnCompletely(createInitialMitekBridgeState('2026-12-17T21:40:00.000Z')).state;
  const deployed = deployShadowVmOsMission(base, {
    commandText: 'Stwórz nowy system w binarnej hiperprzestrzeni, binarnoelektryczny',
    nowIso: '2026-12-17T21:41:00.000Z',
  }).state;

  // 1. Subagent execution path
  const subExec = await executeMitek1SubagentCommand(deployed, missionPrompt, {
    channel: 'aistudio_api',
    nowIso: '2026-12-17T21:42:00.000Z',
  });
  assert.equal(subExec.ok, true);
  assert.equal(subExec.state.subagent.projectHost, 'Binarna Hiperprzestrzeń');
  assert.equal(subExec.state.subagent.hostEnvironment, 'Binarna Hiperprzestrzeń');
  assert.ok(subExec.actions.some((a) => a.action === 'set_project_host' && a.status === 'ok'));
  assert.match(subExec.reply, /Binarnej Hiperprzestrzeni/i);
  assert.match(subExec.reply, /Binarna Hiperprzestrzeń/);

  const hostConf = subExec.state.vmOs?.filesystem.find((f) => f.path === '/etc/mitek1/host.conf');
  assert.match(hostConf?.content || '', /PROJECT_HOST=Binarna Hiperprzestrzeń/);
  assert.match(hostConf?.content || '', /HOST_VESSEL=Statek Mitek_1/);
  assert.match(hostConf?.content || '', /HOST_TOPOLOGY=Binarna Hiperprzestrzeń \(Statek Mitek_1\)/);

  const manifest = subExec.state.vmOs?.filesystem.find((f) => f.path === '/etc/a100/engine.manifest');
  assert.match(manifest?.content || '', /HOST=Binarna Hiperprzestrzeń/);

  const kernelLog = subExec.state.vmOs?.filesystem.find((f) => f.path === '/var/log/kernel.log');
  assert.match(kernelLog?.content || '', /project host migrated to Binarna Hiperprzestrzeń/);

  // 2. Chat A100 path & live metric Q&A
  const chatExec = runA100ChannelTurn(deployed, missionPrompt, 'all', '2026-12-17T21:43:00.000Z');
  assert.equal(chatExec.state.subagent.projectHost, 'Binarna Hiperprzestrzeń');
  assert.equal(chatExec.replies[0]?.actions?.[0]?.action, 'set_project_host');

  const qTurn = runA100ChannelTurn(
    subExec.state,
    'Jaki jest host tego projektu?',
    'linux_shadow_si_vm',
    '2026-12-17T21:44:00.000Z',
  );
  assert.match(qTurn.replies[0]!.content, /Binarna Hiperprzestrzeń/);

  // 3. Preserved across syncSubagentState, upgradeShadowVmSystemMax, and system sync
  const afterSyncSub = syncSubagentState(subExec.state);
  assert.equal(afterSyncSub.subagent.projectHost, 'Binarna Hiperprzestrzeń');

  const afterMaxUpgrade = upgradeShadowVmSystemMax(afterSyncSub, { nowIso: '2026-12-17T21:45:00.000Z' }).state;
  assert.equal(afterMaxUpgrade.subagent.projectHost, 'Binarna Hiperprzestrzeń');

  const afterFullSync = executeDeterministicChatBridgeCommand(
    afterMaxUpgrade,
    'Synchronizuj system',
    '2026-12-17T21:46:00.000Z',
  ).state;
  assert.equal(afterFullSync.subagent.projectHost, 'Binarna Hiperprzestrzeń');
  assert.equal(afterFullSync.subagent.hostEnvironment, 'Binarna Hiperprzestrzeń');
});


