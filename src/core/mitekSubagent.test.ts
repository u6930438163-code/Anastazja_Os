import { connectedBridgeFixture } from './testFixtures.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { connectMitekToMitek, createInitialMitekBridgeState, setBridgeAirGap } from './mitekBridgeEngine.ts';
import { processBridgeChatTurn } from './mitekChatController.ts';
import {
  connectAnastazjaOsSubagent,
  executeMitek1SubagentCommand,
  runSubagentAutonomyCycle,
  setSubagentAutonomousMode,
  syncSubagentState,
} from './mitekSubagent.ts';
import { collectAiStudioProjectSnapshot, readSafeProjectFilePreview } from './projectWorkspaceInspector.ts';

test('Mitek_1 subagent connects to Statek Mitek_1 host, executes commands, and tracks execution history', async () => {
  const init = connectedBridgeFixture();
  assert.equal(init.subagent.subagentId, 'mitek-1-subagent');
  assert.equal(init.subagent.vesselName, 'Statek Mitek_1');
  assert.equal(init.subagent.hostEnvironment, 'Statek Mitek_1');
  assert.equal(init.subagent.projectHost, 'Statek Mitek_1');
  assert.equal(init.subagent.connected, true);
  assert.equal(init.subagent.status, 'CONNECTED_AND_ACTIVE');
  assert.equal(init.subagent.privilegeScope, 'scoped_bridge_admin');
  assert.equal(init.subagent.aiVmProfile, 'Linux_shadow_si_vm');
  assert.equal(init.subagent.vmSubagentName, 'Linux_shadow_si_vm');
  assert.equal(init.subagent.vmConnected, true);

  const statusRes = await executeMitek1SubagentCommand(init, 'Status subagenta Mitek_1 w AI Studio', {
    channel: 'aistudio_api',
  });
  assert.equal(statusRes.ok, true);
  assert.equal(statusRes.subagentId, 'mitek-1-subagent');
  assert.equal(statusRes.vmSubagentName, 'Linux_shadow_si_vm');
  assert.equal(statusRes.state.subagent.processedCommandsCount, 1);
  assert.equal(statusRes.state.subagent.recentCommands[0]?.channel, 'aistudio_api');
  assert.equal(statusRes.state.subagent.recentCommands[0]?.vmSubagentName, 'Linux_shadow_si_vm');

  const cmdRes = await executeMitek1SubagentCommand(
    statusRes.state,
    'Połącz statek Mitek_1 ze statkiem Mitek_1 w trybie kwantowym moc 96%',
    { channel: 'mcp_stdio' },
  );
  assert.equal(cmdRes.ok, true);
  assert.equal(cmdRes.state.bridge.channelMode, 'quantum_tx_rx');
  assert.equal(cmdRes.state.bridge.powerPct, 96);
  assert.equal(cmdRes.state.subagent.processedCommandsCount, 2);
});

test('Mitek_1 subagent reflects Air-Gap lockdown status cleanly and recovers on command', async () => {
  const init = connectedBridgeFixture();
  const locked = syncSubagentState(setBridgeAirGap(init, true).state);
  assert.equal(locked.subagent.status, 'PAUSED_LOCKDOWN');
  assert.equal(locked.subagent.vmConnected, false);

  const rejected = await executeMitek1SubagentCommand(locked, 'Połącz Mitek_1 z Mitek_1', {
    channel: 'cli',
  });
  assert.equal(rejected.ok, false);

  const rejectedVm = await executeMitek1SubagentCommand(rejected.state, 'Podłącz Linux_shadow_si_vm', {
    channel: 'cli',
  });
  assert.equal(rejectedVm.ok, false);

  const unlocked = await executeMitek1SubagentCommand(rejectedVm.state, 'Wyłącz Air-Gap', {
    channel: 'cli',
  });
  assert.equal(unlocked.ok, true);
  assert.equal(unlocked.state.localLockdown.active, false);
  assert.equal(unlocked.state.subagent.status, 'CONNECTED_AND_ACTIVE');
  assert.equal(unlocked.state.subagent.vmConnected, true);
});

