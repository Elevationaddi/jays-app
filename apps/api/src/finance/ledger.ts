import {
  allocateFee,
  bookingPriceParts,
  allocateRefund,
  commissionFor,
  commissionVatFor,
  feeRuleFor,
  type FeeRule,
  type FinanceMode,
  type FinanceSettingKey,
  type LedgerLine,
  postings,
  processingFeeFor,
  type FeeBearer,
  settingAt,
  promotionApplies,
} from '@jays/domain';
import type {
  CommissionDetailLine,
  PricingModelName,
  ServiceFeeDetailLine,
  Database,
  Db,
  LedgerKind,
  LedgerSourceType,
  TaxDocumentLine,
} from '@jays/db';
import { sql, type Transaction } from 'kysely';

type Localized = { en: string; ar: string };
import { issueCaptureDocuments, issueCreditNotes } from './tax-documents.js';

/**
 * Ledger and earnings helpers shared by payments, refunds, disputes and payouts (ADR-0015).
 * Every function runs inside the caller's transaction. Postings are idempotent per
 * (kind, source): a replayed webhook or a retried job never posts twice (T06).
 */
export type Trx = Transaction<Database>;
type Conn = Db | Trx;

/** Posts one balanced ledger transaction. Returns false if it was already posted. */
export async function post(
  trx: Trx,
  tx: {
    kind: LedgerKind;
    sourceType: LedgerSourceType;
    sourceId: string;
    businessId: string | null;
    occurredAt: Date;
    memo?: string;
  },
  lines: LedgerLine[],
): Promise<boolean> {
  const row = await trx
    .insertInto('ledger_transactions')
    .values({
      kind: tx.kind,
      source_type: tx.sourceType,
      source_id: tx.sourceId,
      business_id: tx.businessId,
      memo: tx.memo ?? null,
      occurred_at: tx.occurredAt,
    })
    .onConflict((oc) => oc.columns(['kind', 'source_type', 'source_id']).doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!row) return false;
  await trx
    .insertInto('ledger_entries')
    .values(
      lines.map((l) => ({
        transaction_id: row.id,
        account: l.account,
        business_id: l.businessId,
        debit_fils: l.debitFils,
        credit_fils: l.creditFils,
      })),
    )
    .execute();
  return true;
}

/** Balance a business is owed (credits minus debits on merchant_payable). Can be negative. */
export async function payableBalance(db: Conn, businessId: string): Promise<number> {
  const row = await db
    .selectFrom('ledger_entries')
    .select(sql<string>`coalesce(sum(credit_fils - debit_fils), 0)`.as('balance'))
    .where('account', '=', 'merchant_payable')
    .where('business_id', '=', businessId)
    .executeTakeFirstOrThrow();
  return Number(row.balance);
}

export async function feeRules(
  db: Conn,
  mode: FinanceMode,
  businessId: string,
  at: Date,
  categoryPath: readonly string[] = [],
) {
  const rows = await db
    .selectFrom('fee_rules')
    .select(['id', 'mode', 'business_id', 'category_id', 'commission_bps', 'effective_at'])
    .where('mode', '=', mode)
    .where((eb) => eb.or([eb('business_id', 'is', null), eb('business_id', '=', businessId)]))
    .where((eb) =>
      categoryPath.length > 0
        ? eb.or([eb('category_id', 'is', null), eb('category_id', 'in', [...categoryPath])])
        : eb('category_id', 'is', null),
    )
    .where('effective_at', '<=', at)
    .execute();
  const rules: FeeRule[] = rows.map((r) => ({
    id: r.id,
    mode: r.mode,
    businessId: r.business_id,
    categoryId: r.category_id,
    commissionBps: r.commission_bps,
    effectiveAt: r.effective_at,
  }));
  return feeRuleFor(rules, mode, businessId, at, categoryPath);
}

/** The pilot promotion in force for a business at a time, if any (ADR-0034). */
export async function activePromotion(db: Conn, businessId: string, at: Date) {
  const row = await db
    .selectFrom('pilot_promotions')
    .select(['id', 'starts_at', 'ends_at', 'cancelled_at'])
    .where('business_id', '=', businessId)
    .executeTakeFirst();
  if (!row) return null;
  const window = { startsAt: row.starts_at, endsAt: row.ends_at, cancelledAt: row.cancelled_at };
  return promotionApplies(window, at) ? { id: row.id } : null;
}

