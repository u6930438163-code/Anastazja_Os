import busboy from 'busboy';
import { pipeline } from 'node:stream/promises';
import type { Request } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { openPromise } from 'yauzl';
import { SaxesParser } from 'saxes';
import { ensurePrivateDirectory } from './privateRuntimeStore.ts';
import { validateSelection, type Attachment } from './chatFiles.ts';

export async function docx(file: string) {
  const zip = await openPromise(file);
  try {
    let count = 0;
    for await (const entry of zip.eachEntry()) {
      if (++count > 2048) return '';
      if (entry.fileName !== 'word/document.xml') continue;
      if (entry.uncompressedSize > 4 * 1024 * 1024 || entry.isEncrypted()) return "";
      const stream = await zip.openReadStreamPromise(entry);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > entry.uncompressedSize) throw Error();
        chunks.push(chunk);
      }
      const parser = new SaxesParser({ xmlns: true });
      let inText = false;
      const text: string[] = [];
      parser.on('doctype', () => { throw Error(); });
      parser.on('opentag', tag => { inText = tag.local === 't'; });
      parser.on('text', value => { if (inText) text.push(value); });
      parser.on('closetag', tag => {
        inText = false;
        if (tag.local === 'p') text.push('\n');
      });
      parser.write(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))).close();
      return text.join('').slice(0, 100000);
    }
    throw Error();
  } finally { zip.close(); }
}

async function extract(file: string, ext: string) {
  if (ext === 'docx') return docx(file);
  const fd = await fs.promises.open(file, 'r');
  const head = Buffer.alloc(100000);
  let length;
  try { length = (await fd.read(head)).bytesRead; } finally { await fd.close(); }
  const bytes = head.subarray(0, length);
  const signatures: Record<string, string> = {
    pdf: '255044462d', jpg: 'ffd8ff', jpeg: 'ffd8ff', png: '89504e470d0a1a0a', webp: '52494646',
  };
  if (!Object.hasOwn(signatures, ext)) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: length === head.length });
    if (text.includes('\0')) throw Error();
    return text.slice(0, 100000);
  }
  if (!bytes.subarray(0, 8).toString('hex').startsWith(signatures[ext]) ||
      (ext === 'webp' && bytes.toString('ascii', 8, 12) !== 'WEBP')) throw Error();
  const args = ext === 'pdf'
    ? ['/usr/bin/pdftotext', '-l', '30', '-', '-']
    : ['/usr/bin/tesseract', 'stdin', 'stdout', '-l', fs.existsSync('/usr/share/tesseract-ocr/5/tessdata/pol.traineddata') ? 'pol+eng' : 'eng'];
  try {
    const run = promisify(execFile)('/usr/bin/prlimit', ['--as=536870912', '--cpu=5', '--', ...args],
      { timeout: 8000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024, env: { OMP_THREAD_LIMIT: '1' } });
    if (run.child.stdin) void pipeline(fs.createReadStream(file), run.child.stdin).catch(() => {});
    return (await run).stdout.slice(0, 100000);
  } catch { return ''; }
}

const validId = /^[a-f0-9-]{36}$/;
type Pending = { meta: Attachment; text: string; temp: string };
export function attachmentStore(root: string) {
  const dir = path.join(root, 'chat-files');
  ensurePrivateDirectory(dir);
  // One application process owns this directory. Remove interrupted uploads on restart.
  for (const entry of fs.readdirSync(dir)) {
    if (entry.endsWith('.part') && validId.test(entry.slice(0, -5))) fs.unlinkSync(path.join(dir, entry));
  }
  function location(id: string) {
    if (!validId.test(id)) throw Error();
    return path.join(dir, id);
  }
  async function receive(req: Request) {
    const parser = busboy({ headers: req.headers, defParamCharset: 'utf8', preservePath: true,
      limits: { fields: 1, fieldSize: 65536 } });
    const files: Pending[] = [];
    const writes: Promise<void>[] = [];
    let metadata = '';
    let failed = false;
    const discard = () => {
      for (const f of files) fs.rmSync(f.temp, { force: true });
    };
    parser.on('fieldsLimit', () => { failed = true; });
    parser.on('field', (key, value, info) => {
      if (key !== 'message' || info.valueTruncated) failed = true;
      metadata = value;
    });
    parser.on('file', (field, stream, info) => {
      try {
        if (failed || field !== 'files') throw Error();
        validateSelection([{ name: info.filename ?? "", size: 1 }]);
      } catch {
        failed = true;
        stream.on('error', () => {}).resume();
        return;
      }
      const meta = { id: randomUUID(), name: info.filename ?? "", size: 0 };
      const temp = location(meta.id) + '.part';
      files.push({ meta, temp, text: '' });
      const output = fs.createWriteStream(temp, { flags: 'wx', mode: 0o600, flush: true });
      writes.push(pipeline(stream, output).then(() => {
        meta.size = output.bytesWritten;
        if (!meta.size) failed = true;
      }).catch(() => { failed = true; parser.destroy(new Error('Upload failed')); }));
    });
    try {
      await pipeline(req, parser);
      await Promise.all(writes);
      if (failed || !files.length) throw Error();
      const body = JSON.parse(metadata);
      for (const f of files) {
        f.text = await extract(f.temp, f.meta.name.split('.').pop()!.toLowerCase());
      }
      return { files, body, discard };
    } catch (error) {
      await Promise.allSettled(writes);
      discard();
      throw error;
    }
  }
  return {
    receive,
    save(files: Pending[]) {
      for (const file of files) fs.renameSync(file.temp, location(file.meta.id));
    },
    read(id: string) {
      const filename = location(id);
      const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1) { fs.closeSync(fd); throw Error(); }
      return fs.createReadStream(filename, { fd });
    },
    prune(keep: Set<string>) {
      for (const id of fs.readdirSync(dir)) {
        if (validId.test(id) && !keep.has(id)) fs.unlinkSync(location(id));
      }
    },
  };
}
