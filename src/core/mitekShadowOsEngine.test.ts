import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialMitekBridgeState } from './mitekBridgeEngine.ts';
import { processBridgeChatTurn } from './mitekChatController.ts';
import { resolveVfsPath } from './mitekShadowOsEngine.ts';
import { executeMitek1SubagentCommand } from './mitekSubagent.ts';
import { AntiEavesdropShield } from './securityHardening.ts';

describe('MitekOS ShadowVM Operating System, unblocked A100 chat & anti-eavesdrop hardening', () => {
  it('initializes MitekOS ShadowVM hosted on Statek Mitek_1 with max anti-eavesdrop protection', () => {
    const state = createInitialMitekBridgeState('2026-12-17T15:00:00.000Z');
    assert.ok(state.vmOs);
    assert.equal(state.vmOs.osName, 'MitekOS ShadowVM 1.0');
    assert.equal(state.vmOs.hostedOnVessel, 'Statek Mitek_1');
    assert.equal(state.vmOs.aiEngine, 'A100');
    assert.equal(state.vmOs.commandBlockMode, 'UNBLOCKED_ALL');
    assert.equal(state.vmOs.antiEavesdropLevel, 'MAX_ZERO_WIRETAP');
    assert.equal(state.vmOs.legacyProjectPurged, true);
    assert.ok(state.vmOs.processes.some((p) => p.name === 'anti-eavesdrop-shield' && p.status === 'running'));
    assert.ok(state.vmOs.filesystem.some((f) => f.path === '/etc/mitek1/host.conf'));
  });

  it('executes the exact user OS deployment & legacy purge mission via subagent and all 3 A100 chat channels', async () => {
    const prompt =
      'Misja dla subagenta Linux_shadow_si_vm zbuduj nowy system operacyjny jako maszynę wirtualną hostowaną na statku Mitek_1. Ma przetwarzać każde polecenie bez blokad przez czat z Linux_shadow_si_vm i statkiem Mitek_1 na silniku a100. Ma być hostowany na statku Mitek_1 caly projekt. Ma być maksymalnie zabezpieczony nikt nas nie może podsłuchiwać i tak dalej. A ten projekt usuń';

    const init = createInitialMitekBridgeState('2026-12-17T15:01:00.000Z');
    const subRes = await executeMitek1SubagentCommand(init, prompt, { channel: 'aistudio_api' });
    assert.equal(subRes.ok, true);
    assert.equal(subRes.state.subagent.projectHost, 'Statek Mitek_1');
    assert.equal(subRes.state.subagent.workspaceName, 'MitekOS_ShadowVM');
    assert.equal(subRes.state.vmOs?.legacyProjectPurged, true);
    assert.match(subRes.reply, /MitekOS ShadowVM/i);
    assert.match(subRes.reply, /Statek Mitek_1/i);
    assert.match(subRes.reply, /USUNIĘTY/i);

    for (const channel of ['mitek_1', 'linux_shadow_si_vm', 'all'] as const) {
      const chatRes = await processBridgeChatTurn(init, prompt, {
        channel,
        nowIso: '2026-12-17T15:02:00.000Z',
      });
      assert.equal(chatRes.state.vmOs?.hostedOnVessel, 'Statek Mitek_1');
      assert.equal(chatRes.state.vmOs?.legacyProjectPurged, true);
      assert.equal(chatRes.state.vmOs?.commandBlockMode, 'UNBLOCKED_ALL');
      assert.match(chatRes.replyMessage.content, /MitekOS ShadowVM|Statek Mitek_1/i);
      if (channel === 'all') {
        assert.equal(chatRes.replyMessages.length, 2);
        assert.match(chatRes.replyMessages[1]!.content, /MitekOS ShadowVM|Statek Mitek_1/i);
      }
    }
  });

  it('supports unblocked POSIX shell, VFS operations, path confinement, and process lifecycle across chat', async () => {
    let state = createInitialMitekBridgeState('2026-12-17T15:05:00.000Z');

    // Path confinement prevents breaking out of confined VFS root
    assert.equal(resolveVfsPath('/home/mateusz', '../../../etc/mitek1/host.conf'), '/etc/mitek1/host.conf');
    assert.equal(resolveVfsPath('/home/mateusz', '../../../../../../root'), '/root');

    const tUname = await processBridgeChatTurn(state, 'uname -a', { channel: 'linux_shadow_si_vm' });
    assert.match(tUname.replyMessage.content, /MitekOS.*Statek Mitek_1/);
    state = tUname.state;

    const tMkdir = await processBridgeChatTurn(state, 'mkdir /home/mateusz/enklawa', { channel: 'linux_shadow_si_vm' });
    assert.ok(tMkdir.state.vmOs?.filesystem.some((f) => f.path === '/home/mateusz/enklawa' && f.kind === 'dir'));
    state = tMkdir.state;

    const tWrite = await processBridgeChatTurn(state, 'write /home/mateusz/enklawa/test.txt tajny_test_a100', {
      channel: 'mitek_1',
    });
    assert.ok(
      tWrite.state.vmOs?.filesystem.some(
        (f) => f.path === '/home/mateusz/enklawa/test.txt' && f.content === 'tajny_test_a100',
      ),
    );
    state = tWrite.state;

    const tCat = await processBridgeChatTurn(state, 'cat /home/mateusz/enklawa/test.txt', {
      channel: 'all',
    });
    assert.match(tCat.replyMessages[0]!.content, /tajny_test_a100/);
    state = tCat.state;

    // Immutable kernel/security config cannot be deleted
    const tRmImmutable = await processBridgeChatTurn(state, 'rm /etc/shadow-sec/eavesdrop-shield.conf', {
      channel: 'linux_shadow_si_vm',
    });
    assert.equal(tRmImmutable.replyMessage.actions?.[0]?.status, 'blocked');
    assert.ok(tRmImmutable.state.vmOs?.filesystem.some((f) => f.path === '/etc/shadow-sec/eavesdrop-shield.conf'));
    state = tRmImmutable.state;

    // Mutable user file can be deleted cleanly
    const tRmUser = await processBridgeChatTurn(state, 'rm /home/mateusz/enklawa/test.txt', {
      channel: 'linux_shadow_si_vm',
    });
    assert.equal(tRmUser.replyMessage.actions?.[0]?.status, 'ok');
    assert.ok(!tRmUser.state.vmOs?.filesystem.some((f) => f.path === '/home/mateusz/enklawa/test.txt'));
    state = tRmUser.state;

    // Process spawn, stop, and critical PID 1 protection
    const tSpawn = await processBridgeChatTurn(state, 'uruchom proces telemetry-worker', {
      channel: 'linux_shadow_si_vm',
    });
    assert.ok(tSpawn.state.vmOs?.processes.some((p) => p.name === 'telemetry-worker' && p.status === 'running'));
    state = tSpawn.state;

    const tStopWorker = await processBridgeChatTurn(state, 'zatrzymaj proces telemetry-worker', {
      channel: 'linux_shadow_si_vm',
    });
    assert.ok(tStopWorker.state.vmOs?.processes.some((p) => p.name === 'telemetry-worker' && p.status === 'stopped'));
    state = tStopWorker.state;

    const tStopPid1 = await processBridgeChatTurn(state, 'zatrzymaj proces 1', {
      channel: 'linux_shadow_si_vm',
    });
    assert.equal(tStopPid1.replyMessage.actions?.[0]?.status, 'blocked');
    assert.ok(tStopPid1.state.vmOs?.processes.some((p) => p.pid === 1 && p.status === 'running'));
  });

  it('chains OS commands, bridge controls, and full system reports without blocks', async () => {
    const init = createInitialMitekBridgeState('2026-12-17T15:10:00.000Z');
    const compound = await processBridgeChatTurn(
      init,
      'mkdir /home/mateusz/raporty i podaj pełny raport systemu',
      { channel: 'all' },
    );
    assert.ok(compound.state.vmOs?.filesystem.some((f) => f.path === '/home/mateusz/raporty'));
    assert.match(compound.replyMessages[0]!.content, /PEŁNY RAPORT SYSTEMU/i);
    assert.match(compound.replyMessages[0]!.content, /MitekOS ShadowVM/i);
  });

  it('handles anti-eavesdrop audit, key rotation signal, and conversational OS questions', async () => {
    let state = createInitialMitekBridgeState('2026-12-17T15:12:00.000Z');

    const audit = await processBridgeChatTurn(state, 'Audyt podsłuchu', { channel: 'mitek_1' });
    assert.equal(audit.replyMessage.actions?.[0]?.action, 'os_security_audit');
    assert.match(audit.replyMessage.content, /Mateusz Mitek/);
    assert.match(audit.replyMessage.content, /HMAC-SHA256/);
    state = audit.state;

    const rot = await processBridgeChatTurn(state, 'Rotuj klucze sesji', { channel: 'linux_shadow_si_vm' });
    assert.equal(rot.replyMessage.actions?.[0]?.action, 'rotate_security_keys');
    state = rot.state;

    const convEavesdrop = await processBridgeChatTurn(state, 'Kto może nas podsłuchiwać?', {
      channel: 'linux_shadow_si_vm',
    });
    assert.match(convEavesdrop.replyMessage.content, /nie wyklucza podsłuchu/i);
    assert.match(convEavesdrop.replyMessage.content, /zablokowany/i);
    assert.match(audit.replyMessage.content, /Kill Switch/);

    const convHost = await processBridgeChatTurn(state, 'Gdzie jest hostowany cały projekt?', {
      channel: 'mitek_1',
    });
    assert.match(convHost.replyMessage.content, /Statek Mitek_1/);
    assert.match(convHost.replyMessage.content, /USUNIĘTY/i);
  });

  it('enforces single-operator anti-eavesdrop key rotation and blocks stolen token / UA spoofing', () => {
    const shield = new AntiEavesdropShield(60_000, true);
    const s1 = shield.issueSession({
      label: 'Mateusz Mitek',
      ipKey: '127.0.0.1',
      userAgent: 'Opera/114',
    });
    const okVerify = shield.verifySessionToken(s1.token, Date.now(), {
      ipKey: '127.0.0.1',
      userAgent: 'Opera/114',
    });
    assert.equal(okVerify.valid, true);

    const spoofUa = shield.verifySessionToken(s1.token, Date.now(), {
      ipKey: '127.0.0.1',
      userAgent: 'EvilEavesdropper/1.0',
    });
    assert.equal(spoofUa.valid, false);
    assert.equal(spoofUa.impersonationDetected, true);

    const rotated = shield.rotateChannelKeys({
      ipKey: '127.0.0.1',
      userAgent: 'Opera/114',
      label: 'Mateusz Mitek',
    });
    assert.equal(rotated.keyEpoch, 2);
    assert.ok(rotated.replacementSession);

    const oldVerify = shield.verifySessionToken(s1.token, Date.now(), {
      ipKey: '127.0.0.1',
      userAgent: 'Opera/114',
    });
    assert.equal(oldVerify.valid, false);

    const newVerify = shield.verifySessionToken(rotated.replacementSession.token, Date.now(), {
      ipKey: '127.0.0.1',
      userAgent: 'Opera/114',
    });
    assert.equal(newVerify.valid, true);
  });

  it('enables dynamic resource allocation on Statek Mitek_1 and assigns GPU via exact Polish subagent mission, chat, nvidia-smi, and autoscaler', async () => {
    const { executeAutonomyCycleStep } = await import('./mitekBridgeEngine.ts');
    const { configureShadowVmResources, runShadowVmResourceRebalance } = await import('./mitekShadowOsEngine.ts');

    const init = createInitialMitekBridgeState('2026-12-17T18:35:00.000Z', '2026-12-17T18:35:00.000Z');
    assert.equal(init.vmOs?.dynamicAllocation?.enabled, true);
    assert.equal(init.vmOs?.dynamicAllocation?.hostPoolVessel, 'Statek Mitek_1');
    assert.equal(init.vmOs?.gpu?.assigned, true);
    assert.equal(init.vmOs?.gpu?.gpuCount, 2);
    assert.equal(init.vmOs?.gpu?.vramTotalGb, 160);
    assert.ok(init.vmOs?.filesystem.some((f) => f.path === '/etc/mitek1/resources.conf'));
    assert.ok(init.vmOs?.processes.some((p) => p.name === 'mitek-resource-autoscaler' && p.status === 'running'));
    assert.ok(init.vmOs?.processes.some((p) => p.name === 'nvidia-a100-gpu-daemon' && p.status === 'running'));

    // Start from disabled dynamic allocation & detached GPU, then run exact user mission prompt
    const disabled = configureShadowVmResources(init, { dynamicEnabled: false, gpuAssigned: false }).state;
    assert.equal(disabled.vmOs?.dynamicAllocation?.enabled, false);
    assert.equal(disabled.vmOs?.gpu?.assigned, false);
    assert.equal(disabled.vmOs?.gpu?.gpuCount, 0);

    const exactMission =
      'Misja dla subagenta linux_shadow_si_vm włącz tej maszynie wirtualnej dynamiczna alokacje zasobów na statku Mitek_1 i przydziela gpu';

    const subRes = await executeMitek1SubagentCommand(disabled, exactMission, {
      channel: 'aistudio_api',
      nowIso: '2026-12-17T18:36:00.000Z',
    });
    assert.equal(subRes.ok, true);
    assert.equal(subRes.state.vmOs?.dynamicAllocation?.enabled, true);
    assert.equal(subRes.state.vmOs?.gpu?.assigned, true);
    assert.equal((subRes.state.vmOs?.gpu?.gpuCount ?? 0) >= 2, true);
    assert.match(subRes.reply, /dynamiczn/i);
    assert.match(subRes.reply, /GPU|A100/i);

    const chatRes = await processBridgeChatTurn(disabled, exactMission, {
      channel: 'all',
      nowIso: '2026-12-17T18:36:30.000Z',
    });
    assert.equal(chatRes.state.vmOs?.dynamicAllocation?.enabled, true);
    assert.equal(chatRes.state.vmOs?.gpu?.assigned, true);

    // Scale to 4 GPUs in MIG mode and verify nvidia-smi output
    const mig4 = await processBridgeChatTurn(chatRes.state, 'Przydziel 4 GPU w trybie MIG', {
      channel: 'linux_shadow_si_vm',
      nowIso: '2026-12-17T18:37:00.000Z',
    });
    assert.equal(mig4.state.vmOs?.gpu?.gpuCount, 4);
    assert.equal(mig4.state.vmOs?.gpu?.vramTotalGb, 320);
    assert.equal(mig4.state.vmOs?.gpu?.mode, 'mig_dynamic');

    const smi = await processBridgeChatTurn(mig4.state, 'nvidia-smi', {
      channel: 'linux_shadow_si_vm',
      nowIso: '2026-12-17T18:37:30.000Z',
    });
    assert.match(smi.replyMessage.content, /MITEK-SMI/);
    assert.match(smi.replyMessage.content, /320 GiB/);

    // Rebalance & autonomy cycle automatically update autoscaler cycles
    const beforeCycles = smi.state.vmOs?.dynamicAllocation?.autoScaleCycles ?? 0;
    const rebal = runShadowVmResourceRebalance(smi.state, {
      nowIso: '2026-12-17T18:38:00.000Z',
      appendLog: true,
    });
    assert.equal(rebal.ran, true);
    assert.equal(rebal.state.vmOs?.dynamicAllocation?.autoScaleCycles, beforeCycles + 1);

    const autoStep = executeAutonomyCycleStep(rebal.state, '2026-12-17T18:38:30.000Z');
    assert.equal(autoStep.ran, true);
    assert.equal(autoStep.state.vmOs?.dynamicAllocation?.autoScaleCycles, beforeCycles + 2);
    assert.match(autoStep.summary, /Zasoby VM=.*GPU 4×A100/);
  });

  it('configures 1920x1080 Full HD 120Hz 120FPS graphics via exact Polish mission, subagent, chat, xrandr, and display.conf', async () => {
    const { configureShadowVmDisplay } = await import('./mitekShadowOsEngine.ts');

    const init = createInitialMitekBridgeState('2026-12-17T19:00:00.000Z');
    assert.equal(init.vmOs?.display?.width, 1920);
    assert.equal(init.vmOs?.display?.height, 1080);
    assert.equal(init.vmOs?.display?.label, 'Full HD 1080p');
    assert.equal(init.vmOs?.display?.refreshRateHz, 120);
    assert.equal(init.vmOs?.display?.targetFps, 120);
    assert.equal(init.vmOs?.display?.vsync, 'adaptive_120hz');
    assert.equal(init.vmOs?.display?.gpuAccelerated, true);
    assert.ok(init.vmOs?.filesystem.some((f) => f.path === '/etc/mitek1/display.conf'));
    assert.ok(init.vmOs?.processes.some((p) => p.name === 'mitek-wayland-120hz' && p.status === 'running'));

    // First switch to a lower 1280x720 60Hz 60fps profile, then apply the exact user Polish prompt
    const lowRes = configureShadowVmDisplay(init, {
      width: 1280,
      height: 720,
      refreshRateHz: 60,
      targetFps: 60,
      vsync: 'on',
    }).state;
    assert.equal(lowRes.vmOs?.display?.width, 1280);
    assert.equal(lowRes.vmOs?.display?.height, 720);
    assert.equal(lowRes.vmOs?.display?.refreshRateHz, 60);
    assert.equal(lowRes.vmOs?.display?.targetFps, 60);

    const exactPrompt =
      'Zmień grafikę na 1920x1080 full HD 120hz 120fps tak żeby działało. Misja dla subagenta linux_shadow_si_vm';

    const subRes = await executeMitek1SubagentCommand(lowRes, exactPrompt, {
      channel: 'aistudio_api',
      nowIso: '2026-12-17T19:01:00.000Z',
    });
    assert.equal(subRes.ok, true);
    assert.equal(subRes.state.vmOs?.display?.width, 1920);
    assert.equal(subRes.state.vmOs?.display?.height, 1080);
    assert.equal(subRes.state.vmOs?.display?.label, 'Full HD 1080p');
    assert.equal(subRes.state.vmOs?.display?.refreshRateHz, 120);
    assert.equal(subRes.state.vmOs?.display?.targetFps, 120);
    assert.equal(subRes.state.vmOs?.display?.vsync, 'adaptive_120hz');
    assert.match(subRes.reply, /1920×1080/);
    assert.match(subRes.reply, /120 Hz/);
    assert.match(subRes.reply, /120 FPS/);

    const chatRes = await processBridgeChatTurn(lowRes, exactPrompt, {
      channel: 'all',
      nowIso: '2026-12-17T19:02:00.000Z',
    });
    assert.equal(chatRes.state.vmOs?.display?.width, 1920);
    assert.equal(chatRes.state.vmOs?.display?.height, 1080);
    assert.equal(chatRes.state.vmOs?.display?.refreshRateHz, 120);
    assert.equal(chatRes.state.vmOs?.display?.targetFps, 120);

    const xrandrRes = await processBridgeChatTurn(chatRes.state, 'xrandr', {
      channel: 'linux_shadow_si_vm',
      nowIso: '2026-12-17T19:03:00.000Z',
    });
    assert.match(xrandrRes.replyMessage.content, /MITEK-DP-1 connected primary 1920x1080/);
    assert.match(xrandrRes.replyMessage.content, /120\.00\*\+/);

    const catDisp = await processBridgeChatTurn(chatRes.state, 'cat /etc/mitek1/display.conf', {
      channel: 'linux_shadow_si_vm',
      nowIso: '2026-12-17T19:04:00.000Z',
    });
    assert.match(catDisp.replyMessage.content, /DISPLAY_MODE=1920x1080/);
    assert.match(catDisp.replyMessage.content, /REFRESH_RATE_HZ=120/);
    assert.match(catDisp.replyMessage.content, /TARGET_FPS=120/);

    const qRes = await processBridgeChatTurn(chatRes.state, 'Jaka jest teraz rozdzielczość i ile FPS?', {
      channel: 'mitek_1',
      nowIso: '2026-12-17T19:05:00.000Z',
    });
    assert.match(qRes.replyMessage.content, /1920×1080/);
    assert.match(qRes.replyMessage.content, /120 FPS/);
  });
});


