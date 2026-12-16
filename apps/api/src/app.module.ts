import { type DynamicModule, Module } from '@nestjs/common';
import type { Db } from '@jays/db';
import { LoggerModule } from 'nestjs-pino';
import { AdminAuthGuard } from './admin/admin.guard.js';
import { AdminAftercareController } from './aftercare/admin-aftercare.controller.js';
import { BusinessAftercareController } from './aftercare/business-aftercare.controller.js';
import {
  CustomerAftercareController,
  PublicReviewsController,
  SupportInfoController,
} from './aftercare/customer-aftercare.controller.js';
import { DashboardsService } from './aftercare/dashboards.service.js';
import { ExportsService } from './aftercare/exports.service.js';
import { FulfillmentService } from './aftercare/fulfillment.service.js';
import { NotificationScheduler, NotificationsService } from './aftercare/notifications.service.js';
import { ReturnsService } from './aftercare/returns.service.js';
import { ReviewsService } from './aftercare/reviews.service.js';
import { SupportService } from './aftercare/support.service.js';
import { AdminBusinessesController } from './admin/admin-businesses.controller.js';
import { AdminBusinessesService } from './admin/admin-businesses.service.js';
import { AdminProductsController } from './admin/admin-products.controller.js';
import { AdminProductsService } from './admin/admin-products.service.js';
import { AdminBookingsController } from './booking/admin-bookings.controller.js';
import { AdminBookingsService } from './booking/admin-bookings.service.js';
import {
  AdminHomeServicesController,
  BusinessHomeServicesController,
} from './booking/home-services.controller.js';
import { HomeServicesService } from './booking/home-services.service.js';
import { BookingsController } from './booking/bookings.controller.js';
import { BookingsService } from './booking/bookings.service.js';
import {
  BusinessServiceExtrasController,
  ServiceDiscoveryController,
} from './booking/service-discovery.controller.js';
import { ServiceDiscoveryService } from './booking/service-discovery.service.js';
import {
  AdminLegalController,
  BusinessLegalController,
  LegalController,
} from './legal/legal.controller.js';
import { LegalService } from './legal/legal.service.js';
import { BusinessScheduleController } from './booking/business-schedule.controller.js';
import { ScheduleService } from './booking/schedule.service.js';
import { AdminTaxonomyController } from './catalog/admin-taxonomy.controller.js';
import { BusinessCatalogController } from './catalog/business-catalog.controller.js';
import { InventoryService } from './catalog/inventory.service.js';
import { ProductsService } from './catalog/products.service.js';
import { PublicProductsService } from './catalog/public-products.service.js';
import { CartService } from './commerce/cart.service.js';
import { CheckoutService } from './commerce/checkout.service.js';
import { CommerceController } from './commerce/commerce.controller.js';
import { OrdersService } from './commerce/orders.service.js';
import { MockPaymentProvider, type WebhookSink } from './payments/mock-provider.js';
import {
  MockPspController,
  PaymentConfigController,
  WebhooksController,
} from './payments/payments.controller.js';
import { PaymentsService } from './payments/payments.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payments/provider.js';
import { StripePaymentProvider } from './payments/stripe-provider.js';
import { EMAIL_BUDGET, EmailBudget } from './notify/email-budget.js';
import { PushDevicesController, PushDevicesService } from './notify/push-devices.js';
import { FcmPushSender, MockPushSender, PUSH_SENDER, type PushSender } from './notify/push.js';
import { SmtpNotifier } from './notify/smtp-notifier.js';
import { ResendNotifier } from './notify/resend-notifier.js';
import { fcmServiceAccount } from '@jays/config';
import { AdminFinanceController } from './finance/admin-finance.controller.js';
import { AdminFinanceService } from './finance/admin-finance.service.js';
import { BusinessFinanceController } from './finance/business-finance.controller.js';
import { FinanceScheduler } from './finance/finance-scheduler.js';
import { FinanceService } from './finance/finance.service.js';
import {
  AdminTaxController,
  BusinessDocumentsController,
  CustomerDocumentsController,
} from './finance/tax.controller.js';
import { TaxService } from './finance/tax.service.js';
import { PayoutAccountsService } from './finance/payout-accounts.js';
import { PayoutsService } from './finance/payouts.service.js';
import { ReconciliationService } from './finance/reconciliation.service.js';
import { CatalogController } from './catalog/catalog.controller.js';
import { DiscoveryController } from './catalog/discovery.controller.js';
import { DiscoveryService } from './catalog/discovery.service.js';
import { StoresService } from './catalog/stores.service.js';
import { TaxonomyService } from './catalog/taxonomy.service.js';
import { OnboardingController } from './onboarding/onboarding.controller.js';
import { OnboardingService } from './onboarding/onboarding.service.js';
import { LocalObjectStorage } from './storage/local-storage.js';
import { ClamavScanner } from './storage/clamav-scanner.js';
import {
  AdminCustomersController,
  AdminFeaturedController,
  BusinessWaitlistController,
  FeaturedController,
  AdminPromotionsController,
  BusinessMarketplaceController,
  PromoCheckController,
  SavedVenuesController,
  VenueDiscoveryController,
} from './marketplace/marketplace.controllers.js';
import { AdminCustomersService } from './marketplace/admin-customers.service.js';
import { ClientsService } from './marketplace/clients.service.js';
import { PromotionsService } from './marketplace/promotions.service.js';
import { BusinessSettingsService } from './marketplace/settings.service.js';
import { VenuesService } from './marketplace/venues.service.js';
import { CurationService } from './marketplace/curation.service.js';
import { PostgresSimulatedStore } from './payments/simulated-store.js';
import { SupabaseObjectStorage } from './storage/supabase-storage.js';
import { VercelBlobObjectStorage } from './storage/vercel-blob-storage.js';
import { MockMalwareScanner } from './storage/scanner.js';
import {
  DELIVERY_PARTNER,
  type DeliveryPartner,
  MockDeliveryPartner,
} from './commerce/delivery-partner.js';
import { StorageController } from './storage/storage.controller.js';
import {
  MALWARE_SCANNER,
  type MalwareScanner,
  OBJECT_STORAGE,
  type ObjectStorage,
} from './storage/storage.js';
import { AdminAuthController, AdminController } from './admin/admin.controller.js';
import { AdminSetupController } from './admin/admin-setup.controller.js';
import { AdminService } from './admin/admin.service.js';
import { demoPortalEnabled } from '@jays/contracts';
import { DemoPortalController } from './staging/demo-portal.controller.js';
import { DemoPortalService } from './staging/demo-portal.service.js';
import { AccountSecurityController } from './auth/account-security.controller.js';
import { AuthController } from './auth/auth.controller.js';
import {
  ACCESS_TOKENS,
  ADMIN_SESSIONS,
  SECRET_BOX,
  USER_SESSIONS,
} from './auth/auth.module-tokens.js';
import { AuthService } from './auth/auth.service.js';
import { SecretBox } from './auth/crypto.js';
import { OptionalUserAuthGuard, UserAuthGuard } from './auth/guards.js';
import { AccessTokens } from './auth/jwt.js';
import { MockNotifier, NoDeliveryNotifier, type Notifier } from './auth/notifier.js';
import {
  ADMIN_ACCESS_TTL_SECONDS,
  ADMIN_REFRESH_ABSOLUTE_SECONDS,
  ADMIN_REFRESH_IDLE_SECONDS,
  USER_ACCESS_TTL_SECONDS,
  USER_REFRESH_ABSOLUTE_SECONDS,
  USER_REFRESH_IDLE_SECONDS,
} from './auth/policy.js';
import { SessionStore } from './auth/sessions.js';
import { BusinessAccessGuard } from './businesses/business-access.guard.js';
import { BusinessesController } from './businesses/businesses.controller.js';
import { InvitationsController } from './businesses/invitations.controller.js';
import { InvitationsService } from './businesses/invitations.service.js';
import { BusinessesService } from './businesses/businesses.service.js';
import { CLOCK, type Clock, systemClock } from './common/clock.js';
import { loggerParams } from './common/logging.js';
import {
  PostgresRateLimiter,
  RATE_LIMITER,
  type RateLimiter,
  RedisRateLimiter,
} from './common/rate-limit.js';
import { DB, NOTIFIER } from './common/tokens.js';
import { API_ENV, type ApiEnv } from './config.js';
import { DEPENDENCY_PROBES, type DependencyProbe } from './health/dependencies.js';
import { HealthController } from './health/health.controller.js';
import { Infrastructure } from './health/infrastructure.js';
import { MeController } from './me/me.controller.js';
import { PrivacyController, UnsubscribeController } from './privacy/privacy.controller.js';
import { PrivacyService } from './privacy/privacy.service.js';
import { AdminOperationsController } from './operations/operations.controller.js';
import { OperationsService } from './operations/operations.service.js';
import { UsageService } from './operations/usage.service.js';
import { AdminPilotController, BusinessPromotionController } from './finance/pilot.controller.js';
import { PilotService } from './finance/pilot.service.js';
import { HttpMetrics } from './observability/http-metrics.js';
import { MetricsController } from './observability/metrics.controller.js';
import { CronController } from './cron/cron.controller.js';
import { CronRunner } from './cron/cron-runner.js';
import { RequestTicker } from './cron/request-ticker.js';
import { AdminSettingsService } from './platform/admin-settings.service.js';
import {
  AdminBillingCatalogController,
  BillingCatalogController,
} from './billing/catalog.controller.js';
import { BillingCatalogService } from './billing/catalog.service.js';
import { ServiceFeeAdminService } from './billing/service-fee-admin.service.js';
import { AdminServiceFeeController } from './billing/service-fee.controller.js';
import { SubscriptionsAdminService } from './billing/subscriptions-admin.service.js';
import {
  AdminSubscriptionsController,
  BusinessBillingController,
} from './billing/subscriptions.controller.js';
import { SubscriptionsService } from './billing/subscriptions.service.js';
import { AdsService } from './billing/ads.service.js';
import { RevenueService } from './billing/revenue.service.js';
import { ShoppingService } from './shopping/shopping.service.js';
import {
  AdminShopperController,
  BusinessShopperController,
  MyShoppingController,
} from './shopping/shopping.controller.js';
import {
  AdminAdsController,
  AdminRevenueController,
  BusinessAdsController,
  SponsoredController,
} from './billing/ads.controller.js';
import { FeatureSwitchGuard } from './platform/feature-switch.guard.js';
import { MaintenanceGate } from './platform/maintenance-gate.js';
import {
  AdminOperationsRegisterController,
  ClientErrorsController,
} from './platform/operations-register.controller.js';
import { OperationsRegisterService } from './platform/operations-register.service.js';
import {
  AdminSettingsController,
  PlatformStatusController,
} from './platform/platform.controller.js';
import { PlatformSettingsService } from './platform/platform-settings.service.js';
import { MeService } from './me/me.service.js';
import { ReferenceController } from './reference/reference.controller.js';

