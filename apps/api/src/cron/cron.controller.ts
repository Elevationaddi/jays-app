import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Controller,
  Get,
  Header,
  Headers,
  Inject,
  NotFoundException,
  Param,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { API_ENV, type ApiEnv } from '../config.js';
import { CRON_SCHEDULES, CronRunner, type CronResults, type CronSchedule } from './cron-runner.js';

export { CRON_SCHEDULES, type CronSchedule } from './cron-runner.js';

/**
 * Protected cron routes for Vercel Cron (ADR-0033), which replace the in-process timers and the
 * worker when SCHEDULERS=off. Vercel sends `Authorization: Bearer $CRON_SECRET`. Disabled (404)
 * when CRON_SECRET is unset. Kept out of the public OpenAPI document.
 */
@ApiExcludeController()
@Controller('internal/cron')
export class CronController {
  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(CronRunner) private readonly runner: CronRunner,
  ) {}

  @Get(':schedule')
  @Header('cache-control', 'no-store')
  async run(
    @Param('schedule') schedule: string,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ schedule: string; results: CronResults }> {
    const secret = this.env.CRON_SECRET;
    if (!secret) throw new NotFoundException();
    if (!sameSecret(authorization ?? '', `Bearer ${secret}`)) throw new UnauthorizedException();
    if (!Object.hasOwn(CRON_SCHEDULES, schedule)) throw new NotFoundException();
    const results = await this.runner.run(schedule as CronSchedule);
    if (Object.values(results).includes('failed')) res.status(500);
    return { schedule, results };
  }
}

function sameSecret(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}
