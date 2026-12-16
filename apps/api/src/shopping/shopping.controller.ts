import {
  Controller,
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
  adminShopperApplicationsSchema,
  businessShopperSchema,
  createShoppingQuoteSchema,
  createShoppingRequestSchema,
  giftPartnerInputSchema,
  partnerDecisionSchema,
  shopperProfileInputSchema,
  shopperRequestSchema,
  shoppingQuoteSchema,
  shoppingRequestSchema,
} from '@jays/contracts';
import type { Request } from 'express';
import { z } from 'zod';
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
import { ApiErrors, ApiZodBody, ApiZodResponse, ZodBody } from '../common/zod.js';
import { RequireFeatures } from '../platform/feature-switch.guard.js';
import { ShoppingService } from './shopping.service.js';

const businessParam = ApiParam({ name: 'businessId', format: 'uuid' });
const PAUSED =
  ' 503 FEATURE_PAUSED while the personal_shopper switch is off (the default until launch is authorized).';

/** A business as a personal shopper or a florist gift partner (ADR-0049 section 7). */
@ApiTags('personal-shopper')
@ApiBearerAuth()
@UseGuards(UserAuthGuard, BusinessAccessGuard)
@Controller('businesses/:businessId/shopper')
export class BusinessShopperController {
  constructor(@Inject(ShoppingService) private readonly shopping: ShoppingService) {}

  @Get()
  @RequireBusinessCapability('business.view')
  @businessParam
  @ApiOperation({ summary: 'Shopper profile, gift partner status, subscription and switches' })
  @ApiZodResponse(200, businessShopperSchema, 'Personal shopper.')
  @ApiErrors(401, 403, 404)
  view(@CurrentBusiness() ctx: BusinessContext) {
    return this.shopping.businessView(ctx.businessId);
  }

  @Put('profile')
  @RequireFeatures('personal_shopper')
  @RequireBusinessCapability('onboarding.manage')
  @businessParam
  @ApiOperation({
    summary: 'Owner: apply as a personal shopper (an admin approves)',
    description: `422 BUSINESS_NOT_APPROVED, EMIRATE_NOT_AVAILABLE; 409 SUSPENDED.${PAUSED}`,
  })
  @ApiZodBody(shopperProfileInputSchema)
  @ApiZodResponse(200, businessShopperSchema, 'Personal shopper.')
  @ApiErrors(400, 401, 403, 404, 409, 422, 503)
  profile(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @ZodBody(shopperProfileInputSchema) body: z.output<typeof shopperProfileInputSchema>,
    @Req() req: Request,
  ) {
    return this.shopping.saveProfile(user.userId, ctx.businessId, body, requestMeta(req));
  }

  @Put('gift-partner')
  @RequireFeatures('personal_shopper', 'luxury_gifting')
  @RequireBusinessCapability('onboarding.manage')
  @businessParam
  @ApiOperation({
    summary: 'Owner: apply as a florist gift partner (an admin approves)',
    description: `422 BUSINESS_NOT_APPROVED; 409 SUSPENDED. 503 FEATURE_PAUSED while either switch is off.`,
  })
  @ApiZodBody(giftPartnerInputSchema)
  @ApiZodResponse(200, businessShopperSchema, 'Personal shopper.')
  @ApiErrors(400, 401, 403, 404, 409, 422, 503)
  giftPartner(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @ZodBody(giftPartnerInputSchema) body: z.infer<typeof giftPartnerInputSchema>,
    @Req() req: Request,
  ) {
    return this.shopping.applyGiftPartner(user.userId, ctx.businessId, body.note, requestMeta(req));
  }

