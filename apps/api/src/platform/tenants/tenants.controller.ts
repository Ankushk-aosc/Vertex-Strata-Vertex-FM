import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { ZodPipe } from '../../core/validation';
import { type TenantStatus, TenantsService } from './tenants.service';

const createTenantSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    slug: z.string().trim().regex(/^[a-z0-9-]+$/).min(2).max(64),
    products: z.array(z.enum(['strata', 'fm'])).min(1),
    timezone: z.string().trim().min(1).max(64).optional(),
    currency: z.string().trim().length(3).optional(),
    locale: z.string().trim().min(2).max(16).optional(),
    jurisdiction: z.string().trim().min(2).max(16).optional(),
    status: z.enum(['provisioning', 'active']).optional(),
    settings: z.record(z.unknown()).optional(),
  })
  .strict();

const updateTenantSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    products: z.array(z.enum(['strata', 'fm'])).min(1).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    currency: z.string().trim().length(3).optional(),
    locale: z.string().trim().min(2).max(16).optional(),
    jurisdiction: z.string().trim().min(2).max(16).optional(),
    settings: z.record(z.unknown()).optional(),
  })
  .strict();

const transitionSchema = z
  .object({
    to: z.enum(['provisioning', 'active', 'suspended', 'offboarding', 'deleted']),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

@Controller('platform/tenants')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  @Permission('platform.tenant.manage')
  list(@Query('status') status?: TenantStatus) {
    return this.tenants.list(status);
  }

  @Post()
  @Permission('platform.tenant.manage')
  create(@Body(new ZodPipe(createTenantSchema)) body: z.infer<typeof createTenantSchema>) {
    return this.tenants.create(body);
  }

  @Get(':id')
  @Permission('platform.tenant.manage')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.get(id);
  }

  @Patch(':id')
  @Permission('platform.tenant.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateTenantSchema)) body: z.infer<typeof updateTenantSchema>) {
    return this.tenants.update(id, body);
  }

  @Post(':id/transitions')
  @HttpCode(200)
  @Permission('platform.tenant.manage')
  transition(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(transitionSchema)) body: z.infer<typeof transitionSchema>) {
    return this.tenants.transition(id, body.to, body.reason);
  }

  @Get(':id/export')
  @Permission('platform.tenant.manage')
  exportSummary(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.exportSummary(id);
  }
}

@Module({ controllers: [TenantsController], providers: [TenantsService], exports: [TenantsService] })
export class TenantsModule {}
