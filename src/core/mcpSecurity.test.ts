import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { connectedBridgeFixture } from './testFixtures.ts';

function invoke(dir: string, name: string, args = {}, prefix = '', allowExecute = true) {
  const input = prefix + [
    { jsonrpc: '2.0', id: 1, method: 'initialize' },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } },
  ].map(item => JSON.stringify(item)).join('\n') + '\n';
  const lines = execFileSync(process.execPath, ['scripts/mcp-stdio.mjs'], {
    env: { SHADOW_MCP_ALLOW_EXECUTE: allowExecute ? '1' : undefined, PATH: process.env.PATH, HOME: dir, SHADOW_RUNTIME_STATE_DIR: dir },
    encoding: 'utf8', input, timeout: 12_000,
  }).trim().split('\n').map(line => JSON.parse(line));
  if (prefix) assert.equal(lines.shift()?.error.message, 'Request too large');
  assert.equal(lines[0].id, 1);
  assert.equal(lines[1].id, 2);
  return lines[1];
}

test('stdio rejects oversized frames, ignores symlinks and does not invent VPN status', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-mcp-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const target = path.join(root, 'data/mitek-bridge-state.json');
  fs.mkdirSync(path.dirname(target), { mode: 0o700 });
  const unrelated = path.join(root, 'unrelated.json');
  fs.writeFileSync(unrelated, JSON.stringify(connectedBridgeFixture()), { mode: 0o600 });
  fs.symlinkSync(unrelated, target);
  const read = invoke(root, 'project_status', {}, 'x'.repeat(1024 * 1024 + 1) + '\n');
  assert.equal(JSON.parse(read.result.content[0].text).available, false);
  fs.unlinkSync(target);
  const status = invoke(root, 'mitek1_subagent_status');
  const current = JSON.parse(status.result.content[0].text);
  assert.equal(current.doubleVpnActive, false);
  assert.equal(current.vmConnected, false);
  assert.equal(current.connected, false);
  assert.equal(invoke(root, 'mitek1_subagent_execute', { command: 42 }).error.code, -32602);
});

test('MCP command preserves local operation without trusting a previously active tunnel', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-mcp-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const target = path.join(root, 'data/mitek-bridge-state.json');
  fs.mkdirSync(path.dirname(target), { mode: 0o700 });
  fs.writeFileSync(target, JSON.stringify(connectedBridgeFixture()), { mode: 0o600 });
  const read = invoke(root, 'project_status');
  assert.equal(JSON.parse(read.result.content[0].text).doubleVpnActive, false);
  const response = invoke(root, 'linux_shadow_si_vm_execute', { command: 'Ile to 25% z 400?' });
  const current = JSON.parse(response.result.content[0].text);
  assert.equal(current.ok, true);
  assert.match(current.reply, /100/);
  assert.equal(current.doubleVpn.tunnelActive, false);
  assert.equal(JSON.parse(fs.readFileSync(target, 'utf8')).doubleVpn.killSwitchEngaged, true);
});

test('MCP blocks legacy Linux_shadow_si_vm and Mitek_1 tools after Anastazja_Os dematerialization and purges disk artifacts', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-mcp-revoke-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const target = path.join(root, 'data/mitek-bridge-state.json');
  fs.mkdirSync(path.dirname(target), { mode: 0o700 });
  fs.mkdirSync(path.join(root, 'mitek_1'), { mode: 0o700 });
  fs.mkdirSync(path.join(root, 'etc/mitek1'), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(root, 'mitek_1/linux_shadow_si_vm-connection.json'), '{}', { mode: 0o600 });
  fs.writeFileSync(path.join(root, 'etc/mitek1/host.conf'), 'HOST_VESSEL=Statek Mitek_1', { mode: 0o600 });
  fs.writeFileSync(target, JSON.stringify(connectedBridgeFixture()), { mode: 0o600 });

  // Execute dematerialization mission via Anastazja_Os MCP tool
  const missionRes = invoke(root, 'anastazja_os_execute', {
    command:
      'Usuń maszynę Linux_shadow_si_vm I zdematerializuj statek Mitek_1 proszę . Usuń to co powiązane z nimi z tego systemu I zablokuj ich dostępy oraz usuń uprawnienia tutaj w systemie. misja dla subagenta SI Anastazja_Os',
  });
  const missionBody = JSON.parse(missionRes.result.content[0].text);
  assert.equal(missionBody.ok, true);
  assert.equal(missionBody.subagentId, 'anastazja-os-subagent');
  assert.equal(fs.existsSync(path.join(root, 'mitek_1')), false, 'mitek_1 runtime directory must be purged');
  assert.equal(fs.existsSync(path.join(root, 'etc/mitek1')), false, 'etc/mitek1 runtime directory must be purged');
  assert.equal(fs.existsSync(path.join(root, 'anastazja_os/anastazja_os-connection.json')), true);
  assert.equal(fs.existsSync(path.join(root, 'etc/anastazja/revoked-access.conf')), true);

  // Legacy MCP tools are now permanently blocked
  const blockedExec = invoke(root, 'linux_shadow_si_vm_execute', { command: 'Status' });
  assert.equal(blockedExec.result.isError, true);
  const blockedExecBody = JSON.parse(blockedExec.result.content[0].text);
  assert.equal(blockedExecBody.ok, false);
  assert.equal(blockedExecBody.revoked, true);

  const blockedStatus = invoke(root, 'mitek1_subagent_status');
  assert.equal(blockedStatus.result.isError, true);
  assert.equal(JSON.parse(blockedStatus.result.content[0].text).revoked, true);

  // Anastazja_Os tool remains active
  const anastazjaStatus = invoke(root, 'anastazja_os_status');
  assert.equal(anastazjaStatus.result.isError, false);
  assert.equal(JSON.parse(anastazjaStatus.result.content[0].text).subagentId, 'anastazja-os-subagent');
});


test('default MCP policy denies execution including legacy aliases', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-mcp-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ['anastazja_os_execute', 'mitek1_subagent_execute', 'linux_shadow_si_vm_execute']) {
    assert.equal(invoke(dir, name, { command: 'Status' }, '', false).error.message, 'Unknown tool');
  }
  assert.deepEqual(fs.readdirSync(dir), []);
});
