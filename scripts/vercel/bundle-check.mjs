// Vercel bundle check (ADR-0033, ADR-0036). Traces the API function's files exactly as Vercel's
// builder does (@vercel/nft), copies ONLY those files into an empty folder, then runs from there:
//   1. the bundle stays under Vercel's 250 MB function limit;
//   2. Sharp loads from the bundle and strips EXIF/GPS from a fictional photo;
//   3. with DATABASE_URL set, the function entry answers GET /v1/health.
// It proves nothing about Vercel's own runtime; it catches files missing from the bundle.
//
//   pnpm --filter @jays/api build && node scripts/vercel/bundle-check.mjs
import { nodeFileTrace } from '@vercel/nft';
import { cpSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const LIMIT_MB = 250;
const out = mkdtempSync(join(tmpdir(), 'jays-vercel-bundle-'));
let failed = false;
const ok = (msg) => console.log(`ok: ${msg}`);
const fail = (msg) => {
  console.error(`FAIL: ${msg}`);
  failed = true;
};

try {
  const { fileList } = await nodeFileTrace([join(root, 'apps/api/api/index.mjs')], { base: root });
  let bytes = 0;
  for (const f of fileList) {
    const src = join(root, f);
    mkdirSync(dirname(join(out, f)), { recursive: true });
    cpSync(src, join(out, f), { recursive: true, verbatimSymlinks: true });
    try {
      bytes += statSync(src).size;
    } catch {
      /* a directory symlink */
    }
  }
  // vercel.json: "includeFiles": "dist/**"
  cpSync(join(root, 'apps/api/dist'), join(out, 'apps/api/dist'), { recursive: true });
  const mb = bytes / 1048576;
  if (mb < LIMIT_MB)
    ok(`${fileList.size} files traced, ${mb.toFixed(1)} MB (limit ${LIMIT_MB} MB)`);
  else fail(`bundle is ${mb.toFixed(1)} MB, over ${LIMIT_MB} MB`);
  const files = [...fileList];
  if (
    files.some((f) => /sharp-linux-x64.*\.node$/.test(f)) &&
    files.some((f) => /libvips-cpp\.so/.test(f))
  )
    ok('Sharp native binary and libvips for linux-x64 are in the bundle');
  else fail('Sharp linux-x64 binary or libvips missing from the bundle');

  // Run inside the copied bundle only.
  const probe = join(out, 'apps/api/probe.mjs');
  writeFileSync(
    probe,
    `import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sharp = require('sharp');
const { sanitizeImage } = await import('./dist/src/storage/image-sanitizer.js');
const photo = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#c87850' } })
  .jpeg()
  .withMetadata({ orientation: 6, exif: { IFD0: { Make: 'FictionalCam' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '24/1 27/1 0/1' } } })
  .toBuffer();
const before = await sharp(photo).metadata();
const result = await sanitizeImage(photo, 'image/jpeg');
if (!result.ok) throw new Error('sanitize refused: ' + result.reason);
const after = await sharp(result.bytes).metadata();
console.log(JSON.stringify({ sharpFrom: require.resolve('sharp'), exifBefore: !!before.exif, exifAfter: !!after.exif, width: after.width, height: after.height }));
if (process.env.DATABASE_URL) {
  const http = await import('node:http');
  const { default: handler } = await import('./api/index.mjs');
  const server = http.createServer(handler).listen(0);
  const port = server.address().port;
  const res = await fetch('http://127.0.0.1:' + port + '/v1/health');
  console.log(JSON.stringify({ health: res.status }));
  server.close();
  await handler.close?.();
}
process.exit(0);
`,
  );
  const outText = execFileSync(process.execPath, [probe], {
    cwd: dirname(probe),
    env: process.env,
    encoding: 'utf8',
  });
  const lines = outText
    .trim()
    .split('\n')
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return {};
      }
    });
  const img = lines.find((l) => 'exifAfter' in l);
  if (img?.sharpFrom?.startsWith(out))
    ok('Sharp loaded from the copied bundle, not the repository');
  else fail(`Sharp resolved outside the bundle: ${img?.sharpFrom}`);
  if (img?.exifBefore && !img.exifAfter && img.width === 600 && img.height === 800)
    ok('EXIF and GPS removed, orientation applied (800x600 became 600x800)');
  else fail(`image check: ${JSON.stringify(img)}`);
  const health = lines.find((l) => 'health' in l);
  if (process.env.DATABASE_URL) {
    if (health?.health === 200) ok('function entry answered GET /v1/health with 200');
    else fail(`function entry health: ${JSON.stringify(health)}`);
  } else console.log('skipped: function entry (no DATABASE_URL)');
} finally {
  rmSync(out, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log('vercel bundle check passed');
