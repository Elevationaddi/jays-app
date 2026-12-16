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
  adminCancelSubscriptionSchema,
  adminSubscriptionDetailSchema,
  adminSubscriptionListQuerySchema,
  adminSubscriptionSchema,
  bankTransferDecisionSchema,
  bankTransferInputSchema,
  billingInvoiceSchema,
  businessBillingSchema,
  cancelSubscriptionInputSchema,
  cancelSubscriptionResultSchema,
  changePlanInputSchema,
  settleRefundInputSchema,
  subscribeInputSchema,
  buyAddonInputSchema,
  scheduleAddonInputSchema,
  subscriptionCheckoutSchema,
  subscriptionEventSchema,
  subscriptionSchema,
  voidInvoiceInputSchema,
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
import {
  ApiErrors,
  ApiZodBody,
  ApiZodQuery,
  ApiZodResponse,
  ZodBody,
  ZodQuery,
} from '../common/zod.js';
import { SubscriptionsAdminService } from './subscriptions-admin.service.js';
import { SubscriptionsService } from './subscriptions.service.js';

const businessParam = ApiParam({ name: 'businessId', format: 'uuid' });

/**
 * A business's plan and billing (ADR-0049 4.4). Owner and finance members can see it; only the
 * owner can choose, change or cancel a plan and pay invoices. Payments use the simulated payment
 * system on staging; production answers 409 CUTOVER_NOT_APPROVED.
 */
@ApiTags('business-billing')
@ApiBearerAuth()
@UseGuards(UserAuthGuard, BusinessAccessGuard)
@Controller('businesses/:businessId/billing')
export class BusinessBillingController {
  constructor(@Inject(SubscriptionsService) private readonly subs: SubscriptionsService) {}

  @Get()
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({
    summary: 'Plan and billing: the subscription, open invoice, plans on offer and what fits',
  })
  @ApiZodResponse(200, businessBillingSchema, 'Plan and billing.')
  @ApiErrors(401, 403, 404)
  billing(@CurrentBusiness() ctx: BusinessContext) {
    return this.subs.billing(ctx.businessId);
  }

  @Get('invoices')
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({ summary: 'JOIE invoices to this business, newest first' })
  @ApiZodResponse(200, z.array(billingInvoiceSchema), 'Invoices.')
  @ApiErrors(401, 403, 404)
  invoices(@CurrentBusiness() ctx: BusinessContext) {
    return this.subs.invoices(ctx.businessId);
  }

  @Get('history')
  @RequireBusinessCapability('finance.view')
  @businessParam
  @ApiOperation({ summary: 'Every subscription change: who, when, why and the invoice' })
  @ApiZodResponse(200, z.array(subscriptionEventSchema), 'History, newest first.')
  @ApiErrors(401, 403, 404)
  history(@CurrentBusiness() ctx: BusinessContext) {
    return this.subs.history(ctx.businessId);
  }

  @Post('subscription')
  @HttpCode(HttpStatus.CREATED)
  @RequireBusinessCapability('billing.manage')
  @businessParam
  @ApiOperation({
    summary: 'Owner: choose a plan (creates the first invoice and its simulated payment)',
    description:
      'The founding-business offer makes the first period free for approved pilot businesses (M-09). ' +
      '422 BUSINESS_NOT_APPROVED or PLAN_NOT_AVAILABLE; 409 SUBSCRIPTION_EXISTS, PLAN_DOES_NOT_FIT, CUTOVER_NOT_APPROVED; 503 PAYMENT_PROVIDER_UNAVAILABLE.',
  })
  @ApiZodBody(subscribeInputSchema)
  @ApiZodResponse(201, subscriptionCheckoutSchema, 'The subscription, invoice and payment.')
  @ApiErrors(400, 401, 403, 404, 409, 422, 503)
  subscribe(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @ZodBody(subscribeInputSchema) body: z.infer<typeof subscribeInputSchema>,
    @Req() req: Request,
  ) {
    return this.subs.subscribe(user.userId, ctx.businessId, body, requestMeta(req));
  }

  @Post('subscription/change')
  @HttpCode(HttpStatus.OK)
  @RequireBusinessCapability('billing.manage')
  @businessParam
  @ApiOperation({
    summary: 'Owner: change plan or interval',
    description:
      'M-08: an upgrade applies when its invoice is paid, with the unused part of the period credited; a downgrade or a move to monthly applies at the period end. Choosing the current plan cancels a scheduled change. 409 SUBSCRIPTION_NOT_ACTIVE, PLAN_DOES_NOT_FIT, NO_CHANGE.',
  })
  @ApiZodBody(changePlanInputSchema)
  @ApiZodResponse(
    200,
    subscriptionCheckoutSchema.extend({
      invoice: billingInvoiceSchema.nullable(),
    }),
    'The subscription, and the upgrade invoice and payment if any.',
  )
  @ApiErrors(400, 401, 403, 404, 409, 422, 503)
  change(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @ZodBody(changePlanInputSchema) body: z.infer<typeof changePlanInputSchema>,
    @Req() req: Request,
  ) {
    return this.subs.changePlan(user.userId, ctx.businessId, body, requestMeta(req));
  }

