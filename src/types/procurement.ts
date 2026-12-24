export type DataSource = 'demo' | 'uploaded';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'SGD';

export type DocumentType =
  | 'PURCHASE_REQUISITION'
  | 'PURCHASE_ORDER'
  | 'GOODS_RECEIPT'
  | 'SERVICE_ENTRY_SHEET'
  | 'SUPPLIER_INVOICE'
  | 'VENDOR_QUOTATION'
  | 'CONTRACT'
  | 'UNKNOWN';

export type MatchStatus =
  | 'Matched'
  | 'Matched Within Tolerance'
  | 'Partial Match'
  | 'Exception Detected'
  | 'Missing Document'
  | 'Hold for Review';

export type ExceptionCategory =
  | 'Price Mismatch'
  | 'Quantity Mismatch'
  | 'Duplicate Invoice'
  | 'Missing Purchase Order'
  | 'Missing Goods Receipt'
  | 'Currency Inconsistency'
  | 'Incorrect Tax Calculation'
  | 'Supplier Discrepancy'
  | 'Contract Deviation';

export type ExceptionSeverity = 'Low' | 'Medium' | 'High' | 'Critical';

export type ExceptionStatus = 'Open' | 'Under Review' | 'Resolved' | 'Rejected';

export type ModuleKey =
  | 'dashboard'
  | 'documents'
  | 'matching'
  | 'quotations'
  | 'exceptions'
  | 'copilot'
  | 'communications'
  | 'analytics'
  | 'benchmarking'
  | 'settings';

export type MessageType =
  | 'Supplier Clarification'
  | 'Invoice Discrepancy Notification'
  | 'Quotation Request'
  | 'Delivery Follow-Up'
  | 'Commercial Negotiation'
  | 'Missing Document Request'
  | 'Payment Status Enquiry'
  | 'Internal Escalation';

export type CommunicationTone = 'Formal' | 'Collaborative' | 'Firm' | 'Urgent';

export interface ExternalErpRef {
  system?: 'SAP_S4HANA' | 'SAP_ARIBA' | 'ORACLE' | 'EXTERNAL_ERP';
  externalId?: string;
  companyCode?: string;
  syncedAt?: string;
}

export interface Supplier {
  id: string;
  name: string;
  code: string;
  category: string;
  email: string;
  phone: string;
  taxId: string;
  country: string;
  paymentTerms: string;
  rating: number; // 1-5 internal historical vendor rating
  dataSource: DataSource;
  erpRef?: ExternalErpRef;
}

export interface LineItem {
  id: string;
  lineNumber: number;
  itemCode?: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
  discountAmount?: number;
  taxRate?: number; // percentage e.g. 18 for 18%
  taxAmount?: number;
  lineTotal: number;
  confidence?: 'high' | 'medium' | 'low';
}

export interface ExtractedFieldMeta {
  field: string;
  status: 'confirmed' | 'uncertain' | 'missing';
  note?: string;
}

export interface ProcurementDocument {
  id: string;
  documentType: DocumentType;
  documentNumber: string;
  supplierId?: string;
  supplierName: string;
  supplierTaxId?: string;
  supplierEmail?: string;
  poReference?: string;
  grnReference?: string;
  rfqReference?: string;
  documentDate: string;
  dueDate?: string;
  currency: CurrencyCode;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  deliveryCharges?: number;
  totalAmount: number;
  paymentTerms?: string;
  deliveryTerms?: string;
  deliveryTimelineDays?: number;
  warrantyMonths?: number;
  category: string;
  lineItems: LineItem[];
  notes?: string;
  status: 'Draft' | 'Verified' | 'Needs Review';
  dataSource: DataSource;
  fieldFlags: ExtractedFieldMeta[];
  originalFile?: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    previewDataUrl?: string; // stored only if small enough for localStorage
    rawTextPreview?: string;
    uploadedAt: string;
  };
  extractionMetrics?: {
    modelUsed: string;
    extractionTimeMs: number;
    verifiedAt?: string;
    humanValidationTimeMs?: number;
    manuallyEditedFields?: number;
  };
  createdAt: string;
  updatedAt: string;
  erpRef?: ExternalErpRef;
}

export interface LineMatchComparison {
  lineNumber: number;
  description: string;
  poItemCode?: string;
  poQty: number;
  grnQty: number;
  previouslyInvoicedQty: number;
  invoiceQty: number;
  remainingReceivableQty: number;
  poUnitPrice: number;
  invoiceUnitPrice: number;
  priceDiff: number;
  priceDiffPercent: number;
  qtyDiffVsGrn: number;
  qtyDiffVsPo: number;
  poTaxAmount: number;
  invoiceTaxAmount: number;
  expectedLineTotal: number;
  invoicedLineTotal: number;
  supportedLineTotal: number;
  varianceAmount: number;
  issues: string[];
  withinTolerance: boolean;
}

export interface ReconciliationFinding {
  code: ExceptionCategory;
  severity: ExceptionSeverity;
  message: string;
  financialImpact: number;
  recommendedAction: string;
}

