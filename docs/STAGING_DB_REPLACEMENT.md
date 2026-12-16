# Replacing the staging database

The staging database is a **Render Free** PostgreSQL instance (`jays-staging-db`, workspace "Blueprint file render.yaml not found on main branch.", Singapore, PostgreSQL 16). Render Free databases expire 30 days after they are created. The current one **expires on 2 January 2027 at 11:22 UTC** (15:22 UAE). After that it stops answering and the demo portal shows "Staging backend unavailable".

Staging holds only fictional demonstration data, so nothing has to be copied across. The API rebuilds everything itself (ADR-0050).

## When

Start in the last week before expiry. Render shows the expiry date on the database page. Claude can also read it with the Render tools (`expiresAt`).

## Steps

| #   | Who                                 | Step                                                                                                                                                                                                                                                                                                                                                                          |
| --- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Claude                              | Check that no paid resource would be created: the new database must be on the **Free** plan, and the workspace must have no other free database (Render allows one per workspace).                                                                                                                                                                                            |
| 2   | Claude, with the founder's go-ahead | Delete the expiring `jays-staging-db`, then create a new **Free** PostgreSQL 16 database with the same name in the same workspace and region (Singapore). Set its inbound IP allow list to `0.0.0.0/0` (Vercel functions have no fixed addresses; the API connects with TLS).                                                                                                 |
| 3   | Founder (about 2 minutes)           | In Render open the new database → **Connect** → copy the **External Database URL**. In Vercel open **jays-staging-api** → Settings → Environment Variables → edit `DATABASE_URL`, paste the URL with `?sslmode=require` added, Production only, Sensitive on. Render never shows the password to Claude, so only the founder can do this step. Never paste the URL into chat. |
| 4   | Claude                              | Redeploy jays-staging-api so it picks up the new variable, then check `GET /v1/health/ready`.                                                                                                                                                                                                                                                                                 |
| 5   | Founder                             | Open https://jays-demo-portal.vercel.app. The new database has no portal operators, so the page offers **First-time set-up**: enter your name and add the portal to your authenticator app again (the old entry no longer works).                                                                                                                                             |
| 6   | Founder or Claude                   | In the portal, **Tools → Reset the demo data** (type `reset-demo-data`). This runs every migration, marks the database as staging, publishes the legal drafts, sets the default 10% commission (D2) and loads the fictional marketplace (about one minute).                                                                                                                   |
| 7   | Claude                              | Run the hosted check (`scripts/demo-portal/hosted-check.mjs` from a Vercel Sandbox) and report the result. Re-invite any other testers from the portal.                                                                                                                                                                                                                       |

## What is lost, and why that is acceptable

- All demonstration orders, bookings and accounts created by testers. The reset recreates the standard demonstration data.
- Portal operators and their authenticator enrolments, which live in the `demo_portal` schema of the old database. Everyone enrols again in step 5.

No production data is ever stored in staging. No production database is authorised yet (see `docs/INFRASTRUCTURE_COSTS.md`).

## Avoiding the monthly replacement

A paid Render database would not expire, but it needs the founder's explicit authorisation (five-platform rule, no extra spending). Until then, staging is replaced every 30 days using the steps above.
