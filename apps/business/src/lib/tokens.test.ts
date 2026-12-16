import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tokenCss } from '@jays/ui';
import { describe, expect, it } from 'vitest';

// tokens.css is generated from packages/ui (node scripts/design/sync-tokens.mjs, ADR-0047).
describe('tokens.css', () => {
  it('matches packages/ui tokens', () => {
    const file = readFileSync(join(import.meta.dirname, '../app/tokens.css'), 'utf8');
    expect(file).toBe(tokenCss());
  });
});

// F-BUG-012: tertiary text (#9A8B86) is 3.1:1 on the page colour, below WCAG AA for small text.
describe('portal.css small text contrast', () => {
  it('uses the tertiary text colour only for disabled controls and placeholders', () => {
    const css = readFileSync(
      join(import.meta.dirname, '../../../../packages/ui/styles/portal.css'),
      'utf8',
    );
    const rules = css
      .split('}')
      .filter((rule) => /(^|[^-])color:\s*var\(--color-text-tertiary\)/.test(rule));
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) expect(rule).toMatch(/:disabled|::placeholder/);
  });
});

// table.cards (one card per row on phones) must not pick up the .cards card grid on desktop,
// which put the table header beside its rows on Plan and billing and Advertising.
describe('globals.css card grid', () => {
  it('does not apply the .cards grid to tables', () => {
    const css = readFileSync(join(import.meta.dirname, '../app/globals.css'), 'utf8');
    expect(css).not.toMatch(/^\.cards\s*\{/m);
    expect(css).toMatch(/^\.cards:not\(table\)\s*\{/m);
  });
});
