import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  BusinessPricingModelView,
  PricingModelInput,
  ServiceFeeRuleInput,
  ServiceFeeRulesView,
} from '@jays/contracts';
import type { Db } from '@jays/db';
import { inForce, SUBSCRIPTION_CUTOVER_APPROVED } from '@jays/domain';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { API_ENV, type ApiEnv } from '../config.js';
import { actorOf, adminNames } from '../finance/views.js';
import { pricingFor } from './service-fee.js';

const notFound = (what: string) =>
  new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${what} was not found.`);

const inPast = () =>
  new ApiError(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'EFFECTIVE_IN_PAST',
    'A change can take effect now or later, not in the past.',
    { effectiveAt: ['must not be in the past'] },
  );

/** The business plans a seller can be on for the fee (live, business audience). */
const BUSINESS_PLANS = new Set(['plan.retail', 'plan.services', 'plan.complete']);

/**
 * Customer service fee administration (ADR-0049 section 3): the fee rules (versioned, never
 * edited) and each business's pricing model. Every change needs a reason and is audited.
 */
@Injectable()
export class ServiceFeeAdminService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  async rules(): Promise<ServiceFeeRulesView> {
    const at = this.clock.now();
    const rows = await this.db
      .selectFrom('service_fee_rules')
      .selectAll()
      .orderBy('mode')
      .orderBy('effective_at', 'desc')
      .execute();
    const names = await adminNames(
      this.db,
      rows.map((r) => r.created_by),
    );
    const scope = (r: (typeof rows)[number]) =>
      [r.mode, r.plan_key, r.business_id, r.category_id, r.emirate].join('|');
    const current = new Set<string>();
    for (const key of new Set(rows.map(scope))) {
      const row = inForce(
        rows.filter((r) => scope(r) === key).map((r) => ({ ...r, effectiveAt: r.effective_at })),
        at,
      );
      if (row) current.add(row.id);
    }
    return {
      at: at.toISOString(),
      rules: rows.map((r) => ({
        id: r.id,
        mode: r.mode,
        planKey: r.plan_key,
        businessId: r.business_id,
        categoryId: r.category_id,
        emirate: r.emirate as ServiceFeeRulesView['rules'][number]['emirate'],
        feeBps: r.fee_bps,
        effectiveAt: r.effective_at.toISOString(),
        reason: r.reason,
        createdBy: actorOf(names, r.created_by),
        createdAt: r.created_at.toISOString(),
        inForce: current.has(r.id),
      })),
    };
  }

  /** A new rule version from now or later. 409 RULE_EXISTS for the same scope and time. */
  async createRule(adminId: string, input: ServiceFeeRuleInput, meta: RequestMeta) {
    const now = this.clock.now();
    const at = input.effectiveAt ? new Date(input.effectiveAt) : now;
    if (at.getTime() < now.getTime() - 60_000) throw inPast();
    if (input.planKey && !BUSINESS_PLANS.has(input.planKey)) {
      throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', 'Unknown plan.', {
        planKey: ['must be a business plan'],
      });
    }
    if (input.businessId) {
      const b = await this.db
        .selectFrom('businesses')
        .select('id')
        .where('id', '=', input.businessId)
        .executeTakeFirst();
      if (!b) throw notFound('The business');
    }
    if (input.categoryId) {
      const c = await this.db
        .selectFrom('categories')
        .select('id')
        .where('id', '=', input.categoryId)
        .executeTakeFirst();
      if (!c) throw notFound('The category');
    }
    await this.db.transaction().execute(async (trx) => {
      let row: { id: string };
      try {
        row = await trx
          .insertInto('service_fee_rules')
          .values({
            mode: input.mode,
            plan_key: input.planKey,
            business_id: input.businessId,
            category_id: input.categoryId,
            emirate: input.emirate,
            fee_bps: input.feeBps,
            effective_at: at,
            reason: input.reason,
            created_by: adminId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
      } catch (error) {
        if ((error as { code?: string }).code === '23505') {
          throw new ApiError(
            HttpStatus.CONFLICT,
            'RULE_EXISTS',
            'A rule for this scope already starts at that time.',
          );
        }
        throw error;
      }
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'billing.service_fee_rule_created',
        targetType: 'service_fee_rule',
        targetId: row.id,
        businessId: input.businessId,
        reason: input.reason,
        diff: {
          mode: input.mode,
          planKey: input.planKey,
          categoryId: input.categoryId,
          emirate: input.emirate,
          feeBps: input.feeBps,
          effectiveAt: at.toISOString(),
        },
        requestId: meta.requestId,
      });
    });
    return this.rules();
  }

  async pricingModel(businessId: string): Promise<BusinessPricingModelView> {
    const at = this.clock.now();
    const b = await this.db
      .selectFrom('businesses')
      .select('id')
      .where('id', '=', businessId)
      .executeTakeFirst();
    if (!b) throw notFound('The business');
    const [rows, current] = await Promise.all([
      this.db
        .selectFrom('business_pricing_models')
        .selectAll()
        .where('business_id', '=', businessId)
        .orderBy('effective_at', 'desc')
        .execute(),
      pricingFor(this.db, [businessId], at),
    ]);
    const names = await adminNames(
      this.db,
      rows.map((r) => r.created_by),
    );
    const now = current.get(businessId) ?? { model: 'legacy_commission' as const, planKey: null };
    return {
      businessId,
      at: at.toISOString(),
      model: now.model,
      planKey: now.planKey,
      history: rows.map((r) => ({
        id: r.id,
        model: r.model,
        planKey: r.plan_key,
        effectiveAt: r.effective_at.toISOString(),
        reason: r.reason,
        createdBy: actorOf(names, r.created_by),
        createdAt: r.created_at.toISOString(),
      })),
      cutoverApproved: SUBSCRIPTION_CUTOVER_APPROVED,
    };
  }

  /**
   * Moves a business between the legacy commission and the subscription model, from now or
   * later. Sales quoted before the switch keep the model they were quoted under. Production
   * refuses the subscription model until the founder approves the cutover (ADR-0049 3.5).
   */
  async setPricingModel(
    adminId: string,
    businessId: string,
    input: PricingModelInput,
    meta: RequestMeta,
  ) {
    const now = this.clock.now();
    const at = input.effectiveAt ? new Date(input.effectiveAt) : now;
    if (at.getTime() < now.getTime() - 60_000) throw inPast();
    if (
      input.model === 'subscription' &&
      this.env.APP_ENV === 'production' &&
      !SUBSCRIPTION_CUTOVER_APPROVED
    ) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        'CUTOVER_NOT_APPROVED',
        'Production businesses stay on commission until the founder approves the cutover.',
      );
    }
    if (input.planKey && !BUSINESS_PLANS.has(input.planKey)) {
      throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', 'Unknown plan.', {
        planKey: ['must be a business plan'],
      });
    }
    await this.db.transaction().execute(async (trx) => {
      const b = await trx
        .selectFrom('businesses')
        .select('id')
        .where('id', '=', businessId)
        .forUpdate()
        .executeTakeFirst();
      if (!b) throw notFound('The business');
      const before = (await pricingFor(trx, [businessId], at)).get(businessId);
      const row = await trx
        .insertInto('business_pricing_models')
        .values({
          business_id: businessId,
          model: input.model,
          plan_key: input.planKey,
          effective_at: at,
          reason: input.reason,
          created_by: adminId,
        })
        .onConflict((oc) => oc.doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!row) {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'CHANGE_EXISTS',
          'A change for this business already starts at that time.',
        );
      }
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'billing.pricing_model_changed',
        targetType: 'business',
        targetId: businessId,
        businessId,
        reason: input.reason,
        diff: {
          from: before ?? null,
          to: { model: input.model, planKey: input.planKey },
          effectiveAt: at.toISOString(),
        },
        requestId: meta.requestId,
      });
    });
    return this.pricingModel(businessId);
  }
}
