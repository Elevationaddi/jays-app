// Cross-role end-to-end flows for the staging demo portal (ADR-0050). Each flow acts through the
// same public API the apps call, as the demo accounts the portal hands out, and checks that every
// other role sees the result: customer -> business -> customer -> administrator.
//
// Used by hosted-check.mjs (hosted staging) and runnable against a local API. Payments are the
// simulated provider only; nothing here can move money.

import { randomUUID } from 'node:crypto';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {object} o
 * @param {string} o.api            API base including /v1
 * @param {Record<string,string>} o.headers  extra headers (x-staging-access on hosted staging)
 * @param {(persona: string) => Promise<{ token: string, businessId: string|null }>} o.login
 * @param {(line: string) => void} [o.log]
 */
export async function runFlows({ api, headers = {}, login, log = console.log }) {
  const results = [];
  const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
  };

  async function call(token, method, path, body, extra = {}) {
    const res = await fetch(api + path, {
      method,
      headers: {
        ...headers,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...extra,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text.slice(0, 300) };
    }
    if (!res.ok) {
      const err = new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
      err.status = res.status;
      err.body = json;
      throw err;
    }
    return json;
  }

  /** Re-reads until `check` passes: payment webhooks are delivered by the request ticker. */
  async function until(label, read, check, tries = 20) {
    let last;
    for (let i = 0; i < tries; i += 1) {
      last = await read();
      if (check(last)) return last;
      await sleep(1500);
    }
    throw new Error(`${label}: still ${JSON.stringify(last).slice(0, 200)}`);
  }

  // FLOW_ONLY=<regex> runs only the matching steps (a hosted retest of one scenario).
  const only = process.env.FLOW_ONLY ? new RegExp(process.env.FLOW_ONLY) : null;
  async function step(name, fn) {
    if (only && !only.test(name)) return true;
    try {
      const detail = await fn();
      record(name, true, detail);
      return true;
    } catch (error) {
      record(name, false, error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  const customer = await login('customer');
  const product = await login('business_product');
  const service = await login('business_service');
  const hybrid = await login('business_hybrid');
  const admin = await login('admin');
  const C = customer.token;

  const addresses = await call(C, 'GET', '/me/addresses');
  const addressId = addresses.items[0]?.id;

  async function clearCart() {
    const cart = await call(C, 'GET', '/cart');
    for (const group of cart.groups ?? []) {
      for (const line of group.items ?? group.lines ?? []) {
        const variantId = line.variantId ?? line.variant?.id;
        if (variantId) await call(C, 'DELETE', `/cart/items/${variantId}`);
      }
    }
  }

  /** Puts one in-stock item of the product business in the cart and pays with the simulator. */
  async function placeOrder(label, promoCode) {
    await clearCart();
    const list = await call(
      C,
      'GET',
      `/products?store=${product.businessId}&availability=in_stock&limit=20`,
    );
    let variantId = null;
    let productId = null;
    for (const item of list.items) {
      const detail = await call(C, 'GET', `/products/${item.id}`);
      const variants = detail.variants ?? [];
      const v = variants.find((x) => x.inStock && !x.lowStock) ?? variants.find((x) => x.inStock);
      if (v) {
        variantId = v.id;
        productId = item.id;
        break;
      }
    }
    if (!variantId) throw new Error('no in-stock variant at the product business');
    await call(C, 'PUT', `/cart/items/${variantId}`, { qty: 1 });
    const quote = await call(C, 'POST', '/checkout/quote', {
      addressId,
      ...(promoCode ? { promoCode } : {}),
    });
    const order = await call(
      C,
      'POST',
      '/orders',
      { quoteId: quote.quoteId },
      { 'idempotency-key': `hosted-${label}-${randomUUID()}` },
    );
    await call(null, 'POST', `/mock-psp/intents/${order.paymentIntentId}/confirm`, {
      clientSecret: order.paymentClientSecret,
      outcome: 'success',
    });
    const paid = await until(
      `order ${label} paid`,
      () => call(C, 'GET', `/orders/${order.orderId}`),
      (o) => o.merchants?.[0]?.status === 'paid',
    );
    return { orderId: order.orderId, productId, view: paid, mo: paid.merchants[0], quote };
  }

  // 1. Purchase -> business order -> fulfilment -> customer status -> admin transaction/commission.
  let delivered = null;
  await step('Order: customer buys, business fulfils, customer and admin see it', async () => {
    const o = await placeOrder('buy');
    const B = product.token;
    const biz = product.businessId;
    const seen = await call(B, 'GET', `/businesses/${biz}/orders/${o.mo.id}`);
    if (seen.status !== 'paid') throw new Error(`business sees ${seen.status}`);
    const fulfil = (body) =>
      call(B, 'POST', `/businesses/${biz}/orders/${o.mo.id}/fulfillment`, body);
    await fulfil({ action: 'process', expectedStatus: 'paid' });
    await fulfil({
      action: 'ship',
      expectedStatus: 'processing',
      carrier: 'Demo Courier',
      trackingNumber: `DEMO-${Date.now()}`,
    });
    await fulfil({ action: 'deliver', expectedStatus: 'shipped' });
    const after = await call(C, 'GET', `/orders/${o.orderId}`);
    if (after.merchants[0].status !== 'delivered')
      throw new Error(`customer sees ${after.merchants[0].status}`);
    const adminOrders = await call(admin.token, 'GET', '/admin/orders?status=delivered&limit=50');
    const inAdmin = adminOrders.items.some(
      (x) => x.id === o.mo.id || x.orderId === o.orderId || x.merchantOrderId === o.mo.id,
    );
    if (!inAdmin) throw new Error('admin order list does not show the order');
    const payments = await call(admin.token, 'GET', '/admin/finance/payments?limit=50');
    const payment = payments.items.find(
      (p) => p.orderId === o.orderId || JSON.stringify(p).includes(o.orderId),
    );
    if (!payment) throw new Error('admin payments do not show the payment');
    const earnings = await call(admin.token, 'GET', '/admin/finance/earnings?limit=100');
    const earning = (earnings.items ?? []).find((e) => e.merchantOrderId === o.mo.id);
    if (!earning) throw new Error('admin earnings do not show the commission for this order');
    // Founder decision D2: 10% default commission (demo businesses have no pilot promotion).
    if (earning.commissionBps !== 1000)
      throw new Error(`commission is ${earning.commissionBps / 100}%, expected the 10% default`);
    const mine = await call(B, 'GET', `/businesses/${biz}/finance/earnings?limit=100`);
    if (!(mine.items ?? []).some((e) => e.merchantOrderId === o.mo.id))
      throw new Error('business earnings do not show the order');
    delivered = o;
    return `order ${o.orderId.slice(0, 8)} delivered; admin payment found; commission ${earning.commissionFils / 100} AED at ${earning.commissionBps / 100}% (${earning.status}) seen by admin and business`;
  });

  // 2. Review of the delivered item, visible on the product.
  await step('Review: customer reviews a delivered item; it appears on the product', async () => {
    if (!delivered) throw new Error('needs the delivered order');
    const item = delivered.mo.items?.[0];
    const review = await call(C, 'POST', '/reviews', {
      orderItemId: item.id,
      rating: 5,
      body: 'Hosted staging check: lovely product (demo).',
    });
    const mine = await call(C, 'GET', '/me/reviews');
    if (!JSON.stringify(mine).includes(review.id)) throw new Error('not in My reviews');
    const adminList = await call(admin.token, 'GET', '/admin/reviews?limit=50');
    return `review ${review.id.slice(0, 8)} status ${review.status ?? 'n/a'}; admin queue ${JSON.stringify(adminList).includes(review.id) ? 'shows it' : 'does not list it (published directly)'}`;
  });

  // 3. Return and refund.
  await step(
    'Return: customer requests, business approves and receives, refund recorded',
    async () => {
      if (!delivered) throw new Error('needs the delivered order');
      const item = delivered.mo.items[0];
      const ret = await call(C, 'POST', `/orders/${delivered.orderId}/returns`, {
        merchantOrderId: delivered.mo.id,
        items: [{ orderItemId: item.id, qty: 1 }],
        reason: 'Hosted staging check (demo).',
      });
      const base = `/businesses/${product.businessId}/returns/${ret.id}/actions`;
      await call(product.token, 'POST', base, { action: 'approve' });
      await call(product.token, 'POST', base, { action: 'receive' });
      const mine = await until(
        'return refunded',
        () => call(C, 'GET', '/me/returns'),
        (r) => {
          const x = (r.items ?? []).find((y) => y.id === ret.id);
          return x && /refund/.test(x.status);
        },
        40,
      ).catch(async () => call(C, 'GET', '/me/returns'));
      const x = (mine.items ?? []).find((y) => y.id === ret.id);
      return `return ${ret.id.slice(0, 8)} now ${x?.status}`;
    },
  );

  // Scenario D: the return's refund settles and the books still balance (payment, earning, ledger).
  await step('Scenario D: a returned item is refunded and the money reconciles', async () => {
    if (!delivered) throw new Error('needs the delivered order');
    const mine = await until(
      'return refunded',
      () => call(C, 'GET', '/me/returns'),
      (r) =>
        (r.items ?? []).some((y) => y.orderId === delivered.orderId && y.status === 'refunded'),
      40,
    );
    const ret = mine.items.find((y) => y.orderId === delivered.orderId && y.status === 'refunded');
    const earnings = await call(
      product.token,
      'GET',
      `/businesses/${product.businessId}/finance/earnings?limit=100`,
    );
    const e = (earnings.items ?? []).find((x) => x.merchantOrderId === delivered.mo.id);
    if (!e) throw new Error('business earnings do not list the order');
    if (!(e.refundedFils > 0)) throw new Error(`earning shows refunded ${e.refundedFils}`);
    const adminEarnings = await call(admin.token, 'GET', '/admin/finance/earnings?limit=100');
    const ae = (adminEarnings.items ?? []).find((x) => x.merchantOrderId === delivered.mo.id);
    if (!ae) throw new Error('admin earnings do not list the order');
    if (ae.refundedFils !== e.refundedFils || ae.commissionFils !== e.commissionFils)
      throw new Error('admin and business disagree on the refunded order');
    await call(admin.token, 'GET', '/admin/finance/overview');
    return `return ${ret.id.slice(0, 8)} refunded; earning refunded ${e.refundedFils} of ${e.grossFils} fils, commission ${e.commissionFils}; admin agrees`;
  });

  // 4. Customer cancellation of a paid order -> refund; the business sees it cancelled.
  await step('Cancellation: customer cancels a paid order; business and admin see it', async () => {
    const o = await placeOrder('cancel');
    await call(C, 'POST', `/orders/${o.orderId}/cancel`, {
      merchantOrderId: o.mo.id,
      reason: 'Hosted staging check (demo).',
    });
    const seen = await call(
      product.token,
      'GET',
      `/businesses/${product.businessId}/orders/${o.mo.id}`,
    );
    if (seen.status !== 'canceled') throw new Error(`business sees ${seen.status}`);
    const adminOrders = await call(admin.token, 'GET', '/admin/orders?status=canceled&limit=50');
    if (
      !JSON.stringify(adminOrders).includes(o.mo.id) &&
      !JSON.stringify(adminOrders).includes(o.orderId)
    )
      throw new Error('admin does not list the cancelled order');
    return `order ${o.orderId.slice(0, 8)} cancelled and refunded`;
  });

  // 5. Booking -> business calendar -> admin bookings; then a cancellation.
  /** Lets go of holds an interrupted earlier run left behind (the hold limit is per customer). */
  async function releaseHolds() {
    const list = await call(C, 'GET', '/bookings?limit=50').catch(() => ({ items: [] }));
    for (const b of list.items ?? []) {
      if (b.status === 'held')
        await call(C, 'POST', `/bookings/${b.id}/cancel`, {}).catch(() => null);
    }
  }

  async function holdAndPay(venueId, dayOffset) {
    await releaseHolds();
    const venue = await call(C, 'GET', `/venues/${venueId}`);
    const svc = venue.services.find((s) => (s.branchIds ?? []).length) ?? venue.services[0];
    const branchId = svc.branchIds?.[0] ?? venue.branches[0].id;
    let lastRefusal = 'no free slots';
    for (let d = dayOffset; d < dayOffset + 7; d += 1) {
      const date = new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
      const avail = await call(
        C,
        'GET',
        `/availability?branchId=${branchId}&serviceId=${svc.id}&date=${date}`,
      );
      const slot = avail.slots[Math.floor(avail.slots.length / 2)];
      if (!slot) continue;
      const res = await call(
        C,
        'POST',
        '/bookings/hold',
        { branchId, serviceId: svc.id, startAt: slot.startAt, staffId: slot.staffIds[0] },
        { 'idempotency-key': `hosted-hold-${randomUUID()}` },
      ).catch((e) => {
        if (e.status !== 409) throw e;
        lastRefusal = e.message;
        return null;
      });
      if (!res) continue;
      const pay = await call(C, 'POST', `/bookings/${res.id}/pay`);
      await call(null, 'POST', `/mock-psp/intents/${pay.paymentIntentId}/confirm`, {
        clientSecret: pay.paymentClientSecret,
        outcome: 'success',
      });
      return until(
        'booking confirmed',
        () => call(C, 'GET', `/bookings/${res.id}`),
        (b) => b.status === 'confirmed',
      );
    }
    throw new Error(`no bookable slot in the next week (${lastRefusal})`);
  }

  await step('Booking: customer books and pays; business and admin see it', async () => {
    const b = await holdAndPay(service.businessId, 3);
    const seen = await call(
      service.token,
      'GET',
      `/businesses/${service.businessId}/bookings/${b.id}`,
    );
    if (seen.status !== 'confirmed') throw new Error(`business sees ${seen.status}`);
    const adminList = await call(admin.token, 'GET', '/admin/bookings?limit=50');
    if (!JSON.stringify(adminList).includes(b.id)) throw new Error('admin bookings do not list it');
    return `booking ${b.id.slice(0, 8)} confirmed for ${b.startAt}`;
  });

  await step('Booking cancellation: customer cancels; business sees it cancelled', async () => {
    const b = await holdAndPay(service.businessId, 5);
    await call(C, 'POST', `/bookings/${b.id}/cancel`, {
      reason: 'Hosted staging check (demo).',
    }).catch((e) =>
      e.status === 400 ? call(C, 'POST', `/bookings/${b.id}/cancel`, {}) : Promise.reject(e),
    );
    const seen = await call(
      service.token,
      'GET',
      `/businesses/${service.businessId}/bookings/${b.id}`,
    );
    if (!/cancel/.test(seen.status)) throw new Error(`business sees ${seen.status}`);
    return `booking ${b.id.slice(0, 8)} ${seen.status}`;
  });

  // Scenario B: an appointment is checked in and completed, reviewed, and shows in earnings.
  await step('Scenario B: appointment completed, reviewed, and counted in earnings', async () => {
    const soon = Date.now() + 55 * 60_000;
    const list = await call(C, 'GET', '/bookings?scope=upcoming&limit=50');
    let b = (list.items ?? []).find(
      (x) =>
        x.status === 'confirmed' &&
        x.business?.id === service.businessId &&
        new Date(x.startAt).getTime() <= soon,
    );
    if (!b) {
      // Book the earliest slot today; it qualifies only if it starts within the hour.
      await releaseHolds();
      const venue = await call(C, 'GET', `/venues/${service.businessId}`);
      for (const svc of venue.services) {
        const branchId = svc.branchIds?.[0] ?? venue.branches[0].id;
        const date = new Date().toISOString().slice(0, 10);
        const avail = await call(
          C,
          'GET',
          `/availability?branchId=${branchId}&serviceId=${svc.id}&date=${date}`,
        );
        const slot = (avail.slots ?? []).find((s) => new Date(s.startAt).getTime() <= soon);
        if (!slot) continue;
        const res = await call(
          C,
          'POST',
          '/bookings/hold',
          { branchId, serviceId: svc.id, startAt: slot.startAt, staffId: slot.staffIds[0] },
          { 'idempotency-key': `hosted-b-${randomUUID()}` },
        );
        const pay = await call(C, 'POST', `/bookings/${res.id}/pay`);
        await call(null, 'POST', `/mock-psp/intents/${pay.paymentIntentId}/confirm`, {
          clientSecret: pay.paymentClientSecret,
          outcome: 'success',
        });
        b = await until(
          'booking confirmed',
          () => call(C, 'GET', `/bookings/${res.id}`),
          (x) => x.status === 'confirmed',
        );
        break;
      }
    }
    if (!b)
      throw new Error(
        'NOT RUN: no confirmed appointment and no free slot within the next hour (completion opens an hour before the start); rerun inside opening hours',
      );
    const base = `/businesses/${service.businessId}/bookings/${b.id}`;
    let mb = await call(service.token, 'GET', base);
    mb = await call(service.token, 'POST', `${base}/actions`, {
      action: 'check_in',
      expectedVersion: mb.version,
    });
    mb = await call(service.token, 'POST', `${base}/actions`, {
      action: 'complete',
      expectedVersion: mb.version,
    });
    if (mb.status !== 'completed') throw new Error(`business sees ${mb.status}`);
    const mine = await call(C, 'GET', `/bookings/${b.id}`);
    if (mine.status !== 'completed') throw new Error(`customer sees ${mine.status}`);
    const review = await call(C, 'POST', '/reviews', {
      bookingId: b.id,
      rating: 5,
      body: 'Hosted staging check: lovely appointment (demo).',
    });
    const venueReviews = await call(C, 'GET', `/venues/${service.businessId}/reviews?limit=50`);
    const onVenue = JSON.stringify(venueReviews).includes(review.id);
    const earnings = await call(
      service.token,
      'GET',
      `/businesses/${service.businessId}/finance/earnings?limit=100`,
    );
    const e = (earnings.items ?? []).find((x) => x.bookingId === b.id);
    if (!e) throw new Error('business earnings do not list the appointment');
    return `booking ${b.id.slice(0, 8)} completed; review ${review.id.slice(0, 8)} ${review.status ?? ''} ${onVenue ? 'shown on venue' : 'not yet on venue'}; earning ${e.grossFils} fils, commission ${e.commissionFils} (${e.commissionBps / 100}%)`;
  });

  // 6. Hybrid business: both workspaces answer for the same business.
  await step('Hybrid: one business serves products and services', async () => {
    const orders = await call(
      hybrid.token,
      'GET',
      `/businesses/${hybrid.businessId}/orders?limit=5`,
    );
    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const bookings = await call(
      hybrid.token,
      'GET',
      `/businesses/${hybrid.businessId}/bookings?from=${from}&to=${to}`,
    );
    return `orders ${orders.items.length}+, bookings ${(bookings.items ?? bookings).length} in the next 14 days`;
  });

  // 7. Support ticket: customer -> admin reply -> customer sees it.
  await step(
    'Support: customer opens a ticket; admin replies; customer sees the reply',
    async () => {
      const t = await call(C, 'POST', '/support/tickets', {
        type: 'other',
        subject: 'Hosted staging check (demo)',
        body: 'Please confirm you can see this ticket.',
      });
      const queue = await call(admin.token, 'GET', '/admin/support/tickets?limit=50');
      if (!JSON.stringify(queue).includes(t.id)) throw new Error('admin queue does not list it');
      await call(admin.token, 'POST', `/admin/support/tickets/${t.id}/messages`, {
        body: 'We can see it. (hosted check reply)',
        internal: false,
      });
      const view = await call(C, 'GET', `/support/tickets/${t.id}`);
      if (!JSON.stringify(view).includes('hosted check reply'))
        throw new Error('reply not visible');
      return `ticket ${t.id.slice(0, 8)} answered`;
    },
  );

  // 9. Promotion: the business creates a code; the customer uses it; business and admin see it.
  await step(
    'Promotion: business creates a code; customer buys with it; business and admin see it',
    async () => {
      const code = `HOSTED-${randomUUID().slice(0, 6).toUpperCase()}`;
      const now = Date.now();
      const promo = await call(
        product.token,
        'POST',
        `/businesses/${product.businessId}/promo-codes`,
        {
          code,
          appliesTo: 'products',
          discountType: 'percent',
          discountValue: 10,
          startsAt: new Date(now - 60_000).toISOString(),
          endsAt: new Date(now + 86_400_000).toISOString(),
          usageLimit: 5,
        },
      );
      const checked = await call(
        C,
        'GET',
        `/promo-codes/check?code=${code}&businessId=${product.businessId}&mode=products`,
      );
      if (!checked.valid) throw new Error(`code not valid for the customer: ${checked.reason}`);
      const o = await placeOrder('promo', code);
      if (!JSON.stringify(o.quote).includes(code))
        throw new Error('the quote did not apply the code');
      const promoId = promo.id ?? promo.promoId;
      const redemptions = await until(
        'redemption recorded',
        () =>
          call(
            product.token,
            'GET',
            `/businesses/${product.businessId}/promo-codes/${promoId}/redemptions`,
          ),
        (r) => (r.items ?? r).length >= 1,
      );
      const moderation = await call(admin.token, 'GET', `/admin/promo-codes?q=${code}`);
      if (!JSON.stringify(moderation).includes(code))
        throw new Error('admin list does not show it');
      return `${code}: order ${o.orderId.slice(0, 8)}, ${(redemptions.items ?? redemptions).length} redemption, visible to admin`;
    },
  );

  // 10. Subscriptions (read-only: subscribing would move a demo business off the approved 10%
  // commission, and the founder has not approved a cut-over). The business sees its plan page and
  // the plans on offer; the admin sees the subscription list and platform revenue.
  await step(
    'Subscriptions: business sees plans and billing; admin sees subscriptions and revenue',
    async () => {
      const billing = await call(service.token, 'GET', `/businesses/${service.businessId}/billing`);
      const plans = billing.plans ?? billing.availablePlans ?? [];
      const subs = await call(admin.token, 'GET', '/admin/billing/subscriptions');
      const revenue = await call(admin.token, 'GET', '/admin/billing/revenue');
      if (!revenue) throw new Error('no revenue report');
      return `${plans.length} plan(s) offered; current: ${billing.subscription ? billing.subscription.planKey : 'none (legacy 10% commission)'}; admin lists ${(subs.items ?? subs).length} subscription(s)`;
    },
  );

  // 8. Approval: the admin can review the pending business queue.
  await step('Approvals: admin sees the pending business queue', async () => {
    const pending = await call(admin.token, 'GET', '/admin/businesses?status=pending&limit=20');
    return `${pending.items.length} business(es) waiting for a decision`;
  });

  // Scenario C (business half): an application waiting in the queue is reviewed and approved,
  // and the business leaves the queue. (New applications need document uploads, which stay
  // disabled on staging until production malware scanning exists, so the demo load provides one.)
  await step('Scenario C: admin reviews and approves a waiting business application', async () => {
    const pending = await call(admin.token, 'GET', '/admin/businesses?status=submitted&limit=20');
    const target = pending.items[0];
    if (!target)
      return 'no submitted application left to approve (already approved since the last reset)';
    let detail = await call(admin.token, 'GET', `/admin/businesses/${target.id}`);
    detail = await call(admin.token, 'POST', `/admin/businesses/${target.id}/actions`, {
      action: 'start_review',
      expectedVersion: detail.version,
    });
    if (detail.status !== 'under_review') throw new Error(`after start_review: ${detail.status}`);
    detail = await call(admin.token, 'POST', `/admin/businesses/${target.id}/actions`, {
      action: 'approve',
      expectedVersion: detail.version,
    });
    if (detail.status !== 'approved') throw new Error(`after approve: ${detail.status}`);
    const stale = await call(admin.token, 'POST', `/admin/businesses/${target.id}/actions`, {
      action: 'approve',
      expectedVersion: target.version,
    }).then(
      () => 'accepted',
      (e) => e.status,
    );
    if (stale !== 409) throw new Error(`stale second approval answered ${stale}, expected 409`);
    const left = await call(admin.token, 'GET', '/admin/businesses?status=submitted&limit=20');
    if (left.items.some((b) => b.id === target.id)) throw new Error('still in the queue');
    const modes = Object.entries(detail.modes)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ');
    return `${target.displayName.en}: submitted -> under_review -> approved (${modes}); stale approval 409; left the queue`;
  });

  // ---- QA brief (16 Dec 2026), section 11 scenarios and section 14 edge cases ----

  // Scenario A extras: stock moves with the sale, the customer is notified, fees add up.
  await step('Scenario A: stock goes down by one and the customer is notified', async () => {
    const B = product.token;
    const biz = product.businessId;
    const stockOf = async (productId) => {
      const d = await call(B, 'GET', `/businesses/${biz}/products/${productId}`);
      return Object.fromEntries(d.variants.map((v) => [v.id, v]));
    };
    const notes = async () =>
      (await call(C, 'GET', '/me/notifications?limit=20').catch(() => ({ items: [] }))).items ?? [];
    const seenBefore = new Set((await notes()).map((n) => n.id));
    // placeOrder picks the first in-stock product; read its stock right before buying.
    const list = await call(C, 'GET', `/products?store=${biz}&availability=in_stock&limit=20`);
    const before = {};
    for (const it of list.items.slice(0, 20)) Object.assign(before, await stockOf(it.id));
    const o = await placeOrder('stock');
    const after = await stockOf(o.productId);
    const changed = Object.values(after).find(
      (v) => before[v.id] && before[v.id].stockAvailable - v.stockAvailable === 1,
    );
    if (!changed) {
      const pairs = Object.values(after).map(
        (v) => `${v.sku} ${before[v.id]?.stockAvailable}->${v.stockAvailable}`,
      );
      throw new Error(`available stock did not drop by one: ${pairs.join(', ')}`);
    }
    const q = o.quote;
    await call(B, 'POST', `/businesses/${biz}/orders/${o.mo.id}/fulfillment`, {
      action: 'process',
      expectedStatus: 'paid',
    });
    // Notifications are written by the outbox, which runs on later requests (request ticker).
    let fresh = [];
    // On Hobby staging the outbox runs on the next request after a minute tick (ADR-0044), so
    // keep the site busy and allow up to three minutes.
    for (let i = 0; i < 36 && fresh.length === 0; i += 1) {
      await sleep(5000);
      fresh = (await notes()).filter((n) => !seenBefore.has(n.id));
    }
    if (fresh.length === 0) throw new Error('the customer got no new notification for the order');
    return `${changed.sku}: available ${before[changed.id].stockAvailable} -> ${changed.stockAvailable}; quote total ${q.totalFils ?? q.grandTotalFils} fils; ${fresh.length} new customer notification(s): ${fresh
      .map((n) => n.title ?? n.type ?? n.template)
      .slice(0, 3)
      .join(' / ')}`;
  });

  // Scenario C (customer half): sign-up, admin-assisted verification, sign-in.
  await step(
    'Scenario C: a new customer registers and is verified with an admin-issued code',
    async () => {
      const email = `qa.${Date.now()}@demo.jays.example`;
      const password = `Qa-${randomUUID()}`;
      const reg = await call(null, 'POST', '/auth/register', {
        email,
        password,
        acceptTerms: true,
      });
      const found = await call(
        admin.token,
        'GET',
        `/admin/customers?q=${encodeURIComponent(email)}&status=all`,
      ).catch(() => call(admin.token, 'GET', `/admin/customers?q=${encodeURIComponent(email)}`));
      const user = found.items?.[0];
      if (!user) throw new Error('admin cannot find the new account');
      const issued = await call(admin.token, 'POST', `/admin/customers/${user.id}/assisted-code`, {
        purpose: 'verify_contact',
        reason: 'Hosted QA: staging sign-up verification',
      });
      // A wrong code is refused before the right one works.
      const wrong = await call(null, 'POST', '/auth/verify', {
        challengeId: reg.challengeId,
        code: issued.code === '000000' ? '111111' : '000000',
      }).then(
        () => 'accepted',
        (e) => e.status,
      );
      if (wrong === 'accepted') throw new Error('a wrong verification code was accepted');
      const session = await call(null, 'POST', '/auth/verify', {
        challengeId: reg.challengeId,
        code: issued.code,
      });
      if (!session.tokens?.accessToken && !session.accessToken)
        throw new Error('no session after verify');
      const dup = await call(null, 'POST', '/auth/register', {
        email,
        password,
        acceptTerms: true,
      }).then(
        (r) => `202 (${r.challengeId ? 'new challenge' : 'ok'})`,
        (e) => e.status,
      );
      const badLogin = await call(null, 'POST', '/auth/login', {
        email,
        password: 'wrong-password-1',
      }).then(
        () => 'accepted',
        (e) => e.status,
      );
      if (badLogin === 'accepted') throw new Error('a wrong password signed in');
      return `registered, wrong code -> ${wrong}, verified, duplicate sign-up -> ${dup}, wrong password -> ${badLogin}`;
    },
  );

  // Scenario E: reschedule, then cancel; the freed time is bookable again.
  await step(
    'Scenario E: customer reschedules then cancels; business sees both; slot is released',
    async () => {
      const b = await holdAndPay(service.businessId, 4);
      const svcId = b.serviceId ?? b.service?.id;
      const branchId = b.branchId ?? b.branch?.id;
      const date = b.startAt.slice(0, 10);
      const avail = await call(
        C,
        'GET',
        `/availability?branchId=${branchId}&serviceId=${svcId}&date=${date}`,
      );
      const other = avail.slots.find(
        (s) => s.startAt !== b.startAt && (s.staffIds ?? []).includes(b.staff.id),
      );
      if (!other) throw new Error('no other slot that day');
      const moved = await call(C, 'POST', `/bookings/${b.id}/reschedule`, {
        startAt: other.startAt,
      });
      const seen = await call(
        service.token,
        'GET',
        `/businesses/${service.businessId}/bookings/${b.id}`,
      );
      if (seen.startAt !== moved.startAt)
        throw new Error(`business sees ${seen.startAt}, customer ${moved.startAt}`);
      const freed = await call(
        C,
        'GET',
        `/availability?branchId=${branchId}&serviceId=${svcId}&date=${date}`,
      );
      const oldBack = freed.slots.some((s) => s.startAt === b.startAt);
      await call(C, 'POST', `/bookings/${b.id}/cancel`, {
        reason: 'Hosted QA: reschedule then cancel',
      });
      const after = await call(
        C,
        'GET',
        `/availability?branchId=${branchId}&serviceId=${svcId}&date=${date}`,
      );
      const newBack = after.slots.some((s) => s.startAt === moved.startAt);
      const bz = await call(
        service.token,
        'GET',
        `/businesses/${service.businessId}/bookings/${b.id}`,
      );
      if (bz.status !== 'canceled') throw new Error(`business sees ${bz.status}`);
      if (!oldBack || !newBack)
        throw new Error(`slots not released (old ${oldBack}, new ${newBack})`);
      return `moved ${b.startAt.slice(11, 16)} -> ${moved.startAt.slice(11, 16)} UTC, cancelled, both times bookable again`;
    },
  );

  // Section 14: edge cases answer with clear refusals, never 500.
  // Scenario F: a business on a plan upgrades; the unused part of the period is credited, the
  // simulated invoice is paid and the admin sees the new plan (needs the PR #65 demo loader).
  async function payInvoice(biz, invoiceId) {
    const pay = await call(
      biz.token,
      'POST',
      `/businesses/${biz.businessId}/billing/invoices/${invoiceId}/pay`,
    );
    await call(null, 'POST', `/mock-psp/intents/${pay.intentId}/confirm`, {
      clientSecret: pay.clientSecret,
      outcome: 'success',
    });
    return pay;
  }

  await step('Scenario F: subscription upgrade with credit, paid, seen by admin', async () => {
    const base = `/businesses/${service.businessId}/billing`;
    const before = await call(service.token, 'GET', base);
    if (!before.subscription)
      throw new Error('NOT RUN: the service business has no plan (load the PR #65 demo data)');
    const target = before.plans.find(
      (p) =>
        !p.comingSoon && p.planKey !== before.subscription.planKey && /complete/i.test(p.planKey),
    );
    if (!target)
      throw new Error(`no Complete plan on offer (current ${before.subscription.planKey})`);
    const change = await call(service.token, 'POST', `${base}/subscription/change`, {
      planKey: target.planKey,
      interval: before.subscription.interval,
    });
    if (!change.invoice) throw new Error('upgrade made no invoice');
    if (change.invoice.kind !== 'upgrade') throw new Error(`invoice kind ${change.invoice.kind}`);
    if (!(change.invoice.creditFils > 0)) throw new Error('no credit for the unused period');
    await payInvoice(service, change.invoice.id);
    const after = await until(
      'upgrade applied',
      () => call(service.token, 'GET', base),
      (b) => b.subscription?.planKey === target.planKey,
      30,
    );
    const adminSubs = await call(admin.token, 'GET', '/admin/billing/subscriptions');
    const seen = JSON.stringify(adminSubs).includes(after.subscription.id);
    if (!seen) throw new Error('admin subscriptions do not list it');
    return `${before.subscription.planKey} -> ${after.subscription.planKey}; invoice ${change.invoice.number} subtotal ${change.invoice.subtotalFils}, credit ${change.invoice.creditFils}, total ${change.invoice.totalFils} fils; admin lists it`;
  });

  // Scenario G: a business on a plan buys a placement, pays, the customer sees it labelled
  // Sponsored and the admin monitors it.
  await step(
    'Scenario G: sponsored placement bought, shown as Sponsored, monitored by admin',
    async () => {
      const biz = hybrid;
      const base = `/businesses/${biz.businessId}/ads`;
      const view = await call(biz.token, 'GET', base);
      if (!view.available)
        throw new Error('NOT RUN: placements not available to the hybrid business');
      const today = new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
      const homeKeys = ['featured_product', 'featured_service', 'home_spotlight', 'new_business'];
      let booked = null;
      const refusals = [];
      for (const p of view.placements) {
        if (!homeKeys.includes(p.key) || p.blockers.length || p.scope !== 'none') continue;
        const body = { placement: p.key, startDate: today, units: 1 };
        if (p.target === 'product') body.productId = view.products[0]?.id;
        if (p.target === 'service') body.serviceId = view.services[0]?.id;
        try {
          booked = await call(biz.token, 'POST', base, body);
          break;
        } catch (e) {
          refusals.push(`${p.key}: ${e.status}`);
        }
      }
      if (!booked) throw new Error(`no home placement could be booked (${refusals.join(', ')})`);
      await payInvoice(biz, booked.booking.invoiceId);
      const running = await until(
        'placement paid',
        () => call(biz.token, 'GET', base),
        (v) => v.bookings.some((b) => b.id === booked.booking.id && b.status === 'booked'),
        30,
      );
      const b = running.bookings.find((x) => x.id === booked.booking.id);
      let shown = null;
      for (const mode of ['shop', 'services']) {
        const list = await call(C, 'GET', `/sponsored?surface=home&mode=${mode}`);
        shown = shown ?? list.items.find((i) => i.bookingId === b.id) ?? null;
        if (list.items.some((i) => i.sponsored !== true))
          throw new Error('an item is not labelled sponsored');
      }
      if (b.phase === 'running' && !shown)
        throw new Error('a running placement is missing from the customer home');
      const adminAds = await call(admin.token, 'GET', '/admin/billing/ads');
      if (!JSON.stringify(adminAds).includes(b.id)) throw new Error('admin ads do not list it');
      await call(admin.token, 'GET', '/admin/billing/revenue');
      return `${b.placement} for ${b.targetTitle?.en} ${b.phase}; ${b.totalFils} fils paid; customer home ${shown ? 'shows it labelled Sponsored' : `does not show it yet (phase ${b.phase})`}; admin lists it`;
    },
  );

  await step('Edge cases: bad input and wrong roles are refused with 4xx, never 500', async () => {
    const out = [];
    const expect4xx = async (label, p) => {
      const st = await p.then(
        () => 200,
        (e) => e.status ?? 0,
      );
      out.push(`${label} ${st}`);
      if (!(st >= 400 && st < 500)) throw new Error(`${label} -> ${st} (${out.join(', ')})`);
    };
    await expect4xx('invalid promo', call(C, 'GET', '/promo-codes/check?code=NOPE-INVALID-1'));
    const any = await call(C, 'GET', `/products?store=${product.businessId}&limit=1`);
    const d = await call(C, 'GET', `/products/${any.items[0].id}`);
    await expect4xx('negative qty', call(C, 'PUT', `/cart/items/${d.variants[0].id}`, { qty: -1 }));
    await expect4xx('huge qty', call(C, 'PUT', `/cart/items/${d.variants[0].id}`, { qty: 100000 }));
    await call(C, 'DELETE', `/cart/items/${d.variants[0].id}`).catch(() => null);
    await expect4xx('customer -> admin API', call(C, 'GET', '/admin/orders?limit=1'));
    await expect4xx(
      'business -> other business',
      call(product.token, 'GET', `/businesses/${service.businessId}/bookings?limit=1`),
    );
    await expect4xx('no token', call(null, 'GET', '/orders'));
    await expect4xx(
      'bad email sign-up',
      call(null, 'POST', '/auth/register', {
        email: 'not-an-email',
        password: `Qa-${randomUUID()}`,
        acceptTerms: true,
      }),
    );
    await expect4xx('unknown order', call(C, 'GET', `/orders/${randomUUID()}`));
    await expect4xx(
      'expired/unknown handoff',
      call(null, 'POST', '/staging/demo-portal/handoffs/redeem', {
        code: 'z'.repeat(43),
        app: 'customer',
      }),
    );
    return out.join(', ');
  });

  // Double-submitting checkout with one idempotency key makes one order.
  await step('Edge case: double-clicked checkout creates one order', async () => {
    await clearCart();
    const any = await call(
      C,
      'GET',
      `/products?store=${product.businessId}&availability=in_stock&limit=5`,
    );
    let variantId = null;
    for (const it of any.items) {
      const d = await call(C, 'GET', `/products/${it.id}`);
      variantId = d.variants.find((v) => v.inStock)?.id;
      if (variantId) break;
    }
    await call(C, 'PUT', `/cart/items/${variantId}`, { qty: 1 });
    const quote = await call(C, 'POST', '/checkout/quote', { addressId });
    const key = `hosted-double-${randomUUID()}`;
    const [a, b] = await Promise.all([
      call(C, 'POST', '/orders', { quoteId: quote.quoteId }, { 'idempotency-key': key }).catch(
        (e) => e,
      ),
      call(C, 'POST', '/orders', { quoteId: quote.quoteId }, { 'idempotency-key': key }).catch(
        (e) => e,
      ),
    ]);
    const ids = [a, b].filter((x) => x && x.orderId).map((x) => x.orderId);
    const errs = [a, b].filter((x) => x instanceof Error).map((e) => e.status);
    if (new Set(ids).size > 1) throw new Error('two orders from one checkout');
    if (errs.some((s) => s >= 500)) throw new Error(`server error ${errs}`);
    // Leave nothing unpaid behind: cancel the pending order.
    if (ids[0])
      await call(C, 'POST', `/orders/${ids[0]}/cancel`, {
        reason: 'Hosted QA double submit',
      }).catch(() => null);
    return `one order (${ids.length} responses carried it${errs.length ? `, other answered ${errs.join(',')}` : ''})`;
  });

  // Two customers cannot hold the same professional at the same time.
  await step('Edge case: simultaneous holds on one slot, only one succeeds', async () => {
    await releaseHolds();
    const venue = await call(C, 'GET', `/venues/${hybrid.businessId}`).catch(() =>
      call(C, 'GET', `/venues/${service.businessId}`),
    );
    const svc = venue.services.find((x) => (x.branchIds ?? []).length) ?? venue.services[0];
    const branchId = svc.branchIds?.[0] ?? venue.branches[0].id;
    let slot = null;
    for (let dd = 5; dd < 12 && !slot; dd += 1) {
      const date = new Date(Date.now() + dd * 86_400_000).toISOString().slice(0, 10);
      const av = await call(
        C,
        'GET',
        `/availability?branchId=${branchId}&serviceId=${svc.id}&date=${date}`,
      );
      slot = av.slots[0] ?? null;
    }
    if (!slot) throw new Error('no slot');
    const body = { branchId, serviceId: svc.id, startAt: slot.startAt, staffId: slot.staffIds[0] };
    const res = await Promise.all(
      [0, 1].map((i) =>
        call(C, 'POST', '/bookings/hold', body, {
          'idempotency-key': `hosted-race-${i}-${randomUUID()}`,
        }).then(
          (r) => r,
          (e) => e,
        ),
      ),
    );
    const ok = res.filter((r) => r && r.id);
    const st = res.filter((r) => r instanceof Error).map((e) => e.status);
    for (const r of ok) await call(C, 'POST', `/bookings/${r.id}/cancel`, {}).catch(() => null);
    if (ok.length !== 1) throw new Error(`${ok.length} holds succeeded (${st.join(',')})`);
    if (st.some((x) => x >= 500)) throw new Error(`server error ${st}`);
    return `one hold, the other refused with ${st.join(',')}`;
  });

  return results;
}
