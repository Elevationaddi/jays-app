import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./portal.css', import.meta.url), 'utf8');

// QA pass, 16 Dec 2026 (scripts/qa/portal-scan.mjs): pages must not scroll sideways at 320 px.
describe('portal styles at phone widths', () => {
  it('never lets an auto-fitting grid column be wider than the screen', () => {
    expect(css).not.toMatch(/repeat\(auto-(fit|fill), minmax\(\d+px, 1fr\)\)/);
  });

  it('caps grid minimums in the portal apps too', () => {
    for (const app of ['business', 'admin']) {
      const own = readFileSync(
        new URL(`../../../apps/${app}/src/app/globals.css`, import.meta.url),
        'utf8',
      );
      expect(own).not.toMatch(/repeat\(auto-(fit|fill), minmax\(\d+px, 1fr\)\)/);
    }
  });

  it('lets fieldsets and file inputs shrink to the screen', () => {
    expect(css).toMatch(/fieldset \{\s*min-width: 0;/);
    expect(css).toMatch(/input\[type='file'\] \{\s*max-width: 100%;/);
  });

  it('stacks the weekly hours on phones', () => {
    expect(css).toMatch(
      /@media \(max-width: 600px\) \{\s*\/\*[^*]*\*\/\s*\.shift-row \{\s*grid-template-columns: 1fr 1fr;/,
    );
  });

  it('gives a form opened inside a table cell room on phones (F-BUG-018)', () => {
    expect(css).toMatch(/td details\[open\] > form \{\s*min-width: min\(18rem/);
  });

  it('keeps checkbox and radio labels at least 24 px tall (F-BUG-018)', () => {
    expect(css).toMatch(/:where\(label:has\([^)]*checkbox[^{]*\{[^}]*min-height: 24px;/);
  });
});
