import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  adminCustomerDetailSchema,
  adminCustomerListQuerySchema,
  adminCustomerPageSchema,
  adminCustomerRestrictRequestSchema,
  resetTwoFactorRequestSchema,
  adminPromoCodeSchema,
  adminPromoListQuerySchema,
  adminPromoPauseRequestSchema,
  assistedCodeRequestSchema,
  assistedCodeSchema,
  businessWaitlistQuerySchema,
  businessWaitlistSchema,
  featuredInputSchema,
  featuredItemSchema,
  featuredListSchema,
  publicFeaturedQuerySchema,
  businessSettingsInputSchema,
  businessSettingsSchema,
  campaignInputSchema,
  campaignListSchema,
  campaignSchema,
  campaignStatusRequestSchema,
  clientDetailSchema,
  clientListQuerySchema,
  clientNoteInputSchema,
  clientPageSchema,
  pageSchema,
  promoCheckQuerySchema,
  promoCheckSchema,
  promoCodeInputSchema,
  promoCodeListSchema,
  promoCodeSchema,
  promoCodeStatusRequestSchema,
  promoRedemptionListSchema,
  publicCampaignListSchema,
  publicCampaignQuerySchema,
  savedVenueListSchema,
  venueListQuerySchema,
  venuePageSchema,
} from '@jays/contracts';
import type { Request } from 'express';
import type { z } from 'zod';
import {
  AdminAuthGuard,
  type AdminPrincipal,
  CurrentAdmin,
  RequirePlatformCapability,
} from '../admin/admin.guard.js';
import { CurrentUser, UserAuthGuard, type UserPrincipal } from '../auth/guards.js';
import {
  BusinessAccessGuard,
  type BusinessContext,
  CurrentBusiness,
  RequireBusinessCapability,
} from '../businesses/business-access.guard.js';
import { UuidParam } from '../common/params.js';
import { requestMeta } from '../common/request-context.js';
import {
  ApiErrors,
  ApiZodBody,
  ApiZodQuery,
  ApiZodResponse,
  ZodBody,
  ZodQuery,
} from '../common/zod.js';
import { AdminCustomersService } from './admin-customers.service.js';
import { ClientsService } from './clients.service.js';
import { PromotionsService } from './promotions.service.js';
import { CurationService } from './curation.service.js';
import { BusinessSettingsService } from './settings.service.js';
import { VenuesService } from './venues.service.js';

const businessParam = ApiParam({ name: 'businessId', format: 'uuid' });

// Customer -------------------------------------------------------------------------------------

@ApiTags('me')
@ApiBearerAuth()
@UseGuards(UserAuthGuard)
@Controller('me/saved-venues')
export class SavedVenuesController {
  constructor(@Inject(VenuesService) private readonly venues: VenuesService) {}

  @Get()
  @ApiOperation({ summary: 'My saved salons and venues, newest first' })
  @ApiZodResponse(200, savedVenueListSchema, 'Saved venues.')
  @ApiErrors(401)
  list(@CurrentUser() user: UserPrincipal) {
    return this.venues.saved(user.userId);
  }

  @Put(':businessId')
  @ApiParam({ name: 'businessId', format: 'uuid' })
  @ApiOperation({ summary: 'Save a venue (idempotent; 404 when it is not live)' })
  @ApiZodResponse(200, savedVenueListSchema, 'Saved venues.')
  @ApiErrors(401, 404, 422)
  save(@CurrentUser() user: UserPrincipal, @UuidParam('businessId') businessId: string) {
    return this.venues.save(user.userId, businessId);
  }

  @Delete(':businessId')
  @ApiParam({ name: 'businessId', format: 'uuid' })
  @ApiOperation({ summary: 'Remove a saved venue (idempotent)' })
  @ApiZodResponse(200, savedVenueListSchema, 'Saved venues.')
  @ApiErrors(401)
  remove(@CurrentUser() user: UserPrincipal, @UuidParam('businessId') businessId: string) {
    return this.venues.unsave(user.userId, businessId);
  }
}

