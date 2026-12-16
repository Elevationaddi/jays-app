import {
  adminSubscriptionDetailSchema,
  businessBillingSchema,
  cancelSubscriptionResultSchema,
  subscriptionCheckoutSchema,
} from '@jays/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotificationsService } from '../aftercare/notifications.service.js';
import {
  addToCart,
  approvedShop,
  customerWithAddress,
  listedProduct,
} from '../testing/commerce.js';
import {
  adminLogin,
  bearer,
  type Harness,
  provisionAdmin,
  startHarness,
  uniqueEmail,
} from '../testing/harness.js';
import { SubscriptionsService } from './subscriptions.service.js';

// Business subscriptions (ADR-0049 section 4, migration 0035). Seeded prices: Retail AED 199 a
// month or 1,990 a year, Complete AED 399 / 3,990. Retail includes 3 team accounts.
const DAY = 86_400_000;
let h: Harness;
let financeA: string;
let financeB: string;
let support: string;
beforeAll(async () => {
  h = await startHarness();
  financeA = bearer(await adminLogin(h, await provisionAdmin(h, ['finance'])));
  financeB = bearer(await adminLogin(h, await provisionAdmin(h, ['finance'])));
  support = bearer(await adminLogin(h, await provisionAdmin(h, ['support'])));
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

async function subscribe(shop: Shop, planKey: string, interval: 'month' | 'year', status = 201) {
  return h
    .http()
    .post(`${base(shop)}/subscription`)
    .set('Authorization', bearer(shop.owner))
    .send({ planKey, interval })
    .expect(status);
}

async function confirm(
  payment: { intentId: string; clientSecret: string },
  outcome: 'success' | 'fail' = 'success',
) {
  await h
    .http()
    .post(`/v1/mock-psp/intents/${payment.intentId}/confirm`)
    .send({ clientSecret: payment.clientSecret, outcome })
    .expect(200);
  await h.deliverWebhooks();
}

async function subscribed(planKey = 'plan.retail', interval: 'month' | 'year' = 'month') {
  const shop = await approvedShop(h);
  const checkout = subscriptionCheckoutSchema.parse(
    (await subscribe(shop, planKey, interval)).body,
  );
  await confirm(checkout.payment!);
  return { shop, checkout };
}

async function unbalanced() {
  const { rows } = await sql<{ n: string }>`
    SELECT count(*) AS n FROM (
      SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
      HAVING sum(debit_fils) <> sum(credit_fils)) t`.execute(h.db);
  return Number(rows[0]?.n ?? 0);
}

async function balance(account: string, businessId: string) {
  const { rows } = await sql<{ net: string }>`
    SELECT coalesce(sum(e.credit_fils - e.debit_fils), 0) AS net
    FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.transaction_id
    WHERE e.account = ${account} AND t.business_id = ${businessId}`.execute(h.db);
  return Number(rows[0]?.net ?? 0);
}

const outbox = (type: string, businessId: string) =>
  h.db
    .selectFrom('outbox')
    .select(['id', 'payload'])
    .where('event_type', '=', type)
    .where(sql<string>`payload ->> 'businessId'`, '=', businessId)
    .execute();

describe('checkout and activation', () => {
  it('offers the live plans with what fits, and activates once the simulated payment succeeds', async () => {
    const shop = await approvedShop(h);
    const before = await billing(shop);
    expect(before.subscription).toBeNull();
    expect(before.pricingModel).toBe('legacy_commission');
    expect(before.checkoutAvailable).toBe(true);
    const retail = before.plans.find((p) => p.planKey === 'plan.retail')!;
    expect(retail).toMatchObject({
      monthFils: 19_900,
      yearFils: 199_000,
      teamAccounts: 3,
      comingSoon: false,
      problems: [],
    });
    // Enterprise is shown as coming soon, without a price.
    expect(before.plans.find((p) => p.planKey === 'plan.enterprise')).toMatchObject({
      comingSoon: true,
      monthFils: null,
      yearFils: null,
    });
    expect(before.plans.find((p) => p.planKey === 'plan.services')!.problems).toEqual([
      'mode_not_covered',
    ]);
    expect((await subscribe(shop, 'plan.services', 'month', 409)).body.error.code).toBe(
      'PLAN_DOES_NOT_FIT',
    );
    expect((await subscribe(shop, 'plan.enterprise', 'month', 422)).body.error.code).toBe(
      'PLAN_NOT_AVAILABLE',
    );

    const checkout = subscriptionCheckoutSchema.parse(
      (await subscribe(shop, 'plan.retail', 'month')).body,
    );
    expect(checkout.subscription.status).toBe('pending');
    expect(checkout.invoice).toMatchObject({
      kind: 'initial',
      status: 'open',
      subtotalFils: 19_900,
      netFils: 19_900,
      vatFils: 0,
      totalFils: 19_900,
      draft: true,
    });
    expect(checkout.invoice.number).toMatch(/^JSI-\d{4}-\d{6}$/);
    expect(checkout.payment?.amountFils).toBe(19_900);

    // A declined card leaves the invoice open; the next try is a new payment.
    await confirm(checkout.payment!, 'fail');
    expect((await billing(shop)).subscription?.status).toBe('pending');
    const retry = await h
      .http()
      .post(`${base(shop)}/invoices/${checkout.invoice.id}/pay`)
      .set('Authorization', bearer(shop.owner))
      .expect(200);
    expect(retry.body.intentId).not.toBe(checkout.payment!.intentId);
    await confirm(retry.body);

    const after = await billing(shop);
    expect(after.subscription).toMatchObject({ status: 'active', planKey: 'plan.retail' });
    expect(after.pricingModel).toBe('subscription');
    expect(after.openInvoice).toBeNull();
    expect(after.entitlements.map((e) => e.feature).sort()).toEqual([
      'core.shop',
      'limit.branches',
      'limit.team_accounts',
    ]);
    const end = new Date(after.subscription!.currentPeriodEnd!);
    const start = new Date(after.subscription!.currentPeriodStart!);
    expect(end.getUTCDate()).toBe(Math.min(start.getUTCDate(), end.getUTCDate()));
    expect(await balance('subscription_revenue', shop.businessId)).toBe(19_900);
    expect(await unbalanced()).toBe(0);
    expect(await outbox('subscription.activated', shop.businessId)).toHaveLength(1);
    expect(await outbox('subscription.payment_failed', shop.businessId)).toHaveLength(1);
    expect((await subscribe(shop, 'plan.retail', 'year', 409)).body.error.code).toBe(
      'SUBSCRIPTION_EXISTS',
    );
    const history = await h
      .http()
      .get(`${base(shop)}/history`)
      .set('Authorization', bearer(shop.owner))
      .expect(200);
    expect(history.body.map((e: { kind: string }) => e.kind)).toEqual([
      'activated',
      'payment_failed',
      'checkout_started',
    ]);
  });

  it('gives approved pilot businesses their first 30 days free (M-09)', async () => {
    const shop = await approvedShop(h);
    const admin = await h.db.selectFrom('admin_accounts').select('id').executeTakeFirstOrThrow();
    await h.db
      .insertInto('pilot_promotions')
      .values({
        business_id: shop.businessId,
        starts_at: h.clock.now(),
        ends_at: new Date(h.clock.now().getTime() + 30 * DAY),
        founder_approval: 'Fictional test approval',
        created_by: admin.id,
      })
      .execute();
    expect((await billing(shop)).foundingOfferEligible).toBe(true);
    const checkout = subscriptionCheckoutSchema.parse(
      (await subscribe(shop, 'plan.retail', 'month')).body,
    );
    expect(checkout.payment).toBeNull();
    expect(checkout.invoice).toMatchObject({ status: 'paid', totalFils: 0, paidVia: 'none' });
    expect(checkout.invoice.lines.map((l) => l.kind)).toEqual(['plan', 'founding_offer']);
    expect(checkout.subscription).toMatchObject({ status: 'active', foundingOffer: true });
    const s = checkout.subscription;
    expect(
      new Date(s.currentPeriodEnd!).getTime() - new Date(s.currentPeriodStart!).getTime(),
    ).toBe(30 * DAY);
    expect(await balance('subscription_revenue', shop.businessId)).toBe(0);
  });
});

describe('renewal, grace and suspension', () => {
  it('invoices before the period ends, reminds, then grace notices, suspension and reactivation', async () => {
    const { shop } = await subscribed();
    const svc = h.app.get(SubscriptionsService);
    const sub = await h.db
      .selectFrom('business_subscriptions')
      .selectAll()
      .where('business_id', '=', shop.businessId)
      .executeTakeFirstOrThrow();
    const end = sub.current_period_end!.getTime();
    const at = (ms: number) => new Date(end + ms);

    await svc.runSchedule(at(-8 * DAY));
    expect((await billing(shop)).openInvoice).toBeNull();
    await svc.runSchedule(at(-6 * DAY));
    await svc.runSchedule(at(-6 * DAY + 3600_000));
    const invoice = (await billing(shop)).openInvoice!;
    expect(invoice).toMatchObject({ kind: 'renewal', totalFils: 19_900 });
    expect(invoice.periodStart).toBe(sub.current_period_end!.toISOString());
    expect(await outbox('subscription.invoice_issued', shop.businessId)).toHaveLength(1);

    await svc.runSchedule(at(-12 * 3600_000));
    await svc.runSchedule(at(-11 * 3600_000));
    expect(await outbox('subscription.renewal_reminder', shop.businessId)).toHaveLength(1);

    await svc.runSchedule(at(3600_000));
    expect((await billing(shop)).subscription).toMatchObject({ status: 'past_due' });
    await svc.runSchedule(at(2 * 3600_000));
    await svc.runSchedule(at(3 * DAY + 3600_000));
    await svc.runSchedule(at(6 * DAY + 3600_000));
    expect(await outbox('subscription.grace_notice', shop.businessId)).toHaveLength(3);

    // During grace customers can still buy.
    const { variantIds } = await listedProduct(h, shop);
    const buyer = await customerWithAddress(h);
    await addToCart(h, buyer.customer, variantIds[0]!, 1);
    const quote = () =>
      h
        .http()
        .post('/v1/checkout/quote')
        .set('Authorization', bearer(buyer.customer))
        .send({ addressId: buyer.addressId });
    expect((await quote()).status).toBe(201);

    await svc.runSchedule(at(7 * DAY + 3600_000));
    expect((await billing(shop)).subscription?.status).toBe('suspended');
    expect(await outbox('subscription.suspended', shop.businessId)).toHaveLength(1);
    const paused = await quote();
    expect(paused.status).toBe(409);
    expect(paused.body.error.code).toBe('SELLER_PAUSED');

    // Paying the invoice reactivates the plan for the period it covers.
    const pay = await h
      .http()
      .post(`${base(shop)}/invoices/${invoice.id}/pay`)
      .set('Authorization', bearer(shop.owner))
      .expect(200);
    await confirm(pay.body);
    const back = await billing(shop);
    expect(back.subscription).toMatchObject({ status: 'active', pastDueSince: null });
    expect(back.subscription?.currentPeriodStart).toBe(invoice.periodStart);
    expect((await quote()).status).toBe(201);
    expect(await outbox('subscription.reactivated', shop.businessId)).toHaveLength(1);

    // Notices render in the owner's inbox.
    const ids = (await outbox('subscription.suspended', shop.businessId)).map((o) => o.id);
    // The run above was dated in the future; make the notice due now.
    await h.db
      .updateTable('outbox')
      .set({ available_at: h.clock.now() })
      .where('id', 'in', ids)
      .execute();
    await h.app.get(NotificationsService).dispatch(10, ids);
    const inbox = await h.db
      .selectFrom('notifications')
      .select(['title', 'body'])
      .where('user_id', '=', shop.owner.user.id)
      .where('event_type', '=', 'subscription.suspended')
      .execute();
    expect(inbox).toHaveLength(1);
    expect(inbox[0]!.body).toContain(invoice.number);
    expect(await unbalanced()).toBe(0);
  });

  it('ends a canceled plan at the period end and can be resumed before that', async () => {
    const { shop } = await subscribed();
    const cancel = () =>
      h
        .http()
        .post(`${base(shop)}/subscription/cancel`)
        .set('Authorization', bearer(shop.owner))
        .send({ reason: 'Closing the fictional shop' });
    const res = cancelSubscriptionResultSchema.parse((await cancel().expect(200)).body);
    expect(res.refund).toBeNull();
    expect(res.subscription).toMatchObject({ status: 'active', cancelAtPeriodEnd: true });
    expect((await cancel().expect(409)).body.error.code).toBe('ALREADY_CANCELED');
    await h
      .http()
      .post(`${base(shop)}/subscription/resume`)
      .set('Authorization', bearer(shop.owner))
      .expect(200);
    await cancel().expect(200);
    const svc = h.app.get(SubscriptionsService);
    const end = new Date((await billing(shop)).subscription!.currentPeriodEnd!);
    await svc.runSchedule(new Date(end.getTime() - 6 * DAY));
    expect((await billing(shop)).openInvoice).toBeNull();
    await svc.runSchedule(new Date(end.getTime() + 1000));
    const after = await billing(shop);
    expect(after.subscription).toMatchObject({ status: 'canceled' });
    expect(await outbox('subscription.ended', shop.businessId)).toHaveLength(1);
  });
});

describe('plan changes (M-08)', () => {
  it('upgrades at once with the unused days credited, and downgrades at the period end', async () => {
    const { shop } = await subscribed('plan.retail', 'month');
    // The shop runs products only; Complete covers it too.
    const up = await h
      .http()
      .post(`${base(shop)}/subscription/change`)
      .set('Authorization', bearer(shop.owner))
      .send({ planKey: 'plan.complete', interval: 'month' })
      .expect(200);
    const checkout = subscriptionCheckoutSchema.parse(up.body);
    expect(checkout.invoice).toMatchObject({ kind: 'upgrade', subtotalFils: 39_900 });
    // Paid moments ago: almost the whole Retail month is credited.
    expect(checkout.invoice.creditFils).toBeGreaterThan(19_800);
    expect(checkout.invoice.netFils).toBe(39_900 - checkout.invoice.creditFils);
    expect(checkout.subscription.planKey).toBe('plan.retail');
    await confirm(checkout.payment!);
    const after = await billing(shop);
    expect(after.subscription).toMatchObject({ planKey: 'plan.complete', status: 'active' });
    const model = await h.db
      .selectFrom('business_pricing_models')
      .select('plan_key')
      .where('business_id', '=', shop.businessId)
      .orderBy('effective_at', 'desc')
      .executeTakeFirstOrThrow();
    expect(model.plan_key).toBe('plan.complete');

    const down = await h
      .http()
      .post(`${base(shop)}/subscription/change`)
      .set('Authorization', bearer(shop.owner))
      .send({ planKey: 'plan.retail', interval: 'month' })
      .expect(200);
    expect(down.body.invoice).toBeNull();
    expect(down.body.subscription).toMatchObject({
      planKey: 'plan.complete',
      nextChange: { planKey: 'plan.retail', interval: 'month' },
    });
    const svc = h.app.get(SubscriptionsService);
    const end = new Date(after.subscription!.currentPeriodEnd!);
    await svc.runSchedule(new Date(end.getTime() - 6 * DAY));
    const renewal = (await billing(shop)).openInvoice!;
    expect(renewal).toMatchObject({ kind: 'renewal', planKey: 'plan.retail', totalFils: 19_900 });
    // Choosing the current plan again cancels the change; the renewal is reissued.
    await h
      .http()
      .post(`${base(shop)}/subscription/change`)
      .set('Authorization', bearer(shop.owner))
      .send({ planKey: 'plan.complete', interval: 'month' })
      .expect(200);
    expect((await billing(shop)).subscription?.nextChange).toBeNull();
    await svc.runSchedule(new Date(end.getTime() - 5 * DAY));
    expect((await billing(shop)).openInvoice).toMatchObject({ planKey: 'plan.complete' });
    expect(await unbalanced()).toBe(0);
  });

  it('refunds an annual plan canceled within 14 days, out of deferred revenue', async () => {
    const { shop } = await subscribed('plan.retail', 'year');
    expect(await balance('deferred_revenue', shop.businessId)).toBe(199_000);
    expect(await balance('subscription_revenue', shop.businessId)).toBe(0);
    const res = cancelSubscriptionResultSchema.parse(
      (
        await h
          .http()
          .post(`${base(shop)}/subscription/cancel`)
          .set('Authorization', bearer(shop.owner))
          .send({})
          .expect(200)
      ).body,
    );
    expect(res.subscription.status).toBe('canceled');
    expect(res.refund).toMatchObject({ method: 'simulated', status: 'pending' });
    expect(res.refund!.amountFils).toBeGreaterThan(198_900);
    await h.deliverWebhooks();
    const refund = await h.db
      .selectFrom('billing_refunds')
      .selectAll()
      .where('business_id', '=', shop.businessId)
      .executeTakeFirstOrThrow();
    expect(refund.status).toBe('succeeded');
    expect(await balance('deferred_revenue', shop.businessId)).toBe(0);
    expect(await balance('subscription_revenue', shop.businessId)).toBe(199_000 - refund.net_fils);
    expect(await unbalanced()).toBe(0);
  });

  it('releases an annual prepayment month by month', async () => {
    const { shop } = await subscribed('plan.complete', 'year');
    const start = new Date((await billing(shop)).subscription!.currentPeriodStart!);
    await h.app.get(SubscriptionsService).runSchedule(new Date(start.getTime() + 32 * DAY));
    expect(await balance('subscription_revenue', shop.businessId)).toBe(33_250);
    expect(await balance('deferred_revenue', shop.businessId)).toBe(399_000 - 33_250);
  });
});

describe('plan limits (M-10)', () => {
  it('limits Retail to 3 team accounts', async () => {
    const { shop } = await subscribed();
    const invite = () =>
      h
        .http()
        .post(`/v1/businesses/${shop.businessId}/invitations`)
        .set('Authorization', bearer(shop.owner))
        .send({ identifier: uniqueEmail('staff'), permissions: ['fulfillment'] });
    expect((await invite()).status).toBe(201);
    expect((await invite()).status).toBe(201);
    const third = await invite();
    expect(third.status).toBe(402);
    expect(third.body.error.code).toBe('FEATURE_LIMIT_REACHED');
  });
});

describe('admin console', () => {
  it('needs a second admin to approve a bank transfer, which pays the invoice', async () => {
    const shop = await approvedShop(h);
    const checkout = subscriptionCheckoutSchema.parse(
      (await subscribe(shop, 'plan.retail', 'month')).body,
    );
    const record = (auth: string, body: Record<string, unknown>) =>
      h.http().post('/v1/admin/billing/bank-transfers').set('Authorization', auth).send(body);
    const transfer = {
      invoiceId: checkout.invoice.id,
      amountFils: 19_900,
      bankReference: `FT${Date.now()}`,
      receivedOn: '2026-12-15',
    };
    expect((await record(support, transfer)).status).toBe(403);
    expect((await record(financeA, { ...transfer, amountFils: 100 })).body.error.code).toBe(
      'AMOUNT_MISMATCH',
    );
    const recorded = adminSubscriptionDetailSchema.parse(
      (await record(financeA, transfer).expect(201)).body,
    );
    const t = recorded.bankTransfers[0]!;
    expect(t.status).toBe('pending_approval');
    expect((await billing(shop)).openInvoice?.bankTransferPending).toBe(true);
    const decide = (auth: string) =>
      h
        .http()
        .post(`/v1/admin/billing/bank-transfers/${t.id}/decision`)
        .set('Authorization', auth)
        .send({ approve: true });
    expect((await decide(financeA)).body.error.code).toBe('SECOND_APPROVER_REQUIRED');
    const done = adminSubscriptionDetailSchema.parse((await decide(financeB).expect(200)).body);
    expect(done.subscription.status).toBe('active');
    expect(done.invoices[0]).toMatchObject({ status: 'paid', paidVia: 'bank_transfer' });
    expect(await balance('subscription_revenue', shop.businessId)).toBe(19_900);

    const listed = await h
      .http()
      .get('/v1/admin/billing/subscriptions?status=active')
      .set('Authorization', financeB)
      .expect(200);
    expect(listed.body.some((s: { id: string }) => s.id === done.subscription.id)).toBe(true);

    const canceled = adminSubscriptionDetailSchema.parse(
      (
        await h
          .http()
          .post(`/v1/admin/billing/subscriptions/${done.subscription.id}/cancel`)
          .set('Authorization', financeA)
          .send({ reason: 'Fictional test cancellation', immediately: true })
          .expect(200)
      ).body,
    );
    expect(canceled.subscription.status).toBe('canceled');
    expect(canceled.events.map((e) => e.kind)).toContain('canceled');
    expect(await unbalanced()).toBe(0);
  });
});
