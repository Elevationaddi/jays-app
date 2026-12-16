import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Hosted QA (16 Dec) found these on every portal page; the axe scans in scripts/qa are the full
// check, this keeps the specific markup from coming back.
const root = resolve(__dirname, '../../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

describe('portal accessibility markup', () => {
  const languageButtons = [
    'apps/business/src/components/TopBar.tsx',
    'apps/business/src/components/BusinessNav.tsx',
    'apps/admin/src/components/TopBar.tsx',
    'apps/admin/src/components/Shell.tsx',
  ];
  it.each(languageButtons)('%s: language button name keeps its visible word (WCAG 2.5.3)', (f) => {
    const src = read(f);
    expect(src).not.toMatch(/aria-label=\{t\(locale, 'language\.label'\)\}/);
    expect(src).toMatch(/className="sr-only">\{t\(locale, 'language\.label'\)\}/);
  });

  it.each(['apps/business/src/app/layout.tsx', 'apps/admin/src/app/layout.tsx'])(
    '%s: staging notice sits in a named landmark',
    (f) => expect(read(f)).toMatch(/<aside className="staging-notice" aria-label=/),
  );

  it('admin has a single banner (the toolbar is not a second header)', () => {
    expect(read('apps/admin/src/components/Shell.tsx')).not.toMatch(
      /<header className="admin-toolbar"/,
    );
  });
});
