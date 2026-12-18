import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';

test('encrypted recovery authenticates before writing and refuses overwrite', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recovery-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = (name: string) => path.join(root, name);
  const key = file('key');
  const archive = file('archive');
  const out = file('recovered');
  const run = (...args: string[]) => execFileSync(process.execPath, ['scripts/state-backup.mjs', ...args, key], { stdio: 'ignore' });
  fs.mkdirSync(file('data'));
  fs.writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  const state = 'data/mitek-bridge-state.json';
  const auth = 'data/shadow-admin-auth.json';
  fs.writeFileSync(file(state), JSON.stringify({ bridge: {}, doubleVpn: {} }));
  fs.writeFileSync(file(auth), JSON.stringify({ version: 1, salt: 'a'.repeat(32), hash: 'b'.repeat(128) }));
  const valid = fs.readFileSync(file(state));
  fs.writeFileSync(file(state), '{');
  assert.throws(() => run('backup', root, archive));
  assert.equal(fs.existsSync(archive), false);
  fs.writeFileSync(file(state), valid);
  run('backup', root, archive);
  // Inject a disk error during the second file write.
  const hook = file('fail.cjs');
  fs.writeFileSync(hook, `
    const fs = require('node:fs');
    const write = fs.writeFileSync;
    fs.writeFileSync = (name, ...args) => {
      if (String(name).endsWith('shadow-admin-auth.json')) throw Error('disk full');
      return write(name, ...args);
    };
    require('node:module').syncBuiltinESMExports();
  `);
  assert.throws(() => execFileSync(process.execPath, ['--require', hook, 'scripts/state-backup.mjs', 'restore', archive, out, key],
    { stdio: 'pipe' }), /disk full/);
  assert.equal(fs.existsSync(out), false);
  assert.equal(fs.readdirSync(root).some(n => n.startsWith('.shadow-restore-')), false);
  const blob = Buffer.from(fs.readFileSync(archive, 'utf8'), 'base64');
  blob[30] ^= 1;
  fs.writeFileSync(file('bad'), blob.toString('base64'));
  assert.throws(() => run('restore', file('bad'), out));
  assert.equal(fs.existsSync(out), false);
  run('restore', archive, out);
  for (const name of [state, auth]) {
    assert.deepEqual(fs.readFileSync(file(name)), fs.readFileSync(path.join(out, name)));
  }
  assert.throws(() => run('restore', archive, out));
});

import { loadSnapshot, saveSnapshot, MAX_STATE_BYTES, parseAdminRecord } from './privateRuntimeStore.ts';

test('only missing state permits initialization and oversized writes preserve prior data', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snapshot-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'snapshot');
  assert.equal(loadSnapshot(file), null);
  for (const bad of ['{', '{}', '{"bridge":[],"doubleVpn":{}}']) {
    fs.writeFileSync(file, bad);
    assert.throws(() => loadSnapshot(file));
    assert.equal(fs.readFileSync(file, 'utf8'), bad);
  }
  assert.throws(() => parseAdminRecord('{"version":1}'));
  const original = { bridge: {}, doubleVpn: {} };
  saveSnapshot(file, original);
  assert.throws(() => saveSnapshot(file, { ...original, data: 'ą'.repeat(MAX_STATE_BYTES / 2) }));
  assert.deepEqual(loadSnapshot(file), original);
});
