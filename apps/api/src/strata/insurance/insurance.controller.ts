/**
 * Strata insurance & compliance register API (BACKEND_AUDIT M5; F-ST-14, WF-27; docs/07-api/API_CATALOG.md,
 * OPENAPI.yaml). Every route needs strata.insurance.manage (strata manager and accountant; the auditor holds it read
 * only, so the guard refuses its writes). Rules are in InsuranceService.
 */
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { COMPLIANCE_STATUSES, InsuranceService, POLICY_STATUSES } from './insurance.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)');
const text = (max: number) => z.string().trim().min(1).max(max);
const cents = z.number().int().min(0).max(1e13);
const notes = z.string().max(2000);

const policyFields = {
  insurer: text(200),
  policyNo: text(100),
  type: text(100),
  sumInsuredCents: cents.nullable().optional(),
  premiumCents: cents.nullable().optional(),
  startDate: date,
  endDate: date,
  documentId: z.string().uuid().nullable().optional(),
  notes: notes.nullable().optional(),
};
const policySchema = z.object(policyFields).strict();
const policyPatch = z
  .object(policyFields)
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'nothing to change');
const renewSchema = z
  .object({
    insurer: policyFields.insurer.optional(),
    policyNo: policyFields.policyNo,
    type: policyFields.type.optional(),
    sumInsuredCents: policyFields.sumInsuredCents,
    premiumCents: policyFields.premiumCents,
    startDate: date.optional(),
    endDate: date,
    documentId: z.string().uuid().optional(),
    notes: notes.optional(),
  })
  .strict();
const itemFields = { type: text(200), dueDate: date, documentId: z.string().uuid().nullable().optional(), notes: notes.nullable().optional() };
const itemSchema = z.object(itemFields).strict();
const itemPatch = z
  .object(itemFields)
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'nothing to change');
const completeSchema = z.object({ documentId: z.string().uuid().optional(), notes: notes.optional(), nextDueDate: date.optional() }).strict();
const policyQuery = z.object({ status: z.enum(POLICY_STATUSES as [string, ...string[]]).optional(), schemeId: z.string().uuid().optional() }).strict();
const itemQuery = z.object({ status: z.enum(COMPLIANCE_STATUSES as [string, ...string[]]).optional(), schemeId: z.string().uuid().optional() }).strict();

@Controller('strata')
export class InsuranceController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly insurance: InsuranceService,
  ) {}

  // ---------------------------------------------------------------------------------------------- policies

  @Get('schemes/:id/insurance-policies')
  @Permission('strata.insurance.manage')
  listPolicies(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.insurance.listPolicies(id));
  }

  @Post('schemes/:id/insurance-policies')
  @Permission('strata.insurance.manage')
  createPolicy(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(policySchema)) body: z.infer<typeof policySchema>) {
    return this.tenantTx.run(() => this.insurance.createPolicy(id, body));
  }

  @Get('insurance-policies')
  @Permission('strata.insurance.manage')
  register(@Query(new ZodPipe(policyQuery)) q: z.infer<typeof policyQuery>) {
    return this.tenantTx.run(() => this.insurance.register(q as Parameters<InsuranceService['register']>[0]));
  }

  @Get('insurance-policies/:id')
  @Permission('strata.insurance.manage')
  getPolicy(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.insurance.getPolicy(id));
  }

  @Patch('insurance-policies/:id')
  @Permission('strata.insurance.manage')
  updatePolicy(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(policyPatch)) body: z.infer<typeof policyPatch>) {
    return this.tenantTx.run(() => this.insurance.updatePolicy(id, body));
  }

  @Post('insurance-policies/:id/renew')
  @Permission('strata.insurance.manage')
  renew(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(renewSchema)) body: z.infer<typeof renewSchema>) {
    return this.tenantTx.run(() => this.insurance.renewPolicy(id, body));
  }

  // -------------------------------------------------------------------------------------------- compliance

  @Get('schemes/:id/compliance-items')
  @Permission('strata.insurance.manage')
  listItems(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.insurance.listItems(id));
  }

  @Post('schemes/:id/compliance-items')
  @Permission('strata.insurance.manage')
  createItem(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(itemSchema)) body: z.infer<typeof itemSchema>) {
    return this.tenantTx.run(() => this.insurance.createItem(id, body));
  }

  @Get('compliance-items')
  @Permission('strata.insurance.manage')
  itemRegister(@Query(new ZodPipe(itemQuery)) q: z.infer<typeof itemQuery>) {
    return this.tenantTx.run(() => this.insurance.itemRegister(q as Parameters<InsuranceService['itemRegister']>[0]));
  }

  @Get('compliance-items/:id')
  @Permission('strata.insurance.manage')
  getItem(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.insurance.getItem(id));
  }

  @Patch('compliance-items/:id')
  @Permission('strata.insurance.manage')
  updateItem(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(itemPatch)) body: z.infer<typeof itemPatch>) {
    return this.tenantTx.run(() => this.insurance.updateItem(id, body));
  }

  @Post('compliance-items/:id/complete')
  @HttpCode(200)
  @Permission('strata.insurance.manage')
  complete(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(completeSchema)) body: z.infer<typeof completeSchema>) {
    return this.tenantTx.run(() => this.insurance.completeItem(id, body));
  }
}
