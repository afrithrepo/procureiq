import { z } from 'zod';

export const DocumentTypeEnum = z.enum([
  'PURCHASE_REQUISITION',
  'PURCHASE_ORDER',
  'GOODS_RECEIPT',
  'SERVICE_ENTRY_SHEET',
  'SUPPLIER_INVOICE',
  'VENDOR_QUOTATION',
  'CONTRACT',
  'UNKNOWN',
]);

export const CurrencyEnum = z.enum(['INR', 'USD', 'EUR', 'GBP', 'SGD']);

export const ExtractedLineItemSchema = z.object({
  lineNumber: z.number().int().positive().default(1),
  itemCode: z.string().nullable().optional(),
  description: z.string().default('Unspecified item'),
  unit: z.string().default('EA'),
  quantity: z.number().nonnegative().default(0),
  unitPrice: z.number().nonnegative().default(0),
  discountPercent: z.number().nonnegative().nullable().optional(),
  discountAmount: z.number().nonnegative().nullable().optional(),
  taxRate: z.number().nonnegative().nullable().optional(),
  taxAmount: z.number().nonnegative().nullable().optional(),
  lineTotal: z.number().nonnegative().default(0),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});

export const ExtractedFieldFlagSchema = z.object({
  field: z.string(),
  status: z.enum(['confirmed', 'uncertain', 'missing']),
  note: z.string().nullable().optional(),
});

export const ExtractedDocumentSchema = z.object({
  documentType: DocumentTypeEnum.default('UNKNOWN'),
  documentNumber: z.string().nullable().optional(),
  supplierName: z.string().nullable().optional(),
  supplierTaxId: z.string().nullable().optional(),
  supplierEmail: z.string().nullable().optional(),
  poReference: z.string().nullable().optional(),
  grnReference: z.string().nullable().optional(),
  rfqReference: z.string().nullable().optional(),
  documentDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  currency: CurrencyEnum.nullable().optional(),
  subtotal: z.number().nonnegative().nullable().optional(),
  discountTotal: z.number().nonnegative().nullable().optional(),
  taxTotal: z.number().nonnegative().nullable().optional(),
  deliveryCharges: z.number().nonnegative().nullable().optional(),
  totalAmount: z.number().nonnegative().nullable().optional(),
  paymentTerms: z.string().nullable().optional(),
  deliveryTerms: z.string().nullable().optional(),
  deliveryTimelineDays: z.number().nonnegative().nullable().optional(),
  warrantyMonths: z.number().nonnegative().nullable().optional(),
  category: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  lineItems: z.array(ExtractedLineItemSchema).default([]),
  fieldFlags: z.array(ExtractedFieldFlagSchema).default([]),
});

export const ReconciliationExplainSchema = z.object({
  summary: z.string(),
  rootCauses: z.array(z.string()).default([]),
  recommendedActions: z.array(z.string()).default([]),
});

export const QuotationEvaluateSchema = z.object({
  summary: z.string(),
  commercialDeviations: z.array(z.string()).default([]),
  negotiationPoints: z.array(z.string()).default([]),
  cautionNotes: z.array(z.string()).default([]),
});

export const CopilotCitationSchema = z.object({
  documentNumber: z.string(),
  documentType: z.string(),
  reason: z.string(),
});

export const CopilotResponseSchema = z.object({
  answer: z.string(),
  citations: z.array(CopilotCitationSchema).default([]),
});

export const CommunicationDraftSchema = z.object({
  subject: z.string(),
  body: z.string(),
});

export const ExplainRequestBodySchema = z.object({
  reconciliation: z.object({
    invoiceNumber: z.string(),
    poNumber: z.string().optional(),
    grnNumbers: z.array(z.string()).default([]),
    supplierName: z.string(),
    currency: z.string(),
    poTotal: z.number(),
    grnValue: z.number(),
    invoiceTotal: z.number(),
    supportedInvoiceValue: z.number(),
    discrepancyAmount: z.number(),
    potentialOverpayment: z.number(),
    status: z.string(),
    findings: z.array(z.object({
      code: z.string(),
      severity: z.string(),
      message: z.string(),
      financialImpact: z.number(),
      recommendedAction: z.string(),
    })),
    lineComparisons: z.array(z.record(z.string(), z.unknown())).optional(),
  }),
});

export const EvaluateRfqBodySchema = z.object({
  rfqNumber: z.string(),
  title: z.string(),
  currency: z.string(),
  requirementSummary: z.string(),
  targetBudget: z.number(),
  weights: z.record(z.string(), z.number()),
  evaluatedQuotations: z.array(z.record(z.string(), z.unknown())),
});

export const CopilotChatBodySchema = z.object({
  question: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      })
    )
    .max(12)
    .default([]),
  contextSummary: z.object({
    metrics: z.record(z.string(), z.unknown()),
    documents: z.array(z.record(z.string(), z.unknown())).max(120),
    reconciliations: z.array(z.record(z.string(), z.unknown())).max(100),
    exceptions: z.array(z.record(z.string(), z.unknown())).max(100),
    rfqs: z.array(z.record(z.string(), z.unknown())).max(20),
  }),
});

export const CommunicationRequestBodySchema = z.object({
  messageType: z.string().min(1).max(100),
  tone: z.enum(['Formal', 'Collaborative', 'Firm', 'Urgent']),
  recipientName: z.string().min(1).max(200),
  organizationName: z.string().min(1).max(200),
  referenceDocNumber: z.string().min(1).max(120),
  recordContext: z.record(z.string(), z.unknown()),
  additionalNotes: z.string().max(1500).optional(),
});
