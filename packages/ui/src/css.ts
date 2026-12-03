import {
  color,
  contentMax,
  elevation,
  gutter,
  motion,
  radius,
  space,
  typeScale,
  typography,
} from './tokens.js';

const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/**
 * The tokens as CSS custom properties for the web portals. The generated file is committed
 * (apps/*\/src/app/tokens.css) and a test keeps it in step with tokens.ts. Font families point
 * at the variables next/font sets for the locally bundled fonts, so no font is fetched from a
 * third party at runtime.
 */
export function tokenCss(): string {
  const vars: [string, string | number][] = [];
  for (const [group, values] of Object.entries(color)) {
    for (const [name, value] of Object.entries(values)) {
      vars.push([`--color-${kebab(group)}-${kebab(name)}`, value]);
    }
  }
  for (const [k, v] of Object.entries(space)) vars.push([`--space-${k}`, `${v}px`]);
  for (const [k, v] of Object.entries(radius)) vars.push([`--radius-${k}`, `${v}px`]);
  for (const [k, v] of Object.entries(elevation)) vars.push([`--elevation-${k}`, v]);
  for (const [k, v] of Object.entries(gutter)) vars.push([`--gutter-${k}`, `${v}px`]);
  for (const [k, v] of Object.entries(contentMax)) vars.push([`--content-${kebab(k)}`, `${v}px`]);
  for (const [k, v] of Object.entries(motion.duration)) vars.push([`--duration-${k}`, `${v}ms`]);
  for (const [k, v] of Object.entries(motion.easing)) vars.push([`--easing-${k}`, v]);
  for (const [k, v] of Object.entries(typeScale)) {
    vars.push([`--type-${kebab(k)}-size`, `${v.size}px`]);
    vars.push([`--type-${kebab(k)}-line`, v.lineHeight]);
    if ('arabicLineHeight' in v) vars.push([`--type-${kebab(k)}-line-ar`, v.arabicLineHeight]);
  }
  vars.push(['--font-display', `var(--font-cormorant, 'Cormorant Garamond'), Georgia, serif`]);
  vars.push(['--font-sans', `var(--font-figtree, Figtree), ${typography.fontFamilyLatin}`]);
  vars.push([
    '--font-arabic',
    `var(--font-plex-arabic, 'IBM Plex Sans Arabic'), var(--font-figtree, Figtree), ${typography.fontFamilyArabic}`,
  ]);
  vars.push([
    '--font-arabic-display',
    `var(--font-naskh, 'Noto Naskh Arabic'), ${typography.fontFamilyArabicDisplay}`,
  ]);
  vars.push(['--font-mono', typography.fontFamilyMono]);
  const body = vars.map(([k, v]) => `  ${k}: ${v};`).join('\n');
  return `/* Generated from packages/ui/src/tokens.ts by scripts/design/sync-tokens.mjs. Do not edit. */\n:root {\n${body}\n}\n`;
}