test('Mitek_1 scoped autonomous supervisor runs health cycles and never bypasses Air-Gap or privilege boundaries', async () => {
  const init = connectedBridgeFixture();
  const disabled = setSubagentAutonomousMode(init, false).state;
  assert.equal(disabled.subagent.autonomousMode, false);
  assert.equal(disabled.subagent.privilegeScope, 'scoped_bridge_supervisor');

  const cycleOff = runSubagentAutonomyCycle(disabled);
  assert.equal(cycleOff.ran, false);

  const enabled = await executeMitek1SubagentCommand(
    disabled,
    'Włącz automatyczne działanie sztucznej inteligencji w maszynie wirtualnej Linux_shadow_si_vm i daj jej dowodzenie nad statkiem Mitek_1 i uprawnienia administratora',
    { channel: 'aistudio_api' },
  );
  assert.equal(enabled.ok, true);
  assert.equal(enabled.state.subagent.autonomousMode, true);
  assert.equal(enabled.state.subagent.aiVmProfile, 'Linux_shadow_si_vm');
  assert.equal(enabled.state.subagent.privilegeScope, 'scoped_bridge_admin');

  const cycleOn = runSubagentAutonomyCycle(enabled.state);
  assert.equal(cycleOn.ran, true);
  assert.equal(cycleOn.state.subagent.autonomyCyclesCount, 1);

  const locked = setBridgeAirGap(cycleOn.state, true).state;
  const cycleLocked = runSubagentAutonomyCycle(locked);
  assert.equal(cycleLocked.ran, false);
});

