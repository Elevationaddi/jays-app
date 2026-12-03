-- Job monitoring (ADR-0047). Every scheduled run, however it was started (in-process scheduler,
-- Vercel Cron or the request ticker), records when it finished and which steps failed, so the
-- public GET /v1/health/jobs endpoint and the GitHub Actions uptime check can see a stuck or
-- failing job without any monitoring service.
ALTER TABLE cron_ticks
  ADD COLUMN last_finished_at timestamptz,
  ADD COLUMN last_failed_steps text[] NOT NULL DEFAULT '{}';