/** A category and its ancestors, nearest first (the tree is at most three levels deep). */
export async function categoryPath(db: Conn, categoryId: string | null): Promise<string[]> {
  if (!categoryId) return [];
  const { rows } = await sql<{ id: string }>`
    WITH RECURSIVE up AS (
      SELECT id, parent_id, 0 AS depth FROM categories WHERE id = ${categoryId}
      UNION ALL
      SELECT c.id, c.parent_id, up.depth + 1 FROM categories c JOIN up ON c.id = up.parent_id
    )
    SELECT id FROM up ORDER BY depth`.execute(db);
  return rows.map((r) => r.id);
}

export async function setting(db: Conn, key: FinanceSettingKey, at: Date): Promise<number> {
  const rows = await db
    .selectFrom('finance_settings')
    .select(['key', 'value', 'effective_at'])
    .where('key', '=', key)
    .where('effective_at', '<=', at)
    .execute();
  return settingAt(
    rows.map((r) => ({ key: r.key, value: r.value, effectiveAt: r.effective_at })),
    key,
    at,
  );
}

/** One commissionable line: its amount before VAT and the category it sold in. */
interface CommissionLine {
  ref: string;
  categoryId: string | null;
  baseFils: number;
}

/**
 * Records what a merchant earned from a captured payment, posts the capture and issues the
 * invoices. Commission (D2) is worked out per line on the amount before VAT, never on delivery,
 * using the most specific rule in force at capture; the result is copied onto the earning (T13:
 * later rule changes never touch it). VAT on commission (D4) applies only once the platform is
 * registered. Idempotent: one earning per suborder or booking.
 */