@ApiTags('services')
@Controller()
export class VenueDiscoveryController {
  constructor(
    @Inject(VenuesService) private readonly venues: VenuesService,
    @Inject(PromotionsService) private readonly promotions: PromotionsService,
  ) {}

  @Get('venues')
  @ApiOperation({
    summary: 'Salons and venues, nearest first when a position is given',
    description:
      'Location-based list discovery (ADR-0042). lat and lng are sent only after the customer chooses to share a location; distances are straight-line to the nearest branch. No maps service is used.',
  })
  @ApiZodQuery(venueListQuerySchema)
  @ApiZodResponse(200, venuePageSchema, 'A page of venues.')
  @ApiErrors(400)
  list(@ZodQuery(venueListQuerySchema) query: z.infer<typeof venueListQuerySchema>) {
    return this.venues.list(query);
  }

  @Get('campaigns')
  @ApiOperation({ summary: 'Live platform campaigns with the participating businesses’ codes' })
  @ApiZodQuery(publicCampaignQuerySchema)
  @ApiZodResponse(200, publicCampaignListSchema, 'Live campaigns.')
  campaigns(@ZodQuery(publicCampaignQuerySchema) query: z.infer<typeof publicCampaignQuerySchema>) {
    return this.promotions.publicCampaigns(query);
  }
}

@ApiTags('commerce')
@ApiBearerAuth()
@UseGuards(UserAuthGuard)
@Controller('promo-codes')
export class PromoCheckController {
  constructor(@Inject(PromotionsService) private readonly promotions: PromotionsService) {}

  @Get('check')
  @ApiOperation({
    summary: 'Check a promotion code for one business (products or services)',
    description: 'Always 200; `valid` false carries the reason. Codes are case-insensitive.',
  })
  @ApiZodQuery(promoCheckQuerySchema)
  @ApiZodResponse(200, promoCheckSchema, 'The result.')
  @ApiErrors(400, 401)
  check(
    @CurrentUser() user: UserPrincipal,
    @ZodQuery(promoCheckQuerySchema) query: z.infer<typeof promoCheckQuerySchema>,
  ) {
    return this.promotions.check(user.userId, query);
  }
}

// Business -------------------------------------------------------------------------------------

@ApiTags('business-promotions')
@ApiBearerAuth()
@UseGuards(UserAuthGuard, BusinessAccessGuard)
@Controller('businesses/:businessId')
export class BusinessMarketplaceController {
  constructor(
    @Inject(PromotionsService) private readonly promotions: PromotionsService,
    @Inject(ClientsService) private readonly clients: ClientsService,
    @Inject(BusinessSettingsService) private readonly settings: BusinessSettingsService,
  ) {}

  @Get('promo-codes')
  @RequireBusinessCapability('promotions.manage')
  @businessParam
  @ApiOperation({ summary: 'The business’s promotion codes with usage' })
  @ApiZodResponse(200, promoCodeListSchema, 'Codes.')
  @ApiErrors(401, 403, 404)
  listCodes(@CurrentBusiness() ctx: BusinessContext) {
    return this.promotions.listForBusiness(ctx.businessId);
  }

  @Get('promo-codes/campaigns')
  @RequireBusinessCapability('promotions.manage')
  @businessParam
  @ApiOperation({ summary: 'Platform campaigns open for codes' })
  @ApiZodResponse(200, campaignListSchema, 'Open campaigns.')
  @ApiErrors(401, 403, 404)
  openCampaigns() {
    return this.promotions.openCampaigns();
  }

  @Post('promo-codes')
  @RequireBusinessCapability('promotions.manage')
  @businessParam
  @ApiOperation({
    summary: 'Create a seller-funded promotion code',
    description:
      'The discount comes off the business’s own price; commission is charged on what the customer pays (ADR-0042).',
  })
  @ApiZodBody(promoCodeInputSchema)
  @ApiZodResponse(201, promoCodeSchema, 'The code.')
  @ApiErrors(400, 401, 403, 404, 409, 422)
  createCode(
    @Req() req: Request,
    @CurrentUser() user: UserPrincipal,
    @CurrentBusiness() ctx: BusinessContext,
    @ZodBody(promoCodeInputSchema) body: z.infer<typeof promoCodeInputSchema>,
  ) {
    return this.promotions.create(ctx.businessId, user.userId, body, requestMeta(req));
  }

