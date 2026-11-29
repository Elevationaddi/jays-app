# ADR-0040: Stripe card entry in test mode, without a client SDK

Status: Accepted. Built and tested locally with Stripe.js faked. **Not yet run against Stripe's real test mode**: that needs the founder's Stripe test keys (setup guide, Stripe section).

Date: 2026-11-29

## Context

Checkout (C-08) and booking (C-12) only had the local mock payment step, so a staging build with Stripe test keys could not take a test card. The founder's brief of 29 November 2026: Stripe test mode only, no live payments, finish all work that does not need credentials, and add no subscriptions.

The API already creates Stripe PaymentIntents with automatic payment methods, returns their client secret, and confirms orders and bookings only from Stripe's signed webhook (ADR-0030). `GET /v1/payments/config` already returns the provider and the publishable key.

## Decision

1. **Web: Stripe's Payment Element inline.** The checkout and booking screens load Stripe.js from `https://js.stripe.com/v3/` (Stripe requires that origin) with a script tag, mount the Payment Element with the PaymentIntent's client secret, and call `confirmPayment` with `redirect: 'if_required'`. Card numbers are typed into Stripe's iframe: they never touch JAYS's pages, servers or logs. No npm package is added.
2. **Phones: the same page in the browser.** The app opens `<EXPO_PUBLIC_WEB_URL>/pay#cs=…&kind=…&id=…&amount=…&lang=…&app=1`. The client secret travels in the URL **fragment**, which browsers never send to a server, and the page removes it from the address bar and history on load. After paying, "Back to the app" opens `jays://orders/<id>` (scheme provisional, `APP_SCHEME`). When the app returns to the foreground, it checks the status.
   - Stripe's native Payment Sheet (`@stripe/stripe-react-native`) would be smoother on phones but needs a native module and a development build. It can replace the browser step later without any API change.
3. **The webhook stays the only source of truth.** After `confirmPayment` succeeds, the screen waits for the order or booking status, as with the mock. A browser saying "paid" never marks anything paid.
4. **Mock stays for local work.** When the provider is `mock` (never in production), the existing "Pay" and "Simulate a declined payment" buttons show instead.
5. **Errors:** Stripe's own card and validation messages are shown (already in the person's language); anything else shows a generic "did not go through" message. A clear test-mode notice, in both languages, names Stripe's test card.

## Consequences

- Staging can take Stripe test cards (and wallets where the browser offers them) as soon as the test keys are set. Live keys are still refused by configuration (ADR-0030).
- Phone payments leave the app for the browser until the native Payment Sheet is added.
- Saved cards are not offered yet.

## Tests

- `payment-link.test.ts` (5): the fragment round trip, tampered links refused (bad secret, kind, amount, id), defaults, return paths, deep-link paths.
- Browser smoke test (`pnpm test:e2e` with `WEB_URL`): the `/pay` page mounts the (faked) Payment Element with the right client secret, removes the secret from the address bar, confirms with the order's return address, and shows "Payment sent". A second local run checked Arabic (right to left, Stripe locale `ar`) and a declined card's message.
- **Not run:** a real Stripe test-mode payment, 3-D Secure, wallets, and the phone browser round trip. These are on the staging checklist.
