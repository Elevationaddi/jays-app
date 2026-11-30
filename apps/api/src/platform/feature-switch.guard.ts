import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PlatformSettingKey } from '@jays/db';
import type { Request } from 'express';
import { PlatformSettingsService } from './platform-settings.service.js';

type Feature = Exclude<PlatformSettingKey, 'maintenance_mode'>;
/** A feature that always applies, or only when the request body asks for it. */
export type FeatureRule =
  Feature | { key: Feature; when: (body: Record<string, unknown>) => boolean };

const FEATURES = 'jays:features';

/**
 * Refuses the request with 503 FEATURE_PAUSED when an operations admin has switched one of the
 * features off (ADR-0045). Applied where new activity starts; work in progress is never blocked.
 */
export const RequireFeatures = (...rules: FeatureRule[]) =>
  applyDecorators(SetMetadata(FEATURES, rules), UseGuards(FeatureSwitchGuard));

@Injectable()
export class FeatureSwitchGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(PlatformSettingsService) private readonly settings: PlatformSettingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rules = this.reflector.get<FeatureRule[] | undefined>(FEATURES, context.getHandler());
    if (!rules?.length) return true;
    const body = (context.switchToHttp().getRequest<Request>().body ?? {}) as Record<
      string,
      unknown
    >;
    for (const rule of rules) {
      if (typeof rule === 'string') await this.settings.assertEnabled(rule);
      else if (rule.when(body)) await this.settings.assertEnabled(rule.key);
    }
    return true;
  }
}
