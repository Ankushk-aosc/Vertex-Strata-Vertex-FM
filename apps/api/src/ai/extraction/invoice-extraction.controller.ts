/**
 * Invoice Extraction Controller (FX-12; API_CATALOG.md "AI / POST /ai/extractions").
 * Allows strata accountants and managers to trigger AI extraction on uploaded invoices,
 * review confidence scores, and confirm financial coding into strata.supplier_invoices.
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { InvoiceExtractionService } from './invoice-extraction.service';
import {
  confirmExtractionSchema,
  triggerExtractionSchema,
  uploadInvoicePdfSchema,
} from './invoice-extraction.schema';

@Controller('ai/extractions')
export class InvoiceExtractionController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly extractionService: InvoiceExtractionService,
  ) {}

  @Post('upload')
  @Permission('strata.invoice.code')
  upload(@Body(new ZodPipe(uploadInvoicePdfSchema)) body: z.infer<typeof uploadInvoicePdfSchema>) {
    return this.tenantTx.run(() => this.extractionService.uploadInvoicePdf(body));
  }

  @Post()
  @Permission('strata.invoice.code')
  extract(@Body(new ZodPipe(triggerExtractionSchema)) body: z.infer<typeof triggerExtractionSchema>) {
    return this.tenantTx.run(() => this.extractionService.extractFromDocument(body.documentId, body.schemeId));
  }

  @Get(':id')
  @Permission('strata.invoice.code')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.extractionService.getExtraction(id));
  }

  @Post(':id/confirm')
  @Permission('strata.invoice.code')
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(confirmExtractionSchema)) body: z.infer<typeof confirmExtractionSchema>,
  ) {
    return this.tenantTx.run(() => this.extractionService.confirmExtraction(id, body));
  }
}