  @Put('promo-codes/:promoId')
  @RequireBusinessCapability('promotions.manage')
  @businessParam
  @ApiParam({ name: 'promoId', format: 'uuid' })
  @ApiOperation({ summary: 'Change a promotion code (not its text once used)' })
  @ApiZodBody(promoCodeInputSchema)
  @ApiZodResponse(200, promoCodeSchema, 'The code.')
  @ApiErrors(400, 401, 403, 404, 409, 422)
  updateCode(
    @Req() req: Request,
    @CurrentUser() user: UserPrincipal,
    @CurrentBusiness() ctx: BusinessContext,
    @UuidParam('promoId') promoId: string,
    @ZodBody(promoCodeInputSchema) body: z.infer<typeof promoCodeInputSchema>,
  ) {
    return this.promotions.update(ctx.businessId, user.userId, promoId, body, requestMeta(req));
  }

  @Post('promo-codes/:promoId/status')
  @HttpCode(HttpStatus.OK)
  @RequireBusinessCapability('promotions.manage')
  @businessParam
  @ApiParam({ name: 'promoId', format: 'uuid' })
  @ApiOperation({ summary: 'Pause, resume or end a code (ending is final)' })
  @ApiZodBody(promoCodeStatusRequestSchema)
  @ApiZodResponse(200, promoCodeSchema, 'The code.')
  @ApiErrors(400, 401, 403, 404, 409)
  setCodeStatus(
    @Req() req: Request,
    @CurrentUser() user: UserPrincipal,
    @CurrentBusiness() ctx: BusinessContext,
    @UuidParam('promoId') promoId: string,
    @ZodBody(promoCodeStatusRequestSchema) body: z.infer<typeof promoCodeStatusRequestSchema>,
  ) {
    return this.promotions.setStatus(
      ctx.businessId,
      user.userId,
      promoId,
      body.status,
      requestMeta(req),
    );
  }

  @Get('promo-codes/:promoId/redemptions')
  @RequireBusinessCapability('promotions.manage')
  @businessParam
  @ApiParam({ name: 'promoId', format: 'uuid' })
  @ApiOperation({ summary: 'Redemption history of one code (customers masked)' })
  @ApiZodResponse(200, promoRedemptionListSchema, 'Uses, newest first.')
  @ApiErrors(401, 403, 404)
  redemptions(@CurrentBusiness() ctx: BusinessContext, @UuidParam('promoId') promoId: string) {
    return this.promotions.redemptions(ctx.businessId, promoId);
  }

  @Get('clients')
  @RequireBusinessCapability('clients.view')
  @businessParam
  @ApiOperation({
    summary: 'Clients: people who booked with or bought from this business',
    description: 'Contacts are masked. Most recent visit first.',
  })
  @ApiZodQuery(clientListQuerySchema)
  @ApiZodResponse(200, clientPageSchema, 'A page of clients.')
  @ApiErrors(400, 401, 403, 404)
  listClients(
    @CurrentBusiness() ctx: BusinessContext,
    @ZodQuery(clientListQuerySchema) query: z.infer<typeof clientListQuerySchema>,
  ) {
    return this.clients.list(ctx.businessId, query);
  }

  @Get('clients/:userId')
  @RequireBusinessCapability('clients.view')
  @businessParam
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({ summary: 'One client: history with this business, note and tags' })
  @ApiZodResponse(200, clientDetailSchema, 'The client.')
  @ApiErrors(401, 403, 404)
  client(@CurrentBusiness() ctx: BusinessContext, @UuidParam('userId') userId: string) {
    return this.clients.detail(ctx.businessId, userId);
  }

  @Put('clients/:userId/note')
  @RequireBusinessCapability('clients.view')
  @businessParam
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({ summary: 'Save the private note and tags for a client' })
  @ApiZodBody(clientNoteInputSchema)
  @ApiZodResponse(200, clientDetailSchema, 'The client.')
  @ApiErrors(400, 401, 403, 404)
  saveNote(
    @Req() req: Request,
    @CurrentUser() user: UserPrincipal,
    @CurrentBusiness() ctx: BusinessContext,
    @UuidParam('userId') userId: string,
    @ZodBody(clientNoteInputSchema) body: z.infer<typeof clientNoteInputSchema>,
  ) {
    return this.clients.saveNote(ctx.businessId, user.userId, userId, body, requestMeta(req));
  }