export interface ReconciliationRecord {
  id: string;
  poNumber?: string;
  poId?: string;
  grnIds: string[];
  grnNumbers: string[];
  invoiceId: string;
  invoiceNumber: string;
  supplierId?: string;
  supplierName: string;
  category: string;
  currency: CurrencyCode;
  poTotal: number;
  grnValue: number;
  invoiceTotal: number;
  supportedInvoiceValue: number;
  discrepancyAmount: number;
  potentialOverpayment: number;
  status: MatchStatus;
  findings: ReconciliationFinding[];
  lineComparisons: LineMatchComparison[];
  processingTimeMs: number;
  reconciledAt: string;
  dataSource: DataSource;
  humanDecision?: {
    decision: 'Approved' | 'Held' | 'Rejected' | 'Escalated';
    decidedBy: string;
    decidedAt: string;
    note?: string;
  };
  aiExplanation?: {
    summary: string;
    rootCauses: string[];
    recommendedActions: string[];
    generatedAt: string;
  };
}

export interface ExceptionActivityEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  fromStatus?: ExceptionStatus;
  toStatus?: ExceptionStatus;
  note?: string;
}

export interface ExceptionRecord {
  id: string;
  reconciliationId?: string;
  documentId: string;
  documentNumber: string;
  poNumber?: string;
  supplierName: string;
  category: string;
  exceptionCategory: ExceptionCategory;
  severity: ExceptionSeverity;
  currency: CurrencyCode;
  financialExposure: number;
  description: string;
  recommendedAction: string;
  owner: string;
  status: ExceptionStatus;
  resolutionNotes: string;
  createdAt: string;
  updatedAt: string;
  dataSource: DataSource;
  activityLog: ExceptionActivityEntry[];
}

export interface VendorQuotationEntry {
  id: string;
  rfqId: string;
  documentId?: string;
  supplierName: string;
  supplierEmail?: string;
  quotationNumber: string;
  quotationDate: string;
  currency: CurrencyCode;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  deliveryCharges: number;
  totalQuotedValue: number;
  deliveryTimelineDays: number | null;
  paymentTerms: string | null;
  paymentTermsNetDays: number | null;
  warrantyMonths: number | null;
  technicalCompliance: 'Compliant' | 'Partial' | 'Non-Compliant' | 'Unverified';
  technicalScore: number | null; // 0-100 user verified
  commercialConditions: string;
  lineItems: LineItem[];
  uncertainFields: string[];
  deviations: string[];
  dataSource: DataSource;
  approvedForAward?: boolean;
}

export interface EvaluationWeights {
  totalCost: number; // %
  deliveryTime: number; // %
  paymentTerms: number; // %
  warranty: number; // %
  technicalCompliance: number; // %
}

export interface RfqComparison {
  id: string;
  rfqNumber: string;
  title: string;
  category: string;
  currency: CurrencyCode;
  requirementSummary: string;
  targetBudget: number;
  createdAt: string;
  weights: EvaluationWeights;
  quotations: VendorQuotationEntry[];
  aiEvaluation?: {
    summary: string;
    commercialDeviations: string[];
    negotiationPoints: string[];
    cautionNotes: string[];
    generatedAt: string;
  };
  humanApprovedSupplierId?: string;
  humanApprovalNote?: string;
  dataSource: DataSource;
}

export interface MatchingTolerances {
  priceVariancePercent: number;
  quantityVariancePercent: number;
  taxToleranceAmount: number;
  roundingToleranceAmount: number;
  requireGoodsReceipt: boolean;
  flagDuplicateWindowDays: number;
}

export interface BenchmarkEntry {
  id: string;
  documentId?: string;
  documentLabel: string;
  documentType: DocumentType;
  dataSource: DataSource;
  extractionTimeMs: number | null;
  reconciliationTimeMs: number | null;
  humanValidationTimeMs: number | null;
  totalFieldsChecked: number;
  accurateFields: number;
  discrepanciesExpected: number | null;
  discrepanciesDetected: number | null;
  recordedAt: string;
  notes?: string;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Array<{
    documentNumber: string;
    documentType: string;
    reason: string;
    targetModule?: ModuleKey;
    targetId?: string;
  }>;
  timestamp: string;
  error?: boolean;
}

export interface CommunicationDraft {
  id: string;
  messageType: MessageType;
  tone: CommunicationTone;
  recipientName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  referenceDocNumber: string;
  createdAt: string;
}

export interface AppSettings {
  organizationName: string;
  organizationEntity: string;
  defaultCurrency: CurrencyCode;
  theme: 'light' | 'dark';
  tolerances: MatchingTolerances;
  defaultEvaluationWeights: EvaluationWeights;
  manualBaselineMinutesPerDoc: number | null;
  aiPreferences: {
    autoExplainExceptions: boolean;
    includeCitations: boolean;
    cautiousConfidenceMode: boolean;
  };
  erpIntegration: {
    mode: 'standalone' | 'sap_s4hana_planned' | 'sap_ariba_planned';
    companyCode: string;
  };
}

export interface ProcureIQState {
  version: number;
  demoModeActive: boolean;
  dataFilter: 'all' | 'demo' | 'uploaded';
  suppliers: Supplier[];
  documents: ProcurementDocument[];
  reconciliations: ReconciliationRecord[];
  exceptions: ExceptionRecord[];
  rfqs: RfqComparison[];
  benchmarks: BenchmarkEntry[];
  communications: CommunicationDraft[];
  copilotHistory: CopilotMessage[];
  settings: AppSettings;
}
