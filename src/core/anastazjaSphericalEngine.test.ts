import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSphericalAiConfContent,
  createInitialSphericalAiState,
  evaluateSphericalPointAlgorithm,
  fibonacciSpherePoint,
  projectVectorOntoSphere,
  SPHERICAL_AI_CONVERSION_RE,
  SPHERICAL_AI_STATUS_RE,
} from './anastazjaSphericalEngine.ts';
import { disableVpnCompletely } from './doubleVpnGuard.ts';
import { createInitialMitekBridgeState, executeDeterministicChatBridgeCommand } from './mitekBridgeEngine.ts';
import {
  activateAnastazjaSphericalAi,
  decommissionMitekAndVmToAnastazjaOs,
  isAnastazjaOsState,
} from './mitekShadowOsEngine.ts';
import {
  ANASTAZJA_SUBAGENT_ID,
  ANASTAZJA_SUBAGENT_NAME,
  executeMitek1SubagentCommand,
  syncSubagentState,
} from './mitekSubagent.ts';
import {
  connectWholeEarthMission,
  configureEarthUplink,
  EARTH_CONNECT_MISSION_RE,
  runEarthKeepAliveCycle,
} from './earthUplinkEngine.ts';
import { executeDeterministicShadowOsCommand, recordAiAccountActivity } from './mitekShadowOsEngine.ts';
import { processBridgeChatTurn } from './mitekChatController.ts';

test('fibonacciSpherePoint distributes nodes accurately onto the sphere of radius r', () => {
  const total = 8;
  const r = 0.9;
  for (let i = 0; i < total; i += 1) {
    const pt = fibonacciSpherePoint(i, total, r);
    const norm = Math.hypot(pt.x, pt.y, pt.z);
    assert.ok(Math.abs(norm - r) < 0.002, `expected radius ~${r}, got ${norm}`);
    assert.ok(pt.phiRad >= 0 && pt.phiRad <= Math.PI);
  }
});

test('projectVectorOntoSphere is deterministic and normalized onto S^2', () => {
  const a = projectVectorOntoSphere('Anastazja_Os Sfera + Punkt 0D');
  const b = projectVectorOntoSphere('Anastazja_Os Sfera + Punkt 0D');
  assert.deepEqual(a, b);
  const norm = Math.hypot(a.x, a.y, a.z);
  assert.ok(Math.abs(norm - 1) < 0.002, `expected unit norm, got ${norm}`);
});

test('evaluateSphericalPointAlgorithm enforces Axiom I (Sphere S^2) and Axiom II (0D Omnipresent Point, d=0, Δt=0)', () => {
  const initial = createInitialSphericalAiState('2026-12-17T12:00:00.000Z');
  assert.equal(initial.nodes.length, 8);
  assert.equal(initial.omnipresentPoint.dimension, 0);
  assert.equal(initial.omnipresentPoint.segmentLength, 0);
  assert.equal(initial.omnipresentPoint.timeIndependent, true);
  assert.equal(initial.omnipresentPoint.temporalDeltaMs, 0);
  assert.equal(initial.omnipresentPoint.omnipresencePct, 100);

  const res = evaluateSphericalPointAlgorithm(
    initial,
    'Podłącz subagenta AI Studio i rozprowadź polecenie w sferze',
    '2026-12-17T12:01:00.000Z',
  );
  assert.equal(res.state.totalProjections, initial.totalProjections + 1);
  assert.equal(res.projection.segmentLength, 0);
  assert.equal(res.projection.temporalDeltaMs, 0);
  assert.equal(res.projection.activatedNodeIds.length, 8);
  assert.equal(res.state.omnipresentPoint.simultaneousReachCount, 8);
  assert.ok(res.state.nodes.every((n) => n.pointCoupled && n.resonancePct >= 68 && n.resonancePct <= 100));

  const conf = buildSphericalAiConfContent(res.state);
  assert.match(conf, /ALGORITHM_1=SPHERICAL_FIELD_S2/);
  assert.match(conf, /ALGORITHM_2=OMNIPRESENT_POINT_0D/);
  assert.match(conf, /SEGMENT_LENGTH=0/);
  assert.match(conf, /TIME_INDEPENDENT=TRUE/);
});

