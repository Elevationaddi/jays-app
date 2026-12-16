import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  adBannerReviewSchema,
  adCheckoutSchema,
  adEventInputSchema,
  adminAdsSchema,
  bookAdInputSchema,
  businessAdsSchema,
  platformRevenueSchema,
  revenueQuerySchema,
  sponsoredListSchema,
  sponsoredQuerySchema,
} from '@jays/contracts';
import type { Request } from 'express';
import type { z } from 'zod';
import {
  type AdminPrincipal,
  AdminAuthGuard,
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
import { AdsService } from './ads.service.js';
import { RevenueService } from './revenue.service.js';

const businessParam = ApiParam({ name: 'businessId', format: 'uuid' });

/**
 * Paid placements for a business (ADR-0049 C5b). Owner and finance members can see them; only
 * the owner books and pays. Payment is simulated on staging; production answers 409
 * CUTOVER_NOT_APPROVED.
 */
@ApiTags('business-billing')
@ApiBearerAuth()
@UseGuards(UserAuthGuard, BusinessAccessGuard)
@Controller('businesses/:businessId/ads')
export class BusinessAdsController {
  constructor(@Inject(AdsService) private readonly ads: AdsService) {}

  @Get()
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({ summary: 'Placements on offer, what this business can book, and its bookings' })
  @ApiZodResponse(200, businessAdsSchema, 'Advertising.')
  @ApiErrors(401, 403, 404)
  view(@CurrentBusiness() ctx: BusinessContext) {
    return this.ads.businessAds(ctx.businessId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireBusinessCapability('billing.manage')
  @businessParam
  @ApiOperation({
    summary: 'Owner: book a placement for whole weeks or months (invoice paid up front)',
    description:
      'The slot is held until the invoice is due (its start day, or one day for a placement starting today). 422 START_DATE_INVALID, PLACEMENT_NOT_AVAILABLE, PLACEMENT_NOT_ELIGIBLE, TOO_MANY_UNITS, INVALID_TARGET; 409 SUBSCRIPTION_NOT_ACTIVE, PLACEMENT_FULL, ALREADY_BOOKED, CUTOVER_NOT_APPROVED; 503 PAYMENT_PROVIDER_UNAVAILABLE.',
  })
  @ApiZodBody(bookAdInputSchema)
  @ApiZodResponse(201, adCheckoutSchema, 'The booking and its payment.')
  @ApiErrors(400, 401, 403, 404, 409, 422, 503)
  book(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @ZodBody(bookAdInputSchema) body: z.infer<typeof bookAdInputSchema>,
    @Req() req: Request,
  ) {
    return this.ads.book(user.userId, ctx.businessId, body, requestMeta(req));
  }

  @Post(':bookingId/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireBusinessCapability('billing.manage')
  @businessParam
  @ApiParam({ name: 'bookingId', format: 'uuid' })
  @ApiOperation({
    summary: 'Owner: cancel a placement that is not paid yet (409 AD_NOT_CANCELABLE once paid)',
  })
  @ApiZodResponse(200, businessAdsSchema, 'Advertising.')
  @ApiErrors(401, 403, 404, 409)
  cancel(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @UuidParam('bookingId') bookingId: string,
    @Req() req: Request,
  ) {
    return this.ads.cancelUnpaid(user.userId, ctx.businessId, bookingId, requestMeta(req));
  }
}

/** Sponsored slots for the customer apps. Every item is labelled sponsored. */
@ApiTags('sponsored')
@Controller('sponsored')
export class SponsoredController {
  constructor(@Inject(AdsService) private readonly ads: AdsService) {}

  @Get()
  @ApiOperation({
    summary: 'Sponsored items running now for a surface (home, category or search)',
    description: 'Shown apart from organic results, always marked "Sponsored".',
  })
  @ApiZodQuery(sponsoredQuerySchema)
  @ApiZodResponse(200, sponsoredListSchema, 'Sponsored items.')
  @ApiErrors(400)
  list(@ZodQuery(sponsoredQuerySchema) query: z.infer<typeof sponsoredQuerySchema>) {
    return this.ads.sponsored(query);
  }

  @Post(':bookingId/events')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'bookingId', format: 'uuid' })
  @ApiOperation({
    summary: 'Count an impression or click on a sponsored item (daily totals only)',
  })
  @ApiZodBody(adEventInputSchema)
  @ApiErrors(400)
  async event(
    @UuidParam('bookingId') bookingId: string,
    @ZodBody(adEventInputSchema) body: z.infer<typeof adEventInputSchema>,
    @Req() req: Request,
  ) {
    await this.ads.recordEvent(bookingId, body.kind, requestMeta(req));
  }
}

@ApiTags('admin-billing')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin/billing/ads')
export class AdminAdsController {
  constructor(@Inject(AdsService) private readonly ads: AdsService) {}

  @Get()
  @RequirePlatformCapability('finance.view')
  @ApiOperation({ summary: 'Every placement booking, with the placements on offer' })
  @ApiZodResponse(200, adminAdsSchema, 'Placements.')
  @ApiErrors(401, 403)
  list() {
    return this.ads.adminList();
  }

  @Post(':bookingId/review')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('promotions.manage')
  @ApiParam({ name: 'bookingId', format: 'uuid' })
  @ApiOperation({
    summary: 'Approve or reject the words of a Custom Homepage Banner before it can be paid',
    description: '409 NOT_AWAITING_REVIEW. Rejecting voids the unpaid invoice and frees the slot.',
  })
  @ApiZodBody(adBannerReviewSchema)
  @ApiZodResponse(200, adminAdsSchema, 'Placements.')
  @ApiErrors(401, 403, 404, 409)
  review(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('bookingId') bookingId: string,
    @ZodBody(adBannerReviewSchema) body: z.infer<typeof adBannerReviewSchema>,
    @Req() req: Request,
  ) {
    return this.ads.reviewBanner(admin.adminId, bookingId, body, requestMeta(req));
  }
}

/** Platform revenue analytics (ADR-0049 section 8, C6). */
@ApiTags('admin-billing')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin/billing/revenue')
export class AdminRevenueController {
  constructor(@Inject(RevenueService) private readonly revenue: RevenueService) {}

  @Get()
  @RequirePlatformCapability('finance.view')
  @ApiOperation({
    summary: 'Revenue by stream (commission, service fee, plans and add-ons, placements)',
    description:
      'Earned revenue from the ledger, collections from paid JOIE invoices, deferred revenue, subscriptions, recurring value at list prices, add-ons and placements. Simulated money on staging.',
  })
  @ApiZodQuery(revenueQuerySchema)
  @ApiZodResponse(200, platformRevenueSchema, 'Revenue.')
  @ApiErrors(400, 401, 403)
  get(@ZodQuery(revenueQuerySchema) query: z.infer<typeof revenueQuerySchema>) {
    return this.revenue.revenue(query);
  }
}
