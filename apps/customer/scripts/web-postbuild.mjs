// After `expo export --platform web`:
// - every build gets a web app manifest so the site can be installed to a home screen (A12);
// - on the private staging build (EXPO_PUBLIC_APP_ENV=staging), search engines are told to stay
//   away (ADR-0035). Production builds are left indexable.
// Usage: node scripts/web-postbuild.mjs [distDir]
import { access, copyFile, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { serviceWorkerSource } from './service-worker.mjs';
import { webManifest } from './web-manifest.mjs';

const dist = process.argv[2] ?? 'dist';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const staging = process.env['EXPO_PUBLIC_APP_ENV'] === 'staging';
const indexPath = join(dist, 'index.html');
let html = await readFile(indexPath, 'utf8');

// Icons are part of the visual design; they are used when the design adds them.
const icons = [];
for (const size of [192, 512]) {
  const file = `icon-${size}.png`;
  try {
    await access(join(root, 'assets', file));
    await copyFile(join(root, 'assets', file), join(dist, file));
    icons.push({ src: `/${file}`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' });
  } catch {
    // Not there yet.
  }
}
const appJson = JSON.parse(await readFile(join(root, 'app.json'), 'utf8'));
await writeFile(
  join(dist, 'manifest.webmanifest'),
  JSON.stringify(webManifest(appJson, icons), null, 2),
);
// use-credentials: browsers fetch the manifest without cookies by default, so on the protected
// staging site Safari got the Vercel sign-in page instead of the manifest (QA F-BUG-020).
if (!html.includes('rel="manifest"')) {
  html = html.replace(
    '<head>',
    '<head><link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" /><meta name="mobile-web-app-capable" content="yes" /><meta name="apple-mobile-web-app-capable" content="yes" />',
  );
}
console.log(`Web app manifest written (${icons.length} icons).`);

// Service worker: offline start and update prompts (src/web-runtime.ts). The id changes with every
// build, so a new deployment installs a new worker that the app offers as an update.
const scripts = [...html.matchAll(/(?:src|href)="(\/_expo\/static\/[^"]+)"/g)].map((m) => m[1]);
const buildId = (
  process.env['VERCEL_GIT_COMMIT_SHA'] || createHash('sha256').update(html).digest('hex')
).slice(0, 12);
const precache = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  ...icons.map((i) => i.src),
  ...scripts,
];
await writeFile(join(dist, 'sw.js'), serviceWorkerSource(buildId, [...new Set(precache)]));
console.log(`Service worker written (build ${buildId}, ${precache.length} files precached).`);

if (staging) {
  await writeFile(join(dist, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  if (!html.includes('name="robots"')) {
    html = html.replace('<head>', '<head><meta name="robots" content="noindex, nofollow" />');
  }
  console.log('Staging web build: robots.txt disallows everything; index.html has noindex.');
} else {
  console.log('Not a staging build: robots rules unchanged.');
}
await writeFile(indexPath, html);
