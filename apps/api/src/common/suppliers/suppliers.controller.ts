/**
 * Suppliers & compliance API (docs/07-api/API_CATALOG.md rows 39–42). GET /suppliers/{id}/assignability is added
 * for the BR-FM-07 gate check (consumed by WO assignment from VX-043; flagged as an addition in Plane).
 */
import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { StepUpMfa } from '../../auth/mfa';
import { Permission } from '../../auth/rbac/rbac';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { type ListSpec, applyFilters, parseListQuery } from '../../core/list-query';
import { listPage } from '../../core/pagination';
import { ZodPipe } from '../../core/validation';
import { ApprovalsModule } from '../approvals/approvals.controller';
import { SuppliersService, supplierDto, ComplianceExpiryJob } from './suppliers.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)').refine((d) => !Number.isNaN(Date.parse(d)), 'must be a valid date');
const trades = z.array(z.string().regex(/^[a-z_]{2,30}$/)).max(20);
const supplierSchema = z.object({ name: z.string().min(1).max(200), taxId: z.string().regex(/^\d{11}$/, 'must be an 11-digit ABN').optional(), trades: trades.optional(), email: z.string().email().max(254).optional(), phone: z.string().max(30).optional(), address: z.record(z.string().max(30), z.string().max(200)).optional() }).strict();
const supplierPatch = z.object({ name: z.string().min(1).max(200).optional(), trades: trades.optional(), email: z.string().email().max(254).nullable().optional(), phone: z.string().max(30).nullable().optional(), address: z.record(z.string().max(30), z.string().max(200)).nullable().optional(), status: z.enum(['active', 'inactive']).optional() }).strict();
const bankSchema = z.object({ bsb: z.string().regex(/^\d{3}-?\d{3}$/), accountNo: z.string().regex(/^\d{4,12}$/), accountName: z.string().min(1).max(100) }).strict();
const recordSchema = z.object({ typeCode: z.string().regex(/^[A-Z_]{2,40}$/), number: z.string().max(60).optional(), issuer: z.string().max(120).optional(), coverCents: z.number().int().min(0).optional(), issueDate: date.optional(), expiryDate: date.optional(), documentId: z.string().uuid().optional() }).strict();
const assignQuery = z.object({ propertyId: z.string().uuid(), date }).strict();

const supplierSpec: ListSpec = {
  filters: { complianceStatus: { column: 'compliance_status', type: 'text' }, status: { column: 'status', type: 'text' } },
  sortable: { name: { column: 'name', type: 'text' } },
  defaultSort: 'name',
  search: true,
};

@Controller()
export class SuppliersController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly suppliers: SuppliersService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('suppliers')
  @Permission('supplier.manage')
  create(@Body(new ZodPipe(supplierSchema)) body: z.infer<typeof supplierSchema>) {
    return this.tenantTx.run(() => this.suppliers.create(body));
  }

  @Get('suppliers')
  @Permission('supplier.manage')
  list(@Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, supplierSpec);
    return this.tenantTx.run(async (tx) => {
      let qb = applyFilters(this.suppliers.listQuery(), list, supplierSpec);
      if (list.q) qb = qb.where('name', 'ilike', `%${list.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
      const page = await listPage(qb, list, { secret: this.config.CURSOR_SECRET, tx });
      return { ...page, data: page.data.map(supplierDto) };
    });
  }

  @Get('suppliers/:id')
  @Permission('supplier.manage')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => supplierDto(await this.suppliers.get(id)));
  }

  @Patch('suppliers/:id')
  @Permission('supplier.manage')
  patch(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(supplierPatch)) body: z.infer<typeof supplierPatch>) {
    return this.tenantTx.run(() => this.suppliers.update(id, body));
  }

  @Put('suppliers/:id/bank-details')
  @Permission('supplier.manage')
  @StepUpMfa()
  bank(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(bankSchema)) body: z.infer<typeof bankSchema>) {
    return this.tenantTx.run(() => this.suppliers.setBankDetails(id, body));
  }

  @Get('suppliers/:id/compliance-records')
  @Permission('supplier.compliance.upload')
  records(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.suppliers.records(id) }));
  }

  @Post('suppliers/:id/compliance-records')
  @Permission('supplier.compliance.upload')
  addRecord(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(recordSchema)) body: z.infer<typeof recordSchema>) {
    return this.tenantTx.run(() => this.suppliers.addRecord(id, body));
  }

  @Post('compliance-records/:id/verify')
  @HttpCode(200)
  @Permission('supplier.compliance.verify')
  verify(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.suppliers.decide(id, 'verified'));
  }

  @Post('compliance-records/:id/reject')
  @HttpCode(200)
  @Permission('supplier.compliance.verify')
  reject(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.suppliers.decide(id, 'rejected'));
  }

  @Get('suppliers/:id/assignability')
  @Permission('fm.workorder.assign')
  assignability(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(assignQuery)) q: z.infer<typeof assignQuery>) {
    return this.tenantTx.run(() => this.suppliers.evaluate(id, { propertyId: q.propertyId, date: q.date }));
  }
}

@Module({ imports: [ApprovalsModule], controllers: [SuppliersController], providers: [SuppliersService, ComplianceExpiryJob], exports: [SuppliersService, ComplianceExpiryJob] })
export class SuppliersModule {}
