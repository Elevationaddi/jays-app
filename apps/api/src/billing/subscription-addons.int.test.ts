import { businessBillingSchema, subscriptionCheckoutSchema } from '@jays/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approvedShop } from '../testing/commerce.js';
import { bearer, type Harness, startHarness, uniqueEmail } from '../testing/harness.js';
import { SubscriptionsService } from './subscriptions.service.js';

// Add-ons (ADR-0049 2.3, migration 0036). Seeded prices: Retail AED 199 a month with 3 team
// accounts and 1 branch; extra team account AED 19 a month each; extra branch AED 99.
const DAY = 86_400_000;
let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h.close();
});

type Shop = Awaited<ReturnType<typeof approvedShop>>;
const base = (shop: Shop) => `/v1/businesses/${shop.businessId}/billing`;

async function billing(shop: Shop) {
  const res = await h.http().get(base(shop)).set('Authorization', bearer(shop.owner)).expect(200);
  return businessBillingSchema.parse(res.body);
}

async function confirm(payment: { intentId: string; clientSecret: string }) {
  await h
    .http()
    .post(`/v1/mock-psp/intents/${payment.intentId}/confirm`)
    .send({ clientSecret: payment.clientSecret, outcome: 'success' })
    .expect(200);
  await h.deliverWebhooks();
}

async function subscribed(interval: 'month' | 'year' = 'month') {
  const shop = await approvedShop(h);
  const res = await h
    .http()
    .post(`${base(shop)}/subscription`)
    .set('Authorization', bearer(shop.owner))
    .send({ planKey: 'plan.retail', interval })
    .expect(201);
  await confirm(subscriptionCheckoutSchema.parse(res.body).payment!);
  return shop;
}

const buy = (shop: Shop, productKey: string, quantity = 1) =>
  h
    .http()
    .post(`${base(shop)}/addons`)
    .set('Authorization', bearer(shop.owner))
    .send({ productKey, quantity });

const schedule = (shop: Shop, productKey: string, quantity: number) =>
  h
    .http()
    .post(`${base(shop)}/addons/schedule`)
    .set('Authorization', bearer(shop.owner))
    .send({ productKey, quantity });

const invite = (shop: Shop) =>
  h
    .http()
    .post(`/v1/businesses/${shop.businessId}/invitations`)
    .set('Authorization', bearer(shop.owner))
    .send({ identifier: uniqueEmail('staff'), permissions: ['fulfillment'] });

async function payOpen(shop: Shop) {
  const open = (await billing(shop)).openInvoice!;
  const pay = await h
    .http()
    .post(`${base(shop)}/invoices/${open.id}/pay`)
    .set('Authorization', bearer(shop.owner))
    .expect(200);
  await confirm(pay.body);
  return open;
}

async function unbalanced() {
  const { rows } = await sql<{ n: string }>`
    SELECT count(*) AS n FROM (
      SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
      HAVING sum(debit_fils) <> sum(credit_fils)) t`.execute(h.db);
  return Number(rows[0]?.n ?? 0);
}