  @Post('subscription/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireBusinessCapability('billing.manage')
  @businessParam
  @ApiOperation({
    summary: 'Owner: cancel the plan',
    description:
      'Ends at the period end, except an annual plan within the refund window (refunded in proportion, M-08) and a past-due or suspended plan, which end now.',
  })
  @ApiZodBody(cancelSubscriptionInputSchema)
  @ApiZodResponse(200, cancelSubscriptionResultSchema, 'The subscription and any refund.')
  @ApiErrors(400, 401, 403, 404, 409)
  cancel(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @ZodBody(cancelSubscriptionInputSchema) body: z.infer<typeof cancelSubscriptionInputSchema>,
    @Req() req: Request,
  ) {
    return this.subs.cancel(
      { type: 'business_user', id: user.userId },
      ctx.businessId,
      body.reason ?? null,
      requestMeta(req),
    );
  }

  @Post('subscription/resume')
  @HttpCode(HttpStatus.OK)
  @RequireBusinessCapability('billing.manage')
  @businessParam
  @ApiOperation({ summary: 'Owner: keep the plan after canceling it, before the period ends' })
  @ApiZodResponse(200, subscriptionSchema, 'The subscription.')
  @ApiErrors(401, 403, 404, 409)
  resume(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @Req() req: Request,
  ) {
    return this.subs.resume(user.userId, ctx.businessId, requestMeta(req));
  }

  @Post('addons')
  @HttpCode(HttpStatus.CREATED)
  @RequireBusinessCapability('billing.manage')
  @businessParam
  @ApiOperation({
    summary: 'Owner: add units of an add-on (invoiced for the rest of the month)',
    description:
      'Monthly plans only. Applies when the invoice is paid and then renews with the plan. 422 ADDON_NOT_AVAILABLE, ADDON_NOT_FOR_PLAN; 409 SUBSCRIPTION_NOT_ACTIVE, ADDONS_MONTHLY_ONLY, ALREADY_INCLUDED, INVOICE_OPEN, CUTOVER_NOT_APPROVED.',
  })
  @ApiZodBody(buyAddonInputSchema)
  @ApiZodResponse(201, subscriptionCheckoutSchema, 'The subscription, invoice and payment.')
  @ApiErrors(400, 401, 403, 404, 409, 422, 503)
  buyAddon(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @ZodBody(buyAddonInputSchema) body: z.output<typeof buyAddonInputSchema>,
    @Req() req: Request,
  ) {
    return this.subs.buyAddon(user.userId, ctx.businessId, body, requestMeta(req));
  }

  @Post('addons/schedule')
  @HttpCode(HttpStatus.OK)
  @RequireBusinessCapability('billing.manage')
  @businessParam
  @ApiOperation({
    summary: 'Owner: set how many units of an add-on renew at the period end',
    description:
      'Fewer units or 0 (remove) apply at the period end (M-08); the current quantity cancels a scheduled change. 409 NO_CHANGE, RENEWAL_PAID, PLAN_DOES_NOT_FIT.',
  })
  @ApiZodBody(scheduleAddonInputSchema)
  @ApiZodResponse(200, businessBillingSchema, 'The billing view.')
  @ApiErrors(400, 401, 403, 404, 409, 422)
  scheduleAddon(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @ZodBody(scheduleAddonInputSchema) body: z.infer<typeof scheduleAddonInputSchema>,
    @Req() req: Request,
  ) {
    return this.subs.scheduleAddon(
      user.userId,
      ctx.businessId,
      body.productKey,
      body.quantity,
      requestMeta(req),
    );
  }

  @Post('invoices/:invoiceId/pay')
  @HttpCode(HttpStatus.OK)
  @RequireBusinessCapability('billing.manage')
  @businessParam
  @ApiParam({ name: 'invoiceId', format: 'uuid' })
  @ApiOperation({
    summary: 'Owner: pay an open invoice through the simulated payment system',
    description:
      'Safe to retry. The invoice is paid only when the payment system confirms by verified webhook. 409 INVOICE_NOT_OPEN, BANK_TRANSFER_PENDING; 503 PAYMENT_PROVIDER_UNAVAILABLE.',
  })
  @ApiZodResponse(
    200,
    z.object({ intentId: z.string(), clientSecret: z.string(), amountFils: z.number().int() }),
    'The payment to confirm.',
  )
  @ApiErrors(401, 403, 404, 409, 503)
  pay(@CurrentBusiness() ctx: BusinessContext, @UuidParam('invoiceId') invoiceId: string) {
    return this.subs.payInvoice(ctx.businessId, invoiceId);
  }
}

/**
 * Subscription management in the admin console. Viewing needs `finance.view`; recording and
 * approving bank transfers, voiding, canceling and settling refunds need `finance.manage`.
 */
@ApiTags('admin-billing')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin/billing')
export class AdminSubscriptionsController {
  constructor(
    @Inject(SubscriptionsAdminService) private readonly admin: SubscriptionsAdminService,
  ) {}