  @Get('requests')
  @RequireFeatures('personal_shopper')
  @RequireBusinessCapability('business.edit')
  @businessParam
  @ApiOperation({
    summary: 'Open requests in the shopper’s emirates (no customer identity)',
    description: `403 SHOPPER_NOT_APPROVED; 402 SHOPPER_SUBSCRIPTION_REQUIRED.${PAUSED}`,
  })
  @ApiZodResponse(200, z.array(shopperRequestSchema), 'Requests.')
  @ApiErrors(401, 402, 403, 404, 503)
  requests(@CurrentBusiness() ctx: BusinessContext) {
    return this.shopping.shopperRequests(ctx.businessId);
  }

  @Post('requests/:requestId/quotes')
  @HttpCode(HttpStatus.CREATED)
  @RequireFeatures('personal_shopper')
  @RequireBusinessCapability('business.edit')
  @businessParam
  @ApiParam({ name: 'requestId', format: 'uuid' })
  @ApiOperation({
    summary: 'Quote for a request: goods, labour, delivery and, for gifts, the florist',
    description: `The 6% fee and commissions come from finance settings in force. 422 GOODS_LIMIT, FLORIST_REQUIRED, FLORIST_NOT_APPROVED, FLORIST_NOT_ALLOWED; 409 REQUEST_NOT_OPEN, ALREADY_QUOTED; 403 SHOPPER_NOT_APPROVED; 402 SHOPPER_SUBSCRIPTION_REQUIRED.${PAUSED}`,
  })
  @ApiZodBody(createShoppingQuoteSchema)
  @ApiZodResponse(201, shoppingQuoteSchema, 'The quote.')
  @ApiErrors(400, 401, 402, 403, 404, 409, 422, 503)
  quote(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @UuidParam('requestId') requestId: string,
    @ZodBody(createShoppingQuoteSchema) body: z.output<typeof createShoppingQuoteSchema>,
    @Req() req: Request,
  ) {
    return this.shopping.quote(user.userId, ctx.businessId, requestId, body, requestMeta(req));
  }

  @Post('quotes/:quoteId/withdraw')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireFeatures('personal_shopper')
  @RequireBusinessCapability('business.edit')
  @businessParam
  @ApiParam({ name: 'quoteId', format: 'uuid' })
  @ApiOperation({ summary: 'Withdraw an open quote (409 QUOTE_NOT_OPEN)' })
  @ApiErrors(401, 403, 404, 409, 503)
  async withdraw(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @UuidParam('quoteId') quoteId: string,
  ) {
    await this.shopping.withdraw(user.userId, ctx.businessId, quoteId);
  }
}