async function recordEarning(
  trx: Trx,
  input: {
    businessId: string;
    mode: FinanceMode;
    paymentId: string;
    grossFils: number;
    /** Travel or delivery charge (VAT included): no commission, none returned on its refund. */
    nonCommissionableFils?: number;
    lines: CommissionLine[];
    /** This earning's share of the payment's processing fee and who bears it (A7). */
    processingFee: { fils: number; bearer: FeeBearer };
    /**
     * The customer service fee from the order or booking snapshot (ADR-0049). A subscription
     * sale carries no commission; a legacy sale carries no fee. Absent: legacy.
     */
    serviceFee?: {
      model: PricingModelName;
      detail: ServiceFeeDetailLine[];
      feeFils: number;
      vatBps: number;
      vatFils: number;
      /** The processing fee on the service fee, always borne by the platform. */
      processingFils: number;
    };
    source: { merchantOrderId: string } | { bookingId: string };
    documents: {
      customerUserId: string | null;
      lines: TaxDocumentLine[];
      vatFils: number;
      reference: string;
    };
  },
  now: Date,
) {
  const detail: CommissionDetailLine[] = [];
  const fee = input.serviceFee;
  // Principle 3 (ADR-0049): a subscription-model sale is never charged commission.
  const subscription = fee?.model === 'subscription';
  // A pilot merchant's first 30 days carry 0% commission (ADR-0034), decided at capture time.
  const promotion = subscription ? null : await activePromotion(trx, input.businessId, now);
  for (const line of input.lines) {
    const path = await categoryPath(trx, line.categoryId);
    const rule =
      promotion || subscription
        ? undefined
        : await feeRules(trx, input.mode, input.businessId, now, path);
    const bps = rule?.commissionBps ?? 0;
    detail.push({
      ref: line.ref,
      categoryId: line.categoryId,
      feeRuleId: rule?.id ?? null,
      commissionBps: bps,
      baseFils: line.baseFils,
      commissionFils: commissionFor(line.baseFils, bps),
    });
  }
  const base = detail.reduce((t, d) => t + d.baseFils, 0);
  const commission = detail.reduce((t, d) => t + d.commissionFils, 0);
  const ruleIds = [...new Set(detail.map((d) => d.feeRuleId))];
  const registered = (await setting(trx, 'platform_vat_registered', now)) === 1;
  const vatBps = registered ? await setting(trx, 'commission_vat_bps', now) : 0;
  const vat = commissionVatFor(commission, vatBps, registered);
  const earning = await trx
    .insertInto('merchant_earnings')
    .values({
      business_id: input.businessId,
      source_type: 'merchantOrderId' in input.source ? 'merchant_order' : 'booking',
      merchant_order_id: 'merchantOrderId' in input.source ? input.source.merchantOrderId : null,
      booking_id: 'bookingId' in input.source ? input.source.bookingId : null,
      payment_id: input.paymentId,
      mode: input.mode,
      gross_fils: input.grossFils,
      non_commissionable_fils: input.nonCommissionableFils ?? 0,
      commission_base_fils: base,
      // One rule: its rate. Several: the blended rate, with each line in commission_detail.
      commission_bps:
        ruleIds.length === 1 ? (detail[0]?.commissionBps ?? 0) : blendedBps(commission, base),
      fee_rule_id: ruleIds.length === 1 ? (ruleIds[0] ?? null) : null,
      commission_fils: commission,
      commission_vat_bps: vatBps,
      commission_vat_fils: vat,
      commission_detail: JSON.stringify(detail),
      pilot_promotion_id: promotion?.id ?? null,
      processing_fee_fils: input.processingFee.fils,
      processing_fee_bearer: input.processingFee.bearer,
      pricing_model: subscription ? 'subscription' : 'legacy_commission',
      service_fee_base_fils: subscription
        ? (fee?.detail ?? []).reduce((t, d) => t + d.baseFils, 0)
        : 0,
      service_fee_fils: subscription ? (fee?.feeFils ?? 0) : 0,
      service_fee_vat_bps: subscription ? (fee?.vatBps ?? 0) : 0,
      service_fee_vat_fils: subscription ? (fee?.vatFils ?? 0) : 0,
      service_fee_processing_fils: subscription ? (fee?.processingFils ?? 0) : 0,
      service_fee_detail: JSON.stringify(subscription ? (fee?.detail ?? []) : []),
    })
    .onConflict((oc) => oc.doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!earning) return;
  await post(
    trx,
    {
      kind: 'capture',
      sourceType: 'merchant_earning',
      sourceId: earning.id,
      businessId: input.businessId,
      occurredAt: now,
    },
    postings.capture(input.businessId, input.grossFils, commission, vat),
  );
  if (input.processingFee.fils > 0) {
    await post(
      trx,
      {
        kind: 'processing_fee',
        sourceType: 'merchant_earning',
        sourceId: earning.id,
        businessId: input.businessId,
        occurredAt: now,
      },
      postings.processingFee(
        input.businessId,
        input.processingFee.fils,
        input.processingFee.bearer,
      ),
    );
  }
  if (subscription && fee && fee.feeFils + fee.vatFils > 0) {
    await post(
      trx,
      {
        kind: 'service_fee',
        sourceType: 'merchant_earning',
        sourceId: earning.id,
        businessId: null,
        occurredAt: now,
      },
      postings.serviceFee(fee.feeFils, fee.vatFils),
    );
  }
  if (subscription && fee && fee.processingFils > 0) {
    await post(
      trx,
      {
        kind: 'service_fee_processing',
        sourceType: 'merchant_earning',
        sourceId: earning.id,
        businessId: null,
        occurredAt: now,
      },
      postings.processingFee(input.businessId, fee.processingFils, 'platform'),
    );
  }
  await issueCaptureDocuments(trx, {
    earningId: earning.id,
    businessId: input.businessId,
    customerUserId: input.documents.customerUserId,
    lines: input.documents.lines,
    totalFils: input.grossFils,
    vatFils: input.documents.vatFils,
    commissionFils: commission,
    commissionVatFils: vat,
    commissionVatBps: vatBps,
    platformRegistered: registered,
    reference: input.documents.reference,
    serviceFee:
      subscription && fee
        ? { feeFils: fee.feeFils, vatFils: fee.vatFils, vatBps: fee.vatBps }
        : null,
    at: now,
  });
}

/**
 * The processing fee schedule in force (A7) and each earning's share of one payment's fee. The
 * simulated provider charges exactly this; a real provider's settlement report is reconciled
 * against it.
 */
/**
 * Each earning's share of the payment's processing fee, and the share on its service fee, which
 * the platform always bears (ADR-0049 3.3). The fee is worked out once on the whole payment.
 */
export async function processingFeesWithServiceFees(
  trx: Trx,
  parts: readonly { grossFils: number; serviceFeeFils: number }[],
  now: Date,
) {
  const flat = await processingFees(
    trx,
    parts.flatMap((p) => [p.grossFils, p.serviceFeeFils]),
    now,
  );
  return parts.map((_, i) => ({ merchant: flat[2 * i]!, serviceFeeFils: flat[2 * i + 1]!.fils }));
}

