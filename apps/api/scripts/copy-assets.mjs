// Copies the files the staging demo reset reads at run time into dist/assets, so they are part of
// the Vercel function (vercel.json includeFiles: dist/**). See src/staging/demo-env.ts.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const api = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(api, '../..');
const out = join(api, 'dist/assets');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(repo, 'packages/db/migrations'), join(out, 'migrations'), { recursive: true });
cpSync(join(repo, 'docs/legal/drafts'), join(out, 'legal-drafts'), { recursive: true });
console.log('copied migrations and legal drafts into dist/assets');