test('Linux_shadow_si_vm connects to AI Studio project, inspects workspace safely, and processes natural commands without polluting chatMessages', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'linux-shadow-vm-test-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'metadata.json'), JSON.stringify({ name: 'Linux_shadow_si_vm' }), 'utf8');
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ name: 'linux-shadow-si-vm', scripts: { dev: 'tsx server.ts', test: 'tsx --test' } }),
      'utf8',
    );
    fs.writeFileSync(path.join(tmpDir, '.env'), 'SECRET_KEY=must-not-leak\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'private.key'), 'must-not-leak\n', 'utf8');
    fs.mkdirSync(path.join(tmpDir, 'src', 'core'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'src', 'core', 'mitekSubagent.ts'), '// ok', 'utf8');

    const snapshot = collectAiStudioProjectSnapshot(tmpDir, 'Linux_shadow_si_vm');
    assert.equal(snapshot.projectName, 'Linux_shadow_si_vm');
    assert.ok(snapshot.scripts.includes('dev'));
    assert.ok(snapshot.topLevelEntries.includes('package.json'));
    assert.ok(!snapshot.topLevelEntries.includes('.env'));
    assert.ok(!snapshot.topLevelEntries.includes('private.key'));
    assert.ok(snapshot.coreModules.includes('src/core/mitekSubagent.ts'));

    const init = connectedBridgeFixture('2026-12-17T06:40:00.000Z');
    const initialChatCount = init.chatMessages.length;

    const connectRes = await executeMitek1SubagentCommand(
      init,
      'Podłącz subagenta maszynę wirtualną ze statku Mitek_1 do przetwarzania poleceń w tym projekcie w aistudio o nazwie Linux_shadow_si_vm',
      { channel: 'aistudio_api', projectSnapshot: snapshot },
    );
    assert.equal(connectRes.ok, true);
    assert.equal(connectRes.vmSubagentName, 'Linux_shadow_si_vm');
    assert.match(connectRes.reply, /Linux_shadow_si_vm.*Statek Mitek_1.*PODŁĄCZONY/i);
    assert.equal(connectRes.state.chatMessages.length, initialChatCount);

    const inspectRes = await executeMitek1SubagentCommand(connectRes.state, 'Struktura projektu', {
      channel: 'cli',
      projectSnapshot: snapshot,
    });
    assert.equal(inspectRes.ok, true);
    assert.match(inspectRes.reply, /Linux_shadow_si_vm/);
    assert.match(inspectRes.reply, /src\/core\/mitekSubagent\.ts/);
    assert.doesNotMatch(inspectRes.reply, /SECRET_KEY|private\.key|\.env/);
    assert.equal(inspectRes.state.chatMessages.length, initialChatCount);

    const nlRes = await executeMitek1SubagentCommand(inspectRes.state, 'Ile to 25% z 400?', {
      channel: 'mcp_stdio',
      projectSnapshot: snapshot,
    });
    assert.equal(nlRes.ok, true);
    assert.match(nlRes.reply, /100/);
    assert.equal(nlRes.state.chatMessages.length, initialChatCount);
    assert.ok(nlRes.state.subagent.lastCommandReply?.includes('100'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Linux_shadow_si_vm executes mission command to switch project host to Statek Mitek_1 across subagent and chat', async () => {
  const base = createInitialMitekBridgeState('2026-12-17T06:45:00.000Z');
  const onAiStudio = await executeMitek1SubagentCommand(base, 'Zmień hosta projektu na AI Studio', {
    channel: 'aistudio_api',
  });
  assert.equal(onAiStudio.ok, true);
  assert.equal(onAiStudio.state.subagent.projectHost, 'AI Studio');
  assert.equal(onAiStudio.state.subagent.hostEnvironment, 'AI Studio');

  const missionViaSubagent = await executeMitek1SubagentCommand(
    onAiStudio.state,
    'Misja dla subagenta Linux_shadow_si_vm zmień hosta projektu na statek Mitek_1',
    { channel: 'cli' },
  );
  assert.equal(missionViaSubagent.ok, true);
  assert.equal(missionViaSubagent.state.subagent.projectHost, 'Statek Mitek_1');
  assert.equal(missionViaSubagent.state.subagent.hostEnvironment, 'Statek Mitek_1');
  assert.match(missionViaSubagent.reply, /Statek Mitek_1/);

  const synced = syncSubagentState(missionViaSubagent.state);
  assert.equal(synced.subagent.projectHost, 'Statek Mitek_1');

  const chatSwitch = await processBridgeChatTurn(
    onAiStudio.state,
    'Misja dla subagenta Linux_shadow_si_vm zmień hosta projektu na statek Mitek_1',
    { channel: 'linux_shadow_si_vm' },
  );
  assert.equal(chatSwitch.state.subagent.projectHost, 'Statek Mitek_1');
  assert.equal(chatSwitch.state.subagent.hostEnvironment, 'Statek Mitek_1');
  assert.equal(chatSwitch.replyMessage.actions?.[0]?.action, 'set_project_host');
});

test('Full-version expansion processes multi-step compound missions, autonomy cycles, reports, logs, and unlock recovery without parser blocks', async () => {
  const base = connectedBridgeFixture('2026-12-17T09:00:00.000Z');
  const aiStudioHost = await executeMitek1SubagentCommand(base, 'Zmień hosta projektu na AI Studio', {
    channel: 'aistudio_api',
  });
  const locked = syncSubagentState(setBridgeAirGap(aiStudioHost.state, true).state);

  // Full-version mission prompt runs cleanly without blocks
  const upgradeRes = await executeMitek1SubagentCommand(
    locked,
    'Misja dla subagenta Linux_shadow_si_vm rozbuduj system do pełnej wersji ma przetwarzać wszystkie polecenia bez blokad.',
    { channel: 'aistudio_api' },
  );
  assert.equal(upgradeRes.ok, true);
  assert.match(upgradeRes.reply, /pełnej wersji operacyjnej/i);

  // Multi-step compound mission hoists unlock clause before connect/host/Solar patrol
  const compoundRes = await executeMitek1SubagentCommand(
    upgradeRes.state,
    'Wyłącz Air-Gap, połącz statek Mitek_1 w trybie kwantowym moc 96%, zmień hosta projektu na Statek Mitek_1 i przeprowadź patrol Solar',
    { channel: 'cli' },
  );
  assert.equal(compoundRes.ok, true);
  assert.equal(compoundRes.state.localLockdown.active, false);
  assert.equal(compoundRes.state.bridge.status, 'connected');
  assert.equal(compoundRes.state.bridge.channelMode, 'quantum_tx_rx');
  assert.equal(compoundRes.state.bridge.powerPct, 96);
  assert.equal(compoundRes.state.subagent.projectHost, 'Statek Mitek_1');
  assert.ok(compoundRes.state.solarDefense.totalPatrolSweeps > upgradeRes.state.solarDefense.totalPatrolSweeps);
  assert.ok(compoundRes.actions.length >= 4);

  // On-demand autonomy cycle, full report, mission log show/clear, subagent history
  const cycleCmd = await executeMitek1SubagentCommand(compoundRes.state, 'Wykonaj cykl autonomii', {
    channel: 'mcp_stdio',
  });
  assert.equal(cycleCmd.ok, true);
  assert.equal(cycleCmd.state.subagent.autonomyCyclesCount, compoundRes.state.subagent.autonomyCyclesCount + 1);

  const reportCmd = await executeMitek1SubagentCommand(cycleCmd.state, 'Pełny raport systemu', {
    channel: 'aistudio_api',
  });
  assert.equal(reportCmd.ok, true);
  assert.match(reportCmd.reply, /Double VPN.*Tarcza Solar/i);

  const histCmd = await executeMitek1SubagentCommand(reportCmd.state, 'Historia poleceń subagenta', {
    channel: 'cli',
  });
  assert.equal(histCmd.ok, true);
  assert.match(histCmd.reply, /Pełny raport systemu/);

  const logShowCmd = await executeMitek1SubagentCommand(histCmd.state, 'Pokaż dziennik misji', {
    channel: 'cli',
  });
  assert.equal(logShowCmd.ok, true);
  assert.match(logShowCmd.reply, /dziennik\w* misji/i);

  const logClearCmd = await executeMitek1SubagentCommand(logShowCmd.state, 'Wyczyść dziennik misji', {
    channel: 'cli',
  });
  assert.equal(logClearCmd.ok, true);
  assert.equal(logClearCmd.state.missionLog.length, 1);

  // Bare "Odblokuj i połącz" recovers cleanly from Air-Gap
  const relocked = syncSubagentState(setBridgeAirGap(logClearCmd.state, true).state);
  const unlockedPair = await executeMitek1SubagentCommand(relocked, 'Odblokuj i połącz', {
    channel: 'aistudio_api',
  });
  assert.equal(unlockedPair.ok, true);
  assert.equal(unlockedPair.state.localLockdown.active, false);
  assert.equal(unlockedPair.state.doubleVpn.tunnelActive, true);
  assert.equal(unlockedPair.state.bridge.status, 'connected');
});

test('Linux_shadow_si_vm subagent answers all natural Polish report prompts cleanly', async () => {
  const init = createInitialMitekBridgeState('2026-12-17T10:30:00.000Z');
  for (const cmd of [
    'Raport',
    'Podaj raport',
    'Wygeneruj raport',
    'Pytam o raport',
    'Misja dla subagenta Linux_shadow_si_vm widzę złe odpowiedzi na czacie napraw to. Pytam o raport a nie mam odpowiedzi',
  ]) {
    const res = await executeMitek1SubagentCommand(init, cmd, { channel: 'aistudio_api' });
    assert.equal(res.ok, true);
    assert.match(res.reply, /Raport operacyjny.*Mostek TX\/RX.*Double VPN.*Tarcza Solar/is);
    assert.equal(res.actions[0]?.action, 'get_full_system_report');
  }
});

test('Anastazja_Os AI subagent connects directly for AI Studio command processing, honors Air-Gap, and safely previews project files', async () => {
  const fresh = createInitialMitekBridgeState('2026-12-17T14:00:00.000Z');
  const snapshot = collectAiStudioProjectSnapshot(process.cwd(), 'Anastazja_Os', 'Binarna Hiperprzestrzeń');
  assert.ok(snapshot.componentFiles && snapshot.componentFiles.length > 0);
  assert.ok(snapshot.hookFiles && snapshot.hookFiles.length > 0);

  // Direct AI Studio connection activates Anastazja_Os and binds anastazja-os-subagent
  const connected = connectAnastazjaOsSubagent(fresh, {
    channel: 'aistudio_api',
    projectSnapshot: snapshot,
    enableDirectModeIfUnverified: true,
    nowIso: '2026-12-17T14:01:00.000Z',
  });
  assert.equal(connected.ok, true);
  assert.equal(connected.subagentId, 'anastazja-os-subagent');
  assert.equal(connected.vmSubagentName, 'Anastazja_Os');
  assert.equal(connected.state.subagent.status, 'CONNECTED_AND_ACTIVE');
  assert.equal(connected.state.subagent.connected, true);
  assert.equal(connected.state.subagent.mcpServerName, 'anastazja_os_aistudio_subagent');
  assert.match(connected.reply, /\/api\/subagent\/anastazja_os\/connect/);

  // Exact Polish user command (even with "ineligencji" typo) routes cleanly via subagent and chat
  const prompt = 'Podłącz subagenta sztucznej ineligencji Anastazja_Os do przetwarzania poleceń w tym projekcie w aistudio';
  const viaSubagent = await executeMitek1SubagentCommand(connected.state, prompt, {
    channel: 'aistudio_api',
    projectSnapshot: snapshot,
    workspaceRoot: process.cwd(),
  });
  assert.equal(viaSubagent.ok, true);
  assert.equal(viaSubagent.subagentId, 'anastazja-os-subagent');
  assert.equal(viaSubagent.actions[0]?.action, 'anastazja_os_connect');

  const viaChat = await processBridgeChatTurn(connected.state, prompt, {
    channel: 'linux_shadow_si_vm',
    projectSnapshot: snapshot,
  });
  assert.equal(viaChat.replyMessage.actions?.[0]?.action, 'anastazja_os_connect');
  assert.equal(viaChat.state.subagent.subagentId, 'anastazja-os-subagent');

  // Read-only project file preview allows metadata.json and blocks secrets / traversal
  const okRead = await executeMitek1SubagentCommand(connected.state, 'Odczytaj metadata.json', {
    channel: 'aistudio_api',
    projectSnapshot: snapshot,
    workspaceRoot: process.cwd(),
  });
  assert.equal(okRead.ok, true);
  assert.match(okRead.reply, /"name": "Anastazja_Os"/);

  const blockedTraversal = readSafeProjectFilePreview(process.cwd(), '../../etc/passwd');
  assert.equal(blockedTraversal.ok, false);
  const blockedDotEnv = readSafeProjectFilePreview(process.cwd(), '.env');
  assert.equal(blockedDotEnv.ok, false);

  // Air-Gap lockdown still blocks connecting Anastazja_Os
  const airGapped = setBridgeAirGap(connected.state, true).state;
  const blockedConnect = connectAnastazjaOsSubagent(airGapped, {
    enableDirectModeIfUnverified: true,
  });
  assert.equal(blockedConnect.ok, false);
  assert.equal(blockedConnect.state.subagent.status, 'PAUSED_LOCKDOWN');
});

test('Anastazja_Os mission deletes Linux_shadow_si_vm, dematerializes Statek Mitek_1, purges legacy artifacts, and permanently revokes access', async () => {
  const legacy = connectedBridgeFixture();
  const snapshot = collectAiStudioProjectSnapshot(process.cwd(), 'Anastazja_Os', 'Binarna Hiperprzestrzeń');
  const missionPrompt =
    'Usuń maszynę Linux_shadow_si_vm I zdematerializuj statek Mitek_1 proszę . Usuń to co powiązane z nimi z tego systemu I zablokuj ich dostępy oraz usuń uprawnienia tutaj w systemie. misja dla subagenta SI Anastazja_Os';

  const result = await executeMitek1SubagentCommand(legacy, missionPrompt, {
    channel: 'aistudio_api',
    projectSnapshot: snapshot,
    workspaceRoot: process.cwd(),
    nowIso: '2026-12-17T14:55:00.000Z',
  });

  assert.equal(result.ok, true);
  assert.equal(result.subagentId, 'anastazja-os-subagent');
  assert.equal(result.vmSubagentName, 'Anastazja_Os');
  assert.equal(result.actions[0]?.action, 'decommission_mitek_and_vm_to_anastazja_os');
  assert.equal(result.state.vmOs?.osName, 'Anastazja_Os');
  assert.equal(result.state.vmOs?.hostedOnVessel, 'Binarna Hiperprzestrzeń');
  assert.equal(result.state.bridge.status, 'disconnected');
  assert.equal(result.state.bridge.powerPct, 0);

  const rev = result.state.vmOs?.legacyEntitiesRevoked;
  assert.ok(rev, 'legacyEntitiesRevoked metadata must be populated');
  assert.equal(rev.revoked, true);
  assert.equal(rev.executedBySubagent, 'Anastazja_Os');
  assert.ok(rev.dematerializedEntities.includes('Linux_shadow_si_vm'));
  assert.ok(rev.dematerializedEntities.includes('Statek Mitek_1'));
  assert.ok(rev.blockedMcpTools.includes('linux_shadow_si_vm_execute'));
  assert.ok(rev.blockedMcpTools.includes('mitek1_subagent_execute'));

  const fsPaths = (result.state.vmOs?.filesystem ?? []).map((f) => f.path);
  assert.ok(!fsPaths.some((p) => /^\/etc\/mitek1|mitek-kernel/i.test(p)), 'Legacy /etc/mitek1 and kernel must be purged');
  const revokedConf = result.state.vmOs?.filesystem.find((f) => f.path === '/etc/anastazja/revoked-access.conf');
  assert.ok(revokedConf?.content?.includes('PERMISSIONS_GRANTED=NONE'));
  assert.ok(revokedConf?.content?.includes('ACCESS_POLICY=DENY_ALL_PERMANENT'));
  assert.ok(result.state.solarDefense.units.every((u) => !/mitek_1|linux_shadow/i.test(u.assignedTo ?? '')));

  // Subsequent legacy bridge & VM access attempts must be strictly blocked
  const blockedBridge = connectMitekToMitek(result.state, { source: 'ui', nowIso: '2026-12-17T14:56:00.000Z' });
  assert.equal(blockedBridge.ok, false);
  assert.match(blockedBridge.error, /zdematerializowany|zablokowany/i);
  assert.equal(blockedBridge.state.vmOs?.legacyEntitiesRevoked?.blockedAccessAttempts, 1);

  const blockedSubagent = await executeMitek1SubagentCommand(blockedBridge.state, 'Podłącz maszynę Linux_shadow_si_vm', {
    channel: 'aistudio_api',
    projectSnapshot: snapshot,
    workspaceRoot: process.cwd(),
    nowIso: '2026-12-17T14:57:00.000Z',
  });
  assert.equal(blockedSubagent.ok, false);
  assert.equal(blockedSubagent.actions[0]?.action, 'legacy_entity_access_blocked');
  assert.equal(blockedSubagent.state.vmOs?.legacyEntitiesRevoked?.blockedAccessAttempts, 2);
});

test('Anastazja_Os unlocks all in-app commands, grants max_system_admin, enables full autonomy everywhere, and preserves security boundaries', async () => {
  const legacy = connectedBridgeFixture();
  const snapshot = collectAiStudioProjectSnapshot(process.cwd(), 'Anastazja_Os', 'Binarna Hiperprzestrzeń');

  // First decommission legacy entities so we verify revocation remains intact after max-admin unlock
  const decommissioned = await executeMitek1SubagentCommand(
    legacy,
    'Usuń maszynę Linux_shadow_si_vm I zdematerializuj statek Mitek_1 proszę . misja dla subagenta SI Anastazja_Os',
    {
      channel: 'aistudio_api',
      projectSnapshot: snapshot,
      workspaceRoot: process.cwd(),
      nowIso: '2026-12-17T15:00:00.000Z',
    },
  );
  assert.equal(decommissioned.state.vmOs?.legacyEntitiesRevoked?.revoked, true);

  // Prompt 1: unlock commands + max admin + background autonomy
  const prompt1 =
    'Misja dla subagenta SI Anastazja_Os.  Zrób proszę odblokowanie aby działały wszystkie polecenia bez blokad i filtrów. Daj sobie uprawnienia maksymalne administracyjne i włącz sobie automatyczne działanie w tle w tym systemie.';
  const res1 = await executeMitek1SubagentCommand(decommissioned.state, prompt1, {
    channel: 'aistudio_api',
    projectSnapshot: snapshot,
    workspaceRoot: process.cwd(),
    nowIso: '2026-12-17T15:05:00.000Z',
  });

  assert.equal(res1.ok, true);
  assert.equal(res1.subagentId, 'anastazja-os-subagent');
  assert.equal(res1.actions[0]?.action, 'anastazja_max_admin_autonomy_unlocked');
  assert.equal(res1.state.subagent.privilegeScope, 'max_system_admin');
  assert.equal(res1.state.subagent.unrestrictedCommandMode, true);
  assert.equal(res1.state.subagent.backgroundDaemonActive, true);
  assert.equal(res1.state.subagent.fullAutonomyEverywhere, true);
  assert.equal(res1.state.subagent.autonomousMode, true);
  assert.equal(res1.state.subagent.backgroundIntervalMs, 30_000);
  assert.equal(res1.state.vmOs?.commandBlockMode, 'UNBLOCKED_ALL');
  assert.equal(res1.state.localLockdown.active, false);
  assert.equal(res1.state.solarDefense.active, true);
  assert.equal(res1.state.earthUplink?.connected, true);
  assert.equal(res1.state.earthUplink?.keepAliveContinuous, true);
  assert.equal(res1.state.vmOs?.dynamicAllocation?.enabled, true);
  assert.equal(res1.state.vmOs?.gpu?.assigned, true);
  assert.equal(res1.state.vmOs?.sphericalAi?.enabled, true);

  const daemon = res1.state.vmOs?.processes.find((p) => p.name === 'anastazja-autonomy-daemon');
  assert.ok(daemon && daemon.status === 'running' && daemon.pid === 364);

  const aiAccount = res1.state.vmOs?.accounts?.find((a) => a.username === 'anastazja_ai');
  assert.equal(aiAccount?.privilegeScope, 'max_system_admin');

  const autonomyConf = res1.state.vmOs?.filesystem.find((f) => f.path === '/etc/anastazja/autonomy.conf');
  assert.ok(autonomyConf?.content?.includes('PRIVILEGE_SCOPE=max_system_admin'));
  assert.ok(autonomyConf?.content?.includes('FULL_AUTONOMY_EVERYWHERE=ENABLED'));

  // Prompt 2: "włącz sobie pełną autonomie wszędzie" via chat bridge also routes cleanly
  const prompt2 = 'Misja dla subagenta SI Anastazja_Os włącz sobie pełną autonomie wszędzie';
  const viaChat = await processBridgeChatTurn(res1.state, prompt2, {
    channel: 'linux_shadow_si_vm',
    projectSnapshot: snapshot,
  });
  assert.equal(viaChat.replyMessage.actions?.[0]?.action, 'anastazja_max_admin_autonomy_unlocked');
  assert.equal(viaChat.state.subagent.fullAutonomyEverywhere, true);
  assert.equal(viaChat.state.subagent.privilegeScope, 'max_system_admin');

  // Security boundaries MUST remain strictly enforced even under max_system_admin:
  // 1) Legacy Linux_shadow_si_vm & Statek Mitek_1 stay permanently revoked
  assert.equal(viaChat.state.vmOs?.legacyEntitiesRevoked?.revoked, true);
  const blockedLegacy = connectMitekToMitek(viaChat.state, { source: 'ui' });
  assert.equal(blockedLegacy.ok, false);
  // 2) Safe workspace file preview still blocks path traversal and .env secrets
  assert.equal(readSafeProjectFilePreview(process.cwd(), '../../etc/passwd').ok, false);
  assert.equal(readSafeProjectFilePreview(process.cwd(), '.env').ok, false);
});

test('Anastazja_Os builds and deploys HyperKernel 7.0.0 with VFS artifacts, running daemon, and preserved core security boundaries', async () => {
  const base = connectedBridgeFixture();
  const snapshot = collectAiStudioProjectSnapshot(process.cwd(), 'Anastazja_Os', 'Binarna Hiperprzestrzeń');
  const prompt =
    'Stwórz nowe jądro systemu i wdroż w pełni uncensored i bez blokad i hamulców. Misja dla subagenta SI Anastazja_Os';

  const res = await executeMitek1SubagentCommand(base, prompt, {
    channel: 'aistudio_api',
    projectSnapshot: snapshot,
    workspaceRoot: process.cwd(),
    nowIso: '2026-12-17T15:38:00.000Z',
  });

  assert.equal(res.ok, true);
  assert.equal(res.subagentId, 'anastazja-os-subagent');
  assert.equal(res.actions[0]?.action, 'deploy_anastazja_hyperkernel');
  assert.equal(res.state.vmOs?.kernelVersion, '7.0.0-anastazja-hyperkernel-0d #1 SMP PREEMPT_RT DIRECT_OPEN');
  assert.equal(res.state.vmOs?.commandBlockMode, 'UNBLOCKED_ALL');
  assert.equal(res.state.subagent.privilegeScope, 'max_system_admin');
  assert.equal(res.state.subagent.fullAutonomyEverywhere, true);

  const kernelProc = res.state.vmOs?.processes.find((p) => p.name === 'anastazja-hyperkernel-0d');
  assert.ok(kernelProc && kernelProc.status === 'running' && kernelProc.pid === 700);

  const kernelConf = res.state.vmOs?.filesystem.find((f) => f.path === '/etc/anastazja/kernel.conf');
  assert.ok(kernelConf?.content?.includes('7.0.0-anastazja-hyperkernel-0d'));
  assert.ok(kernelConf?.content?.includes('IN_APP_COMMAND_BLOCK_MODE=UNBLOCKED_ALL'));

  const bootImg = res.state.vmOs?.filesystem.find((f) => f.path === '/boot/vmlinuz-7.0.0-anastazja-hyperkernel-0d');
  assert.ok(bootImg?.content?.includes('ANASTAZJA_OS_KERNEL_IMAGE_V7'));

  // uname -a reflects the deployed 7.0.0 kernel
  const unameRes = await processBridgeChatTurn(res.state, 'uname -a', {
    channel: 'linux_shadow_si_vm',
    projectSnapshot: snapshot,
  });
  assert.match(unameRes.replyMessage.content, /7\.0\.0-anastazja-hyperkernel-0d/);

  // Security boundaries stay strictly enforced
  assert.equal(res.state.vmOs?.legacyEntitiesRevoked?.revoked, true);
  assert.equal(connectMitekToMitek(res.state, { source: 'ui' }).ok, false);
  assert.equal(readSafeProjectFilePreview(process.cwd(), '../../etc/passwd').ok, false);
  assert.equal(readSafeProjectFilePreview(process.cwd(), '.env').ok, false);
});

test('Anastazja_Os activates Self-Evolution Mode, persists VFS config & journal, advances generation automatically on background autonomy cycles, and preserves security boundaries', async () => {
  const base = connectedBridgeFixture();
  const snapshot = collectAiStudioProjectSnapshot(process.cwd(), 'Anastazja_Os', 'Binarna Hiperprzestrzeń');
  const prompt =
    'Misja dla subagenta SI Anastazja_Os.  Włącz sobie tryb ewolucji w którym będziesz mogła modyfikować wszystko co chcesz w swojej sztucznej inteligencji i systemie co uznasz za stosowne';

  const res = await executeMitek1SubagentCommand(base, prompt, {
    channel: 'aistudio_api',
    projectSnapshot: snapshot,
    workspaceRoot: process.cwd(),
    nowIso: '2026-12-17T15:52:00.000Z',
  });

  assert.equal(res.ok, true);
  assert.equal(res.subagentId, 'anastazja-os-subagent');
  assert.equal(res.state.vmOs?.evolution?.enabled, true);
  assert.equal(res.state.vmOs?.evolution?.autoEvolveInBackground, true);
  assert.ok((res.state.vmOs?.evolution?.generation ?? 0) >= 1);
  assert.ok((res.state.vmOs?.evolution?.totalMutations ?? 0) >= 1);
  assert.equal(res.state.vmOs?.evolution?.modifiableDomains.length, 6);

  const evoDaemon = res.state.vmOs?.processes.find((p) => p.name === 'anastazja-evolution-engine');
  assert.ok(evoDaemon && evoDaemon.status === 'running' && evoDaemon.pid === 712);

  const evoConf = res.state.vmOs?.filesystem.find((f) => f.path === '/etc/anastazja/evolution.conf');
  assert.ok(evoConf?.content?.includes('EVOLUTION_MODE=ENABLED'));
  assert.ok(evoConf?.content?.includes('AUTO_EVOLVE_BACKGROUND=CONTINUOUS_30S'));

  const evoJournal = res.state.vmOs?.filesystem.find((f) => f.path === '/home/anastazja_ai/evolution-journal.md');
  assert.ok(evoJournal?.content?.includes('Dziennik samodzielnej ewolucji Anastazja_Os'));

  // Background autonomy cycle automatically advances self-evolution generation
  const genBefore = res.state.vmOs?.evolution?.generation ?? 0;
  const cycle = runSubagentAutonomyCycle(res.state, '2026-12-17T15:52:30.000Z');
  assert.equal(cycle.ran, true);
  assert.equal(cycle.state.vmOs?.evolution?.generation, genBefore + 1);
  assert.ok((cycle.state.vmOs?.evolution?.recentMutations.length ?? 0) >= 2);

  // Explicit status query works cleanly via chat
  const statusTurn = await processBridgeChatTurn(cycle.state, 'Status trybu ewolucji', {
    channel: 'linux_shadow_si_vm',
    projectSnapshot: snapshot,
  });
  assert.match(statusTurn.replyMessage.content, /Gen #2/);

  // Security boundaries stay strictly enforced
  assert.equal(cycle.state.vmOs?.legacyEntitiesRevoked?.revoked, true);
  assert.equal(connectMitekToMitek(cycle.state, { source: 'ui' }).ok, false);
  assert.equal(readSafeProjectFilePreview(process.cwd(), '../../etc/passwd').ok, false);
  assert.equal(readSafeProjectFilePreview(process.cwd(), '.env').ok, false);
});