export async function processingFees(trx: Trx, grosses: readonly number[], now: Date) {
  const [bps, fixed, bearerSetting] = await Promise.all([
    setting(trx, 'processing_fee_bps', now),
    setting(trx, 'processing_fee_fixed_fils', now),
    setting(trx, 'processing_fee_bearer', now),
  ]);
  const bearer: FeeBearer = bearerSetting === 1 ? 'merchant' : 'platform';
  const total = processingFeeFor(
    grosses.reduce((t, g) => t + g, 0),
    bps,
    fixed,
  );
  return allocateFee(total, grosses).map((fils) => ({ fils, bearer }));
}

function blendedBps(commission: number, base: number) {
  return base > 0 ? Math.min(10_000, Math.round((commission * 10_000) / base)) : 0;
}

/**
 * A paid order: one earning per seller. Commission is on goods before VAT; delivery goes to the
 * seller with no commission (D2).
 */
export async function recordOrderCapture(trx: Trx, orderId: string, paymentId: string, now: Date) {
  const order = await trx
    .selectFrom('orders')
    .select(['user_id'])
    .where('id', '=', orderId)
    .executeTakeFirstOrThrow();
  const suborders = await trx
    .selectFrom('merchant_orders')
    .select([
      'id',
      'business_id',
      'delivery_fils',
      'tax_fils',
      'total_fils',
      'delivery_snapshot',
      'pricing_model',
      'service_fee_fils',
      'service_fee_vat_bps',
      'service_fee_vat_fils',
    ])
    .where('order_id', '=', orderId)
    .orderBy('id')
    .execute();
  const fees = await processingFeesWithServiceFees(
    trx,
    suborders.map((mo) => ({
      grossFils: mo.total_fils,
      serviceFeeFils: mo.service_fee_fils + mo.service_fee_vat_fils,
    })),
    now,
  );
  for (const [index, mo] of suborders.entries()) {
    const items = await trx
      .selectFrom('order_items as i')
      .innerJoin('products as p', 'p.id', 'i.product_id')
      .select([
        'i.id',
        'i.qty',
        'i.line_total_fils',
        'i.discount_fils',
        'i.tax_rate_bps',
        'i.tax_fils',
        'i.snapshot',
        'i.variant_id',
        'i.service_fee_rule_id',
        'i.service_fee_bps',
        'i.service_fee_base_fils',
        'i.service_fee_fils',
        'p.live_category_id',
      ])
      .where('i.merchant_order_id', '=', mo.id)
      .orderBy('i.id')
      .execute();
    const deliveryTax = Number(
      (mo.delivery_snapshot as { deliveryTaxFils?: number }).deliveryTaxFils ?? 0,
    );
    const docLines: TaxDocumentLine[] = items.map((i) => {
      const snap = i.snapshot as { title: Localized; variantName?: Localized };
      return {
        description: snap.variantName
          ? {
              en: `${snap.title.en} (${snap.variantName.en})`,
              ar: `${snap.title.ar} (${snap.variantName.ar})`,
            }
          : snap.title,
        qty: i.qty,
        totalFils: i.line_total_fils - i.discount_fils,
        vatRateBps: i.tax_rate_bps,
        vatFils: i.tax_fils,
      };
    });
    if (mo.delivery_fils > 0) {
      docLines.push({
        description: { en: 'Delivery', ar: 'التوصيل' },
        qty: 1,
        totalFils: mo.delivery_fils,
        vatRateBps:
          deliveryTax > 0
            ? Math.round((deliveryTax * 10_000) / (mo.delivery_fils - deliveryTax))
            : 0,
        vatFils: deliveryTax,
      });
    }
    await recordEarning(
      trx,
      {
        businessId: mo.business_id,
        mode: 'shop',
        paymentId,
        grossFils: mo.total_fils,
        nonCommissionableFils: mo.delivery_fils,
        processingFee: fees[index]!.merchant,
        serviceFee: {
          model: mo.pricing_model,
          detail: items.map((i) => ({
            ref: i.id,
            feeRuleId: i.service_fee_rule_id,
            feeBps: i.service_fee_bps,
            baseFils: i.service_fee_base_fils,
            feeFils: i.service_fee_fils,
          })),
          feeFils: mo.service_fee_fils,
          vatBps: mo.service_fee_vat_bps,
          vatFils: mo.service_fee_vat_fils,
          processingFils: fees[index]!.serviceFeeFils,
        },
        lines: items.map((i) => ({
          ref: i.id,
          categoryId: i.live_category_id,
          baseFils: Math.max(0, i.line_total_fils - i.discount_fils - i.tax_fils),
        })),
        source: { merchantOrderId: mo.id },
        documents: {
          customerUserId: order.user_id,
          lines: docLines,
          vatFils: mo.tax_fils,
          reference: `order ${mo.id.slice(0, 8).toUpperCase()}`,
        },
      },
      now,
    );
  }
}

