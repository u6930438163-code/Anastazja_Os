import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Root directories must be dedicated to the application, not shared with other users.
export function ensurePrivateDirectory(directory: string): void {
  const resolved = path.resolve(directory);
  fs.mkdirSync(resolved, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(resolved);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (process.getuid && stat.uid !== process.getuid())) {
    throw new Error('Unsafe runtime directory');
  }
  // Reject symlinked parents as well; do not chmod unrelated ancestors.
  if (fs.realpathSync(resolved) !== resolved) throw new Error('Runtime directory resolves elsewhere');
  if (process.platform !== 'win32') fs.chmodSync(resolved, 0o700);
}

export function readPrivateFile(filename: string, maxBytes: number): string {
  const target = path.resolve(filename);
  if (fs.realpathSync(path.dirname(target)) !== path.dirname(target)) throw new Error('Unsafe runtime parent');
  const fd = fs.openSync(target, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxBytes || (process.getuid && stat.uid !== process.getuid())) {
      throw new Error('Invalid runtime file');
    }
    if (process.platform !== 'win32' && (stat.mode & 0o077)) fs.fchmodSync(fd, 0o600);
    const buffer = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const n = fs.readSync(fd, buffer, offset, buffer.length - offset, null);
      if (n === 0) break;
      offset += n;
    }
    if (offset !== stat.size) throw new Error('Runtime file changed while reading');
    return buffer.subarray(0, offset).toString('utf8');
  } finally { fs.closeSync(fd); }
}

export function atomicPrivateWriteFile(filename: string, content: string): void {
  const target = path.resolve(filename);
  ensurePrivateDirectory(path.dirname(target));
  try {
    const existing = fs.lstatSync(target);
    if (!existing.isFile() || existing.isSymbolicLink() || existing.nlink !== 1 ||
        (process.getuid && existing.uid !== process.getuid())) throw new Error('Invalid runtime destination');
  } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  const temp = path.join(path.dirname(target), '.shadow-write-' + crypto.randomBytes(16).toString('hex'));
  let fd: number | undefined;
  try {
    fd = fs.openSync(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(temp, target);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    try { fs.unlinkSync(temp); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  }
}

export const MAX_STATE_BYTES = 2 * 1024 * 1024;

export function parseSnapshot(raw: string) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > MAX_STATE_BYTES) {
    throw new Error('Invalid or oversized bridge state');
  }
  let value;
  try { value = JSON.parse(raw); }
  catch { throw new Error('Invalid bridge state JSON'); }
  for (const section of [value?.bridge, value?.doubleVpn]) {
    if (!section || typeof section !== 'object' || Array.isArray(section)) {
      throw new Error('Invalid bridge state structure');
    }
  }
  return value;
}

export function loadSnapshot(filename: string) {
  if (!fs.lstatSync(filename, { throwIfNoEntry: false })) return null;
  return parseSnapshot(readPrivateFile(filename, MAX_STATE_BYTES));
}

export function saveSnapshot(filename: string, value: unknown): void {
  const raw = JSON.stringify(value);
  parseSnapshot(raw);
  atomicPrivateWriteFile(filename, raw);
}

export function parseAdminRecord(raw: string) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 4096) throw Error('Invalid admin record');
  let record;
  try { record = JSON.parse(raw); }
  catch { throw Error('Invalid admin record JSON'); }
  if (![1, 2].includes(record?.version) ||
      typeof record.salt !== 'string' || !/^[0-9a-f]{32}$/i.test(record.salt) ||
      typeof record.hash !== 'string' || !/^[0-9a-f]{128}$/i.test(record.hash)) {
    throw Error('Invalid admin record');
  }
  return record;
}
