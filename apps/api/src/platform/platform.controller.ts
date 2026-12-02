import { Controller, Get, Header, Inject, Param, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  adminSettingsOverviewSchema,
  platformSettingHistorySchema,
  platformSettingKeySchema,
  platformSettingSchema,
  platformStatusSchema,
  type UpdatePlatformSettingRequest,
  updatePlatformSettingRequestSchema,
} from '@jays/contracts';
import type { Request } from 'express';
import { z } from 'zod';
import {
  AdminAuthGuard,
  type AdminPrincipal,
  CurrentAdmin,
  RequirePlatformCapability,
} from '../admin/admin.guard.js';
import { ApiError } from '../common/error.filter.js';
import { requestMeta } from '../common/request-context.js';
import { ApiErrors, ApiZodBody, ApiZodResponse, ZodBody } from '../common/zod.js';
import { AdminSettingsService } from './admin-settings.service.js';
import { PlatformSettingsService } from './platform-settings.service.js';

function settingKey(raw: string) {
  const parsed = platformSettingKeySchema.safeParse(raw);
  if (!parsed.success) throw new ApiError(404, 'NOT_FOUND', 'Unknown setting.');
  return parsed.data;
}

/**
 * Central admin settings (ADR-0045): configuration overview, maintenance mode and feature
 * switches, with typed confirmation for the switches that stop the marketplace, and history.
 */
@ApiTags('admin-settings')
@ApiBearerAuth()
@UseGuards(AdminAuthGuard)
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(
    @Inject(AdminSettingsService) private readonly admin: AdminSettingsService,
    @Inject(PlatformSettingsService) private readonly settings: PlatformSettingsService,
  ) {}

  @Get()
  @RequirePlatformCapability('operations.manage')
  @ApiOperation({ summary: 'Platform configuration overview and switches (no secrets)' })
  @ApiZodResponse(200, adminSettingsOverviewSchema, 'The overview.')
  @ApiErrors(401, 403)
  overview() {
    return this.admin.overview();
  }

  @Get('history')
  @RequirePlatformCapability('operations.manage')
  @ApiOperation({ summary: 'Audited history of switch changes, newest first' })
  @ApiZodResponse(200, platformSettingHistorySchema, 'The history.')
  @ApiErrors(401, 403)
  history() {
    return this.settings.history();
  }

  @Put('switches/:key')
  @RequirePlatformCapability('operations.manage')
  @ApiParam({ name: 'key', enum: platformSettingKeySchema.options })
  @ApiOperation({
    summary: 'Turn maintenance mode or a feature switch on or off',
    description:
      'A reason is required. Switching maintenance on, or new orders or bookings off, needs `confirm` equal to the key (422 CONFIRMATION_REQUIRED). Audited.',
  })
  @ApiZodBody(updatePlatformSettingRequestSchema)
  @ApiZodResponse(200, z.array(platformSettingSchema), 'Every switch after the change.')
  @ApiErrors(400, 401, 403, 404, 422)
  update(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('key') key: string,
    @ZodBody(updatePlatformSettingRequestSchema) body: UpdatePlatformSettingRequest,
    @Req() req: Request,
  ) {
    return this.admin.update(admin.adminId, settingKey(key), body, requestMeta(req));
  }
}

/** What customers and businesses can do right now, so the apps can explain a pause. */
@ApiTags('platform')
@Controller('platform')
export class PlatformStatusController {
  constructor(@Inject(AdminSettingsService) private readonly admin: AdminSettingsService) {}

  @Get('status')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Maintenance mode and which features are paused (no sign-in)' })
  @ApiZodResponse(200, platformStatusSchema, 'The status.')
  status() {
    return this.admin.status();
  }
}