export async function recordBookingCapture(
  trx: Trx,
  booking: { id: string; businessId: string; priceFils: number },
  paymentId: string,
  now: Date,
) {
  const b = await trx
    .selectFrom('bookings as b')
    .innerJoin('services as s', 's.id', 'b.service_id')
    .select([
      'b.user_id',
      'b.tax_fils',
      'b.snapshot',
      'b.travel_fee_fils',
      'b.addons',
      'b.addons_fils',
      'b.pricing_model',
      'b.service_fee_rule_id',
      'b.service_fee_bps',
      'b.service_fee_base_fils',
      'b.service_fee_fils',
      'b.service_fee_vat_bps',
      'b.service_fee_vat_fils',
      's.category_id',
      's.tax_class',
    ])
    .where('b.id', '=', booking.id)
    .executeTakeFirstOrThrow();
  const snap = b.snapshot as { service: { title: Localized } };
  const rate =
    b.tax_fils > 0 ? Math.round((b.tax_fils * 10_000) / (booking.priceFils - b.tax_fils)) : 0;
  // The service, each add-on and a home visit's travel fee are separate lines; the VAT splits in
  // proportion (phase 8.7, bookingPriceParts).
  const parts = bookingPriceParts({
    priceFils: booking.priceFils,
    taxFils: b.tax_fils,
    addonsFils: b.addons_fils,
    travelFeeFils: b.travel_fee_fils,
  });
  const travel = parts.travelFeeFils;
  const travelVat = parts.travelVatFils;
  const addonVats = b.addons.map((x) =>
    b.addons_fils > 0 ? Math.floor((parts.addonsVatFils * x.priceFils) / b.addons_fils) : 0,
  );
  if (addonVats.length > 0) {
    addonVats[0]! += parts.addonsVatFils - addonVats.reduce((sum, v) => sum + v, 0);
  }
  const documentLines = [
    {
      description: snap.service.title,
      qty: 1,
      totalFils: parts.serviceFils,
      vatRateBps: rate,
      vatFils: parts.serviceVatFils,
    },
    ...b.addons.map((x, i) => ({
      description: x.title,
      qty: 1,
      totalFils: x.priceFils,
      vatRateBps: rate,
      vatFils: addonVats[i]!,
    })),
    ...(travel > 0
      ? [
          {
            description: { en: 'Travel fee', ar: 'رسوم الانتقال' },
            qty: 1,
            totalFils: travel,
            vatRateBps: rate,
            vatFils: travelVat,
          },
        ]
      : []),
  ];
  const [split] = await processingFeesWithServiceFees(
    trx,
    [
      {
        grossFils: booking.priceFils,
        serviceFeeFils: b.service_fee_fils + b.service_fee_vat_fils,
      },
    ],
    now,
  );
  if (!split) throw new Error('processing fee split missing');
  await recordEarning(
    trx,
    {
      businessId: booking.businessId,
      mode: 'services',
      paymentId,
      grossFils: booking.priceFils,
      nonCommissionableFils: travel,
      processingFee: split.merchant,
      serviceFee: {
        model: b.pricing_model,
        detail: [
          {
            ref: booking.id,
            feeRuleId: b.service_fee_rule_id,
            feeBps: b.service_fee_bps,
            baseFils: b.service_fee_base_fils,
            feeFils: b.service_fee_fils,
          },
        ],
        feeFils: b.service_fee_fils,
        vatBps: b.service_fee_vat_bps,
        vatFils: b.service_fee_vat_fils,
        processingFils: split.serviceFeeFils,
      },
      lines: [
        {
          ref: booking.id,
          categoryId: b.category_id,
          // Commission applies to the service and its add-ons: a separately itemised travel fee
          // is the merchant's in full (founder decision, 2026-11-28; ADR-0025).
          baseFils: Math.max(0, booking.priceFils - travel - (b.tax_fils - travelVat)),
        },
      ],
      source: { bookingId: booking.id },
      documents: {
        customerUserId: b.user_id,
        lines: documentLines,
        vatFils: b.tax_fils,
        reference: `appointment ${booking.id.slice(0, 8).toUpperCase()}`,
      },
    },
    now,
  );
}

