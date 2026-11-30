-- Staging on the Vercel Hobby plan (ADR-0044). Hobby allows one cron run a day, so the API runs
-- its scheduled work after ordinary requests instead. One row per schedule records when it last
-- ran; an instance claims a run by moving last_run_at forward in a single statement, so two
-- instances never run the same schedule at the same moment.
CREATE TABLE cron_ticks (
  schedule text PRIMARY KEY CHECK (schedule IN ('minute', 'five-minutes', 'hourly')),
  last_run_at timestamptz NOT NULL
);
