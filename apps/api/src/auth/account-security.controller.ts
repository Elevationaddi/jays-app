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
  changePasswordRequestSchema,
  changePasswordResponseSchema,
  disableTwoFactorRequestSchema,
  enableTwoFactorRequestSchema,
  twoFactorSetupSchema,
  twoFactorStatusSchema,
  userSessionListSchema,
  type ChangePasswordRequest,
} from '@jays/contracts';
import type { Request } from 'express';
import { z } from 'zod';
import { UuidParam } from '../common/params.js';
import { requestMeta } from '../common/request-context.js';
import { ApiErrors, ApiZodBody, ApiZodResponse, ZodBody } from '../common/zod.js';
import { AuthService } from './auth.service.js';
import { CurrentUser, UserAuthGuard, type UserPrincipal } from './guards.js';

/**
 * Account security for signed-in customers and business users (ADR-0043): change the password
 * and see or end signed-in devices. Admins use the admin console's own security page.
 */
@ApiTags('me')
@ApiBearerAuth()
@UseGuards(UserAuthGuard)
@Controller('me')
export class AccountSecurityController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post('password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Change my password (signs out my other devices)',
    description:
      '422 WRONG_PASSWORD when the current password is wrong; 429 after repeated attempts. An in-app security notice is sent.',
  })
  @ApiZodBody(changePasswordRequestSchema)
  @ApiZodResponse(200, changePasswordResponseSchema, 'Changed.')
  @ApiErrors(400, 401, 422, 429)
  changePassword(
    @CurrentUser() user: UserPrincipal,
    @ZodBody(changePasswordRequestSchema) body: ChangePasswordRequest,
    @Req() req: Request,
  ) {
    return this.auth.changePassword(
      user.userId,
      user.sessionId,
      body.currentPassword,
      body.newPassword,
      requestMeta(req),
    );
  }

  @Get('sessions')
  @ApiOperation({ summary: 'My signed-in devices (active sessions)' })
  @ApiZodResponse(200, userSessionListSchema, 'Sessions.')
  @ApiErrors(401)
  sessions(@CurrentUser() user: UserPrincipal) {
    return this.auth.listSessions(user.userId, user.sessionId);
  }

  @Get('two-factor')
  @ApiOperation({ summary: 'Whether two-step sign-in is on (ADR-0046)' })
  @ApiZodResponse(200, twoFactorStatusSchema, 'Status.')
  @ApiErrors(401)
  twoFactor(@CurrentUser() user: UserPrincipal) {
    return this.auth.twoFactorStatus(user.userId);
  }

  @Post('two-factor/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start two-step sign-in: a new authenticator key, used once the first code matches',
    description: '409 TWO_FACTOR_ALREADY_ENABLED when it is already on.',
  })
  @ApiZodResponse(200, twoFactorSetupSchema, 'Key to add to an authenticator app.')
  @ApiErrors(401, 409)
  setupTwoFactor(@CurrentUser() user: UserPrincipal) {
    return this.auth.setupTwoFactor(user.userId);
  }

  @Post('two-factor/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Turn on two-step sign-in with the first code',
    description:
      '422 INVALID_TWO_FACTOR_CODE; 409 TWO_FACTOR_NOT_STARTED or TWO_FACTOR_ALREADY_ENABLED. An in-app security notice is sent.',
  })
  @ApiZodBody(enableTwoFactorRequestSchema)
  @ApiZodResponse(200, twoFactorStatusSchema, 'On.')
  @ApiErrors(400, 401, 409, 422, 429)
  enableTwoFactor(
    @CurrentUser() user: UserPrincipal,
    @ZodBody(enableTwoFactorRequestSchema) body: z.infer<typeof enableTwoFactorRequestSchema>,
    @Req() req: Request,
  ) {
    return this.auth.enableTwoFactor(user.userId, body.code, requestMeta(req));
  }

  @Post('two-factor/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Turn off two-step sign-in (needs the password and a current code)',
    description:
      '422 WRONG_PASSWORD; 401 INVALID_TWO_FACTOR_CODE. An in-app security notice is sent.',
  })
  @ApiZodBody(disableTwoFactorRequestSchema)
  @ApiZodResponse(200, twoFactorStatusSchema, 'Off.')
  @ApiErrors(400, 401, 422, 429)
  disableTwoFactor(
    @CurrentUser() user: UserPrincipal,
    @ZodBody(disableTwoFactorRequestSchema) body: z.infer<typeof disableTwoFactorRequestSchema>,
    @Req() req: Request,
  ) {
    return this.auth.disableTwoFactor(user.userId, body.password, body.code, requestMeta(req));
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign one of my devices out' })
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiZodResponse(204, z.null(), 'Signed out.')
  @ApiErrors(401, 404)
  async revoke(
    @CurrentUser() user: UserPrincipal,
    @UuidParam('sessionId') sessionId: string,
    @Req() req: Request,
  ) {
    await this.auth.revokeSession(user.userId, sessionId, requestMeta(req));
  }
}
