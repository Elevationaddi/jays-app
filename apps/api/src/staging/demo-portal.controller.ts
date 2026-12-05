import {
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import {
  DEMO_PORTAL_SECRET_HEADER,
  DEMO_PORTAL_SESSION_HEADER,
  demoAddOperatorRequestSchema,
  demoBootstrapRequestSchema,
  demoEnrollmentConfirmSchema,
  demoHandoffRequestSchema,
  demoRedeemRequestSchema,
  demoResetRequestSchema,
  demoSignInRequestSchema,
} from '@jays/contracts';
import type { Request } from 'express';
import type { z } from 'zod';
import { requestMeta } from '../common/request-context.js';
import { ZodBody } from '../common/zod.js';
import { DemoPortalService } from './demo-portal.service.js';

type Body<S extends z.ZodType> = z.infer<S>;

/**
 * Staging demonstration portal (ADR-0050). Registered only when the portal is enabled
 * (APP_ENV=staging and DEMO_PORTAL=on; production refuses the switch). Every operator endpoint
 * needs the portal host's server-to-server secret; operator actions also need a portal session.
 * Only `handoffs/redeem` is called by the applications themselves, with a one-time code.
 * Like every staging route, all of them also sit behind the staging access header.
 * Left out of the public API document on purpose: it is not part of the product.
 */
@ApiExcludeController()
@Controller('staging/demo-portal')
export class DemoPortalController {
  constructor(@Inject(DemoPortalService) private readonly portal: DemoPortalService) {}

  private secret(headers: Record<string, string | string[] | undefined>): void {
    const value = headers[DEMO_PORTAL_SECRET_HEADER];
    this.portal.checkSecret(Array.isArray(value) ? value[0] : value);
  }

  private async operator(headers: Record<string, string | string[] | undefined>) {
    this.secret(headers);
    const value = headers[DEMO_PORTAL_SESSION_HEADER];
    return this.portal.authenticate(Array.isArray(value) ? value[0] : value);
  }

  @Get('state')
  async state(@Headers() headers: Record<string, string>) {
    this.secret(headers);
    return this.portal.state();
  }

  @Post('bootstrap')
  @HttpCode(HttpStatus.CREATED)
  async bootstrap(
    @Headers() headers: Record<string, string>,
    @ZodBody(demoBootstrapRequestSchema) body: Body<typeof demoBootstrapRequestSchema>,
  ) {
    this.secret(headers);
    return this.portal.bootstrap(body.label);
  }

  @Get('enrollments/:token')
  async viewEnrollment(
    @Headers() headers: Record<string, string>,
    @Param('token') token: string,
    @Req() req: Request,
  ) {
    this.secret(headers);
    return this.portal.viewEnrollment(token, requestMeta(req));
  }

  @Post('enrollments/:token/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmEnrollment(
    @Headers() headers: Record<string, string>,
    @Param('token') token: string,
    @ZodBody(demoEnrollmentConfirmSchema) body: Body<typeof demoEnrollmentConfirmSchema>,
    @Req() req: Request,
  ) {
    this.secret(headers);
    return this.portal.confirmEnrollment(token, body.code, requestMeta(req));
  }

  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  async signIn(
    @Headers() headers: Record<string, string>,
    @ZodBody(demoSignInRequestSchema) body: Body<typeof demoSignInRequestSchema>,
    @Req() req: Request,
  ) {
    this.secret(headers);
    return this.portal.signIn(body.label, body.code, requestMeta(req));
  }

  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  async signOut(@Headers() headers: Record<string, string>) {
    await this.portal.signOut(await this.operator(headers));
  }

  @Get('overview')
  async overview(@Headers() headers: Record<string, string>) {
    return this.portal.overview(await this.operator(headers));
  }

  @Post('operators')
  @HttpCode(HttpStatus.CREATED)
  async addOperator(
    @Headers() headers: Record<string, string>,
    @ZodBody(demoAddOperatorRequestSchema) body: Body<typeof demoAddOperatorRequestSchema>,
  ) {
    return this.portal.addOperator(await this.operator(headers), body.label);
  }

  @Delete('operators/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeOperator(
    @Headers() headers: Record<string, string>,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.portal.revokeOperator(await this.operator(headers), id);
  }

  @Post('handoffs')
  @HttpCode(HttpStatus.CREATED)
  async handoff(
    @Headers() headers: Record<string, string>,
    @ZodBody(demoHandoffRequestSchema) body: Body<typeof demoHandoffRequestSchema>,
    @Req() req: Request,
  ) {
    return this.portal.createHandoff(await this.operator(headers), body.persona, requestMeta(req));
  }

  /** Called by the target application (no portal secret: the one-time code is the credential). */
  @Post('handoffs/redeem')
  @HttpCode(HttpStatus.OK)
  redeem(
    @ZodBody(demoRedeemRequestSchema) body: Body<typeof demoRedeemRequestSchema>,
    @Req() req: Request,
  ) {
    return this.portal.redeem(body.code, body.app, requestMeta(req));
  }

  @Post('admin-mfa-test')
  @HttpCode(HttpStatus.OK)
  async adminMfaTest(@Headers() headers: Record<string, string>) {
    return this.portal.adminMfaTest(await this.operator(headers));
  }

  @Post('reset')
  @HttpCode(HttpStatus.OK)
  async reset(
    @Headers() headers: Record<string, string>,
    @ZodBody(demoResetRequestSchema) _body: Body<typeof demoResetRequestSchema>,
  ) {
    return this.portal.reset(await this.operator(headers));
  }
}
