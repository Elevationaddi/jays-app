import { ApiProperty } from '@nestjs/swagger';

export class LivenessDto {
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status!: 'ok';

  @ApiProperty({ example: 'api' })
  service!: string;

  @ApiProperty({ example: '0.0.0' })
  version!: string;
}

export class ReadinessChecksDto {
  @ApiProperty({ enum: ['up', 'down'] })
  database!: 'up' | 'down';

  /** `not_used` when rate limits are kept in PostgreSQL (ADR-0033). */
  @ApiProperty({ enum: ['up', 'down', 'not_used'] })
  redis!: 'up' | 'down' | 'not_used';
}

export class ReadinessDto {
  @ApiProperty({ enum: ['ready', 'not_ready'] })
  status!: 'ready' | 'not_ready';

  @ApiProperty({ type: ReadinessChecksDto })
  checks!: ReadinessChecksDto;
}

export class ErrorBodyDto {
  @ApiProperty({ example: 'NOT_FOUND' })
  code!: string;

  @ApiProperty()
  message!: string;

  @ApiProperty({
    required: false,
    type: Object,
    additionalProperties: { type: 'array', items: { type: 'string' } },
  })
  fieldErrors?: Record<string, string[]>;

  @ApiProperty({ example: '6f1c1d0e-2b7a-4b8e-9b0e-0a8f1f6c3d21' })
  requestId!: string;
}

export class ErrorEnvelopeDto {
  @ApiProperty({ type: ErrorBodyDto })
  error!: ErrorBodyDto;
}

export class JobScheduleDto {
  @ApiProperty({ enum: ['minute', 'five-minutes', 'hourly'] })
  schedule!: string;

  @ApiProperty({ nullable: true, type: String, description: 'When the last run finished.' })
  lastFinishedAt!: string | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Minutes since the last run finished.',
  })
  minutesAgo!: number | null;

  @ApiProperty({ type: [String], description: 'Steps of the last run that failed.' })
  failedSteps!: string[];
}

export class JobsHealthDto {
  /**
   * `ok`; `idle` when nothing has run yet or, with request-driven schedules, while nobody uses the
   * site; `failing` when a step of a last run failed; `stale` when the jobs stopped running.
   */
  @ApiProperty({ enum: ['ok', 'idle', 'failing', 'stale'] })
  status!: 'ok' | 'idle' | 'failing' | 'stale';

  @ApiProperty({ type: [JobScheduleDto] })
  schedules!: JobScheduleDto[];
}
