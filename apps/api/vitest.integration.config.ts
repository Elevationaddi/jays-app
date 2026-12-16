import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Integration files share one database and run in parallel, each with its own test clock. Some
// files must not overlap with the rest, so they run in a second group once the others finish:
// - reconciliation moves its clock a day ahead and then creates holds, and creating a hold
//   expires every hold that is overdue by that clock, including other files' fresh holds;
// - weekly payouts pays every business, which would race the payout tests;
// - legal documents publishes a merchant agreement, which every business would have to accept.
const SEQUENTIAL = [
  'src/finance/reconciliation.int.test.ts',
  'src/finance/weekly-payouts.int.test.ts',
  'src/legal/legal.int.test.ts',
  // Moves its clock 30 days ahead and then places an order, and placing an order expires every
  // unpaid order that is overdue by that clock, including other files' fresh ones (this made the
  // Stripe Connect "declined attempt" test see "expired" now and then).
  'src/finance/pilot.int.test.ts',
  // Sets the platform-wide processing fee schedule (A7).
  'src/finance/processing-fees.int.test.ts',
  // Owns the global cron_ticks rows that cron.int.test.ts also writes (ADR-0044, ADR-0048).
  'src/cron/request-ticker.int.test.ts',
  // Runs every job against the real clock (now()), so it would expire other files' unpaid orders
  // and holds, which use the test clock, while they run in parallel.
  'src/cron/cron.int.test.ts',
  // Marks the fixed demo accounts is_demo while it runs, which the production database guard in
  // health.int.test.ts must not see (ADR-0050).
  'src/staging/demo-portal.int.test.ts',
  // Run the subscription and placement schedules with clocks weeks ahead: each run renews,
  // suspends or ends every subscription and booking in the database, other files' included.
  'src/billing/subscriptions.int.test.ts',
  'src/billing/subscription-addons.int.test.ts',
  'src/billing/ads.int.test.ts',
  'src/billing/revenue.int.test.ts',
  // Turns the personal_shopper switches on, which platform-settings.int.test.ts clears.
  'src/shopping/shopping.int.test.ts',
];

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    testTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['src/**/*.int.test.ts'],
          exclude: SEQUENTIAL,
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: {
          name: 'sequential',
          include: SEQUENTIAL,
          sequence: { groupOrder: 1 },
          fileParallelism: false,
        },
      },
    ],
  },
});
