import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const lock = JSON.parse(readFileSync(new URL('../bun.lock', import.meta.url), 'utf8').replace(/,\s*([}\]])/g, '$1'));
const components = new Map();
for (const [resolved] of Object.values(lock.packages)) {
  const split = resolved.lastIndexOf('@');
  if (split <= 0) throw Error('Invalid npm dependency');
  const name = resolved.slice(0, split);
  const version = resolved.slice(split + 1);
  const purl = 'pkg:npm/' + name.replace(/^@/, '%40') + '@' + encodeURIComponent(version);
  components.set(purl, { type: 'library', name, version, purl });
}
if (!components.size) throw Error('Empty inventory');
console.log(JSON.stringify({
  bomFormat: 'CycloneDX', specVersion: '1.6', serialNumber: 'urn:uuid:' + randomUUID(),
  version: 1, components: [...components.values()],
}, null, 2));
