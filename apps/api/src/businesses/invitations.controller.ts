import {
  Controller,
  Delete,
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
  acceptedInvitationSchema,
  createdInvitationSchema,
  createInvitationRequestSchema,
  invitationPreviewSchema,
  invitationSchema,
  invitationTokenRequestSchema,
} from '@jays/contracts';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentUser, UserAuthGuard, type UserPrincipal } from '../auth/guards.js';
import { UuidParam } from '../common/params.js';
import { requestMeta } from '../common/request-context.js';
import { ApiErrors, ApiZodBody, ApiZodResponse, ZodBody } from '../common/zod.js';
import {
  BusinessAccessGuard,
  type BusinessContext,
  CurrentBusiness,
  RequireBusinessCapability,
} from './business-access.guard.js';
import { InvitationsService } from './invitations.service.js';

/** Invitation links for people without an account (audit P1-5; ADR-0046). */
@ApiTags('businesses')
@ApiBearerAuth()
@UseGuards(UserAuthGuard)
@Controller()
export class InvitationsController {
  constructor(@Inject(InvitationsService) private readonly invitations: InvitationsService) {}

  @Post('businesses/:businessId/invitations')
  @UseGuards(BusinessAccessGuard)
  @RequireBusinessCapability('members.manage')
  @ApiParam({ name: 'businessId', format: 'uuid' })
  @ApiOperation({
    summary: 'Make an invitation link for an email or phone (shown once, 7 days, one use)',
    description:
      'Only the person who signs in with that verified email or phone can accept. Managers can grant fulfillment, scheduler and professional; only owners can grant owner, manager or finance.',
  })
  @ApiZodBody(createInvitationRequestSchema)
  @ApiZodResponse(201, createdInvitationSchema, 'The invitation and its link.')
  @ApiErrors(400, 401, 403, 404, 429)
  create(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @ZodBody(createInvitationRequestSchema) body: z.infer<typeof createInvitationRequestSchema>,
    @Req() req: Request,
  ) {
    return this.invitations.create(
      ctx,
      user.userId,
      body.identifier,
      body.permissions,
      requestMeta(req),
    );
  }

  @Get('businesses/:businessId/invitations')
  @UseGuards(BusinessAccessGuard)
  @RequireBusinessCapability('members.view')
  @ApiParam({ name: 'businessId', format: 'uuid' })
  @ApiOperation({ summary: 'Invitation links, newest first (the links themselves are not kept)' })
  @ApiZodResponse(200, z.object({ items: z.array(invitationSchema) }), 'Invitations.')
  @ApiErrors(401, 403, 404)
  list(@CurrentBusiness() ctx: BusinessContext) {
    return this.invitations.list(ctx);
  }

  @Delete('businesses/:businessId/invitations/:invitationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(BusinessAccessGuard)
  @RequireBusinessCapability('members.manage')
  @ApiParam({ name: 'businessId', format: 'uuid' })
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiOperation({ summary: 'Cancel an unused invitation link' })
  @ApiZodResponse(204, z.null(), 'Cancelled.')
  @ApiErrors(401, 403, 404)
  async revoke(
    @CurrentBusiness() ctx: BusinessContext,
    @CurrentUser() user: UserPrincipal,
    @UuidParam('invitationId') invitationId: string,
    @Req() req: Request,
  ) {
    await this.invitations.revoke(ctx, user.userId, invitationId, requestMeta(req));
  }

  @Post('invitations/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'What an invitation link is for (the token is sent in the body, never the URL)',
    description: '404 INVITATION_INVALID when expired, used, cancelled or unknown.',
  })
  @ApiZodBody(invitationTokenRequestSchema)
  @ApiZodResponse(200, invitationPreviewSchema, 'The invitation.')
  @ApiErrors(400, 401, 404, 429)
  preview(
    @CurrentUser() user: UserPrincipal,
    @ZodBody(invitationTokenRequestSchema) body: z.infer<typeof invitationTokenRequestSchema>,
    @Req() req: Request,
  ) {
    return this.invitations.preview(user.userId, body.token, requestMeta(req));
  }

  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Join the business with the invited permissions',
    description:
      '403 INVITATION_OTHER_CONTACT when signed in with a different email or phone; 404 INVITATION_INVALID; 409 ALREADY_MEMBER.',
  })
  @ApiZodBody(invitationTokenRequestSchema)
  @ApiZodResponse(200, acceptedInvitationSchema, 'Joined.')
  @ApiErrors(400, 401, 403, 404, 409, 429)
  accept(
    @CurrentUser() user: UserPrincipal,
    @ZodBody(invitationTokenRequestSchema) body: z.infer<typeof invitationTokenRequestSchema>,
    @Req() req: Request,
  ) {
    return this.invitations.accept(user.userId, body.token, requestMeta(req));
  }
}
