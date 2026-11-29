import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '@jays/db';
import { writeAudit } from '../common/audit.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';

export interface BusinessSettingsInput {
  notifyNewOrder: boolean;
  notifyNewBooking: boolean;
  notifyCancellation: boolean;
  notifyReview: boolean;
  lowStockThreshold: number;
  supportEmail: string | null;
  supportPhone: string | null;
}

const DEFAULTS = {
  notifyNewOrder: true,
  notifyNewBooking: true,
  notifyCancellation: true,
  notifyReview: true,
  lowStockThreshold: 5,
  supportEmail: null,
  supportPhone: null,
  updatedAt: null,
};

/** Business settings page (ADR-0042): in-app notification choices, support contact, low stock. */
@Injectable()
export class BusinessSettingsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async get(businessId: string) {
    const row = await this.db
      .selectFrom('business_settings')
      .selectAll()
      .where('business_id', '=', businessId)
      .executeTakeFirst();
    if (!row) return DEFAULTS;
    return {
      notifyNewOrder: row.notify_new_order,
      notifyNewBooking: row.notify_new_booking,
      notifyCancellation: row.notify_cancellation,
      notifyReview: row.notify_review,
      lowStockThreshold: row.low_stock_threshold,
      supportEmail: row.support_email,
      supportPhone: row.support_phone,
      updatedAt: row.updated_at.toISOString(),
    };
  }

  async save(businessId: string, actorId: string, input: BusinessSettingsInput, meta: RequestMeta) {
    const values = {
      notify_new_order: input.notifyNewOrder,
      notify_new_booking: input.notifyNewBooking,
      notify_cancellation: input.notifyCancellation,
      notify_review: input.notifyReview,
      low_stock_threshold: input.lowStockThreshold,
      support_email: input.supportEmail,
      support_phone: input.supportPhone,
      updated_by: actorId,
    };
    await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('business_settings')
        .values({ business_id: businessId, ...values })
        .onConflict((oc) => oc.column('business_id').doUpdateSet(values))
        .execute();
      await writeAudit(trx, {
        actorType: 'user',
        actorId,
        action: 'business_settings.saved',
        targetType: 'business',
        targetId: businessId,
        businessId,
        diff: { ...values, updated_by: undefined },
        requestId: meta.requestId,
      });
    });
    return this.get(businessId);
  }
}
