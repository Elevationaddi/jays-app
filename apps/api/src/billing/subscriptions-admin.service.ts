import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Db } from '@jays/db';
import type { SubscriptionStatus } from '@jays/domain';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { adminNames } from '../finance/views.js';
import { settleBillingRefund } from './billing-webhooks.js';
import {
  assertAdReviewed,
  notFound,
  settleInvoice,
  voidInvoice,
} from './subscription-lifecycle.js';
import { SubscriptionsService } from './subscriptions.service.js';

const conflict = (code: string, message: string) =>
  new ApiError(HttpStatus.CONFLICT, code, message);

/**
 * The admin console's subscription management (ADR-0049 section 8): every business's plan and
 * history, manual bank transfers with a second approver (M-01 option B), voiding invoices,
 * canceling, and confirming refunds paid back by bank transfer.
 */
@Injectable()
export class SubscriptionsAdminService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(SubscriptionsService) private readonly subs: SubscriptionsService,
  ) {}

  async list(query: { status?: SubscriptionStatus; planKey?: string }) {
    let q = this.db
      .selectFrom('business_subscriptions as s')
      .innerJoin('businesses as b', 'b.id', 's.business_id')
      .selectAll('s')
      .select(['b.display_name', 'b.is_demo'])
      .orderBy('s.created_at', 'desc')
      .limit(500);
    if (query.status) q = q.where('s.status', '=', query.status);
    if (query.planKey) q = q.where('s.plan_key', '=', query.planKey);
    const rows = await q.execute();
    const open = rows.length
      ? await this.db
          .selectFrom('billing_invoices')
          .select(['id', 'subscription_id', 'number', 'total_fils', 'due_at'])
          .where(
            'subscription_id',
            'in',
            rows.map((r) => r.id),
          )
          .where('status', '=', 'open')
          .where('kind', '!=', 'ad')
          .execute()
      : [];
    return Promise.all(
      rows.map(async (r) => {
        const inv = open.find((o) => o.subscription_id === r.id);
        return {
          ...(await this.subs.subscriptionView(this.db, r)),
          business: { id: r.business_id, name: r.display_name, isDemo: r.is_demo },
          openInvoice: inv
            ? {
                id: inv.id,
                number: inv.number,
                totalFils: inv.total_fils,
                dueAt: inv.due_at.toISOString(),
              }
            : null,
        };
      }),
    );
  }

  async detail(id: string) {
    const r = await this.db
      .selectFrom('business_subscriptions as s')
      .innerJoin('businesses as b', 'b.id', 's.business_id')
      .selectAll('s')
      .select(['b.display_name', 'b.is_demo'])
      .where('s.id', '=', id)
      .executeTakeFirst();
    if (!r) throw notFound();
    const invoices = await this.db
      .selectFrom('billing_invoices')
      .selectAll()
      .where('subscription_id', '=', id)
      .orderBy('issued_at', 'desc')
      .execute();
    const ids = invoices.map((i) => i.id);
    const [transfers, refunds] = ids.length
      ? await Promise.all([
          this.db
            .selectFrom('billing_bank_transfers')
            .selectAll()
            .where('invoice_id', 'in', ids)
            .orderBy('recorded_at', 'desc')
            .execute(),
          this.db
            .selectFrom('billing_refunds')
            .selectAll()
            .where('invoice_id', 'in', ids)
            .orderBy('created_at', 'desc')
            .execute(),
        ])
      : [[], []];
    const names = await adminNames(this.db, [
      ...transfers.map((t) => t.recorded_by),
      ...transfers.map((t) => t.decided_by),
    ]);
    const number = (invoiceId: string) => invoices.find((i) => i.id === invoiceId)?.number ?? '';
    const open = invoices.find((i) => i.status === 'open');
    return {
      subscription: {
        ...(await this.subs.subscriptionView(this.db, r)),
        business: { id: r.business_id, name: r.display_name, isDemo: r.is_demo },
        openInvoice: open
          ? {
              id: open.id,
              number: open.number,
              totalFils: open.total_fils,
              dueAt: open.due_at.toISOString(),
            }
          : null,
      },
      invoices: await this.subs.invoiceViews(this.db, invoices),
      events: await this.subs.events(this.db, { subscriptionId: id }),
      bankTransfers: transfers.map((t) => ({
        id: t.id,
        invoiceNumber: number(t.invoice_id),
        amountFils: t.amount_fils,
        bankReference: t.bank_reference,
        receivedOn: t.received_on.toISOString().slice(0, 10),
        status: t.status,
        recordedBy: names.get(t.recorded_by) ?? null,
        recordedAt: t.recorded_at.toISOString(),
        decidedBy: t.decided_by ? (names.get(t.decided_by) ?? null) : null,
        decidedAt: t.decided_at ? t.decided_at.toISOString() : null,
        decisionNote: t.decision_note,
      })),
      refunds: refunds.map((f) => ({
        id: f.id,
        number: f.number,
        invoiceNumber: number(f.invoice_id),
        amountFils: f.amount_fils,
        method: f.method,
        status: f.status,
        reason: f.reason,
        createdAt: f.created_at.toISOString(),
        settledAt: f.settled_at ? f.settled_at.toISOString() : null,
      })),
    };
  }

  private async subscriptionOfInvoice(invoiceId: string) {
    const inv = await this.db
      .selectFrom('billing_invoices')
      .select(['subscription_id'])
      .where('id', '=', invoiceId)
      .executeTakeFirst();
    if (!inv) throw notFound();
    return inv.subscription_id;
  }

  /** Finance records a received transfer; it pays nothing until a second admin approves it. */
  async recordBankTransfer(
    adminId: string,
    input: { invoiceId: string; amountFils: number; bankReference: string; receivedOn: string },
    meta: RequestMeta,
  ) {
    const subId = await this.subscriptionOfInvoice(input.invoiceId);
    await this.db.transaction().execute(async (trx) => {
      const inv = await trx
        .selectFrom('billing_invoices')
        .select(['id', 'status', 'total_fils', 'business_id'])
        .where('id', '=', input.invoiceId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (inv.status !== 'open') throw conflict('INVOICE_NOT_OPEN', 'This invoice is not open.');
      await assertAdReviewed(trx, inv.id);
      if (input.amountFils !== inv.total_fils) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'AMOUNT_MISMATCH',
          'The transfer must match the invoice total exactly.',
          { amountFils: [`Invoice total is ${inv.total_fils} fils`] },
        );
      }
      const pending = await trx
        .selectFrom('billing_bank_transfers')
        .select('id')
        .where('invoice_id', '=', inv.id)
        .where('status', '=', 'pending_approval')
        .executeTakeFirst();
      if (pending)
        throw conflict('TRANSFER_PENDING', 'A transfer is already waiting for approval.');
      const dup = await trx
        .selectFrom('billing_bank_transfers')
        .select('id')
        .where('bank_reference', '=', input.bankReference)
        .where('status', '!=', 'rejected')
        .executeTakeFirst();
      if (dup) throw conflict('DUPLICATE_REFERENCE', 'This bank reference is already recorded.');
      const row = await trx
        .insertInto('billing_bank_transfers')
        .values({
          invoice_id: inv.id,
          amount_fils: input.amountFils,
          bank_reference: input.bankReference,
          received_on: input.receivedOn,
          recorded_by: adminId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'billing.bank_transfer_recorded',
        targetType: 'billing_bank_transfer',
        targetId: row.id,
        businessId: inv.business_id,
        diff: { invoiceId: inv.id, amountFils: input.amountFils },
        requestId: meta.requestId,
      });
    });
    return this.detail(subId);
  }

  /** A second admin approves (the invoice is paid) or rejects a recorded transfer. */
  async decideBankTransfer(
    adminId: string,
    transferId: string,
    input: { approve: boolean; note?: string },
    meta: RequestMeta,
  ) {
    const now = this.clock.now();
    const t = await this.db
      .selectFrom('billing_bank_transfers')
      .select(['invoice_id'])
      .where('id', '=', transferId)
      .executeTakeFirst();
    if (!t) throw notFound();
    const subId = await this.subscriptionOfInvoice(t.invoice_id);
    await this.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('billing_bank_transfers')
        .selectAll()
        .where('id', '=', transferId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (row.status !== 'pending_approval') {
        throw conflict('ALREADY_DECIDED', 'This transfer was already decided.');
      }
      if (row.recorded_by === adminId) {
        throw new ApiError(
          HttpStatus.FORBIDDEN,
          'SECOND_APPROVER_REQUIRED',
          'Another admin must approve a transfer you recorded.',
        );
      }
      if (input.approve) {
        const out = await settleInvoice(
          trx,
          row.invoice_id,
          'bank_transfer',
          { type: 'admin', id: adminId },
          now,
        );
        if (out !== 'paid') throw conflict('INVOICE_NOT_OPEN', 'This invoice is not open.');
      }
      await trx
        .updateTable('billing_bank_transfers')
        .set({
          status: input.approve ? 'approved' : 'rejected',
          decided_by: adminId,
          decided_at: now,
          decision_note: input.note ?? null,
        })
        .where('id', '=', row.id)
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: input.approve ? 'billing.bank_transfer_approved' : 'billing.bank_transfer_rejected',
        targetType: 'billing_bank_transfer',
        targetId: row.id,
        reason: input.note ?? null,
        requestId: meta.requestId,
      });
    });
    return this.detail(subId);
  }

  async voidInvoice(adminId: string, invoiceId: string, reason: string, meta: RequestMeta) {
    const subId = await this.subscriptionOfInvoice(invoiceId);
    await this.db.transaction().execute(async (trx) => {
      const inv = await trx
        .selectFrom('billing_invoices')
        .select(['id', 'subscription_id', 'status', 'kind', 'business_id'])
        .where('id', '=', invoiceId)
        .executeTakeFirstOrThrow();
      if (inv.status !== 'open') throw conflict('INVOICE_NOT_OPEN', 'This invoice is not open.');
      await trx
        .updateTable('billing_bank_transfers')
        .set({
          status: 'rejected',
          decided_by: adminId,
          decided_at: this.clock.now(),
          decision_note: 'Invoice voided',
        })
        .where('invoice_id', '=', inv.id)
        .where('status', '=', 'pending_approval')
        .where('recorded_by', '!=', adminId)
        .execute();
      await voidInvoice(trx, inv, reason, { type: 'admin', id: adminId }, this.clock.now());
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'billing.invoice_voided',
        targetType: 'billing_invoice',
        targetId: inv.id,
        businessId: inv.business_id,
        reason,
        requestId: meta.requestId,
      });
    });
    return this.detail(subId);
  }

  async cancel(
    adminId: string,
    subscriptionId: string,
    input: { reason: string; immediately: boolean },
    meta: RequestMeta,
  ) {
    const sub = await this.db
      .selectFrom('business_subscriptions')
      .select(['business_id', 'status'])
      .where('id', '=', subscriptionId)
      .executeTakeFirst();
    if (!sub) throw notFound();
    if (sub.status === 'canceled' || sub.status === 'expired') {
      throw conflict('SUBSCRIPTION_ENDED', 'This subscription has already ended.');
    }
    await this.subs.cancel(
      { type: 'admin', id: adminId },
      sub.business_id,
      input.reason,
      meta,
      input.immediately,
    );
    return this.detail(subscriptionId);
  }

  /** Finance confirms a refund paid back by bank transfer. */
  async settleRefund(adminId: string, refundId: string, bankReference: string, meta: RequestMeta) {
    const r = await this.db
      .selectFrom('billing_refunds')
      .select(['invoice_id'])
      .where('id', '=', refundId)
      .executeTakeFirst();
    if (!r) throw notFound();
    const subId = await this.subscriptionOfInvoice(r.invoice_id);
    await this.db.transaction().execute(async (trx) => {
      const refund = await trx
        .selectFrom('billing_refunds')
        .selectAll()
        .where('id', '=', refundId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (refund.status !== 'pending') throw conflict('ALREADY_SETTLED', 'Already settled.');
      if (refund.method !== 'bank_transfer') {
        throw conflict('NOT_BANK_REFUND', 'This refund is paid back by the payment system.');
      }
      await settleBillingRefund(trx, refund, true, adminId, this.clock.now(), bankReference);
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'billing.refund_settled',
        targetType: 'billing_refund',
        targetId: refund.id,
        businessId: refund.business_id,
        requestId: meta.requestId,
      });
    });
    return this.detail(subId);
  }
}