export interface AppModuleOptions {
  env: ApiEnv;
  /** Test seam: replace real dependency probes. */
  probes?: DependencyProbe[];
  /** Test seam: a controllable clock. */
  clock?: Clock;
  /** Test seam: capture outbound messages. */
  notifier?: Notifier;
  /** Test seam: replace the push sender (null sends no push). */
  pushSender?: PushSender | null;
  /** Test seam: replace the Redis rate limiter. */
  rateLimiter?: RateLimiter;
  /** Redis key namespace for rate limits; tests use a unique one per run. */
  rateLimitNamespace?: string;
  /** Test seam: replace object storage. */
  storage?: ObjectStorage;
  /** Test seam: replace the malware scanner. */
  scanner?: MalwareScanner;
  /** Test seam: replace the delivery partner. */
  deliveryPartner?: DeliveryPartner | null;
  /** Test seam: replace the payment provider. */
  paymentProvider?: PaymentProvider;
  /** Test seam: where the mock provider sends webhooks (default: POST to this API). */
  webhookSink?: WebhookSink;
}

@Module({})
export class AppModule {
  static forRoot({
    env,
    probes,
    clock,
    notifier,
    rateLimiter,
    rateLimitNamespace,
    storage,
    scanner,
    deliveryPartner,
    paymentProvider,
    webhookSink,
    pushSender,
  }: AppModuleOptions): DynamicModule {
    const theClock = clock ?? systemClock;
    // The payment provider needs the database for the simulated system's books (ADR-0041).
    const buildProvider = (db: Db) =>
      paymentProvider ??
      (env.PSP_PROVIDER === 'stripe'
        ? new StripePaymentProvider(
            env.PSP_API_KEY as string,
            [env.PSP_WEBHOOK_SECRET, env.PSP_CONNECT_WEBHOOK_SECRET].filter(
              (secret): secret is string => !!secret,
            ),
          )
        : null) ??
      new MockPaymentProvider(
        env.PSP_WEBHOOK_SECRET,
        webhookSink ??
          new PostgresSimulatedStore(
            db,
            theClock,
            `${env.API_PUBLIC_URL.replace(/\/$/, '')}/webhooks/payments`,
          ),
        theClock,
      );
    const sessionStore = (audience: 'user' | 'admin') => ({
      provide: audience === 'user' ? USER_SESSIONS : ADMIN_SESSIONS,
      inject: [DB, ACCESS_TOKENS],
      useFactory: (db: Db, tokens: AccessTokens) =>
        new SessionStore(db, tokens, {
          audience,
          table: audience === 'user' ? 'sessions' : 'admin_sessions',
          subjectColumn: audience === 'user' ? 'user_id' : 'admin_id',
          accessTtlSeconds:
            audience === 'user' ? USER_ACCESS_TTL_SECONDS : ADMIN_ACCESS_TTL_SECONDS,
          refreshIdleSeconds:
            audience === 'user' ? USER_REFRESH_IDLE_SECONDS : ADMIN_REFRESH_IDLE_SECONDS,
          refreshAbsoluteSeconds:
            audience === 'user' ? USER_REFRESH_ABSOLUTE_SECONDS : ADMIN_REFRESH_ABSOLUTE_SECONDS,
        }),
    });
    return {
      module: AppModule,
      imports: [LoggerModule.forRoot(loggerParams(env))],
      controllers: [
        HealthController,
        AdminSetupController,
        MetricsController,
        CronController,
        AdminSettingsController,
        PlatformStatusController,
        BillingCatalogController,
        AdminBillingCatalogController,
        AdminServiceFeeController,
        AdminSubscriptionsController,
        BusinessBillingController,
        BusinessAdsController,
        SponsoredController,
        AdminAdsController,
        AdminRevenueController,
        BusinessShopperController,
        MyShoppingController,
        AdminShopperController,
        AdminOperationsRegisterController,
        ClientErrorsController,
        AdminPilotController,
        BusinessPromotionController,
        ReferenceController,
        AuthController,
        AccountSecurityController,
        MeController,
        PrivacyController,
        UnsubscribeController,
        AdminOperationsController,
        BusinessesController,
        InvitationsController,
        AdminAuthController,
        AdminController,
        OnboardingController,
        AdminBusinessesController,
        AdminTaxonomyController,
        CatalogController,
        DiscoveryController,
        BusinessCatalogController,
        AdminProductsController,
        CommerceController,
        BookingsController,
        ServiceDiscoveryController,
        LegalController,
        BusinessLegalController,
        AdminLegalController,
        BusinessServiceExtrasController,
        BusinessScheduleController,
        AdminBookingsController,
        BusinessHomeServicesController,
        AdminHomeServicesController,
        BusinessFinanceController,
        AdminFinanceController,
        AdminTaxController,
        BusinessDocumentsController,
        CustomerDocumentsController,
        PublicReviewsController,
        SupportInfoController,
        CustomerAftercareController,
        BusinessAftercareController,
        AdminAftercareController,
        WebhooksController,
        PaymentConfigController,
        PushDevicesController,
        SavedVenuesController,
        VenueDiscoveryController,
        PromoCheckController,
        BusinessMarketplaceController,
        AdminCustomersController,
        AdminFeaturedController,
        BusinessWaitlistController,
        FeaturedController,
        AdminPromotionsController,
        // The mock provider's hosted payment step. Production cannot run the mock (ADR-0006).
        ...(env.PSP_PROVIDER === 'mock' ? [MockPspController] : []),
        // The API serves its own signed storage URLs (images with every adapter, ADR-0032).
        StorageController,
        // Staging-only demonstration portal (ADR-0050). Production refuses DEMO_PORTAL=on.
        ...(demoPortalEnabled(env) ? [DemoPortalController] : []),
      ],
      providers: [
        { provide: API_ENV, useValue: env },
        { provide: HttpMetrics, useValue: new HttpMetrics() },
        Infrastructure,
        {
          provide: DEPENDENCY_PROBES,
          useFactory: (infra: Infrastructure) => probes ?? infra.probes(),
          inject: [Infrastructure],
        },
        { provide: DB, useFactory: (infra: Infrastructure) => infra.db, inject: [Infrastructure] },
        { provide: CLOCK, useValue: theClock },
        {
          provide: PAYMENT_PROVIDER,
          useFactory: (infra: Infrastructure) => buildProvider(infra.db),
          inject: [Infrastructure],
        },
        {
          provide: EMAIL_BUDGET,
          useFactory: (infra: Infrastructure) =>
            new EmailBudget(infra.db, theClock, env.EMAIL_DAILY_LIMIT, env.EMAIL_MONTHLY_LIMIT),
          inject: [Infrastructure],
        },
        {
          provide: NOTIFIER,
          useFactory: (budget: EmailBudget) =>
            notifier ??
            (env.NOTIFY_PROVIDER === 'resend'
              ? new ResendNotifier(env.EMAIL_KEY as string, env.EMAIL_FROM as string, budget)
              : env.NOTIFY_PROVIDER === 'smtp'
                ? new SmtpNotifier(env.SMTP_URL as string, env.EMAIL_FROM as string, budget)
                : env.NOTIFY_PROVIDER === 'none'
                  ? new NoDeliveryNotifier()
                  : new MockNotifier(env.APP_ENV !== 'test')),
          inject: [EMAIL_BUDGET],
        },
        {
          provide: PUSH_SENDER,
          useValue:
            pushSender !== undefined
              ? pushSender
              : env.PUSH_PROVIDER === 'fcm'
                ? new FcmPushSender(
                    fcmServiceAccount(env.FCM_SERVICE_ACCOUNT_JSON) as NonNullable<
                      ReturnType<typeof fcmServiceAccount>
                    >,
                  )
                : env.PUSH_PROVIDER === 'mock'
                  ? new MockPushSender()
                  : null,
        },
        PushDevicesService,
        PromotionsService,
        VenuesService,
        ClientsService,
        BusinessSettingsService,
        AdminCustomersService,
        CurationService,
        {
          provide: RATE_LIMITER,
          useFactory: (infra: Infrastructure) =>
            rateLimiter ??
            (infra.redis
              ? new RedisRateLimiter(infra.redis, rateLimitNamespace ?? env.APP_ENV, () =>
                  infra.redisReady(),
                )
              : new PostgresRateLimiter(infra.db, rateLimitNamespace ?? env.APP_ENV)),
          inject: [Infrastructure],
        },
        { provide: ACCESS_TOKENS, useValue: new AccessTokens(env.JWT_KEYS) },
        { provide: SECRET_BOX, useValue: new SecretBox(env.MFA_ENCRYPTION_KEY) },
        {
          provide: OBJECT_STORAGE,
          useValue:
            storage ??
            (env.STORAGE_PROVIDER === 'vercel-blob'
              ? new VercelBlobObjectStorage(
                  env.BLOB_READ_WRITE_TOKEN as string,
                  env.STORAGE_SIGNING_SECRET,
                  env.API_PUBLIC_URL,
                )
              : env.STORAGE_PROVIDER === 'supabase'
                ? new SupabaseObjectStorage(
                    env.SUPABASE_URL as string,
                    env.SUPABASE_SERVICE_ROLE_KEY as string,
                    env.STORAGE_BUCKET,
                    env.STORAGE_SIGNING_SECRET,
                    env.API_PUBLIC_URL,
                  )
                : new LocalObjectStorage(
                    env.STORAGE_LOCAL_DIR,
                    env.STORAGE_SIGNING_SECRET,
                    env.API_PUBLIC_URL,
                  )),
        },
        {
          provide: MALWARE_SCANNER,
          useValue:
            scanner ??
            (env.MALWARE_SCANNER === 'clamav'
              ? new ClamavScanner(env.CLAMAV_HOST as string, env.CLAMAV_PORT, env.CLAMAV_TLS)
              : new MockMalwareScanner()),
        },
        {
          provide: DELIVERY_PARTNER,
          useValue:
            deliveryPartner !== undefined
              ? deliveryPartner
              : env.DELIVERY_PARTNER === 'mock'
                ? new MockDeliveryPartner()
                : null,
        },
        sessionStore('user'),
        sessionStore('admin'),
        AuthService,
        MeService,
        PrivacyService,
        OperationsService,
        UsageService,
        PilotService,
        BusinessesService,
        InvitationsService,
        AdminService,
        OnboardingService,
        AdminBusinessesService,
        TaxonomyService,
        StoresService,
        PublicProductsService,
        DiscoveryService,
        ProductsService,
        InventoryService,
        AdminProductsService,
        CartService,
        CheckoutService,
        OrdersService,
        PaymentsService,
        ScheduleService,
        BookingsService,
        ServiceDiscoveryService,
        LegalService,
        AdminBookingsService,
        HomeServicesService,
        FinanceService,
        AdminFinanceService,
        TaxService,
        PayoutsService,
        PayoutAccountsService,
        ReconciliationService,
        FinanceScheduler,
        CronRunner,
        RequestTicker,
        PlatformSettingsService,
        AdminSettingsService,
        BillingCatalogService,
        ServiceFeeAdminService,
        SubscriptionsService,
        SubscriptionsAdminService,
        AdsService,
        RevenueService,
        ShoppingService,
        MaintenanceGate,
        FeatureSwitchGuard,
        OperationsRegisterService,
        FulfillmentService,
        ReturnsService,
        ReviewsService,
        SupportService,
        NotificationsService,
        NotificationScheduler,
        DashboardsService,
        ExportsService,
        UserAuthGuard,
        OptionalUserAuthGuard,
        BusinessAccessGuard,
        AdminAuthGuard,
        ...(demoPortalEnabled(env) ? [DemoPortalService] : []),
      ],
    };
  }
}