  @Get('settings')
  @RequireBusinessCapability('business.view')
  @businessParam
  @ApiOperation({ summary: 'Business settings (defaults until first saved)' })
  @ApiZodResponse(200, businessSettingsSchema, 'Settings.')
  @ApiErrors(401, 403, 404)
  getSettings(@CurrentBusiness() ctx: BusinessContext) {
    return this.settings.get(ctx.businessId);
  }

  @Put('settings')
  @RequireBusinessCapability('settings.manage')
  @businessParam
  @ApiOperation({ summary: 'Save business settings' })
  @ApiZodBody(businessSettingsInputSchema)
  @ApiZodResponse(200, businessSettingsSchema, 'Settings.')
  @ApiErrors(400, 401, 403, 404)
  saveSettings(
    @Req() req: Request,
    @CurrentUser() user: UserPrincipal,
    @CurrentBusiness() ctx: BusinessContext,
    @ZodBody(businessSettingsInputSchema) body: z.infer<typeof businessSettingsInputSchema>,
  ) {
    return this.settings.save(ctx.businessId, user.userId, body, requestMeta(req));
  }
}

// Admin ----------------------------------------------------------------------------------------

@ApiTags('admin-customers')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin/customers')
export class AdminCustomersController {
  constructor(@Inject(AdminCustomersService) private readonly customers: AdminCustomersService) {}

  @Get()
  @RequirePlatformCapability('customers.view')
  @ApiOperation({
    summary: 'Customer accounts, newest first (contacts masked)',
    description: '`q` matches an exact email or phone, a name prefix, or an account id.',
  })
  @ApiZodQuery(adminCustomerListQuerySchema)
  @ApiZodResponse(200, adminCustomerPageSchema, 'A page of customers.')
  @ApiErrors(400, 401, 403)
  list(
    @ZodQuery(adminCustomerListQuerySchema) query: z.infer<typeof adminCustomerListQuerySchema>,
  ) {
    return this.customers.list(query);
  }

  @Get(':userId')
  @RequirePlatformCapability('customers.view')
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({ summary: 'One customer: activity counts, consents, restriction, open codes' })
  @ApiZodResponse(200, adminCustomerDetailSchema, 'The customer.')
  @ApiErrors(401, 403, 404)
  detail(@UuidParam('userId') userId: string) {
    return this.customers.detail(userId);
  }

  @Post(':userId/restriction')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('customers.manage')
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({ summary: 'Restrict (signs out everywhere) or reinstate a customer; audited' })
  @ApiZodBody(adminCustomerRestrictRequestSchema)
  @ApiZodResponse(200, adminCustomerDetailSchema, 'The customer.')
  @ApiErrors(400, 401, 403, 404, 409)
  restrict(
    @Req() req: Request,
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('userId') userId: string,
    @ZodBody(adminCustomerRestrictRequestSchema)
    body: z.infer<typeof adminCustomerRestrictRequestSchema>,
  ) {
    return this.customers.restrict(admin.adminId, userId, body, requestMeta(req));
  }

  @Post(':userId/two-factor/reset')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('customers.manage')
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({
    summary:
      'Turn off a person’s two-step sign-in (lost phone); signs them out everywhere; audited',
  })
  @ApiZodBody(resetTwoFactorRequestSchema)
  @ApiZodResponse(200, adminCustomerDetailSchema, 'The customer.')
  @ApiErrors(400, 401, 403, 404)
  resetTwoFactor(
    @Req() req: Request,
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('userId') userId: string,
    @ZodBody(resetTwoFactorRequestSchema) body: z.infer<typeof resetTwoFactorRequestSchema>,
  ) {
    return this.customers.resetTwoFactor(admin.adminId, userId, body.reason, requestMeta(req));
  }

