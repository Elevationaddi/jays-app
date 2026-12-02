import { Inject, Injectable, Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { PlatformSettingsService } from './platform-settings.service.js';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Paths that keep working in maintenance mode (ADR-0045):
 * - the admin console, so operations can work and switch maintenance off again;
 * - payment webhooks and cron, so payments already started are confirmed, holds and unpaid orders
 *   expire and nothing is lost;
 * - token refresh and sign-out, so people are not stranded with a broken session;
 * - health and metrics.
 */
const EXEMPT = [
  /^\/v1\/admin(\/|$)/,
  /^\/v1\/webhooks(\/|$)/,
  /^\/v1\/internal\//,
  /^\/v1\/health(\/|$)/,
  /^\/v1\/metrics(\/|$)/,
  /^\/v1\/auth\/(refresh|logout)$/,
  /^\/v1\/client-errors$/,
];

export function isMaintenanceExempt(method: string, path: string): boolean {
  if (!MUTATING.has(method)) return true; // Reading stays available: the marketplace is read-only.
  return EXEMPT.some((re) => re.test(path));
}

/**
 * Emergency maintenance mode (ADR-0045). When an operations admin switches it on, the
 * marketplace becomes read-only for customers and businesses: browsing works, every change is
 * refused with 503 MAINTENANCE and a Retry-After header. Admin, payment webhooks and cron carry
 * on. A failure to read the setting lets the request through rather than taking the site down.
 */
@Injectable()
export class MaintenanceGate {
  private readonly log = new Logger('MaintenanceGate');

  constructor(
    @Inject(PlatformSettingsService) private readonly settings: PlatformSettingsService,
  ) {}

  middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (req.method === 'OPTIONS' || isMaintenanceExempt(req.method, req.path)) {
        next();
        return;
      }
      this.settings
        .get('maintenance_mode')
        .then((s) => {
          if (!s.enabled) {
            next();
            return;
          }
          const requestId = (req as Request & { id?: unknown }).id;
          res.setHeader('Retry-After', '300');
          res.status(503).json({
            error: {
              code: 'MAINTENANCE',
              message:
                s.message?.en ??
                'JAYS is under maintenance. You can browse, but changes are paused for a few minutes.',
              requestId: String(requestId ?? 'unknown'),
              fieldErrors: {},
              ...(s.message ? { localized: s.message } : {}),
            },
          });
        })
        .catch((error: unknown) => {
          this.log.error({ err: error }, 'could not read maintenance mode');
          next();
        });
    };
  }
}
