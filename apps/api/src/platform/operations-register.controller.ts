import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  type ClientErrorReportRequest,
  clientErrorReportRequestSchema,
  clientErrorReportSchema,
  type CreateIncidentRequest,
  createIncidentRequestSchema,
  incidentSchema,
  type ReviewRiskFlagRequest,
  reviewRiskFlagRequestSchema,
  riskFlagSchema,
  type UpdateIncidentRequest,
  updateIncidentRequestSchema,
} from '@jays/contracts';
import type { Request } from 'express';
import { z } from 'zod';
import {
  AdminAuthGuard,
  type AdminPrincipal,
  CurrentAdmin,
  RequirePlatformCapability,
} from '../admin/admin.guard.js';
import { OptionalUser, OptionalUserAuthGuard, type UserPrincipal } from '../auth/guards.js';
import { UuidParam } from '../common/params.js';
import { requestMeta } from '../common/request-context.js';
import { ApiErrors, ApiZodBody, ApiZodResponse, ZodBody } from '../common/zod.js';
import { OperationsRegisterService } from './operations-register.service.js';

/** Security incidents, risk flags and app error reports for admins (ADR-0045). */
@ApiTags('admin-operations-register')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin')
export class AdminOperationsRegisterController {
  constructor(@Inject(OperationsRegisterService) private readonly ops: OperationsRegisterService) {}

  @Get('incidents')
  @RequirePlatformCapability('incidents.manage')
  @ApiOperation({ summary: 'Security incident register, newest first' })
  @ApiZodResponse(200, z.array(incidentSchema), 'Incidents.')
  @ApiErrors(401, 403)
  incidents() {
    return this.ops.listIncidents();
  }

  @Post('incidents')
  @RequirePlatformCapability('incidents.manage')
  @ApiOperation({ summary: 'Record a security incident (audited)' })
  @ApiZodBody(createIncidentRequestSchema)
  @ApiZodResponse(201, incidentSchema, 'The incident with its timeline.')
  @ApiErrors(400, 401, 403, 422)
  createIncident(
    @CurrentAdmin() admin: AdminPrincipal,
    @ZodBody(createIncidentRequestSchema) body: CreateIncidentRequest,
    @Req() req: Request,
  ) {
    return this.ops.createIncident(admin.adminId, body, requestMeta(req));
  }

  @Get('incidents/:id')
  @RequirePlatformCapability('incidents.manage')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'One incident with its append-only timeline' })
  @ApiZodResponse(200, incidentSchema, 'The incident.')
  @ApiErrors(401, 403, 404)
  incident(@UuidParam('id') id: string) {
    return this.ops.getIncident(id);
  }

  @Patch('incidents/:id')
  @RequirePlatformCapability('incidents.manage')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Add a note or move an incident to contained or resolved (audited)',
    description: '409 INCIDENT_RESOLVED: a resolved incident is never reopened.',
  })
  @ApiZodBody(updateIncidentRequestSchema)
  @ApiZodResponse(200, incidentSchema, 'The incident.')
  @ApiErrors(400, 401, 403, 404, 409)
  updateIncident(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('id') id: string,
    @ZodBody(updateIncidentRequestSchema) body: UpdateIncidentRequest,
    @Req() req: Request,
  ) {
    return this.ops.updateIncident(admin.adminId, id, body, requestMeta(req));
  }

  @Get('risk-flags')
  @RequirePlatformCapability('customers.manage')
  @ApiQuery({ name: 'status', enum: ['open', 'all'], required: false })
  @ApiOperation({ summary: 'Risk flags for review (nothing is blocked automatically)' })
  @ApiZodResponse(200, z.array(riskFlagSchema), 'Flags, newest first.')
  @ApiErrors(401, 403)
  riskFlags(@Query('status') status?: string) {
    return this.ops.listRiskFlags(status === 'all' ? 'all' : 'open');
  }

  @Post('risk-flags/:id/review')
  @HttpCode(HttpStatus.OK)
  @RequirePlatformCapability('customers.manage')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Dismiss a risk flag or mark it actioned, with a note (audited)' })
  @ApiZodBody(reviewRiskFlagRequestSchema)
  @ApiZodResponse(200, riskFlagSchema, 'The reviewed flag.')
  @ApiErrors(400, 401, 403, 404, 409)
  reviewRiskFlag(
    @CurrentAdmin() admin: AdminPrincipal,
    @UuidParam('id') id: string,
    @ZodBody(reviewRiskFlagRequestSchema) body: ReviewRiskFlagRequest,
    @Req() req: Request,
  ) {
    return this.ops.reviewRiskFlag(admin.adminId, id, body, requestMeta(req));
  }

  @Get('client-errors')
  @RequirePlatformCapability('operations.manage')
  @ApiOperation({ summary: 'Recent error reports from the apps' })
  @ApiZodResponse(200, z.array(clientErrorReportSchema), 'Reports, newest first.')
  @ApiErrors(401, 403)
  clientErrors() {
    return this.ops.listClientErrors();
  }
}

/** The apps report crashes here; personal data is scrubbed and the endpoint is rate-limited. */
@ApiTags('platform')
@Controller('client-errors')
export class ClientErrorsController {
  constructor(@Inject(OperationsRegisterService) private readonly ops: OperationsRegisterService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(OptionalUserAuthGuard)
  @ApiOperation({ summary: 'Report an app error (no sign-in needed; rate-limited per IP)' })
  @ApiZodBody(clientErrorReportRequestSchema)
  @ApiErrors(400, 429)
  async report(
    @OptionalUser() user: UserPrincipal | null,
    @ZodBody(clientErrorReportRequestSchema) body: ClientErrorReportRequest,
    @Req() req: Request,
  ) {
    await this.ops.reportClientError(user?.userId ?? null, body, requestMeta(req));
  }
}
