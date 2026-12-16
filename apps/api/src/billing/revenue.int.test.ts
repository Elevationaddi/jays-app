import {
  adCheckoutSchema,
  platformRevenueSchema,
  subscriptionCheckoutSchema,
} from '@jays/contracts';
import { uaeToday } from '@jays/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approvedShop } from '../testing/commerce.js';
import {
  adminLogin,
  bearer,
  type Harness,
  provisionAdmin,
  startHarness,
} from '../testing/harness.js';
import { AdsService } from './ads.service.js';

// Platform revenue analytics (ADR-0049 C6). Other files share the database and run in parallel,
// so the checks compare before and after with "at least".
let h: Harness;
let finance: string;
beforeAll(async () => {
  h = await startHarness();
  finance = bearer(await adminLogin(h, await provisionAdmin(h, ['finance'])));
});
afterAll(async () => {
  await h.close();
});

async function confirm(payment: { intentId: string; clientSecret: string }) {
  await h
    .http()
    .post(`/v1/mock-psp/intents/${payment.intentId}/confirm`)
    .send({ clientSecret: payment.clientSecret, outcome: 'success' })
    .expect(200);
  await h.deliverWebhooks();
}

async function revenue() {
  const today = uaeToday(h.clock.now());
  const res = await h
    .http()
    .get(`/v1/admin/billing/revenue?from=${today}&to=${today}`)
    .set('Authorization', finance)
    .expect(200);
  return platformRevenueSchema.parse(res.body);
}

describe('platform revenue', () => {
  it('reports plans, placements and recurring value from the ledger and invoices', async () => {
    const before = await revenue();
    const shop = await approvedShop(h);
    const sub = await h
      .http()
      .post(`/v1/businesses/${shop.businessId}/billing/subscription`)
      .set('Authorization', bearer(shop.owner))
      .send({ planKey: 'plan.retail', interval: 'month' })
      .expect(201);
    await confirm(subscriptionCheckoutSchema.parse(sub.body).payment!);
    const ad = await h
      .http()
      .post(`/v1/businesses/${shop.businessId}/ads`)
      .set('Authorization', bearer(shop.owner))
      .send({ placement: 'home_spotlight', startDate: uaeToday(h.clock.now()), units: 1 })
      .expect(201);
    await confirm(adCheckoutSchema.parse(ad.body).payment!);
    await h.app.get(AdsService).runSchedule(h.clock.now());

    const after = await revenue();
    expect(after.earned.subscriptionFils - before.earned.subscriptionFils).toBeGreaterThanOrEqual(
      19_900,
    );
    expect(after.earned.advertisingFils - before.earned.advertisingFils).toBeGreaterThanOrEqual(
      29_900,
    );
    expect(after.collected.plansFils - before.collected.plansFils).toBeGreaterThanOrEqual(19_900);
    expect(after.collected.placementsFils - before.collected.placementsFils).toBeGreaterThanOrEqual(
      29_900,
    );
    const e = after.earned;
    expect(e.totalFils).toBe(
      e.commissionFils + e.serviceFeeFils + e.subscriptionFils + e.advertisingFils,
    );
    expect(after.daily).toHaveLength(1);
    expect(after.daily[0]!.advertisingFils).toBe(e.advertisingFils);
    const retail = after.subscriptions.byPlan.find((p) => p.planKey === 'plan.retail');
    expect(retail?.running).toBeGreaterThanOrEqual(1);
    expect(after.subscriptions.mrrFils).toBeGreaterThanOrEqual(19_900);
    expect(after.pricingModels.subscription).toBeGreaterThanOrEqual(1);
    expect(after.placements.running).toBeGreaterThanOrEqual(1);
  });

  it('needs finance access', async () => {
    const catalog = bearer(await adminLogin(h, await provisionAdmin(h, ['catalog'])));
    await h.http().get('/v1/admin/billing/revenue').set('Authorization', catalog).expect(403);
  });
});