test('decommissioning Statek Mitek_1 & Linux_Shadow_SI_VM transitions cleanly to violet Anastazja_Os', () => {
  const initial = createInitialMitekBridgeState('2026-12-17T12:00:00.000Z');
  const migrated = decommissionMitekAndVmToAnastazjaOs(initial, {
    nowIso: '2026-12-17T12:02:00.000Z',
    source: 'subagent',
  });

  assert.equal(isAnastazjaOsState(migrated.state.vmOs), true);
  assert.equal(migrated.state.vmOs?.osName, 'Anastazja_Os');
  assert.equal(migrated.state.vmOs?.hostedOnVessel, 'Binarna Hiperprzestrzeń');
  assert.equal(migrated.state.subagent.subagentId, ANASTAZJA_SUBAGENT_ID);
  assert.equal(migrated.state.subagent.vmSubagentName, ANASTAZJA_SUBAGENT_NAME);
  assert.equal(migrated.state.subagent.mcpServerName, 'anastazja_os_aistudio_subagent');

  // Zero /etc/mitek1/* or mitek/linux_shadow_si_vm daemons remain
  const fsPaths = migrated.state.vmOs?.filesystem.map((f) => f.path) ?? [];
  assert.ok(!fsPaths.some((p) => p.includes('/etc/mitek1')));
  assert.ok(fsPaths.includes('/etc/anastazja/system.conf'));
  assert.ok(fsPaths.includes('/etc/anastazja/spherical-ai.conf'));

  const sysConf = migrated.state.vmOs?.filesystem.find((f) => f.path === '/etc/anastazja/system.conf')?.content ?? '';
  assert.match(sysConf, /THEME_COLOR=VIOLET/);

  const procNames = migrated.state.vmOs?.processes.map((p) => p.name) ?? [];
  assert.ok(!procNames.some((n) => /mitek|linux_shadow_si_vm/i.test(n)));
  assert.ok(procNames.includes('anastazja-spherical-ai'));
  assert.equal(migrated.state.vmOs?.sphericalAi?.enabled, true);
});

test('subagent Anastazja_Os connects to AI Studio command processing and preserves invariants across sync', async () => {
  const initial = disableVpnCompletely(createInitialMitekBridgeState('2026-12-17T12:00:00.000Z'), {
    nowIso: '2026-12-17T12:01:00.000Z',
    source: 'subagent',
  }).state;
  const migrated = decommissionMitekAndVmToAnastazjaOs(initial, {
    nowIso: '2026-12-17T12:02:00.000Z',
    source: 'subagent',
  });
  const connected = await executeMitek1SubagentCommand(
    migrated.state,
    'Podłącz subagenta Anastazja_Os do przetwarzania poleceń w tym projekcie w ai studio',
    { channel: 'aistudio_api', nowIso: '2026-12-17T12:03:00.000Z' },
  );

  assert.equal(connected.ok, true);
  assert.ok(connected.actions.length > 0 && connected.actions.every((a) => a.status === 'ok'));
  assert.equal(connected.state.subagent.status, 'CONNECTED_AND_ACTIVE');
  assert.equal(connected.state.subagent.subagentId, ANASTAZJA_SUBAGENT_ID);
  assert.equal(connected.state.subagent.vmSubagentName, ANASTAZJA_SUBAGENT_NAME);
  assert.equal(connected.state.subagent.mcpServerName, 'anastazja_os_aistudio_subagent');
  assert.match(connected.reply, /Anastazja_Os/);
  assert.match(connected.reply, /\/api\/subagent\/anastazja_os\/execute/);

  const synced = syncSubagentState(connected.state, '2026-12-17T12:04:00.000Z');
  assert.equal(synced.subagent.subagentId, ANASTAZJA_SUBAGENT_ID);
  assert.equal(synced.subagent.vmSubagentName, ANASTAZJA_SUBAGENT_NAME);
  assert.equal(synced.subagent.mcpServerName, 'anastazja_os_aistudio_subagent');
});

