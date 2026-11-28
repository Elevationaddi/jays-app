# ADR-0039: Screen audit fixes, the Manage Products / Manage Services switch, device push registration and account offboarding

Status: Accepted. Built and tested locally; not deployed. Push needs the founder's Firebase project to run on a device.

Date: 2026-11-28

## Context

The founder's revised brief of 28 November 2026 asked to audit every screen for missing functionality, broken buttons and incomplete workflows ("do not consider a feature complete solely because an API endpoint or screen file exists"), to finish independent development (Firebase device registration, token refresh and permission management, signed URL redaction in logs, remaining dependency advisories, webhook security tests, account deletion workflows, navigation consistency, mobile responsiveness, Arabic RTL and accessibility), and to produce a design handoff.

The audit (`scripts/design-handoff/audit-portals.mjs`, screenshots of all 95 screens in both languages) found:

- The business gateway's "Open workspace" button of an approved mode was a disabled "Coming in a later release" label, so neither mode could be opened from the gateway.
- The business workspace showed up to 15 tabs flat, with no separation between products and services.
- 137 portal page views scrolled sideways at 390 px.
- Raw codes on Arabic pages (payment status, admin status, audit actor type) and "1 items · 1 stores" on the customer orders list, which also said "Paid" for delivered orders.
- No way for a business member to leave a business, although account deletion is refused while a membership is active; no way to suspend an admin who leaves the team.
- The customer app had no push registration at all, although the API had the device endpoints and the FCM sender.

## Decision

### 1. Manage Products / Manage Services switch

- `apps/business/src/lib/workspace.ts` defines the tabs that belong to each mode (`MODE_TABS`), `resolveMode` (the tab's own mode; otherwise the last chosen mode from the `workspace_mode` cookie if activated; otherwise the first activated mode) and `modeHome` (the first page of a mode the member may use).
- `GET /business/{id}/mode/{shop|services}` checks the business and the mode, sets the httpOnly cookie and redirects to the mode's home (or back to the gateway when the mode is not activated).
- `BusinessNav` shows the switch only when both modes are activated, and the shared tabs plus the current mode's tabs. Capability filtering is unchanged.
- The gateway's approved mode card links to the same route. English labels become "Manage Products" and "Manage Services" (the Arabic already said so).

### 2. Phone layouts

Portal CSS: wrapping tab rows, shrinkable cards and forms, one-column forms and details at 800 px and below, tables that scroll inside their card, an admin side menu that becomes a scrolling row, and scrolling tables as the containing block of their visually hidden labels (absolutely positioned labels in far columns escaped the scroller and widened the page). Result: 0 sideways overflow in 248 page views.

### 3. Device push registration (customer app)

- `expo-notifications` (open source, no service fee) provides the permission and the device's FCM token. Logic in `apps/customer/src/push-sync.ts` (unit-tested): ask the operating system only when the person taps "Allow notifications"; after sign-in, register silently if push is already allowed; re-register when the token changes; unregister on sign-out (never blocking it). A tapped notification opens its in-app link.
- The Notifications screen shows the permission state with "Allow notifications" or "Open device settings".
- Push is off in a build unless `EXPO_PUBLIC_PUSH_ENABLED=true`, because Android needs the Firebase project's `google-services.json` (passed with `GOOGLE_SERVICES_JSON`, never committed). **iOS reports "unsupported"**: `getDevicePushTokenAsync` returns an APNs token, which the FCM HTTP v1 sender cannot use without the Firebase iOS SDK. Adding that SDK is future work. Web push is not offered.
- `apps/customer/app.config.js` adds the plugin and lets the provisional name and app ID be set per build (`APP_DISPLAY_NAME`, `APP_ID`), in line with founder decision Q7.

### 4. Offboarding and account deletion

- **Leave a business:** `POST /v1/me/memberships/{id}/leave` (204). The business row is locked as in every membership change; the last active owner gets `409 LAST_OWNER`. Audited as `membership.left`. The business gateway has a "Leave business" panel with a confirmation box. The customer deletion message now points there.
- **Suspend or reactivate an admin:** `POST /v1/admin/admins/{id}/status` (superadmin, `admins.manage`), with a reason. Suspension revokes every session at once (the guard also checks the status on each request). Nobody can change their own status; the last active superadmin cannot be suspended (an advisory lock serialises concurrent suspensions so two superadmins cannot suspend each other). Someone suspended before finishing the invitation returns to "invited". Admin accounts are never hard-deleted, so the audit trail stays complete. Shown on the Security page.

### 5. Smaller fixes

- Request logs: storage object tokens in URLs and secret query parameters (`token`, `signature`, `code`, `key`, `X-Amz-*`) are replaced with `[redacted]`; the staging access header is redacted.
- `@expo/fingerprint>minimatch` override for GHSA-g3hv-75wg-m249; `pnpm audit` reports no known vulnerabilities.
- Webhook security tests added: future timestamps beyond the tolerance, malformed and partial signature headers, signed bodies that are not JSON or not an event, unsigned deliveries, and a 2 MB body refused with 413 before verification.
- The customer order list returns the distinct store statuses (`fulfilmentStatuses`), shown instead of "Paid".

## Consequences

- Hybrid businesses have a clear mode switch; a page opened directly shows its own mode.
- Staff can leave and then delete their account; admins can be offboarded immediately.
- Push works on Android test builds once the founder creates the Firebase project; iOS push needs one more piece of work.
- The design handoff (`docs/design-handoff/`) records the remaining gaps: Stripe card entry on checkout and booking is not built (mock payment step only), uploads wait for the scanner in production, and several requirement items have no screen yet.
