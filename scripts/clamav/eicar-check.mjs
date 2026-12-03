// Real ClamAV check (audit P1-10, A2): sends the EICAR test file and two clean files to a clamd
// through the API's own ClamAV adapter, and prints how long each scan took.
// Usage: pnpm --filter @jays/api build && CLAMAV_HOST=127.0.0.1 node scripts/clamav/eicar-check.mjs
// The EICAR string is the industry-standard harmless test file, not malware.
import { ClamavScanner } from '../../apps/api/dist/src/storage/clamav-scanner.js';

const host = process.env.CLAMAV_HOST ?? '127.0.0.1';
const port = Number(process.env.CLAMAV_PORT ?? 3310);
const scanner = new ClamavScanner(host, port, process.env.CLAMAV_TLS === 'true');

// Built from two halves so this repository never contains the full test string.
const eicar = Buffer.from(
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$' + 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
  'latin1',
);
const pdf = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);
const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(2048, 7),
  Buffer.from([0xff, 0xd9]),
]);

let failed = false;
for (const [name, bytes, expectClean] of [
  ['EICAR test file', eicar, false],
  ['clean PDF', pdf, true],
  ['clean JPEG-like bytes', jpeg, true],
]) {
  const started = performance.now();
  const result = await scanner.scan(bytes);
  const ms = Math.round(performance.now() - started);
  const ok = result.clean === expectClean;
  failed ||= !ok;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} ${name}: ${result.clean ? 'clean' : `detected ${result.signature}`} in ${ms} ms`,
  );
}
process.exit(failed ? 1 : 0);
