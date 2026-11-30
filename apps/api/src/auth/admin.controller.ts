/**
 * SEC-19 tenant administration routes (see admin.service.ts for the rules):
 *   GET  /identity/members                              platform.user.manage
 *   GET  /identity/members/{membershipId}               platform.user.manage
 *   PUT  /identity/members/{membershipId}/roles         platform.user.manage
 *   POST /identity/members/{membershipId}/deactivate    platform.user.manage
 *   POST /identity/members/{membershipId}/reactivate    platform.user.manage
 *   GET  /roles                                         platform.user.manage
 *   GET  /tenant/settings, PATCH /tenant/settings       platform.settings.manage
 *   GET  /audit-events                                  platform.audit.read
 */
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { TenantTransaction } from '../core/database';
import { Errors } from '../core/errors';
import { parseListQuery } from '../core/list-query';
import { ZodPipe } from '../core/validation';
import { AUDIT_SPEC, AdminService, MEMBER_SPEC } from './admin.service';
import { inviteRoleSchema } from './identity-flows.controller';
import { Permission } from './rbac/rbac';

const replaceRolesSchema = z.object({ roles: z.array(inviteRoleSchema).max(50) }).strict();
const settingsPatch = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    locale: z.string().trim().regex(/^[a-z]{2}(-[A-Z]{2})?$/, 'a locale such as en-AU').optional(),
    branding: z
      .object({
        primaryColour: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'a hex colour such as #1F3A5F').nullable().optional(),
        logoDocumentId: z.string().uuid().nullable().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'nothing to change' });

/** Pulls out the non-list query keys before the shared list parser sees them. */
function split(query: Record<string, unknown>, keys: string[]) {
  const rest = { ...query };
  const picked: Record<string, string | undefined> = {};
  for (const k of keys) {
    const v = rest[k];
    delete rest[k];
    picked[k] = typeof v === 'string' ? v : undefined;
  }
  return { rest, picked };
}

@Controller()
export class AdminController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly admin: AdminService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('identity/members')
  @Permission('platform.user.manage')
  listMembers(@Query() query: Record<string, unknown>) {
    const { rest, picked } = split(query, ['status']);
    if (picked.status !== undefined && !['active', 'deactivated'].includes(picked.status)) throw Errors.validation([{ path: '/query/status', code: 'INVALID_VALUE', message: 'must be active or deactivated' }]);
    const list = parseListQuery(rest, MEMBER_SPEC);
    return this.tenantTx.run(() => this.admin.listMembers(list, this.config.CURSOR_SECRET, picked.status));
  }

  @Get('identity/members/:membershipId')
  @Permission('platform.user.manage')
  getMember(@Param('membershipId', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.admin.getMember(id));
  }

  @Put('identity/members/:membershipId/roles')
  @Permission('platform.user.manage')
  replaceRoles(@Param('membershipId', ParseUUIDPipe) id: string, @Body(new ZodPipe(replaceRolesSchema)) body: z.infer<typeof replaceRolesSchema>) {
    return this.tenantTx.run(() => this.admin.replaceRoles(id, body.roles));
  }

  @Post('identity/members/:membershipId/deactivate')
  @Permission('platform.user.manage')
  @HttpCode(200)
  deactivate(@Param('membershipId', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.admin.setStatus(id, 'deactivated'));
  }

  @Post('identity/members/:membershipId/reactivate')
  @Permission('platform.user.manage')
  @HttpCode(200)
  reactivate(@Param('membershipId', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.admin.setStatus(id, 'active'));
  }

  @Get('roles')
  @Permission('platform.user.manage')
  roles() {
    return this.admin.roleCatalogue();
  }

  @Get('tenant/settings')
  @Permission('platform.settings.manage')
  getSettings() {
    return this.tenantTx.run(() => this.admin.getSettings());
  }

  @Patch('tenant/settings')
  @Permission('platform.settings.manage')
  updateSettings(@Body(new ZodPipe(settingsPatch)) body: z.infer<typeof settingsPatch>) {
    return this.tenantTx.run(() => this.admin.updateSettings(body));
  }

  @Get('audit-events')
  @Permission('platform.audit.read')
  audit(@Query() query: Record<string, unknown>) {
    const { rest, picked } = split(query, ['from', 'to']);
    const bad = (['from', 'to'] as const).filter((k) => picked[k] !== undefined && Number.isNaN(Date.parse(picked[k]!)));
    if (bad.length) throw Errors.validation(bad.map((k) => ({ path: `/query/${k}`, code: 'INVALID_VALUE', message: 'must be a date-time' })));
    if (picked.from && picked.to && Date.parse(picked.to) < Date.parse(picked.from)) throw Errors.validation([{ path: '/query/to', code: 'INVALID_VALUE', message: 'must not be before from' }]);
    const list = parseListQuery(rest, AUDIT_SPEC);
    return this.tenantTx.run(() => this.admin.listAudit(list, this.config.CURSOR_SECRET, { from: picked.from, to: picked.to }));
  }
}