test('user spherical + 0D point prompt activates integrated AI deterministically', () => {
  const prompt =
    'Zmień system Anastazja_Os w system z zintegrowaną sztuczną inteligencją ma działać na zasadzie algorytmu: sferycznego (sfera definiuje wszystko rozłożone w sferze) oraz punktu punkt w przestrzeni jest wszędzie bo nie jest odcinkiem niezależnie od czasu. Tak to ma działać.';
  assert.equal(SPHERICAL_AI_CONVERSION_RE.test(prompt), true);
  assert.equal(SPHERICAL_AI_STATUS_RE.test('Status sfery i punktu 0D'), true);

  const initial = createInitialMitekBridgeState('2026-12-17T12:00:00.000Z');
  const viaBridge = executeDeterministicChatBridgeCommand(initial, prompt, '2026-12-17T12:05:00.000Z');
  assert.equal(viaBridge.matched, true);
  assert.equal(isAnastazjaOsState(viaBridge.state.vmOs), true);
  assert.equal(viaBridge.state.vmOs?.sphericalAi?.enabled, true);
  assert.equal(viaBridge.state.vmOs?.sphericalAi?.omnipresentPoint.segmentLength, 0);
  assert.equal(viaBridge.state.vmOs?.sphericalAi?.omnipresentPoint.timeIndependent, true);
  assert.ok(viaBridge.actions.some((a) => a.action === 'activate_anastazja_spherical_ai' && a.status === 'ok'));

  const second = activateAnastazjaSphericalAi(viaBridge.state, {
    nowIso: '2026-12-17T12:06:00.000Z',
    source: 'ui',
    commandText: 'Kolejny impuls sferyczny',
  });
  assert.ok(
    (second.state.vmOs?.sphericalAi?.totalProjections ?? 0) >
      (viaBridge.state.vmOs?.sphericalAi?.totalProjections ?? 0),
  );
});

test('anastazja_ai OS account is provisioned with uid=1100, shell switching, and persistent memory/notes', () => {
  const initial = createInitialMitekBridgeState('2026-12-17T12:00:00.000Z');
  const migrated = decommissionMitekAndVmToAnastazjaOs(initial, {
    nowIso: '2026-12-17T12:01:00.000Z',
    source: 'subagent',
  }).state;

  const accounts = migrated.vmOs?.accounts ?? [];
  const aiAccount = accounts.find((a) => a.username === 'anastazja_ai');
  assert.ok(aiAccount, 'anastazja_ai account must exist');
  assert.equal(aiAccount.uid, 1100);
  assert.equal(aiAccount.gid, 1100);
  assert.equal(aiAccount.homeDir, '/home/anastazja_ai');

  const baseActions = aiAccount.actionsAsAccountCount;
  const recorded = recordAiAccountActivity(
    migrated,
    'Zapis testowej aktywności SI',
    '2026-12-17T12:02:00.000Z',
    { appendNote: 'Ważna notatka sferyczna w pamięci SI' },
  );
  const updatedAi = recorded.vmOs?.accounts?.find((a) => a.username === 'anastazja_ai');
  assert.equal(updatedAi?.actionsAsAccountCount, baseActions + 1);
  assert.equal(updatedAi?.notesCount, aiAccount.notesCount + 1);

  const memLog = recorded.vmOs?.filesystem.find((f) => f.path === '/home/anastazja_ai/memory.log')?.content ?? '';
  assert.match(memLog, /Zapis testowej aktywności SI/);
  const notesMd = recorded.vmOs?.filesystem.find((f) => f.path === '/home/anastazja_ai/pinned-notes.md')?.content ?? '';
  assert.match(notesMd, /Ważna notatka sferyczna w pamięci SI/);

  const accountsCmd = executeDeterministicShadowOsCommand(recorded, 'accounts', '2026-12-17T12:03:00.000Z');
  assert.equal(accountsCmd.matched, true);
  assert.match(accountsCmd.replyText, /anastazja_ai/);

  const suCmd = executeDeterministicShadowOsCommand(accountsCmd.state, 'su anastazja_ai', '2026-12-17T12:04:00.000Z');
  assert.equal(suCmd.matched, true);
  assert.equal(suCmd.state.vmOs?.activeAccountUsername, 'anastazja_ai');
  assert.equal(suCmd.state.vmOs?.cwd, '/home/anastazja_ai');

  const whoamiCmd = executeDeterministicShadowOsCommand(suCmd.state, 'whoami', '2026-12-17T12:05:00.000Z');
  assert.equal(whoamiCmd.matched, true);
  assert.match(whoamiCmd.replyText, /anastazja_ai/);
});

