import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  AdminSettingsOverview,
  PlatformStatus,
  UpdatePlatformSettingRequest,
} from '@jays/contracts';
import type { Db, PlatformSettingKey } from '@jays/db';
import { type FeeRule, feeRuleFor } from '@jays/domain';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { API_ENV, type ApiEnv } from '../config.js';
import { PLATFORM_SETTING_KEYS, PlatformSettingsService } from './platform-settings.service.js';

/** Changes that stop the marketplace for everyone need the key typed back to confirm. */
export function needsTypedConfirmation(key: PlatformSettingKey, enabled: boolean): boolean {
  if (key === 'maintenance_mode') return enabled;
  return !enabled && (key === 'new_orders' || key === 'new_bookings');
}

/**
 * The central admin settings area (ADR-0045): a read-only overview of how the platform is
 * configured (environment, commission, marketplace, tax status) and the audited switches.
 * Secrets are never shown: only which provider is active.
 */
@Injectable()
export class AdminSettingsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(PlatformSettingsService) private readonly settings: PlatformSettingsService,
  ) {}

  async overview(): Promise<AdminSettingsOverview> {
    const now = this.clock.now();
    const rules = await this.db
      .selectFrom('fee_rules')
      .select(['id', 'mode', 'business_id', 'category_id', 'commission_bps', 'effective_at'])
      .execute();
    const all: FeeRule[] = rules.map((r) => ({
      id: r.id,
      mode: r.mode,
      businessId: r.business_id,
      categoryId: r.category_id,
      commissionBps: r.commission_bps,
      effectiveAt: r.effective_at,
    }));
    // The platform default in force now: a business with no rules of its own and no category.
    const platformDefault = (mode: 'shop' | 'services') =>
      feeRuleFor(
        all.filter((r) => r.businessId === null && r.categoryId === null),
        mode,
        '00000000-0000-0000-0000-000000000000',
        now,
        [],
      )?.commissionBps ?? null;
    const overrides = new Set(
      all.filter((r) => r.businessId !== null || r.categoryId !== null).map((r) => r.id),
    ).size;
    const [pilot, emirates, categories, businesses, taxRates] = await Promise.all([
      this.db
        .selectFrom('pilot_promotions')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('cancelled_at', 'is', null)
        .where('starts_at', '<=', now)
        .where('ends_at', '>', now)
        .executeTakeFirstOrThrow(),
      this.db
        .selectFrom('emirates')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('enabled', '=', true)
        .executeTakeFirstOrThrow(),
      this.db
        .selectFrom('categories')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
      this.db
        .selectFrom('businesses')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('status', '=', 'approved')
        .executeTakeFirstOrThrow(),
      this.db
        .selectFrom('tax_rates')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .executeTakeFirstOrThrow(),
    ]);
    return {
      switches: await this.settings.list(),
      environment: {
        appEnv: this.env.APP_ENV,
        paymentProvider: this.env.PSP_PROVIDER,
        mockPaymentOutcomes: Boolean(this.env.MOCK_PAYMENT_OUTCOMES),
        notifications: this.env.NOTIFY_PROVIDER,
        push: this.env.PUSH_PROVIDER,
        storage: this.env.STORAGE_PROVIDER,
        malwareScanner: this.env.MALWARE_SCANNER,
        documentUploads: this.env.DOCUMENT_UPLOADS,
        signupMode: this.env.SIGNUP_MODE,
        schedules:
          this.env.SCHEDULERS === 'on'
            ? 'in-process'
            : this.env.REQUEST_TICKS === 'on'
              ? 'after requests'
              : 'cron routes',
      },
      commission: {
        defaultBps: { shop: platformDefault('shop'), services: platformDefault('services') },
        overrides,
        pilotPromotionsActive: Number(pilot.n),
      },
      marketplace: {
        emiratesEnabled: Number(emirates.n),
        categories: Number(categories.n),
        approvedBusinesses: Number(businesses.n),
      },
      // Tax rules are provisional until a tax adviser confirms them (FOUNDER_DECISIONS).
      tax: { status: Number(taxRates.n) > 0 ? 'provisional' : 'not configured' },
    };
  }

  async update(
    adminId: string,
    key: PlatformSettingKey,
    input: UpdatePlatformSettingRequest,
    meta: RequestMeta,
  ) {
    if (!PLATFORM_SETTING_KEYS.includes(key)) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Unknown setting.');
    }
    if (needsTypedConfirmation(key, input.enabled) && input.confirm !== key) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CONFIRMATION_REQUIRED',
        `Type ${key} to confirm. This affects every customer and business.`,
        { confirm: ['must equal the setting key'] },
      );
    }
    return this.settings.set(
      adminId,
      key,
      { enabled: input.enabled, message: input.message, reason: input.reason },
      meta,
    );
  }

  async status(): Promise<PlatformStatus> {
    const list = await this.settings.list();
    const maintenance = list.find((s) => s.key === 'maintenance_mode');
    const features: Record<string, boolean> = {};
    for (const s of list) if (s.key !== 'maintenance_mode') features[s.key] = s.enabled;
    return {
      maintenance: Boolean(maintenance?.enabled),
      message: maintenance?.enabled ? (maintenance.message ?? null) : null,
      features,
    };
  }
}