  @Post(':userId/assisted-code')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('customers.manage')
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({
    summary: 'Issue a sign-up or password code for the person’s open request (no email provider)',
    description:
      'Admin-assisted verification (ADR-0041). Shown once; only its hash is stored; audited without the code. 409 when codes are emailed or no request is open.',
  })
  @ApiZodBody(assistedCodeRequestSchema)
  @ApiZodResponse(200, assistedCodeSchema, 'The code, shown once.')
  @ApiErrors(400, 401, 403, 404, 409)
  assistedCode(
    @Req() req: Request,
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('userId') userId: string,
    @ZodBody(assistedCodeRequestSchema) body: z.infer<typeof assistedCodeRequestSchema>,
  ) {
    return this.customers.assistedCode(admin.adminId, userId, body, requestMeta(req));
  }
}

@ApiTags('admin-promotions')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin')
export class AdminPromotionsController {
  constructor(@Inject(PromotionsService) private readonly promotions: PromotionsService) {}

  @Get('campaigns')
  @RequirePlatformCapability('promotions.manage')
  @ApiOperation({ summary: 'Platform campaigns with participation and usage' })
  @ApiZodResponse(200, campaignListSchema, 'Campaigns.')
  @ApiErrors(401, 403)
  campaigns() {
    return this.promotions.campaigns();
  }

  @Post('campaigns')
  @RequirePlatformCapability('promotions.manage')
  @ApiOperation({
    summary: 'Create a campaign (starts as a draft)',
    description:
      'Discounts come from the codes businesses attach; platform-funded discounts are not supported until the tax adviser approves their treatment (ADR-0042).',
  })
  @ApiZodBody(campaignInputSchema)
  @ApiZodResponse(201, campaignSchema, 'The campaign.')
  @ApiErrors(400, 401, 403)
  createCampaign(
    @Req() req: Request,
    @CurrentAdmin() admin: AdminPrincipal,
    @ZodBody(campaignInputSchema) body: z.infer<typeof campaignInputSchema>,
  ) {
    return this.promotions.createCampaign(admin.adminId, body, requestMeta(req));
  }

  @Put('campaigns/:campaignId')
  @RequirePlatformCapability('promotions.manage')
  @ApiParam({ name: 'campaignId', format: 'uuid' })
  @ApiOperation({ summary: 'Change a campaign (not once ended)' })
  @ApiZodBody(campaignInputSchema)
  @ApiZodResponse(200, campaignSchema, 'The campaign.')
  @ApiErrors(400, 401, 403, 404, 409)
  updateCampaign(
    @Req() req: Request,
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('campaignId') campaignId: string,
    @ZodBody(campaignInputSchema) body: z.infer<typeof campaignInputSchema>,
  ) {
    return this.promotions.updateCampaign(admin.adminId, campaignId, body, requestMeta(req));
  }

  @Post('campaigns/:campaignId/status')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('promotions.manage')
  @ApiParam({ name: 'campaignId', format: 'uuid' })
  @ApiOperation({ summary: 'Activate, pause or end a campaign; audited with a reason' })
  @ApiZodBody(campaignStatusRequestSchema)
  @ApiZodResponse(200, campaignSchema, 'The campaign.')
  @ApiErrors(400, 401, 403, 404, 409)
  setCampaignStatus(
    @Req() req: Request,
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('campaignId') campaignId: string,
    @ZodBody(campaignStatusRequestSchema) body: z.infer<typeof campaignStatusRequestSchema>,
  ) {
    return this.promotions.setCampaignStatus(admin.adminId, campaignId, body, requestMeta(req));
  }

  @Get('promo-codes')
  @RequirePlatformCapability('promotions.manage')
  @ApiOperation({ summary: 'Every business’s promotion codes, for moderation' })
  @ApiZodQuery(adminPromoListQuerySchema)
  @ApiZodResponse(200, pageSchema(adminPromoCodeSchema), 'Codes.')
  @ApiErrors(400, 401, 403)
  promoCodes(
    @ZodQuery(adminPromoListQuerySchema) query: z.infer<typeof adminPromoListQuerySchema>,
  ) {
    return this.promotions.adminList(query);
  }

