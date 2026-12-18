import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { docx } from './attachmentStore.ts';
import { validateSelection } from './chatFiles.ts';

test('local DOCX extraction and upload boundaries', async t => {
  const data = 'UEsDBBQAAAAIAMkEkl3txqDUTwAAAGMAAAARAAAAd29yZC9kb2N1bWVudC54bWyzKbdKyU8uzU3NK1GoyM3JK7Yqt1UqLcqzKs8vSlGysym3KgARRSCixC4q8WjTkdbkqrzMbAW1xNwCa4WS1OISG32QHIgsApMFYBJmrB0AUEsBAhQDFAAAAAgAyQSSXe3GoNRPAAAAYwAAABEAAAAAAAAAAAAAAIABAAAAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAABAAEAPwAAAH4AAAAAAA==';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-docx-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'test.docx');
  fs.writeFileSync(file, data, 'base64');
  assert.equal((await docx(file)).trim(), 'Załącznik & test');
  validateSelection(Array(10).fill({ name: 'a.pdf', size: 2 ** 34 }));
  fs.writeFileSync(file, 'invalid');
  await assert.rejects(docx(file));
});
