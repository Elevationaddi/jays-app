#!/usr/bin/env node
// Copies the design tokens and the bundled fonts from packages/ui into the apps (ADR-0047).
// Run after changing packages/ui/src/tokens.ts or packages/ui/fonts:
//   pnpm --filter @jays/ui build && node scripts/design/sync-tokens.mjs
// A unit test in packages/ui fails when a generated tokens.css is out of date.
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const { tokenCss } = await import(join(root, 'packages/ui/dist/index.js'));

const webFonts = join(root, 'packages/ui/fonts/web');
const nativeFonts = join(root, 'packages/ui/fonts/native');

for (const app of ['business', 'admin']) {
  const appDir = join(root, 'apps', app, 'src/app');
  writeFileSync(join(appDir, 'tokens.css'), tokenCss());
  const fontDir = join(appDir, 'fonts');
  mkdirSync(fontDir, { recursive: true });
  for (const file of readdirSync(webFonts)) copyFileSync(join(webFonts, file), join(fontDir, file));
}

const customerFonts = join(root, 'apps/customer/assets/fonts');
mkdirSync(customerFonts, { recursive: true });
for (const file of readdirSync(nativeFonts)) {
  copyFileSync(join(nativeFonts, file), join(customerFonts, file));
}
console.log('tokens.css and fonts synced');
