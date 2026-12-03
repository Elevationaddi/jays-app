# Production database plan (A3) and Web Push investigation (A6)

Prepared 3 December 2026 for the founder's decisions A3 and A6. Nothing here has been bought,
created or switched on. Prices are from Render's public pricing page and its October 2026
PostgreSQL pricing article, read on 3 December 2026; check them again before approving.

## A3: minimum reliable production database (Render, an approved platform)

Render Free PostgreSQL is not acceptable for real data: it is deleted 30 days after creation and
has no backups (docs/INFRASTRUCTURE_COSTS.md).

| Option                  | Instance                             | Monthly price | Notes                                                                             |
| ----------------------- | ------------------------------------ | ------------- | --------------------------------------------------------------------------------- |
| Too small               | 0.1c-256mb (256 MB RAM, under 1 CPU) | $6            | Not recommended: the API's connection pool and reporting queries need more memory |
| **Recommended minimum** | **0.5c-1g (1 GB RAM, under 1 CPU)**  | **$19**       | Enough for the Abu Dhabi pilot (50 businesses)                                    |
| Growth step             | 1c-2g (2 GB RAM, 1 CPU)              | $40           | When the pilot grows or reports slow down                                         |

Plus storage at **$0.30 per GB per month**. 10 GB is ample for the pilot: **$3**.

Workspace plan: Render's Hobby workspace is **$0 a month plus compute** and lists Postgres with
**3 days of point-in-time recovery** (Pro, $25 a month plus compute, gives 7 days). Render's page
does not state that paid databases need the Pro workspace.

**Recommended minimum: about $22 a month (about AED 81)** = 0.5c-1g ($19) + 10 GB ($3) on the
Hobby workspace. Recovery is covered twice:

- Render's point-in-time recovery for the last 3 days (included);
- the daily encrypted backup to the private GitHub repository (built, off until approved), which
  meets the founder's RPO of 24 hours. The restore drill passes in CI and locally (2 seconds for
  the full demo dataset), well inside the RTO of 4 hours.

**Before any paid database:** the Render workspace currently shows billing as suspended (the free
staging database also cannot be created until this is resolved in Render's billing page). Region
availability (Singapore or Frankfurt, nearest to the UAE) must be confirmed on Render's create page.

**Related production cost to flag:** the Vercel team is on the **Hobby** plan, which Vercel
limits to non-commercial use. A public commercial launch needs Vercel Pro (**$20 a month** per
deploying seat, including $20 of usage credit). docs/INFRASTRUCTURE_COSTS.md assumed Pro; this is
corrected in the consolidated report.

## A6: account-free, standards-based Web Push

**Feasible without any new account.** Web Push (RFC 8030 with VAPID, RFC 8292) works with a key
pair the API generates itself. The browser chooses the push service from its own vendor; the API
only sends encrypted messages to the endpoint URL in each subscription.

- **Apple:** "You don't need to join the Apple Developer Program to send web push notifications"
  (Apple developer documentation). iPhone and iPad need **iOS/iPadOS 16.4 or later**, and the
  customer must **add the web app to the Home Screen** first; the manifest must use `standalone`
  (the customer web build now ships one). Messages go through Apple's push service
  (`*.push.apple.com`). Safari forbids silent pushes: every push must show a notification.
- **Chrome, Edge, Firefox (Android and desktop):** the same standard; their vendors' push services
  receive the messages. No account is needed for VAPID.

**Platform-rule check:** the browser vendors' push services are part of the customer's browser,
not an account or service JAYS signs up to, so this fits the five-platform rule in the same way as
visiting the site does. The founder should still confirm this reading before it is switched on,
because the brief lists "notification platforms" as not authorized.

**Not built yet; proposed slice** (about one day): a VAPID key pair in the API environment, a
`web_push_subscriptions` table, subscribe and unsubscribe endpoints, a service worker in the
customer web build, an "Allow notifications" action after a direct tap, and a `WebPushSender`
beside the existing (inactive) FCM sender, using the open-source `web-push` library. Notifications
stay in-app first; push only mirrors the in-app inbox and never carries personal details.
