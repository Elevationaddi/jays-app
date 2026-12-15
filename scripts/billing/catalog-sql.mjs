// Prints the seed INSERT statements for migration 0032 from the domain catalogue
// (packages/domain/src/billing.ts). Run after `pnpm --filter @jays/domain build`:
//   node scripts/billing/catalog-sql.mjs > /tmp/catalog.sql
// The integration test billing-catalog.int.test.ts checks the migrated rows equal the constants.
import { SEED_FEATURES, SEED_PRODUCTS } from '../../packages/domain/dist/index.js';

const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const n = (v) => (v === null || v === undefined ? 'NULL' : String(v));
const arr = (xs) => `ARRAY[${xs.map(q).join(', ')}]::text[]`;
const out = [];

out.push(
  'INSERT INTO billing_features (key, feature_group, kind, generative_ai, status, name_en, name_ar) VALUES',
);
out.push(
  SEED_FEATURES.map(
    (f) =>
      `  (${q(f.key)}, ${q(f.group)}, ${q(f.kind)}, ${f.generativeAi}, ${q(f.status)}, ${q(f.name.en)}, ${q(f.name.ar)})`,
  ).join(',\n') + ';',
);
out.push('');
out.push(
  'INSERT INTO billing_products (key, kind, audience, product_group, status, modes, name_en, name_ar, sort_order) VALUES',
);
out.push(
  SEED_PRODUCTS.map(
    (p, i) =>
      `  (${q(p.key)}, ${q(p.kind)}, ${q(p.audience)}, ${q(p.group)}, ${q(p.status)}, ${p.modes.length ? arr(p.modes) : "'{}'::text[]"}, ${q(p.name.en)}, ${q(p.name.ar)}, ${(i + 1) * 10})`,
  ).join(',\n') + ';',
);
out.push('');
const grants = SEED_PRODUCTS.flatMap((p) => p.grants.map((g) => ({ p: p.key, ...g })));
out.push(
  'INSERT INTO billing_product_features (product_key, feature_key, limit_value, limit_period) VALUES',
);
out.push(
  grants
    .map(
      (g) =>
        `  (${q(g.p)}, ${q(g.feature)}, ${n(g.limit)}, ${g.limitPeriod ? q(g.limitPeriod) : 'NULL'})`,
    )
    .join(',\n') + ';',
);
out.push('');
const comps = SEED_PRODUCTS.flatMap((p) => p.components.map((c) => ({ p: p.key, c })));
out.push('INSERT INTO billing_bundle_components (bundle_key, component_key) VALUES');
out.push(comps.map((x) => `  (${q(x.p)}, ${q(x.c)})`).join(',\n') + ';');
out.push('');
const prices = SEED_PRODUCTS.flatMap((p) => p.prices.map((x) => ({ p: p.key, ...x })));
out.push(
  'INSERT INTO billing_prices (product_key, billing_interval, unit, amount_fils, from_price, effective_at, reason) VALUES',
);
out.push(
  prices
    .map(
      (x) =>
        `  (${q(x.p)}, ${q(x.interval)}, ${q(x.unit)}, ${x.amountFils}, ${x.fromPrice}, '2026-12-15T00:00:00Z', 'Founder-approved proposal, 15 December 2026 (ADR-0049)')`,
    )
    .join(',\n') + ';',
);
console.log(out.join('\n'));
