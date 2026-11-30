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
