import { z } from 'zod';

export const schemeFormSchema = z.object({
  name: z.string().min(2, 'Scheme name is required'),
  registrationNo: z.string().min(2, 'Registration number (e.g. SP12345) is required'),
  jurisdiction: z.enum(['NSW', 'VIC', 'QLD', 'WA', 'SA', 'ACT', 'TAS', 'NT']),
  address: z.string().min(5, 'Full street address is required'),
  fyStartMonth: z.number().min(1).max(12).default(7),
  levyFrequency: z.enum(['monthly', 'quarterly', 'bi-annual', 'annual']),
  firstDueDate: z.string().min(1, 'First due date is required'),
  gstRegistered: z.boolean().default(true),
});

export const lotFormSchema = z.object({
  lotNumber: z.number().int().min(1, 'Lot number must be at least 1'),
  unitLabel: z.string().min(1, 'Unit label is required'),
  floor: z.string().optional(),
  building: z.string().optional(),
  entitlement: z.number().min(1, 'Entitlement must be >= 1'),
  type: z.enum(['residential', 'commercial', 'parking', 'utility']),
});

export const ownershipTransferSchema = z.object({
  lotId: z.string().min(1, 'Lot is required'),
  newOwnerName: z.string().min(2, 'New owner name is required'),
  newOwnerEmail: z.string().email('Valid email is required'),
  newOwnerPhone: z.string().min(8, 'Phone number is required'),
  validFrom: z.string().min(1, 'Transfer date is required'),
  sharePct: z.number().min(1).max(100).default(100),
  type: z.enum(['transfer_sale', 'inheritance', 'corporate_change']),
});

export const budgetLineSchema = z.object({
  fund: z.enum(['administrative', 'capital_works', 'reserve']),
  accountCode: z.string().min(1, 'Account is required'),
  amountCents: z.number().min(0, 'Amount must be >= 0'),
  note: z.string().optional(),
});

export const sundryChargeSchema = z.object({
  lotId: z.string().min(1, 'Lot or Debtor is required'),
  accountCode: z.string().min(1, 'Account code is required'),
  fund: z.enum(['administrative', 'capital_works']),
  amountCents: z.number().min(1, 'Amount must be > 0'),
  dueDate: z.string().min(1, 'Due date is required'),
  description: z.string().min(3, 'Description is required'),
});

export const quickReceiptSchema = z.object({
  lotId: z.string().min(1, 'Select a lot or search by CRN'),
  amountCents: z.number().min(1, 'Amount must be > 0'),
  method: z.enum(['EFT', 'DEFT', 'BPay', 'CreditCard', 'Cheque']),
  date: z.string().min(1, 'Receipt date is required'),
  reference: z.string().min(2, 'Payment reference is required'),
});

export const supplierInvoiceCodingSchema = z.object({
  supplierId: z.string().min(1, 'Supplier is required'),
  schemeId: z.string().min(1, 'Scheme is required'),
  invoiceNo: z.string().min(1, 'Invoice number is required'),
  invoiceDate: z.string().min(1, 'Invoice date is required'),
  dueDate: z.string().min(1, 'Due date is required'),
  amountCents: z.number().min(1, 'Amount is required'),
  gstCents: z.number().min(0, 'GST amount cannot be negative'),
  fund: z.enum(['administrative', 'capital_works']),
  accountCode: z.string().min(1, 'GL Account code is required'),
  workOrderId: z.string().optional(),
}).refine(data => data.gstCents <= data.amountCents, {
  message: 'GST cannot exceed total invoice amount',
  path: ['gstCents'],
});

export const serviceRequestSchema = z.object({
  propertyOrLot: z.string().min(1, 'Property or lot is required'),
  location: z.string().optional(),
  category: z.string().min(1, 'Category is required'),
  description: z.string().min(10, 'Please provide at least 10 characters describing the issue'),
  accessConsent: z.boolean().default(true),
  photos: z.array(z.string()).max(5, 'Maximum 5 photos allowed').optional(),
});

export const workOrderSchema = z.object({
  propertyId: z.string().min(1, 'Property is required'),
  assetId: z.string().optional(),
  priority: z.enum(['P1', 'P2', 'P3', 'P4']),
  category: z.string().min(1, 'Category is required'),
  assigneeType: z.enum(['technician', 'contractor']),
  assigneeId: z.string().min(1, 'Assignee is required'),
  nteAmountCents: z.number().min(0, 'NTE must be >= 0'),
  description: z.string().min(5, 'Description is required'),
});

export const assetSchema = z.object({
  propertyId: z.string().min(1, 'Property is required'),
  locationId: z.string().min(1, 'Location is required'),
  type: z.enum(['HVAC', 'Lift', 'Fire Safety', 'Electrical', 'Plumbing', 'Security']),
  code: z.string().min(2, 'Asset code is required and must be unique'),
  name: z.string().min(2, 'Asset name is required'),
  make: z.string().optional(),
  model: z.string().optional(),
  serial: z.string().optional(),
  condition: z.enum(['excellent', 'good', 'fair', 'poor', 'critical']),
  criticality: z.enum(['low', 'medium', 'high', 'critical']),
  replacementCostCents: z.number().min(0),
  warrantyExpiry: z.string().optional(),
});