  @Post('promo-codes/:promoId/pause')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('promotions.manage')
  @ApiParam({ name: 'promoId', format: 'uuid' })
  @ApiOperation({ summary: 'Pause or resume a business’s code (the business cannot resume it)' })
  @ApiZodBody(adminPromoPauseRequestSchema)
  @ApiZodResponse(200, promoCodeSchema, 'The code.')
  @ApiErrors(400, 401, 403, 404, 409)
  pause(
    @Req() req: Request,
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('promoId') promoId: string,
    @ZodBody(adminPromoPauseRequestSchema) body: z.infer<typeof adminPromoPauseRequestSchema>,
  ) {
    return this.promotions.adminPause(admin.adminId, promoId, body, requestMeta(req));
  }
}

// Curation and waitlists (ADR-0043) ------------------------------------------------------------

@ApiTags('catalog')
@Controller('featured')
export class FeaturedController {
  constructor(@Inject(CurationService) private readonly curation: CurationService) {}

  @Get()
  @ApiOperation({
    summary: 'Featured products and businesses for a customer home',
    description: 'Chosen by operations; editorial, not paid placement. Only items still on sale.',
  })
  @ApiZodQuery(publicFeaturedQuerySchema)
  @ApiZodResponse(200, featuredListSchema, 'Featured items in order.')
  @ApiErrors(400)
  list(@ZodQuery(publicFeaturedQuerySchema) query: z.infer<typeof publicFeaturedQuerySchema>) {
    return this.curation.publicFeatured(query.mode);
  }
}

@ApiTags('admin-promotions')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin/featured')
export class AdminFeaturedController {
  constructor(@Inject(CurationService) private readonly curation: CurationService) {}

  @Get()
  @RequirePlatformCapability('promotions.manage')
  @ApiOperation({ summary: 'Everything featured, live or not' })
  @ApiZodResponse(200, featuredListSchema, 'Featured items.')
  @ApiErrors(401, 403)
  list() {
    return this.curation.adminFeatured();
  }

  @Post()
  @RequirePlatformCapability('promotions.manage')
  @ApiOperation({ summary: 'Feature a product or a business on a customer home (audited)' })
  @ApiZodBody(featuredInputSchema)
  @ApiZodResponse(201, featuredItemSchema, 'The featured item.')
  @ApiErrors(400, 401, 403, 404, 409, 422)
  add(
    @Req() req: Request,
    @CurrentAdmin() admin: AdminPrincipal,
    @ZodBody(featuredInputSchema) body: z.infer<typeof featuredInputSchema>,
  ) {
    return this.curation.feature(admin.adminId, body, requestMeta(req));
  }

  @Delete(':featuredId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePlatformCapability('promotions.manage')
  @ApiParam({ name: 'featuredId', format: 'uuid' })
  @ApiOperation({ summary: 'Stop featuring an item (audited)' })
  @ApiErrors(401, 403, 404)
  async remove(
    @Req() req: Request,
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('featuredId') id: string,
  ) {
    await this.curation.unfeature(admin.adminId, id, requestMeta(req));
  }
}

@ApiTags('business-schedule')
@ApiBearerAuth()
@UseGuards(UserAuthGuard, BusinessAccessGuard)
@Controller('businesses/:businessId/waitlist')
export class BusinessWaitlistController {
  constructor(@Inject(CurationService) private readonly curation: CurationService) {}

  @Get()
  @RequireBusinessCapability('bookings.schedule')
  @businessParam
  @ApiOperation({
    summary: 'Customers waiting for a time at this business (contacts masked)',
    description: 'Today and later. Joining a waitlist reserves nothing; the first to book wins.',
  })
  @ApiZodQuery(businessWaitlistQuerySchema)
  @ApiZodResponse(200, businessWaitlistSchema, 'Entries, soonest first.')
  @ApiErrors(400, 401, 403, 404)
  list(
    @CurrentBusiness() ctx: BusinessContext,
    @ZodQuery(businessWaitlistQuerySchema) query: z.infer<typeof businessWaitlistQuerySchema>,
  ) {
    return this.curation.businessWaitlist(ctx.businessId, query);
  }
}
