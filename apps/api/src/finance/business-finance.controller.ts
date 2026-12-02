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
  commissionNoticeSchema,
  earningListQuerySchema,
  earningSchema,
  financeSummarySchema,
  ledgerLineSchema,
  ledgerListQuerySchema,
  pageSchema,
  payoutAccountSchema,
  payoutOnboardingLinkSchema,
  payoutListQuerySchema,
  payoutSchema,
  type EarningListQuery,
  type LedgerListQuery,
  type PayoutListQuery,
} from '@jays/contracts';
import type { Db } from '@jays/db';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentUser, UserAuthGuard, type UserPrincipal } from '../auth/guards.js';
import {
  BusinessAccessGuard,
  type BusinessContext,
  CurrentBusiness,
  RequireBusinessCapability,
} from '../businesses/business-access.guard.js';
import { requestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { ApiErrors, ApiZodQuery, ApiZodResponse, ZodQuery } from '../common/zod.js';
import { FinanceService } from './finance.service.js';
import { PayoutAccountsService } from './payout-accounts.js';
import { PayoutsService } from './payouts.service.js';

const businessParam = ApiParam({ name: 'businessId', format: 'uuid' });

/**
 * Read-only finance for a business (docs/03-business.md, /business/finance; ADR-0015): owner and
 * finance members. No business member can create, change or redirect payouts (T03).
 */
@ApiTags('business-finance')
@ApiBearerAuth()
@UseGuards(UserAuthGuard, BusinessAccessGuard)
@Controller('businesses/:businessId/finance')
export class BusinessFinanceController {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(PayoutsService) private readonly payouts: PayoutsService,
    @Inject(PayoutAccountsService) private readonly accounts: PayoutAccountsService,
    @Inject(DB) private readonly db: Db,
  ) {}

  @Get('commission-notices')
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({
    summary: 'Commission changes that affect this business: previous and new rate, date, reason',
    description:
      'Platform, category and business rules (ADR-0045). A change applies from its effective date; earnings already captured keep their rate.',
  })
  @ApiZodResponse(200, z.array(commissionNoticeSchema), 'Notices, newest first.')
  @ApiErrors(401, 403, 404)
  async commissionNotices(@CurrentBusiness() ctx: BusinessContext) {
    const rows = await this.db
      .selectFrom('commission_notices as n')
      .leftJoin('categories as c', 'c.id', 'n.category_id')
      .select([
        'n.id',
        'n.mode',
        'n.scope',
        'n.category_id',
        'c.name as category_name',
        'n.previous_bps',
        'n.new_bps',
        'n.effective_at',
        'n.reason',
        'n.created_at',
      ])
      .where('n.business_id', '=', ctx.businessId)
      .orderBy('n.created_at', 'desc')
      .limit(200)
      .execute();
    return rows.map((r) => ({
      id: r.id,
      mode: r.mode,
      scope: r.scope,
      category:
        r.category_id && r.category_name ? { id: r.category_id, name: r.category_name } : null,
      previousBps: r.previous_bps,
      newBps: r.new_bps,
      effectiveAt: r.effective_at.toISOString(),
      reason: r.reason,
      createdAt: r.created_at.toISOString(),
    }));
  }

  @Get('payout-account')
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({ summary: 'The connected payout account at the payment provider (ADR-0030)' })
  @ApiZodResponse(200, payoutAccountSchema, 'Payout account status.')
  @ApiErrors(401, 403, 404)
  payoutAccount(@CurrentBusiness() ctx: BusinessContext) {
    return this.accounts.status(ctx.businessId);
  }

  @Post('payout-account/onboarding-link')
  @HttpCode(HttpStatus.OK)
  @RequireBusinessCapability('onboarding.manage')
  @businessParam
  @ApiOperation({
    summary: 'Owner: open the provider’s hosted onboarding for payouts',
    description:
      'Creates the connected account on first use. The provider collects identity and bank details; JAYS never sees them. 409 BUSINESS_NOT_APPROVED, 503 PAYMENT_PROVIDER_UNAVAILABLE.',
  })
  @ApiZodResponse(200, payoutOnboardingLinkSchema, 'A short-lived onboarding link.')
  @ApiErrors(401, 403, 404, 409, 503)
  onboardingLink(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @Req() req: Request,
  ) {
    return this.accounts.onboardingLink(user.userId, ctx.businessId, requestMeta(req));
  }

  @Post('payout-account/refresh')
  @HttpCode(HttpStatus.OK)
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({
    summary: 'Read the payout account’s status from the provider again',
    description: '503 PAYMENT_PROVIDER_UNAVAILABLE.',
  })
  @ApiZodResponse(200, payoutAccountSchema, 'Payout account status.')
  @ApiErrors(401, 403, 404, 503)
  refreshPayoutAccount(@CurrentBusiness() ctx: BusinessContext) {
    return this.accounts.refresh(ctx.businessId);
  }

  @Get('summary')
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({ summary: 'Balances from the ledger: owed, in transit, pending, eligible, paid' })
  @ApiZodResponse(200, financeSummarySchema, 'Finance summary.')
  @ApiErrors(401, 403, 404)
  summary(@CurrentBusiness() ctx: BusinessContext) {
    return this.finance.summary(ctx.businessId);
  }

  @Get('earnings')
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({ summary: 'What each paid suborder or booking earned, newest first' })
  @ApiZodQuery(earningListQuerySchema)
  @ApiZodResponse(200, pageSchema(earningSchema), 'A page of earnings.')
  @ApiErrors(400, 401, 403, 404)
  earnings(
    @CurrentBusiness() ctx: BusinessContext,
    @ZodQuery(earningListQuerySchema) query: EarningListQuery,
  ) {
    return this.finance.earnings(ctx.businessId, query);
  }

  @Get('ledger')
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({ summary: 'Ledger lines on this business’s accounts, newest first' })
  @ApiZodQuery(ledgerListQuerySchema)
  @ApiZodResponse(200, pageSchema(ledgerLineSchema), 'A page of ledger lines.')
  @ApiErrors(400, 401, 403, 404)
  ledger(
    @CurrentBusiness() ctx: BusinessContext,
    @ZodQuery(ledgerListQuerySchema) query: LedgerListQuery,
  ) {
    return this.finance.ledger(ctx.businessId, query);
  }

  @Get('payouts')
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({ summary: 'Payouts to this business, newest first' })
  @ApiZodQuery(payoutListQuerySchema)
  @ApiZodResponse(200, pageSchema(payoutSchema), 'A page of payouts.')
  @ApiErrors(400, 401, 403, 404)
  list(
    @CurrentBusiness() ctx: BusinessContext,
    @ZodQuery(payoutListQuerySchema) query: PayoutListQuery,
  ) {
    return this.payouts.list({ ...query, businessId: undefined }, ctx.businessId);
  }
}