/** A customer's personal shopping and gift requests. */
@ApiTags('personal-shopper')
@ApiBearerAuth()
@UseGuards(UserAuthGuard)
@Controller('me/shopping-requests')
export class MyShoppingController {
  constructor(@Inject(ShoppingService) private readonly shopping: ShoppingService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireFeatures('personal_shopper', { key: 'luxury_gifting', when: (b) => b['kind'] === 'gift' })
  @ApiOperation({
    summary: 'Ask approved shoppers in an emirate for quotes',
    description: `422 GOODS_LIMIT (AED 3,000 at launch, M-14), EMIRATE_NOT_AVAILABLE; 409 TOO_MANY_OPEN_REQUESTS.${PAUSED}`,
  })
  @ApiZodBody(createShoppingRequestSchema)
  @ApiZodResponse(201, shoppingRequestSchema, 'The request.')
  @ApiErrors(400, 401, 409, 422, 503)
  create(
    @CurrentUser() user: UserPrincipal,
    @ZodBody(createShoppingRequestSchema) body: z.infer<typeof createShoppingRequestSchema>,
  ) {
    return this.shopping.createRequest(user.userId, body);
  }

  @Get()
  @RequireFeatures('personal_shopper')
  @ApiOperation({ summary: 'My requests with their quotes, newest first' })
  @ApiZodResponse(200, z.array(shoppingRequestSchema), 'Requests.')
  @ApiErrors(401, 503)
  list(@CurrentUser() user: UserPrincipal) {
    return this.shopping.myRequests(user.userId);
  }

  @Get(':requestId')
  @RequireFeatures('personal_shopper')
  @ApiParam({ name: 'requestId', format: 'uuid' })
  @ApiOperation({ summary: 'One request with its quotes' })
  @ApiZodResponse(200, shoppingRequestSchema, 'The request.')
  @ApiErrors(401, 404, 503)
  get(@CurrentUser() user: UserPrincipal, @UuidParam('requestId') id: string) {
    return this.shopping.myRequest(user.userId, id);
  }

  @Post(':requestId/quotes/:quoteId/accept')
  @HttpCode(HttpStatus.OK)
  @RequireFeatures('personal_shopper')
  @ApiParam({ name: 'requestId', format: 'uuid' })
  @ApiParam({ name: 'quoteId', format: 'uuid' })
  @ApiOperation({
    summary: 'Choose a quote (others are declined). Payment is not available yet (M-13)',
    description: `409 REQUEST_NOT_OPEN, QUOTE_NOT_OPEN.${PAUSED}`,
  })
  @ApiZodResponse(200, shoppingRequestSchema, 'The request.')
  @ApiErrors(401, 404, 409, 503)
  accept(
    @CurrentUser() user: UserPrincipal,
    @UuidParam('requestId') id: string,
    @UuidParam('quoteId') quoteId: string,
  ) {
    return this.shopping.accept(user.userId, id, quoteId);
  }

  @Post(':requestId/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireFeatures('personal_shopper')
  @ApiParam({ name: 'requestId', format: 'uuid' })
  @ApiOperation({ summary: 'Cancel an open or accepted request (nothing has been paid)' })
  @ApiZodResponse(200, shoppingRequestSchema, 'The request.')
  @ApiErrors(401, 404, 409, 503)
  cancel(@CurrentUser() user: UserPrincipal, @UuidParam('requestId') id: string) {
    return this.shopping.cancel(user.userId, id);
  }
}

/** Shopper and florist approvals. Works with the switches off, so launch can be prepared. */
@ApiTags('admin-personal-shopper')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin/shopper')
export class AdminShopperController {
  constructor(@Inject(ShoppingService) private readonly shopping: ShoppingService) {}

  @Get()
  @RequirePlatformCapability('businesses.view')
  @ApiOperation({ summary: 'Shopper and gift partner applications, request counts, switches' })
  @ApiZodResponse(200, adminShopperApplicationsSchema, 'Applications.')
  @ApiErrors(401, 403)
  list() {
    return this.shopping.applications();
  }

  @Post('profiles/:businessId/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('businesses.review')
  @businessParam
  @ApiOperation({ summary: 'Approve, reject or suspend a shopper (409 INVALID_TRANSITION)' })
  @ApiZodBody(partnerDecisionSchema)
  @ApiZodResponse(200, adminShopperApplicationsSchema, 'Applications.')
  @ApiErrors(400, 401, 403, 404, 409)
  decideShopper(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('businessId') businessId: string,
    @ZodBody(partnerDecisionSchema) body: z.infer<typeof partnerDecisionSchema>,
    @Req() req: Request,
  ) {
    return this.shopping.decide(
      admin.adminId,
      'shopper_profiles',
      businessId,
      body,
      requestMeta(req),
    );
  }

  @Post('gift-partners/:businessId/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('businesses.review')
  @businessParam
  @ApiOperation({ summary: 'Approve, reject or suspend a florist gift partner' })
  @ApiZodBody(partnerDecisionSchema)
  @ApiZodResponse(200, adminShopperApplicationsSchema, 'Applications.')
  @ApiErrors(400, 401, 403, 404, 409)
  decideGiftPartner(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('businessId') businessId: string,
    @ZodBody(partnerDecisionSchema) body: z.infer<typeof partnerDecisionSchema>,
    @Req() req: Request,
  ) {
    return this.shopping.decide(admin.adminId, 'gift_partners', businessId, body, requestMeta(req));
  }
}