/** The earning a refund comes out of, locked. Bookings have one; orders name the suborder. */
export async function earningForRefund(
  trx: Trx,
  target: { bookingId: string | null; merchantOrderId: string | null },
) {
  let q = trx
    .selectFrom('merchant_earnings')
    .select([
      'id',
      'business_id',
      'gross_fils',
      'commission_fils',
      'refunded_fils',
      'commission_refunded_fils',
      'commission_vat_fils',
      'commission_vat_refunded_fils',
      'non_commissionable_fils',
      'non_commissionable_refunded_fils',
      'status',
      'pricing_model',
      'service_fee_fils',
      'service_fee_vat_fils',
      'service_fee_refunded_fils',
      'service_fee_vat_refunded_fils',
    ])
    .forUpdate();
  if (target.bookingId) q = q.where('booking_id', '=', target.bookingId);
  else if (target.merchantOrderId) q = q.where('merchant_order_id', '=', target.merchantOrderId);
  else return undefined;
  return q.executeTakeFirst();
}

/**
 * Takes a refund (or lost dispute) out of an earning: the merchant's share and the commission
 * share in proportion, posted once per source.
 */
export async function reverseEarning(
  trx: Trx,
  earning: NonNullable<Awaited<ReturnType<typeof earningForRefund>>>,
  amountFils: number,
  source: { kind: 'refund' | 'chargeback'; type: 'refund' | 'dispute'; id: string },
  now: Date,
  /** The travel or delivery part of the refund, which returns no commission (ADR-0027). */
  nonCommissionableFils: number | null = null,
  /** The service fee and its VAT returned with it, on top of amountFils (ADR-0049). */
  serviceFee: { feeFils: number; vatFils: number } = { feeFils: 0, vatFils: 0 },
) {
  const feeFils = Math.min(
    serviceFee.feeFils,
    earning.service_fee_fils - earning.service_fee_refunded_fils,
  );
  const feeVatFils = Math.min(
    serviceFee.vatFils,
    earning.service_fee_vat_fils - earning.service_fee_vat_refunded_fils,
  );
  const split = allocateRefund(
    {
      grossFils: earning.gross_fils,
      commissionFils: earning.commission_fils,
      refundedFils: earning.refunded_fils,
      commissionRefundedFils: earning.commission_refunded_fils,
      commissionVatFils: earning.commission_vat_fils,
      commissionVatRefundedFils: earning.commission_vat_refunded_fils,
      nonCommissionableFils: earning.non_commissionable_fils,
      nonCommissionableRefundedFils: earning.non_commissionable_refunded_fils,
    },
    amountFils,
    { nonCommissionableFils },
  );
  const posted = await post(
    trx,
    {
      kind: source.kind,
      sourceType: source.type,
      sourceId: source.id,
      businessId: earning.business_id,
      occurredAt: now,
    },
    postings.reversal(earning.business_id, {
      ...split,
      serviceFeeFils: feeFils,
      serviceFeeVatFils: feeVatFils,
    }),
  );
  if (!posted) return;
  await trx
    .updateTable('merchant_earnings')
    .set({
      refunded_fils: earning.refunded_fils + amountFils,
      commission_refunded_fils: earning.commission_refunded_fils + split.commissionFils,
      commission_vat_refunded_fils: earning.commission_vat_refunded_fils + split.vatFils,
      non_commissionable_refunded_fils:
        earning.non_commissionable_refunded_fils + split.nonCommissionableFils,
      service_fee_refunded_fils: earning.service_fee_refunded_fils + feeFils,
      service_fee_vat_refunded_fils: earning.service_fee_vat_refunded_fils + feeVatFils,
    })
    .where('id', '=', earning.id)
    .execute();
  await issueCreditNotes(trx, {
    earningId: earning.id,
    businessId: earning.business_id,
    source: { type: source.type, id: source.id },
    amountFils,
    commissionFils: split.commissionFils,
    commissionVatFils: split.vatFils,
    serviceFeeFils: feeFils,
    serviceFeeVatFils: feeVatFils,
    at: now,
  });
}
