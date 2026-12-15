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
  businessPricingModelSchema,
  pricingModelInputSchema,
  serviceFeeRuleInputSchema,
  serviceFeeRulesSchema,
  type PricingModelInput,
  type ServiceFeeRuleInput,
} from '@jays/contracts';
import type { Request } from 'express';
import {
  AdminAuthGuard,
  type AdminPrincipal,
  CurrentAdmin,
  RequirePlatformCapability,
} from '../admin/admin.guard.js';
import { UuidParam } from '../common/params.js';
import { requestMeta } from '../common/request-context.js';
import { ApiErrors, ApiZodBody, ApiZodResponse, ZodBody } from '../common/zod.js';
import { ServiceFeeAdminService } from './service-fee-admin.service.js';

/**
 * Customer service fee administration (ADR-0049 section 3). Viewing needs `finance.view`;
 * changes need `monetization.manage`. Every change needs a reason and is audited.
 */
@ApiTags('admin-billing')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin/billing')
export class AdminServiceFeeController {
  constructor(@Inject(ServiceFeeAdminService) private readonly fees: ServiceFeeAdminService) {}

  @Get('service-fee-rules')
  @RequirePlatformCapability('finance.view')
  @ApiOperation({ summary: 'Every customer service fee rule version, and which are in force' })
  @ApiZodResponse(200, serviceFeeRulesSchema, 'The rules.')
  @ApiErrors(401, 403)
  rules() {
    return this.fees.rules();
  }

  @Post('service-fee-rules')
  @HttpCode(HttpStatus.CREATED)
  @RequirePlatformCapability('monetization.manage')
  @ApiOperation({
    summary: 'Add a service fee rule version (from now or later; history is never edited)',
    description:
      'Precedence (M-06): business + category, business, plan + category, category, emirate, ' +
      'plan, platform. 422 EFFECTIVE_IN_PAST; 409 RULE_EXISTS for the same scope and time.',
  })
  @ApiZodBody(serviceFeeRuleInputSchema)
  @ApiZodResponse(201, serviceFeeRulesSchema, 'The rules after the change.')
  @ApiErrors(400, 401, 403, 404, 409, 422)
  createRule(
    @CurrentAdmin() admin: AdminPrincipal,
    @ZodBody(serviceFeeRuleInputSchema) body: ServiceFeeRuleInput,
    @Req() req: Request,
  ) {
    return this.fees.createRule(admin.adminId, body, requestMeta(req));
  }

  @Get('businesses/:businessId/pricing-model')
  @RequirePlatformCapability('finance.view')
  @ApiParam({ name: 'businessId', format: 'uuid' })
  @ApiOperation({ summary: "A business's pricing model now, with its history" })
  @ApiZodResponse(200, businessPricingModelSchema, 'The pricing model.')
  @ApiErrors(401, 403, 404)
  pricingModel(@UuidParam('businessId') businessId: string) {
    return this.fees.pricingModel(businessId);
  }

  @Post('businesses/:businessId/pricing-model')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('monetization.manage')
  @ApiParam({ name: 'businessId', format: 'uuid' })
  @ApiOperation({
    summary: 'Switch a business between legacy commission and the subscription model',
    description:
      'Sales quoted before the switch keep their model. 409 CUTOVER_NOT_APPROVED in production ' +
      'until the founder approves the cutover; 409 CHANGE_EXISTS; 422 EFFECTIVE_IN_PAST.',
  })
  @ApiZodBody(pricingModelInputSchema)
  @ApiZodResponse(200, businessPricingModelSchema, 'The pricing model after the change.')
  @ApiErrors(400, 401, 403, 404, 409, 422)
  setPricingModel(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('businessId') businessId: string,
    @ZodBody(pricingModelInputSchema) body: PricingModelInput,
    @Req() req: Request,
  ) {
    return this.fees.setPricingModel(admin.adminId, businessId, body, requestMeta(req));
  }
}