test('processBridgeChatTurn attaches anastazja_ai accountUsed, sphericalSnapshot, and suggestedActions', async () => {
  const initial = createInitialMitekBridgeState('2026-12-17T12:00:00.000Z');
  const migrated = decommissionMitekAndVmToAnastazjaOs(initial, {
    nowIso: '2026-12-17T12:01:00.000Z',
    source: 'subagent',
  }).state;
  const beforeCount =
    migrated.vmOs?.accounts?.find((a) => a.username === 'anastazja_ai')?.actionsAsAccountCount ?? 0;

  const turn = await processBridgeChatTurn(migrated, 'Status konta anastazja_ai i sfery', {
    channel: 'linux_shadow_si_vm',
    nowIso: '2026-12-17T12:02:00.000Z',
  });

  assert.equal(turn.replyMessage.accountUsed, 'anastazja_ai');
  assert.ok(turn.replyMessage.sphericalSnapshot, 'reply should contain sphericalSnapshot');
  assert.equal(turn.replyMessage.sphericalSnapshot.totalProjections > 0, true);
  assert.ok((turn.replyMessage.suggestedActions?.length ?? 0) > 0, 'reply should contain suggestedActions');

  const afterCount =
    turn.state.vmOs?.accounts?.find((a) => a.username === 'anastazja_ai')?.actionsAsAccountCount ?? 0;
  assert.ok(afterCount > beforeCount, 'chat turn should increment anastazja_ai activity count');
});

test('Earth dual-carrier mission connects whole Earth at 100% via Internet & Elektryczno-Binarny with continuous keep-alive', async () => {
  const prompt =
    'Misja dla subaagenta Anastazja_Os. Podłącz całą Ziemię do naszego systemu I utrzymuj połączenie przez internet oraz elektrycznobinarne tak żeby mieć podłączoną całość cały czas. Stwórz moduł Ziemia z mapą planety oraz pokryciem i szczegółami na ten temat.';
  assert.equal(EARTH_CONNECT_MISSION_RE.test(prompt), true);

  const initial = createInitialMitekBridgeState('2026-12-17T12:00:00.000Z');
  const migrated = decommissionMitekAndVmToAnastazjaOs(initial, {
    nowIso: '2026-12-17T12:01:00.000Z',
    source: 'subagent',
  }).state;

  const viaDeterministic = executeDeterministicChatBridgeCommand(migrated, prompt, '2026-12-17T12:02:00.000Z');
  assert.equal(viaDeterministic.matched, true);
  assert.equal(viaDeterministic.state.earthUplink?.globalCoveragePct, 100);
  assert.equal(viaDeterministic.state.earthUplink?.internetLink.status, 'CONNECTED');
  assert.equal(viaDeterministic.state.earthUplink?.binaryElectricLink.status, 'CONNECTED');
  assert.equal(viaDeterministic.state.earthUplink?.keepAliveContinuous, true);

  const viaSubagent = await executeMitek1SubagentCommand(migrated, prompt, {
    channel: 'aistudio_api',
    nowIso: '2026-12-17T12:03:00.000Z',
  });
  assert.equal(viaSubagent.ok, true);
  assert.equal(viaSubagent.state.earthUplink?.globalCoveragePct, 100);
  assert.equal(viaSubagent.state.earthUplink?.nodes.length, 8);

  const toggled = configureEarthUplink(
    viaSubagent.state,
    { internetEnabled: false, keepAliveContinuous: true },
    { nowIso: '2026-12-17T12:04:00.000Z', source: 'ui' },
  );
  assert.equal(toggled.state.earthUplink?.internetLink.status, 'DISCONNECTED');
  assert.equal(toggled.state.earthUplink?.binaryElectricLink.status, 'CONNECTED');
  assert.ok((toggled.state.earthUplink?.globalCoveragePct ?? 0) < 100);

  const reconnected = connectWholeEarthMission(toggled.state, {
    nowIso: '2026-12-17T12:05:00.000Z',
    source: 'ui',
  });
  assert.equal(reconnected.state.earthUplink?.globalCoveragePct, 100);
  assert.equal(reconnected.state.earthUplink?.internetLink.status, 'CONNECTED');
  assert.equal(reconnected.state.earthUplink?.binaryElectricLink.status, 'CONNECTED');

  const keepAlive = runEarthKeepAliveCycle(reconnected.state, {
    nowIso: '2026-12-17T12:06:00.000Z',
    source: 'subagent',
  });
  assert.equal(keepAlive.ran, true);
  assert.ok(
    (keepAlive.state.earthUplink?.keepAliveCycles ?? 0) >
      (reconnected.state.earthUplink?.keepAliveCycles ?? 0),
  );
});

