import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Db, PlatformSettingKey } from '@jays/db';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { API_ENV, type ApiEnv } from '../config.js';
import { PERSONAL_SHOPPER_LAUNCH_APPROVED } from '@jays/domain';

type Localized = { en: string; ar: string };

export const PLATFORM_SETTING_KEYS = [
  'maintenance_mode',
  'user_registration',
  'business_registration',
  'new_orders',
  'new_bookings',
  'home_services',
  'promo_codes',
  'reviews',
  'personal_shopper',
  'luxury_gifting',
] as const satisfies readonly PlatformSettingKey[];

/**
 * A missing row means the default: maintenance off, every feature on, except personal shopper
 * and luxury gifting, which stay off until the founder authorizes their launch (ADR-0049 7).
 */
export const PLATFORM_SETTING_DEFAULTS: Readonly<Record<PlatformSettingKey, boolean>> = {
  maintenance_mode: false,
  user_registration: true,
  business_registration: true,
  new_orders: true,
  new_bookings: true,
  home_services: true,
  promo_codes: true,
  reviews: true,
  personal_shopper: false,
  luxury_gifting: false,
};

/** What a switched-off feature says to the person who tried to use it. */
const DISABLED_MESSAGE: Readonly<Record<Exclude<PlatformSettingKey, 'maintenance_mode'>, string>> =
  {
    user_registration: 'New accounts are paused. Please try again later.',
    business_registration: 'New business registrations are paused. Please try again later.',
    new_orders: 'New orders are paused. Please try again later.',
    new_bookings: 'New bookings are paused. Please try again later.',
    home_services: 'Home visits are paused. Please book at a venue or try again later.',
    promo_codes: 'Promotion codes are paused. Please try again later.',
    reviews: 'New reviews are paused. Please try again later.',
    personal_shopper: 'Personal shopping is coming soon.',
    luxury_gifting: 'Luxury gifting is coming soon.',
  };

export interface PlatformSettingView {
  key: PlatformSettingKey;
  enabled: boolean;
  isDefault: boolean;
  message: Localized | null;
  reason: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

/** Short cache so a busy instance does not read the table on every request (ADR-0045). */
const CACHE_MS = 5_000;

/**
 * Central platform settings (ADR-0045): emergency maintenance mode and feature switches. Each
 * switch is enforced where the feature starts (registration, checkout, booking holds, promotion
 * codes, reviews), so switching it off really stops new activity; work already in progress
 * (paid orders, confirmed bookings, refunds, payouts) carries on.
 */
@Injectable()
export class PlatformSettingsService {
  private cache: { at: number; values: Map<PlatformSettingKey, PlatformSettingView> } | null = null;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  async list(): Promise<PlatformSettingView[]> {
    const values = await this.load();
    return PLATFORM_SETTING_KEYS.map((k) => values.get(k) as PlatformSettingView);
  }

  async get(key: PlatformSettingKey): Promise<PlatformSettingView> {
    return (await this.load()).get(key) as PlatformSettingView;
  }

  async isEnabled(key: PlatformSettingKey): Promise<boolean> {
    return (await this.get(key)).enabled;
  }

  /** Refuses with 503 FEATURE_PAUSED when an operations admin has switched the feature off. */
  async assertEnabled(key: Exclude<PlatformSettingKey, 'maintenance_mode'>): Promise<void> {
    const s = await this.get(key);
    if (s.enabled) return;
    throw new ApiError(
      HttpStatus.SERVICE_UNAVAILABLE,
      'FEATURE_PAUSED',
      s.message?.en ?? DISABLED_MESSAGE[key],
      { feature: [key] },
    );
  }

  async set(
    adminId: string,
    key: PlatformSettingKey,
    input: { enabled: boolean; message: Localized | null; reason: string },
    meta: RequestMeta,
  ): Promise<PlatformSettingView[]> {
    if (
      (key === 'personal_shopper' || key === 'luxury_gifting') &&
      input.enabled &&
      this.env.APP_ENV === 'production' &&
      !PERSONAL_SHOPPER_LAUNCH_APPROVED
    ) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        'LAUNCH_NOT_APPROVED',
        'Personal shopper and luxury gifting stay off in production until the founder authorizes their launch.',
      );
    }
    const before = await this.get(key);
    await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('platform_settings')
        .values({
          key,
          enabled: input.enabled,
          message: input.message ? JSON.stringify(input.message) : null,
          reason: input.reason,
          updated_by: adminId,
          updated_at: this.clock.now(),
        })
        .onConflict((oc) =>
          oc.column('key').doUpdateSet({
            enabled: input.enabled,
            message: input.message ? JSON.stringify(input.message) : null,
            reason: input.reason,
            updated_by: adminId,
            updated_at: this.clock.now(),
          }),
        )
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'platform.setting_changed',
        targetType: 'platform_setting',
        reason: input.reason,
        diff: { key, from: before.enabled, to: input.enabled },
        requestId: meta.requestId,
      });
    });
    this.cache = null;
    return this.list();
  }

  /** The audited history of setting changes, newest first. */
  async history(limit = 50) {
    const rows = await this.db
      .selectFrom('audit_logs as a')
      .leftJoin('admin_accounts as ad', 'ad.id', 'a.actor_id')
      .select([
        'a.id',
        'a.reason',
        'a.redacted_diff',
        'a.created_at',
        'ad.email',
        'ad.display_name',
      ])
      .where('a.action', '=', 'platform.setting_changed')
      .orderBy('a.created_at', 'desc')
      .limit(limit)
      .execute();
    return rows.map((r) => {
      const diff = (r.redacted_diff ?? {}) as { key?: string; from?: boolean; to?: boolean };
      return {
        id: r.id,
        key: String(diff.key ?? ''),
        from: Boolean(diff.from),
        to: Boolean(diff.to),
        reason: r.reason ?? '',
        by: r.display_name ?? r.email ?? 'admin',
        at: r.created_at.toISOString(),
      };
    });
  }

  private async load(): Promise<Map<PlatformSettingKey, PlatformSettingView>> {
    const now = Date.now();
    if (this.cache && now - this.cache.at < CACHE_MS) return this.cache.values;
    const rows = await this.db.selectFrom('platform_settings').selectAll().execute();
    const values = new Map<PlatformSettingKey, PlatformSettingView>();
    for (const key of PLATFORM_SETTING_KEYS) {
      const r = rows.find((x) => x.key === key);
      values.set(key, {
        key,
        enabled: r ? r.enabled : PLATFORM_SETTING_DEFAULTS[key],
        isDefault: !r,
        message: (r?.message as Localized | null) ?? null,
        reason: r?.reason ?? null,
        updatedBy: r?.updated_by ?? null,
        updatedAt: r ? r.updated_at.toISOString() : null,
      });
    }
    this.cache = { at: now, values };
    return values;
  }

  /** Tests and the settings page change rows directly in some flows; forget the cached copy. */
  invalidate() {
    this.cache = null;
  }
}
