import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { contrastRatio } from './contrast.js';
import { tokenCss } from './css.js';
import { color, colors, space, spacing, statusTone, toneColors, typography } from './tokens.js';

describe('contrast', () => {
  it('computes known ratios', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });

  // WCAG AA: 4.5:1 for body text.
  it.each<[string, string, string]>([
    ['text', colors.text, colors.surface],
    ['text on raised', colors.text, colors.surfaceRaised],
    ['text on sunken', colors.text, colors.surfaceSunken],
    ['textMuted', colors.textMuted, colors.surface],
    ['textMuted on raised', colors.textMuted, colors.surfaceRaised],
    ['accent on surface', colors.accent, colors.surface],
    ['link on primary tint', colors.link, colors.primaryTint],
    ['onAccent', colors.onAccent, colors.accent],
    ['onAccent hover', colors.onAccent, colors.accentHover],
    ['onAccent pressed', colors.onAccent, colors.accentPressed],
    ['on dark', color.text.onDark, color.surface.dark],
    ['on dark muted', color.text.onDarkMuted, color.surface.dark],
    ['lemon chiffon on dark', color.brand.lemonChiffon, color.surface.dark],
    ['danger', colors.danger, colors.surfaceRaised],
    ['success', colors.success, colors.surfaceRaised],
    ['warm ink on warm', color.text.warmInk, color.surface.warm],
    ['cool ink on cool', color.text.coolInk, color.surface.cool],
    ...Object.entries(toneColors).map(([tone, { fg, bg }]): [string, string, string] => [
      `${tone} badge`,
      fg,
      bg,
    ]),
  ])('%s meets AA body contrast', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  // Large text and icons: 3:1. Tertiary text is only used for large or non-essential text.
  it.each([
    ['tertiary text', colors.textTertiary, colors.surfaceRaised],
    ['focus ring on page', colors.focus, colors.surface],
    ['strong border is visible next to raised surface', colors.text, colors.borderStrong],
  ])('%s meets 3:1', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});

describe('scale', () => {
  it('uses a 4-point grid and 16px minimum body text', () => {
    for (const value of [...Object.values(spacing), ...Object.values(space)]) {
      expect(value % 4).toBe(0);
    }
    expect(typography.minBodySize).toBeGreaterThanOrEqual(16);
  });

  it('maps every status to a tone that has colours', () => {
    for (const tone of Object.values(statusTone)) expect(toneColors[tone]).toBeDefined();
  });
});

describe('portal CSS variables', () => {
  it('declares every colour group and the bundled font variables', () => {
    const css = tokenCss();
    expect(css).toContain('--color-brand-rosewood: #6B0B0C;');
    expect(css).toContain('--color-semantic-error-bg: #FBE4E1;');
    expect(css).toContain('--font-sans: var(--font-figtree');
    expect(css).not.toContain('googleapis');
  });
});

describe('small text contrast (F-BUG-012)', () => {
  it('keeps the tertiary text colour for disabled states and borders only in portal.css', () => {
    const css = readFileSync(new URL('../styles/portal.css', import.meta.url), 'utf8');
    const rules = css
      .split('}')
      .filter((r) => /(^|[^-])color:\s*var\(--color-text-tertiary\)/.test(r));
    for (const rule of rules) expect(rule).toMatch(/:disabled|::placeholder/);
  });
});
