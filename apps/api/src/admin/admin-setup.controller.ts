import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ADMIN_SETUP_SECRET_HEADER, adminSetupRequestSchema } from '@jays/contracts';
import type { Db } from '@jays/db';
import { constantTimeEqual, sha256 } from '../auth/crypto.js';
import { ApiError } from '../common/error.filter.js';
import { DB } from '../common/tokens.js';
import { API_ENV, type ApiEnv } from '../config.js';
import { bootstrapFirstAdmin, needsFirstAdmin, SuperadminExistsError } from './bootstrap.js';

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');

/**
 * First-admin set-up from the admin console (audit of 15 Dec 2026: "creating the very first super
 * admin needs a developer"). Every call needs ADMIN_SETUP_SECRET, which only the admin console's
 * server holds; without it, or once a superadmin exists, the set-up refuses. The person on the
 * console's /setup page (behind Vercel Authentication on staging) gets a normal one-time
 * invitation: password and authenticator as for every admin. Kept out of the public API document.
 */
@ApiExcludeController()
@Controller('admin-setup')
export class AdminSetupController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  private check(value: string | undefined): void {
    const expected = this.env.ADMIN_SETUP_SECRET;
    if (!expected || !value || !constantTimeEqual(sha256(value), sha256(expected))) {
      throw notFound();
    }
  }

  @Get('status')
  async status(@Headers(ADMIN_SETUP_SECRET_HEADER) secret?: string) {
    this.check(secret);
    return { needed: await needsFirstAdmin(this.db) };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Headers(ADMIN_SETUP_SECRET_HEADER) secret: string | undefined,
    @Body() raw: unknown,
  ) {
    // The secret is checked before the body, so a caller without it learns nothing.
    this.check(secret);
    const parsed = adminSetupRequestSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Check the email and name.');
    }
    const body = parsed.data;
    try {
      const r = await bootstrapFirstAdmin(this.db, { ...body, via: 'console' });
      return { inviteToken: r.token, expiresAt: r.expiresAt.toISOString() };
    } catch (error) {
      if (error instanceof SuperadminExistsError) {
        throw new ApiError(HttpStatus.CONFLICT, 'ALREADY_SET_UP', error.message);
      }
      throw error;
    }
  }
}
