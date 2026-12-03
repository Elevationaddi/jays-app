import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Db } from '@jays/db';
import type { Response } from 'express';
import { CLOCK, type Clock } from '../common/clock.js';
import { DB } from '../common/tokens.js';
import { API_ENV, type ApiEnv, SERVICE_NAME, SERVICE_VERSION } from '../config.js';
import { DEPENDENCY_PROBES, type DependencyProbe, probe } from './dependencies.js';
import { JobsHealthDto, LivenessDto, ReadinessDto } from './health.dto.js';

/** The minute schedule counts as stopped after this long without a finished run (ADR-0048). */
export const JOBS_STALE_MINUTES = 10;

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DEPENDENCY_PROBES) private readonly probes: DependencyProbe[],
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Liveness: the process is up. Does not touch dependencies. */
  @Get()
  @ApiOkResponse({ type: LivenessDto, description: 'The API process is running.' })
  live(): LivenessDto {
    return { status: 'ok', service: SERVICE_NAME, version: SERVICE_VERSION };
  }

  /** Readiness: the process can reach PostgreSQL (and Redis when it is used). 503 otherwise. */
  @Get('ready')
  @ApiOkResponse({ type: ReadinessDto, description: 'PostgreSQL and Redis are reachable.' })
  @ApiServiceUnavailableResponse({
    type: ReadinessDto,
    description: 'At least one dependency is unreachable.',
  })
  async ready(@Res({ passthrough: true }) res: Response): Promise<ReadinessDto> {
    // A dependency without a probe counts as down, so a wiring mistake can never report ready.
    const redisUsed = this.env.RATE_LIMIT_STORE === 'redis';
    const checks: ReadinessDto['checks'] = {
      database: 'down',
      redis: redisUsed ? 'down' : 'not_used',
    };
    await Promise.all(
      this.probes.map(async (dep) => {
        if (dep.name === 'redis' && !redisUsed) return;
        checks[dep.name] = (await probe(dep)) ? 'up' : 'down';
      }),
    );
    const ready = checks.database === 'up' && (!redisUsed || checks.redis === 'up');
    if (!ready) res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: ready ? 'ready' : 'not_ready', checks };
  }

  /**
   * Background jobs (ADR-0048): when each schedule last finished and whether any step failed, for
   * the GitHub Actions uptime check. 503 when a step failed or the jobs stopped. No personal data.
   */
  @Get('jobs')
  @ApiOkResponse({ type: JobsHealthDto, description: 'Jobs run and none failed.' })
  @ApiServiceUnavailableResponse({ type: JobsHealthDto, description: 'Failing or stopped.' })
  async jobs(@Res({ passthrough: true }) res: Response): Promise<JobsHealthDto> {
    const now = this.clock.now();
    const rows = await this.db.selectFrom('cron_ticks').selectAll().orderBy('schedule').execute();
    const minutes = (d: Date | null) =>
      d ? Math.max(0, Math.floor((now.getTime() - d.getTime()) / 60_000)) : null;
    const schedules = rows.map((r) => ({
      schedule: r.schedule,
      lastFinishedAt: r.last_finished_at?.toISOString() ?? null,
      minutesAgo: minutes(r.last_finished_at),
      failedSteps: r.last_failed_steps,
    }));
    const minute = rows.find((r) => r.schedule === 'minute');
    const requestDriven = this.env.REQUEST_TICKS === 'on';
    let status: JobsHealthDto['status'] = rows.length === 0 ? 'idle' : 'ok';
    if (minute) {
      const sinceFinish = minutes(minute.last_finished_at) ?? Number.POSITIVE_INFINITY;
      // Request-driven schedules legitimately pause while nobody uses the site; they are stuck
      // only when a run was claimed but never finished.
      const stuck = requestDriven
        ? minute.last_run_at.getTime() - (minute.last_finished_at?.getTime() ?? 0) >
          JOBS_STALE_MINUTES * 60_000
        : sinceFinish > JOBS_STALE_MINUTES;
      if (stuck) status = 'stale';
      else if (requestDriven && sinceFinish > JOBS_STALE_MINUTES) status = 'idle';
    }
    if (schedules.some((s) => s.failedSteps.length > 0)) status = 'failing';
    if (status === 'failing' || status === 'stale') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status, schedules };
  }
}
