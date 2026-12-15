import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  adminBillingCatalogSchema,
  billingCatalogQuerySchema,
  billingCatalogSchema,
  billingPriceInputSchema,
  billingStatusInputSchema,
  type BillingCatalogQuery,
  type BillingPriceInput,
  type BillingStatusInput,
} from '@jays/contracts';
import { FEATURE_KEY_PATTERN, PRODUCT_KEY_PATTERN } from '@jays/domain';
import type { Request } from 'express';
import {
  AdminAuthGuard,
  type AdminPrincipal,
  CurrentAdmin,
  RequirePlatformCapability,
} from '../admin/admin.guard.js';
import { ApiError } from '../common/error.filter.js';
import { requestMeta } from '../common/request-context.js';
import {
  ApiErrors,
  ApiZodBody,
  ApiZodQuery,
  ApiZodResponse,
  ZodBody,
  ZodQuery,
} from '../common/zod.js';
import { BillingCatalogService } from './catalog.service.js';

function keyParam(raw: string, pattern: RegExp) {
  if (raw.length > 80 || !pattern.test(raw)) {
    throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');
  }
  return raw;
}

/** The public price list (ADR-0049): plans, add-ons and bundles with the prices in force. */
@ApiTags('billing')
@Controller('billing')
export class BillingCatalogController {
  constructor(@Inject(BillingCatalogService) private readonly catalog: BillingCatalogService) {}

  @Get('catalog')
  @Header('cache-control', 'no-store')
  @ApiOperation({
    summary: 'Plans, add-ons and bundles with prices in force (no sign-in)',
    description:
      'Only `purchasable` products can be bought; Coming Soon ones are shown with a label.',
  })
  @ApiZodQuery(billingCatalogQuerySchema)
  @ApiZodResponse(200, billingCatalogSchema, 'The catalogue.')
  @ApiErrors(400)
  list(@ZodQuery(billingCatalogQuerySchema) query: BillingCatalogQuery) {
    return this.catalog.catalog(query.audience);
  }
}

/**
 * Monetization catalogue management. Viewing needs `finance.view`; scheduling prices and changing
 * statuses needs `monetization.manage` (finance admins and superadmins). Every change needs a
 * reason and is audited.
 */
@ApiTags('admin-billing')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin/billing')
export class AdminBillingCatalogController {
  constructor(@Inject(BillingCatalogService) private readonly catalog: BillingCatalogService) {}

  @Get('catalog')
  @RequirePlatformCapability('finance.view')
  @ApiOperation({ summary: 'The whole catalogue with every price version and its status' })
  @ApiZodResponse(200, adminBillingCatalogSchema, 'The catalogue.')
  @ApiErrors(401, 403)
  list() {
    return this.catalog.adminCatalog();
  }

  @Post('prices')
  @HttpCode(HttpStatus.CREATED)
  @RequirePlatformCapability('monetization.manage')
  @ApiOperation({
    summary: 'Schedule a price (new version from now or later; history is never edited)',
    description: '422 EFFECTIVE_IN_PAST; 409 PRICE_EXISTS for the same product, interval and time.',
  })
  @ApiZodBody(billingPriceInputSchema)
  @ApiZodResponse(201, adminBillingCatalogSchema, 'The catalogue after the change.')
  @ApiErrors(400, 401, 403, 404, 409, 422)
  schedulePrice(
    @CurrentAdmin() admin: AdminPrincipal,
    @ZodBody(billingPriceInputSchema) body: BillingPriceInput,
    @Req() req: Request,
  ) {
    return this.catalog.schedulePrice(admin.adminId, body, requestMeta(req));
  }

  @Post('products/:key/status')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('monetization.manage')
  @ApiParam({ name: 'key', example: 'plan.retail' })
  @ApiOperation({
    summary: 'Put a product on sale, mark it Coming Soon or disable it',
    description:
      '422 FEATURES_NOT_LIVE when a feature it includes is not live; 422 NO_PRICE without a price.',
  })
  @ApiZodBody(billingStatusInputSchema)
  @ApiZodResponse(200, adminBillingCatalogSchema, 'The catalogue after the change.')
  @ApiErrors(400, 401, 403, 404, 422)
  productStatus(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('key') key: string,
    @ZodBody(billingStatusInputSchema) body: BillingStatusInput,
    @Req() req: Request,
  ) {
    return this.catalog.setProductStatus(
      admin.adminId,
      keyParam(key, PRODUCT_KEY_PATTERN),
      body,
      requestMeta(req),
    );
  }

  @Post('features/:key/status')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('monetization.manage')
  @ApiParam({ name: 'key', example: 'core.shop' })
  @ApiOperation({
    summary: 'Mark a feature live, Coming Soon or disabled',
    description:
      '422 NOT_IMPLEMENTED for a feature that is not built; 422 LIVE_AI_NOT_APPROVED for generative AI.',
  })
  @ApiZodBody(billingStatusInputSchema)
  @ApiZodResponse(200, adminBillingCatalogSchema, 'The catalogue after the change.')
  @ApiErrors(400, 401, 403, 404, 422)
  featureStatus(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('key') key: string,
    @ZodBody(billingStatusInputSchema) body: BillingStatusInput,
    @Req() req: Request,
  ) {
    return this.catalog.setFeatureStatus(
      admin.adminId,
      keyParam(key, FEATURE_KEY_PATTERN),
      body,
      requestMeta(req),
    );
  }
}