describe('add-ons', () => {
  it('sells extra team accounts for the rest of the month, raising the plan limit once paid', async () => {
    const shop = await subscribed();
    const before = await billing(shop);
    expect(before.addonsAvailable).toBe(true);
    const staff = before.addons.find((a) => a.productKey === 'addon.additional_staff');
    expect(staff).toMatchObject({ unitFils: 1_900, unit: 'seat', stackable: true, quantity: 0 });
    // Only add-ons that work today are on sale.
    expect(before.addons.find((a) => a.productKey === 'addon.local_area_boost')).toBeUndefined();

    const res = await buy(shop, 'addon.additional_staff', 2).expect(201);
    const checkout = subscriptionCheckoutSchema.parse(res.body);
    expect(checkout.invoice).toMatchObject({ kind: 'addon', planKey: 'plan.retail' });
    // Bought moments after the period started: almost the full 2 × AED 19.
    expect(checkout.invoice.netFils).toBeGreaterThan(3_790);
    expect(checkout.invoice.netFils).toBeLessThanOrEqual(3_800);
    expect(checkout.invoice.lines).toEqual([
      expect.objectContaining({ kind: 'addon', productKey: 'addon.additional_staff', quantity: 2 }),
    ]);
    // Not applied until paid: the owner plus 2 invitations reach Retail's 3.
    expect((await invite(shop)).status).toBe(201);
    expect((await invite(shop)).status).toBe(201);
    expect((await invite(shop)).status).toBe(402);

    await confirm(checkout.payment!);
    const after = await billing(shop);
    expect(after.addons.find((a) => a.productKey === 'addon.additional_staff')).toMatchObject({
      quantity: 2,
      nextQuantity: 2,
    });
    expect(after.entitlements.find((e) => e.feature === 'limit.team_accounts')?.limit).toBe(5);
    expect((await invite(shop)).status).toBe(201);
    expect((await invite(shop)).status).toBe(201);
    expect((await invite(shop)).status).toBe(402);

    // Fewer units would leave more team accounts than the plan allows.
    const down = await schedule(shop, 'addon.additional_staff', 0);
    expect(down.status).toBe(409);
    expect(down.body.error.code).toBe('PLAN_DOES_NOT_FIT');
    expect(await unbalanced()).toBe(0);
  });

  it('lets a business that needs more than the plan includes buy add-ons with its first plan', async () => {
    const shop = await approvedShop(h);
    // On the legacy commission model nothing limits the team: the owner plus 3 invitations.
    for (let i = 0; i < 3; i += 1) expect((await invite(shop)).status).toBe(201);
    const choose = (body: Record<string, unknown>) =>
      h
        .http()
        .post(`${base(shop)}/subscription`)
        .set('Authorization', bearer(shop.owner))
        .send({ planKey: 'plan.retail', interval: 'month', ...body });
    expect((await choose({})).body.error.code).toBe('PLAN_DOES_NOT_FIT');
    const yearly = await choose({
      interval: 'year',
      addons: [{ productKey: 'addon.additional_staff', quantity: 1 }],
    });
    expect(yearly.body.error.code).toBe('ADDONS_MONTHLY_ONLY');
    const notSold = await choose({
      addons: [{ productKey: 'addon.local_area_boost', quantity: 1 }],
    });
    expect(notSold.body.error.code).toBe('ADDON_NOT_AVAILABLE');

    const res = await choose({ addons: [{ productKey: 'addon.additional_staff', quantity: 1 }] });
    expect(res.status).toBe(201);
    const checkout = subscriptionCheckoutSchema.parse(res.body);
    expect(checkout.invoice).toMatchObject({ kind: 'initial', subtotalFils: 19_900 + 1_900 });
    expect(checkout.invoice.lines.map((l) => [l.kind, l.productKey, l.amountFils])).toEqual([
      ['plan', 'plan.retail', 19_900],
      ['addon', 'addon.additional_staff', 1_900],
    ]);
    await confirm(checkout.payment!);
    const after = await billing(shop);
    expect(after.subscription?.status).toBe('active');
    expect(after.addons.find((a) => a.productKey === 'addon.additional_staff')?.quantity).toBe(1);
    expect(after.entitlements.find((e) => e.feature === 'limit.team_accounts')?.limit).toBe(4);
    expect((await invite(shop)).status).toBe(402);
    expect(await unbalanced()).toBe(0);
  });

  it('renews add-ons with the plan, and removes them at the period end', async () => {
    const shop = await subscribed();
    const first = await buy(shop, 'addon.additional_branch').expect(201);
    await confirm(subscriptionCheckoutSchema.parse(first.body).payment!);
    // Another unit while one runs: one item, quantity 2.
    const second = await buy(shop, 'addon.additional_branch').expect(201);
    await confirm(subscriptionCheckoutSchema.parse(second.body).payment!);
    const held = await billing(shop);
    expect(held.addons.find((a) => a.productKey === 'addon.additional_branch')?.quantity).toBe(2);
    const end = new Date(held.subscription!.currentPeriodEnd!);

    const svc = h.app.get(SubscriptionsService);
    await svc.runSchedule(new Date(end.getTime() - 6 * DAY));
    const renewal = (await billing(shop)).openInvoice!;
    expect(renewal).toMatchObject({ kind: 'renewal', subtotalFils: 19_900 + 2 * 9_900 });
    expect(renewal.lines.map((l) => [l.kind, l.quantity, l.amountFils])).toEqual([
      ['plan', 1, 19_900],
      ['addon', 2, 19_800],
    ]);
    // No add-ons while the renewal is open.
    const blocked = await buy(shop, 'addon.additional_staff');
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('INVOICE_OPEN');

    // Removing one unit reissues the renewal on the next run.
    await schedule(shop, 'addon.additional_branch', 1).expect(200);
    // Voided now; another file's scheduler run (same database) may already have reissued it.
    const voided = (await billing(shop)).openInvoice;
    expect(voided === null || voided.subtotalFils === 19_900 + 9_900).toBe(true);
    await svc.runSchedule(new Date(end.getTime() - 5 * DAY));
    const reissued = (await billing(shop)).openInvoice!;
    expect(reissued.subtotalFils).toBe(19_900 + 9_900);
    await payOpen(shop);
    // The period ends: the paid renewal starts with one branch add-on.
    await svc.runSchedule(new Date(end.getTime() + 1000));
    const renewed = await billing(shop);
    expect(renewed.addons.find((a) => a.productKey === 'addon.additional_branch')).toMatchObject({
      quantity: 1,
      nextQuantity: 1,
    });
    const history = await h
      .http()
      .get(`${base(shop)}/history`)
      .set('Authorization', bearer(shop.owner))
      .expect(200);
    const kinds = (history.body as { kind: string }[]).map((e) => e.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        'addon_invoiced',
        'addon_added',
        'addon_change_scheduled',
        'addon_changed',
      ]),
    );
    expect(await unbalanced()).toBe(0);
  });

  it('refuses add-ons on annual plans and add-ons that are not on sale', async () => {
    const annual = await subscribed('year');
    expect((await billing(annual)).addonsAvailable).toBe(false);
    const yearly = await buy(annual, 'addon.additional_staff');
    expect(yearly.status).toBe(409);
    expect(yearly.body.error.code).toBe('ADDONS_MONTHLY_ONLY');

    const monthly = await subscribed();
    const soon = await buy(monthly, 'addon.local_area_boost');
    expect(soon.status).toBe(422);
    expect(soon.body.error.code).toBe('ADDON_NOT_AVAILABLE');
    // With an add-on running, the plan cannot move to annual billing.
    const b = await buy(monthly, 'addon.additional_staff').expect(201);
    await confirm(subscriptionCheckoutSchema.parse(b.body).payment!);
    const toYear = await h
      .http()
      .post(`${base(monthly)}/subscription/change`)
      .set('Authorization', bearer(monthly.owner))
      .send({ planKey: 'plan.complete', interval: 'year' });
    expect(toYear.status).toBe(409);
    expect(toYear.body.error.code).toBe('ADDONS_MONTHLY_ONLY');
  });

  it('keeps add-ons for owners only', async () => {
    const shop = await subscribed();
    const res = await h
      .http()
      .post(`${base(shop)}/addons`)
      .send({ productKey: 'addon.additional_staff', quantity: 1 });
    expect(res.status).toBe(401);
  });
});
