# ADR-0044: Private staging on the Vercel Hobby plan

Status: Accepted for private staging only.

Date: 2026-11-30

## Context

The founder authorized a private staging deployment on 30 November 2026 "within my existing subscription and free-plan allowances", using the connected Vercel, Render and GitHub accounts. When the accounts were inspected:

- the Vercel account is on the **Hobby** plan, not Pro as [STAGING.md](../STAGING.md) assumed. Hobby has no paid overages: when a limit is reached Vercel pauses the project instead of charging. Hobby cron jobs may run **at most once a day**, and a deployment whose `vercel.json` asks for more fails;
- GitHub environments, Actions secrets and workflow runs cannot be reached with the connected access, so the two manual staging workflows cannot be configured or started;
- the API previously relied on Vercel Cron every minute (ADR-0033) to send notifications, expire unpaid orders and booking holds, and deliver simulated payment webhooks.

## Decision

1. **Request-driven schedules.** A new API setting `REQUEST_TICKS=on` (requires `SCHEDULERS=off`) runs the cron schedules after ordinary API requests. Each schedule (`minute`, `five-minutes`, `hourly`) has one row in `cron_ticks`; an instance claims a run with one `INSERT … ON CONFLICT … WHERE last_run_at < due` statement, so across instances a schedule runs at most once per interval and runs never overlap. Each instance looks at the table at most every 15 seconds. The work runs after the response is sent, kept alive by Vercel's `waitUntil`. Only requests that pass the staging gate trigger it. Every step was already idempotent (ADR-0033), so a late run catches up.
2. **One daily Vercel cron** calls the `hourly` schedule at 03:07 UTC as a safety net, which Hobby allows.
3. **Region.** Functions run in Singapore (`sin1`), next to a Render database in Singapore. The private Blob store is in Dubai (`dxb1`).
4. **Migrations and demo data** run from a Vercel Sandbox inside the same Vercel account, because the GitHub workflows cannot be configured. The sandbox checks out the repository, runs the same `migrate`, `legal:import --publish` and `demo:load` commands, and is deleted afterwards. The demonstration credentials file never goes to GitHub.
5. **Access protection.** The customer app, business portal and admin console require Vercel Authentication on every deployment (`all`), so only members of the Vercel team can open them. The API keeps Vercel Authentication off and requires the staging access token on every request (ADR-0035). Preview deployments are disabled.

## Consequences

- When nobody uses staging, nothing runs; the first request afterwards runs what is due. Unpaid orders and booking holds are therefore released by the first run after their deadline, not exactly at it. Paying for an expired hold is already refused, so a late run never lets a stale hold be paid.
- Hobby is meant for personal, non-commercial use. It is acceptable for private testing with fictional data; a commercial launch needs a plan decision by the founder.
- On the Pro plan, the three frequent crons can be restored in `vercel.json` and `REQUEST_TICKS` turned off; nothing else changes.
