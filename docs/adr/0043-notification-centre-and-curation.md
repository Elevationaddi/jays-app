# ADR-0043: Notification centre, account security, curation and promotion eligibility

Status: Accepted. Items marked "proposed" need the founder's confirmation.

Date: 2026-11-30

## Context

The founder's brief of 30 November 2026 consolidates earlier briefs. Most of it was already built in phases 0 to 16 (ADR-0041, ADR-0042). When the brief was checked against the repository, these real gaps remained:

- the notification centre had no preferences and no admin side;
- signed-in users could not change their password or sign out other devices;
- the business portal had no password recovery page;
- businesses could not see their waitlist or the history of a promotion code;
- operations could not feature products or businesses;
- promotion codes could not be limited to some products, services or categories, or to first purchases.

The brief also widens the list of providers that are not authorized. It now covers Supabase, Stripe and Stripe Connect, Resend, Firebase, Oracle Cloud, AWS, Google Cloud, Microsoft Azure, Twilio, Cloudflare, MongoDB Atlas, Neon, Railway, Upstash, Redis cloud hosting, Sentry, and any external analytics, authentication, storage, mapping or notification platform. It also confirms that Claude includes Claude Code and Claude Design.

## Decision

1. **Notification preferences.** Customers and business users can mute four optional in-app categories: reminders, review replies, back in stock, and waitlist openings. Order, booking, refund, support and security notices cannot be muted. A database check enforces this (`users.muted_notification_types`). A muted notice is not created at all; it is not hidden.
2. **Admin notification centre.** Each outbox event of type `business.submitted`, `ticket.escalated`, `dispute.opened` or `reconciliation.mismatch` creates one `admin_alerts` row tagged with the capability needed to act on it. Every admin whose role holds that capability sees it. Read state is kept per admin (`admin_alert_reads`), and each admin can mute alert types. The console shows the unread count in its navigation, a history with an unread filter, and preferences.
3. **New in-app notices** in English and Arabic:
   - business approved, rejected, suspended or reactivated, sent to members who can view the business;
   - commission changed, sent to members with finance access, for business-specific fee rules only;
   - password changed.
4. **Account security.** `POST /me/password` needs the current password. It is rate-limited and refuses the same password. It ends every other session with the reason `password_change`, writes an audit record and sends a security notice. `GET /me/sessions` and `DELETE /me/sessions/{id}` list a user's own active sessions and end one of them. Someone else's session returns 404. Available in the customer app and the business portal.
5. **Business password recovery** uses the existing reset flow. Codes are handed over through assisted delivery by support (ADR-0041), because no email provider is authorized.
6. **Featured curation.** Operations (`promotions.manage`) choose featured products (shop only) and businesses (per mode), with a position and an optional window. The customer homes show them above campaigns, and only while the item is on sale or the business is active. Changes are audited. **Proposed:** featuring is editorial, never paid placement, and does not change ranking anywhere else.
7. **Promotion eligibility.** A code may name products, services or categories (empty means everything the business sells), and may be limited to first purchases, meaning no paid order or confirmed booking at that business before. Only eligible lines are discounted, and the minimum spend is judged on them. Codes stay **business-funded**. Platform-funded and marketplace-wide codes remain a founder decision that needs a tax adviser (ADR-0042).
8. **Business waitlist view and promotion code history:** read-only and limited to the business's own members.

## Consequences

- Migration 0024 adds the tables and columns. No existing data changes.
- No new provider, account or cost. Everything runs on the existing API and PostgreSQL.
- Commission changes made by platform-wide fee rules do not create notices yet, because one rule would reach every business. They are announced through campaigns or support until the founder decides otherwise.
- Native push and email delivery stay blocked under the five-platform rule. The notification centre is in-app only.
