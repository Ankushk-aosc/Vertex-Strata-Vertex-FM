import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { TenantTransaction } from '../core/database';
import { ZodPipe } from '../core/validation';
import { ApiClientService } from './api-client.service';
import { IdentityFlowsService } from './identity-flows.service';
import { Public } from './public.decorator';
import { Permission } from './rbac/rbac';

const inviteRoleSchema = z
  .object({
    // platform_admin is not invitable: platform roles are never granted from inside a tenant (BACKEND_AUDIT S1).
    role: z.enum([
      'tenant_admin',
      'strata_manager',
      'strata_accountant',
      'committee_member',
      'owner',
      'occupier',
      'fm_manager',
      'fm_coordinator',
      'technician',
      'contractor',
      'fm_client',
      'auditor',
    ]),
    scopeType: z.enum(['tenant', 'scheme', 'lot', 'region', 'property', 'supplier', 'client']).default('tenant'),
    scopeId: z.string().uuid().nullable().optional(),
    approvalLimitCents: z.number().int().nonnegative().nullable().optional(),
  })
  .strict();

const createInviteSchema = z
  .object({
    email: z.string().trim().email(),
    name: z.string().trim().min(1).max(200),
    roles: z.array(inviteRoleSchema).min(1),
  })
  .strict();

const acceptInviteSchema = z.object({ token: z.string().trim().min(16) }).strict();

const createApiClientSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    kcClientId: z.string().trim().min(2).max(120),
    scopes: z.array(z.string().trim().min(1)).min(1),
    scopePropertyIds: z.array(z.string().uuid()).optional(),
  })
  .strict();

const homeRealmSchema = z.object({ email: z.string().trim().email() }).strict();

@Controller('identity')
export class IdentityFlowsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly flows: IdentityFlowsService,
    private readonly apiClients: ApiClientService,
  ) {}

  @Post('invites')
  @Permission('platform.user.manage')
  createInvite(@Body(new ZodPipe(createInviteSchema)) body: z.infer<typeof createInviteSchema>) {
    return this.tenantTx.run(() => this.flows.createInvite(body));
  }

  @Get('invites')
  @Permission('platform.user.manage')
  listInvites() {
    return this.tenantTx.run(() => this.flows.listInvites());
  }

  @Post('invites/accept')
  @Public()
  @HttpCode(200)
  acceptInvite(@Body(new ZodPipe(acceptInviteSchema)) body: z.infer<typeof acceptInviteSchema>) {
    return this.flows.acceptInvite(body.token);
  }

  @Post('api-clients')
  @Permission('platform.settings.manage')
  createApiClient(@Body(new ZodPipe(createApiClientSchema)) body: z.infer<typeof createApiClientSchema>) {
    return this.tenantTx.run(() => this.flows.createApiClient(body));
  }

  @Get('api-clients')
  @Permission('platform.settings.manage')
  listApiClients() {
    return this.tenantTx.run(() => this.flows.listApiClients());
  }

  @Post('api-clients/:id/revoke')
  @HttpCode(200)
  @Permission('platform.settings.manage')
  async revokeApiClient(@Param('id', ParseUUIDPipe) id: string) {
    const res = await this.tenantTx.run(() => this.flows.revokeApiClient(id));
    this.apiClients.forget?.(res.kcClientId);
    return res;
  }

  @Post('home-realm')
  @Public()
  @HttpCode(200)
  homeRealm(@Body(new ZodPipe(homeRealmSchema)) body: z.infer<typeof homeRealmSchema>) {
    return this.flows.homeRealm(body.email);
  }

  @Get('sessions-audit')
  @Permission('platform.audit.read')
  listSessionsAudit() {
    return this.tenantTx.run(() => this.flows.listSessionsAudit());
  }
}