  @Get('subscriptions')
  @RequirePlatformCapability('finance.view')
  @ApiOperation({ summary: 'Every business subscription, newest first' })
  @ApiZodQuery(adminSubscriptionListQuerySchema)
  @ApiZodResponse(200, z.array(adminSubscriptionSchema), 'Subscriptions.')
  @ApiErrors(400, 401, 403)
  list(
    @ZodQuery(adminSubscriptionListQuerySchema)
    query: z.infer<typeof adminSubscriptionListQuerySchema>,
  ) {
    return this.admin.list(query);
  }

  @Get('subscriptions/:subscriptionId')
  @RequirePlatformCapability('finance.view')
  @ApiParam({ name: 'subscriptionId', format: 'uuid' })
  @ApiOperation({ summary: 'A subscription with its invoices, history, transfers and refunds' })
  @ApiZodResponse(200, adminSubscriptionDetailSchema, 'The subscription.')
  @ApiErrors(401, 403, 404)
  detail(@UuidParam('subscriptionId') id: string) {
    return this.admin.detail(id);
  }

  @Post('subscriptions/:subscriptionId/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('finance.manage')
  @ApiParam({ name: 'subscriptionId', format: 'uuid' })
  @ApiOperation({ summary: 'Cancel a subscription at the period end, or now' })
  @ApiZodBody(adminCancelSubscriptionSchema)
  @ApiZodResponse(200, adminSubscriptionDetailSchema, 'The subscription.')
  @ApiErrors(400, 401, 403, 404, 409)
  cancel(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('subscriptionId') id: string,
    @ZodBody(adminCancelSubscriptionSchema) body: z.infer<typeof adminCancelSubscriptionSchema>,
    @Req() req: Request,
  ) {
    return this.admin.cancel(admin.adminId, id, body, requestMeta(req));
  }

  @Post('bank-transfers')
  @HttpCode(HttpStatus.CREATED)
  @RequirePlatformCapability('finance.manage')
  @ApiOperation({
    summary: 'Record a bank transfer received for an invoice (needs a second approver)',
    description:
      'M-01 option B. 422 AMOUNT_MISMATCH; 409 INVOICE_NOT_OPEN, TRANSFER_PENDING, DUPLICATE_REFERENCE.',
  })
  @ApiZodBody(bankTransferInputSchema)
  @ApiZodResponse(201, adminSubscriptionDetailSchema, 'The subscription.')
  @ApiErrors(400, 401, 403, 404, 409, 422)
  recordTransfer(
    @CurrentAdmin() admin: AdminPrincipal,
    @ZodBody(bankTransferInputSchema) body: z.infer<typeof bankTransferInputSchema>,
    @Req() req: Request,
  ) {
    return this.admin.recordBankTransfer(admin.adminId, body, requestMeta(req));
  }

  @Post('bank-transfers/:transferId/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('finance.manage')
  @ApiParam({ name: 'transferId', format: 'uuid' })
  @ApiOperation({
    summary: 'Approve or reject a recorded bank transfer (a different admin)',
    description: '403 SECOND_APPROVER_REQUIRED; 409 ALREADY_DECIDED, INVOICE_NOT_OPEN.',
  })
  @ApiZodBody(bankTransferDecisionSchema)
  @ApiZodResponse(200, adminSubscriptionDetailSchema, 'The subscription.')
  @ApiErrors(400, 401, 403, 404, 409)
  decide(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('transferId') id: string,
    @ZodBody(bankTransferDecisionSchema) body: z.infer<typeof bankTransferDecisionSchema>,
    @Req() req: Request,
  ) {
    return this.admin.decideBankTransfer(admin.adminId, id, body, requestMeta(req));
  }

  @Post('invoices/:invoiceId/void')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('finance.manage')
  @ApiParam({ name: 'invoiceId', format: 'uuid' })
  @ApiOperation({
    summary: 'Void an open invoice (a renewal invoice is issued again on the next run)',
  })
  @ApiZodBody(voidInvoiceInputSchema)
  @ApiZodResponse(200, adminSubscriptionDetailSchema, 'The subscription.')
  @ApiErrors(400, 401, 403, 404, 409)
  voidInvoice(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('invoiceId') id: string,
    @ZodBody(voidInvoiceInputSchema) body: z.infer<typeof voidInvoiceInputSchema>,
    @Req() req: Request,
  ) {
    return this.admin.voidInvoice(admin.adminId, id, body.reason, requestMeta(req));
  }

  @Post('refunds/:refundId/settle')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('finance.manage')
  @ApiParam({ name: 'refundId', format: 'uuid' })
  @ApiOperation({ summary: 'Confirm a subscription refund paid back by bank transfer' })
  @ApiZodBody(settleRefundInputSchema)
  @ApiZodResponse(200, adminSubscriptionDetailSchema, 'The subscription.')
  @ApiErrors(400, 401, 403, 404, 409)
  settleRefund(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('refundId') id: string,
    @ZodBody(settleRefundInputSchema) body: z.infer<typeof settleRefundInputSchema>,
    @Req() req: Request,
  ) {
    return this.admin.settleRefund(admin.adminId, id, body.bankReference, requestMeta(req));
  }
}
