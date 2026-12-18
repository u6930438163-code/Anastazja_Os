import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdtempSync, renameSync, rmSync, mkdirSync, writeFileSync, lstatSync, realpathSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { readPrivateFile, MAX_STATE_BYTES, parseSnapshot, parseAdminRecord } from '../src/core/privateRuntimeStore.ts';

const [mode, source, destination, keyPath] = process.argv.slice(2);
if (!['backup', 'restore'].includes(mode) || !keyPath) {
  throw Error('Usage: state-backup.mjs backup|restore SOURCE DESTINATION KEY_FILE');
}
const keyText = readPrivateFile(keyPath, 66).trim();
if (!/^[a-f0-9]{64}$/i.test(keyText)) throw Error('Expected 32 random bytes encoded in hex');
const key = Buffer.from(keyText, 'hex');
const aad = Buffer.from('Anastazja_Os/state/v1');
const state = 'mitek-bridge-state.json';
const auth = 'shadow-admin-auth.json';
const target = resolve(destination);
if (realpathSync(dirname(target)) !== dirname(target)) throw Error('Unsafe destination parent');
const create = (file, data) => writeFileSync(file, data, { mode: 0o600, flag: 'wx', flush: true });

function validate(files) {
  parseSnapshot(files[state]);
  if (Object.hasOwn(files, auth)) parseAdminRecord(files[auth]);
}

if (mode === 'backup') {
  const data = join(source, 'data');
  const files = { [state]: readPrivateFile(join(data, state), MAX_STATE_BYTES) };
  if (lstatSync(join(data, auth), { throwIfNoEntry: false })) {
    files[auth] = readPrivateFile(join(data, auth), 4096);
  }
  validate(files);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(files)), cipher.final()]);
  create(target, Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64'));
} else {
  const raw = readPrivateFile(source, 20 * 1024 * 1024);
  const blob = Buffer.from(raw, 'base64');
  if (blob.length <= 28 || blob.toString('base64') !== raw) throw Error('Invalid archive');
  const decipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
  decipher.setAAD(aad);
  decipher.setAuthTag(blob.subarray(12, 28));
  const files = JSON.parse(Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()]).toString());
  validate(files);
  if (lstatSync(target, { throwIfNoEntry: false })) throw Error('Destination exists');
  const stage = mkdtempSync(join(dirname(target), '.shadow-restore-'));
  try {
    const dir = join(stage, 'data');
    mkdirSync(dir, { mode: 0o700 });
    for (const file of [state, auth]) if (Object.hasOwn(files, file)) create(join(dir, file), files[file]);
    renameSync(stage, target);
  } catch (error) {
    rmSync(stage, { recursive: true, force: true });
    throw error;
  }
}
