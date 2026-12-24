import type {
  AppSettings,
  BenchmarkEntry,
  LineItem,
  ProcurementDocument,
  ProcureIQState,
  RfqComparison,
  Supplier,
} from '../types/procurement.ts';
import { addMoney, calcLineNet, mulMoney, roundMoney } from '../lib/money.ts';
import { runAllReconciliations, syncExceptionsFromReconciliations } from '../lib/reconciliation.ts';

export const DEFAULT_SETTINGS: AppSettings = {
  organizationName: 'Meridian Industrial Holdings Pvt. Ltd.',
  organizationEntity: 'India Operations — HQ Bengaluru',
  defaultCurrency: 'INR',
  theme: 'light',
  tolerances: {
    priceVariancePercent: 1.5,
    quantityVariancePercent: 1.0,
    taxToleranceAmount: 5,
    roundingToleranceAmount: 2,
    requireGoodsReceipt: true,
    flagDuplicateWindowDays: 45,
  },
  defaultEvaluationWeights: {
    totalCost: 40,
    deliveryTime: 20,
    paymentTerms: 15,
    warranty: 10,
    technicalCompliance: 15,
  },
  manualBaselineMinutesPerDoc: null,
  aiPreferences: {
    autoExplainExceptions: true,
    includeCitations: true,
    cautiousConfidenceMode: true,
  },
  erpIntegration: {
    mode: 'standalone',
    companyCode: 'IN10',
  },
};

function makeLine(
  lineNumber: number,
  itemCode: string,
  description: string,
  unit: string,
  quantity: number,
  unitPrice: number,
  taxRate = 18,
  discountPercent = 0,
  explicitTax?: number
): LineItem {
  const net = calcLineNet(quantity, unitPrice, discountPercent);
  const taxAmount = explicitTax !== undefined ? roundMoney(explicitTax) : mulMoney(net, taxRate / 100);
  const discountAmount = discountPercent > 0 ? mulMoney(mulMoney(quantity, unitPrice), discountPercent / 100) : 0;
  return {
    id: `li-${lineNumber}-${itemCode}`,
    lineNumber,
    itemCode,
    description,
    unit,
    quantity,
    unitPrice,
    discountPercent,
    discountAmount,
    taxRate,
    taxAmount,
    lineTotal: addMoney(net, taxAmount),
    confidence: 'high',
  };
}

function totalsFromLines(lines: LineItem[], deliveryCharges = 0) {
  const subtotal = lines.reduce((acc, l) => addMoney(acc, mulMoney(l.quantity, l.unitPrice)), 0);
  const discountTotal = lines.reduce((acc, l) => addMoney(acc, l.discountAmount ?? 0), 0);
  const taxTotal = lines.reduce((acc, l) => addMoney(acc, l.taxAmount ?? 0), 0);
  const totalAmount = addMoney(subtotal - discountTotal, taxTotal, deliveryCharges);
  return { subtotal, discountTotal, taxTotal, totalAmount };
}

export function buildDemoState(): ProcureIQState {
  const suppliers: Supplier[] = [
    { id: 'sup-01', code: 'VND-1001', name: 'Apex Industrial Valves Pvt. Ltd.', category: 'Mechanical Components', email: 'ar@apexvalves.example', phone: '+91-80-4010-1101', taxId: '29AABCA1234F1Z5', country: 'India', paymentTerms: 'Net 30', rating: 4.4, dataSource: 'demo' },
    { id: 'sup-02', code: 'VND-1002', name: 'Bharat Precision Bearings Ltd.', category: 'Mechanical Components', email: 'billing@bharatbearings.example', phone: '+91-22-4120-2204', taxId: '27AADCB2345G1Z2', country: 'India', paymentTerms: 'Net 45', rating: 4.7, dataSource: 'demo' },
    { id: 'sup-03', code: 'VND-1003', name: 'Deccan Automation Systems', category: 'Electronics & Automation', email: 'accounts@deccanauto.example', phone: '+91-40-4455-3309', taxId: '36AAECD3456H1Z8', country: 'India', paymentTerms: 'Net 30', rating: 4.2, dataSource: 'demo' },
    { id: 'sup-04', code: 'VND-1004', name: 'Kaveri Packaging Solutions', category: 'Packaging & Consumables', email: 'finance@kaveripack.example', phone: '+91-44-2811-4412', taxId: '33AAFCK4567J1Z1', country: 'India', paymentTerms: 'Net 30', rating: 4.0, dataSource: 'demo' },
    { id: 'sup-05', code: 'VND-1005', name: 'Orion Cloud Infrastructure', category: 'IT & Software', email: 'invoices@orioncloud.example', phone: '+91-80-6677-5520', taxId: '29AAGCO5678K1Z9', country: 'India', paymentTerms: 'Net 15', rating: 4.8, dataSource: 'demo' },
    { id: 'sup-06', code: 'VND-1006', name: 'Narmada Specialty Chemicals', category: 'Raw Materials', email: 'receivables@narmadachem.example', phone: '+91-265-233-6615', taxId: '24AAHCN6789L1Z4', country: 'India', paymentTerms: 'Net 60', rating: 4.5, dataSource: 'demo' },
    { id: 'sup-07', code: 'VND-1007', name: 'Sahyadri Logistics & Freight', category: 'Logistics', email: 'ap@sahyadrifreight.example', phone: '+91-20-6712-7733', taxId: '27AAICS7890M1Z7', country: 'India', paymentTerms: 'Net 30', rating: 4.1, dataSource: 'demo' },
    { id: 'sup-08', code: 'VND-1008', name: 'Vindhya Electricals Corp.', category: 'Electrical Equipment', email: 'billing@vindhyaelec.example', phone: '+91-11-4900-8840', taxId: '07AAJCV8901N1Z3', country: 'India', paymentTerms: 'Net 45', rating: 4.3, dataSource: 'demo' },
    { id: 'sup-09', code: 'VND-1009', name: 'Malabar Safety Gear LLP', category: 'Safety & PPE', email: 'orders@malabarsafety.example', phone: '+91-484-230-9910', taxId: '32AAKCM9012P1Z6', country: 'India', paymentTerms: 'Net 30', rating: 4.6, dataSource: 'demo' },
    { id: 'sup-10', code: 'VND-1010', name: 'Indus Calibration Services', category: 'Professional Services', email: 'finance@induscal.example', phone: '+91-44-4200-1044', taxId: '33AALCI0123Q1Z2', country: 'India', paymentTerms: 'Net 30', rating: 4.5, dataSource: 'demo' },
    { id: 'sup-11', code: 'VND-1011', name: 'Trident Steel Fasteners', category: 'Raw Materials', email: 'sales@tridentfast.example', phone: '+91-161-250-1188', taxId: '03AAMCT1234R1Z8', country: 'India', paymentTerms: 'Net 30', rating: 3.9, dataSource: 'demo' },
    { id: 'sup-12', code: 'VND-1012', name: 'Solstice Energy Controls', category: 'Electronics & Automation', email: 'billing@solsticeenergy.example', phone: '+91-80-4988-1275', taxId: '29AANCS2345S1Z5', country: 'India', paymentTerms: 'Net 45', rating: 4.4, dataSource: 'demo' },
  ];

  const supMap = Object.fromEntries(suppliers.map((s) => [s.id, s]));
  const documents: ProcurementDocument[] = [];
  const createdTs = (date: string) => `${date}T09:30:00.000Z`;

  const pushPo = (
    num: string,
    supId: string,
    date: string,
    lines: LineItem[],
    paymentTerms?: string,
    deliveryTerms = 'DDP Bengaluru Plant'
  ) => {
    const s = supMap[supId];
    const t = totalsFromLines(lines);
    const id = `doc-po-${num.toLowerCase()}`;
    documents.push({
      id,
      documentType: 'PURCHASE_ORDER',
      documentNumber: num,
      supplierId: s.id,
      supplierName: s.name,
      supplierTaxId: s.taxId,
      supplierEmail: s.email,
      documentDate: date,
      currency: 'INR',
      ...t,
      paymentTerms: paymentTerms ?? s.paymentTerms,
      deliveryTerms,
      category: s.category,
      lineItems: lines,
      status: 'Verified',
      dataSource: 'demo',
      fieldFlags: [],
      extractionMetrics: { modelUsed: 'demo-seed', extractionTimeMs: 1450 },
      createdAt: createdTs(date),
      updatedAt: createdTs(date),
    });
  };

  const pushGrn = (num: string, poNum: string, supId: string, date: string, lines: LineItem[], isSes = false) => {
    const s = supMap[supId];
    const t = totalsFromLines(lines);
    documents.push({
      id: `doc-grn-${num.toLowerCase()}`,
      documentType: isSes ? 'SERVICE_ENTRY_SHEET' : 'GOODS_RECEIPT',
      documentNumber: num,
      supplierId: s.id,
      supplierName: s.name,
      supplierTaxId: s.taxId,
      poReference: poNum,
      documentDate: date,
      currency: 'INR',
      ...t,
      category: s.category,
      lineItems: lines,
      status: 'Verified',
      dataSource: 'demo',
      fieldFlags: [],
      extractionMetrics: { modelUsed: 'demo-seed', extractionTimeMs: 1120 },
      createdAt: createdTs(date),
      updatedAt: createdTs(date),
    });
  };

  const pushInv = (
    num: string,
    poNum: string | undefined,
    grnNum: string | undefined,
    supId: string,
    date: string,
    lines: LineItem[],
    overrides?: Partial<ProcurementDocument>
  ) => {
    const s = supMap[supId];
    const t = totalsFromLines(lines, overrides?.deliveryCharges ?? 0);
    documents.push({
      id: `doc-inv-${num.toLowerCase()}-${documents.length}`,
      documentType: 'SUPPLIER_INVOICE',
      documentNumber: num,
      supplierId: s.id,
      supplierName: s.name,
      supplierTaxId: s.taxId,
      supplierEmail: s.email,
      poReference: poNum,
      grnReference: grnNum,
      documentDate: date,
      currency: 'INR',
      ...t,
      paymentTerms: s.paymentTerms,
      category: s.category,
      lineItems: lines,
      status: 'Verified',
      dataSource: 'demo',
      fieldFlags: [],
      extractionMetrics: { modelUsed: 'demo-seed', extractionTimeMs: 1840 },
      createdAt: createdTs(date),
      updatedAt: createdTs(date),
      ...overrides,
    });
  };

  // --- MANDATORY VALIDATION CASE (PO 100 x INR 500 = 50,000 | GRN 90 | INV 100 x INR 500 = 50,000) ---
  // Expected: Supported INR 45,000 | Discrepancy INR 5,000 | Status: Hold for Review
  pushPo('PO-2026-1001', 'sup-01', '2026-11-04', [
    makeLine(1, 'VLV-100', 'Stainless Steel Ball Valve DN50', 'EA', 100, 500, 0),
  ]);
  pushGrn('GRN-2026-1001', 'PO-2026-1001', 'sup-01', '2026-11-12', [
    makeLine(1, 'VLV-100', 'Stainless Steel Ball Valve DN50', 'EA', 90, 500, 0),
  ]);
  pushInv('INV-2026-1001', 'PO-2026-1001', 'GRN-2026-1001', 'sup-01', '2026-11-15', [
    makeLine(1, 'VLV-100', 'Stainless Steel Ball Valve DN50', 'EA', 100, 500, 0),
  ], {
    notes: 'Mandatory validation case: PO 100 × INR 500, GRN 90 units received, Supplier billed 100 units.',
  });

  // 2. Clean 3-way match (Matched)
  pushPo('PO-2026-1002', 'sup-02', '2026-09-08', [
    makeLine(1, 'BRG-204', 'Deep Groove Ball Bearing 6204-2RS', 'EA', 250, 420, 18),
    makeLine(2, 'BRG-308', 'Tapered Roller Bearing 30208', 'EA', 80, 1150, 18),
  ]);
  pushGrn('GRN-2026-1002', 'PO-2026-1002', 'sup-02', '2026-09-18', [
    makeLine(1, 'BRG-204', 'Deep Groove Ball Bearing 6204-2RS', 'EA', 250, 420, 18),
    makeLine(2, 'BRG-308', 'Tapered Roller Bearing 30208', 'EA', 80, 1150, 18),
  ]);
  pushInv('INV-2026-1002', 'PO-2026-1002', 'GRN-2026-1002', 'sup-02', '2026-09-21', [
    makeLine(1, 'BRG-204', 'Deep Groove Ball Bearing 6204-2RS', 'EA', 250, 420, 18),
    makeLine(2, 'BRG-308', 'Tapered Roller Bearing 30208', 'EA', 80, 1150, 18),
  ]);

  // 3. Price mismatch (>1.5% tolerance)
  pushPo('PO-2026-1003', 'sup-03', '2026-10-02', [
    makeLine(1, 'PLC-900', 'Compact Industrial PLC Module', 'EA', 12, 18500, 18),
  ]);
  pushGrn('GRN-2026-1003', 'PO-2026-1003', 'sup-03', '2026-10-14', [
    makeLine(1, 'PLC-900', 'Compact Industrial PLC Module', 'EA', 12, 18500, 18),
  ]);
  pushInv('INV-2026-1003', 'PO-2026-1003', 'GRN-2026-1003', 'sup-03', '2026-10-17', [
    makeLine(1, 'PLC-900', 'Compact Industrial PLC Module', 'EA', 12, 20200, 18),
  ]);

  // 4. Clean match (Packaging)
  pushPo('PO-2026-1004', 'sup-04', '2026-09-14', [
    makeLine(1, 'BOX-500', '5-Ply Corrugated Export Carton', 'EA', 1500, 95, 12),
  ]);
  pushGrn('GRN-2026-1004', 'PO-2026-1004', 'sup-04', '2026-09-22', [
    makeLine(1, 'BOX-500', '5-Ply Corrugated Export Carton', 'EA', 1500, 95, 12),
  ]);
  pushInv('INV-2026-1004', 'PO-2026-1004', 'GRN-2026-1004', 'sup-04', '2026-09-24', [
    makeLine(1, 'BOX-500', '5-Ply Corrugated Export Carton', 'EA', 1500, 95, 12),
  ]);

  // 5. Duplicate invoice scenario
  pushPo('PO-2026-1005', 'sup-05', '2026-10-05', [
    makeLine(1, 'CLD-PRO', 'Managed Cloud Compute Cluster (Monthly)', 'MON', 1, 310000, 18),
  ]);
  pushGrn('SES-2026-1005', 'PO-2026-1005', 'sup-05', '2026-10-31', [
    makeLine(1, 'CLD-PRO', 'Managed Cloud Compute Cluster (Monthly)', 'MON', 1, 310000, 18),
  ], true);
  pushInv('INV-2026-1005', 'PO-2026-1005', 'SES-2026-1005', 'sup-05', '2026-11-01', [
    makeLine(1, 'CLD-PRO', 'Managed Cloud Compute Cluster (Monthly)', 'MON', 1, 310000, 18),
  ]);
  pushInv('INV-2026-1005-DUP', 'PO-2026-1005', 'SES-2026-1005', 'sup-05', '2026-11-06', [
    makeLine(1, 'CLD-PRO', 'Managed Cloud Compute Cluster (Monthly)', 'MON', 1, 310000, 18),
  ], { notes: 'Resubmitted invoice matching PO and identical value within 5 days.' });

  // 6. Missing GRN scenario
  pushPo('PO-2026-1006', 'sup-06', '2026-11-10', [
    makeLine(1, 'CHM-220', 'Industrial Anti-Corrosion Coolant Drum 200L', 'DRM', 20, 16500, 18),
  ]);
  pushInv('INV-2026-1006', 'PO-2026-1006', undefined, 'sup-06', '2026-11-19', [
    makeLine(1, 'CHM-220', 'Industrial Anti-Corrosion Coolant Drum 200L', 'DRM', 20, 16500, 18),
  ]);

  // 7. Partial delivery billed accurately (Partial Match)
  pushPo('PO-2026-1007', 'sup-08', '2026-10-12', [
    makeLine(1, 'CBL-4C16', 'Armoured Copper Power Cable 4C×16mm²', 'MTR', 1000, 380, 18),
  ]);
  pushGrn('GRN-2026-1007', 'PO-2026-1007', 'sup-08', '2026-10-20', [
    makeLine(1, 'CBL-4C16', 'Armoured Copper Power Cable 4C×16mm²', 'MTR', 600, 380, 18),
  ]);
  pushInv('INV-2026-1007', 'PO-2026-1007', 'GRN-2026-1007', 'sup-08', '2026-10-22', [
    makeLine(1, 'CBL-4C16', 'Armoured Copper Power Cable 4C×16mm²', 'MTR', 600, 380, 18),
  ]);

  // 8. Matched within price tolerance (+0.9%)
  pushPo('PO-2026-1008', 'sup-09', '2026-10-19', [
    makeLine(1, 'PPE-HLM', 'ANSI Industrial Safety Helmet', 'EA', 400, 550, 12),
  ]);
  pushGrn('GRN-2026-1008', 'PO-2026-1008', 'sup-09', '2026-10-27', [
    makeLine(1, 'PPE-HLM', 'ANSI Industrial Safety Helmet', 'EA', 400, 550, 12),
  ]);
  pushInv('INV-2026-1008', 'PO-2026-1008', 'GRN-2026-1008', 'sup-09', '2026-10-29', [
    makeLine(1, 'PPE-HLM', 'ANSI Industrial Safety Helmet', 'EA', 400, 555, 12),
  ]);

  // 9. Tax calculation mismatch
  pushPo('PO-2026-1009', 'sup-10', '2026-11-01', [
    makeLine(1, 'CAL-ISO', 'Annual ISO 17025 Torque & Gauge Calibration', 'LOT', 1, 140000, 18),
  ]);
  pushGrn('SES-2026-1009', 'PO-2026-1009', 'sup-10', '2026-11-09', [
    makeLine(1, 'CAL-ISO', 'Annual ISO 17025 Torque & Gauge Calibration', 'LOT', 1, 140000, 18),
  ], true);
  pushInv('INV-2026-1009', 'PO-2026-1009', 'SES-2026-1009', 'sup-10', '2026-11-11', [
    makeLine(1, 'CAL-ISO', 'Annual ISO 17025 Torque & Gauge Calibration', 'LOT', 1, 140000, 18, 0, 32200),
  ]);

  // 10. Clean match (Freight)
  pushPo('PO-2026-1010', 'sup-07', '2026-09-20', [
    makeLine(1, 'FRT-FTL', 'Full Truckload Linehaul Pune–Bengaluru', 'TRP', 4, 48000, 12),
  ]);
  pushGrn('SES-2026-1010', 'PO-2026-1010', 'sup-07', '2026-09-30', [
    makeLine(1, 'FRT-FTL', 'Full Truckload Linehaul Pune–Bengaluru', 'TRP', 4, 48000, 12),
  ], true);
  pushInv('INV-2026-1010', 'PO-2026-1010', 'SES-2026-1010', 'sup-07', '2026-10-03', [
    makeLine(1, 'FRT-FTL', 'Full Truckload Linehaul Pune–Bengaluru', 'TRP', 4, 48000, 12),
  ]);

  // 11. Partial quantity over-billed
  pushPo('PO-2026-1011', 'sup-11', '2026-11-05', [
    makeLine(1, 'FST-M12', 'High-Tensile Hex Bolt M12×50 SS316', 'BOX', 300, 620, 18),
  ]);
  pushGrn('GRN-2026-1011', 'PO-2026-1011', 'sup-11', '2026-11-14', [
    makeLine(1, 'FST-M12', 'High-Tensile Hex Bolt M12×50 SS316', 'BOX', 240, 620, 18),
  ]);
  pushInv('INV-2026-1011', 'PO-2026-1011', 'GRN-2026-1011', 'sup-11', '2026-11-16', [
    makeLine(1, 'FST-M12', 'High-Tensile Hex Bolt M12×50 SS316', 'BOX', 280, 620, 18),
  ]);

  // 12–20: Additional POs across categories/months (mix of matched and open POs)
  pushPo('PO-2026-1012', 'sup-12', '2026-10-15', [
    makeLine(1, 'VFD-15K', 'Variable Frequency Drive 15 kW 415V', 'EA', 6, 42000, 18),
  ]);
  pushGrn('GRN-2026-1012', 'PO-2026-1012', 'sup-12', '2026-10-25', [
    makeLine(1, 'VFD-15K', 'Variable Frequency Drive 15 kW 415V', 'EA', 6, 42000, 18),
  ]);
  pushInv('INV-2026-1012', 'PO-2026-1012', 'GRN-2026-1012', 'sup-12', '2026-10-28', [
    makeLine(1, 'VFD-15K', 'Variable Frequency Drive 15 kW 415V', 'EA', 6, 42000, 18),
  ]);

  pushPo('PO-2026-1013', 'sup-01', '2026-08-18', [
    makeLine(1, 'VLV-080', 'Flanged Gate Valve DN80 PN16', 'EA', 45, 2650, 18),
  ]);
  pushGrn('GRN-2026-1013', 'PO-2026-1013', 'sup-01', '2026-08-29', [
    makeLine(1, 'VLV-080', 'Flanged Gate Valve DN80 PN16', 'EA', 45, 2650, 18),
  ]);
  pushInv('INV-2026-1013', 'PO-2026-1013', 'GRN-2026-1013', 'sup-01', '2026-09-02', [
    makeLine(1, 'VLV-080', 'Flanged Gate Valve DN80 PN16', 'EA', 45, 2650, 18),
  ]);

  pushPo('PO-2026-1014', 'sup-02', '2026-11-18', [
    makeLine(1, 'BRG-512', 'Spherical Roller Bearing 22212E', 'EA', 60, 3100, 18),
  ]);

  pushPo('PO-2026-1015', 'sup-04', '2026-11-21', [
    makeLine(1, 'PLT-EUR', 'Heat-Treated ISPM-15 Wooden Pallet', 'EA', 250, 1180, 12),
  ]);
  pushGrn('GRN-2026-1015', 'PO-2026-1015', 'sup-04', '2026-11-28', [
    makeLine(1, 'PLT-EUR', 'Heat-Treated ISPM-15 Wooden Pallet', 'EA', 250, 1180, 12),
  ]);
  pushInv('INV-2026-1015', 'PO-2026-1015', 'GRN-2026-1015', 'sup-04', '2026-12-01', [
    makeLine(1, 'PLT-EUR', 'Heat-Treated ISPM-15 Wooden Pallet', 'EA', 250, 1180, 12),
  ]);

  pushPo('PO-2026-1016', 'sup-06', '2026-08-22', [
    makeLine(1, 'SLV-100', 'Industrial Degreaser Solvent 200L', 'DRM', 15, 19200, 18),
  ]);
  pushGrn('GRN-2026-1016', 'PO-2026-1016', 'sup-06', '2026-09-01', [
    makeLine(1, 'SLV-100', 'Industrial Degreaser Solvent 200L', 'DRM', 15, 19200, 18),
  ]);
  pushInv('INV-2026-1016', 'PO-2026-1016', 'GRN-2026-1016', 'sup-06', '2026-09-04', [
    makeLine(1, 'SLV-100', 'Industrial Degreaser Solvent 200L', 'DRM', 15, 19200, 18),
  ]);

  pushPo('PO-2026-1017', 'sup-03', '2026-12-02', [
    makeLine(1, 'HMI-10P', '10-Inch Touchscreen Operator HMI', 'EA', 8, 28500, 18),
  ]);

  pushPo('PO-2026-1018', 'sup-08', '2026-08-11', [
    makeLine(1, 'SWG-400', '400A Molded Case Circuit Breaker', 'EA', 18, 12800, 18),
  ]);
  pushGrn('GRN-2026-1018', 'PO-2026-1018', 'sup-08', '2026-08-24', [
    makeLine(1, 'SWG-400', '400A Molded Case Circuit Breaker', 'EA', 18, 12800, 18),
  ]);
  pushInv('INV-2026-1018', 'PO-2026-1018', 'GRN-2026-1018', 'sup-08', '2026-08-26', [
    makeLine(1, 'SWG-400', '400A Molded Case Circuit Breaker', 'EA', 18, 12800, 18),
  ]);

  pushPo('PO-2026-1019', 'sup-09', '2026-11-26', [
    makeLine(1, 'PPE-GLV', 'Cut-Resistant Level-5 Work Gloves', 'PR', 600, 290, 12),
  ]);
  pushGrn('GRN-2026-1019', 'PO-2026-1019', 'sup-09', '2026-12-05', [
    makeLine(1, 'PPE-GLV', 'Cut-Resistant Level-5 Work Gloves', 'PR', 600, 290, 12),
  ]);
  pushInv('INV-2026-1019', 'PO-2026-1019', 'GRN-2026-1019', 'sup-09', '2026-12-08', [
    makeLine(1, 'PPE-GLV', 'Cut-Resistant Level-5 Work Gloves', 'PR', 600, 290, 12),
  ]);

  pushPo('PO-2026-1020', 'sup-12', '2026-12-06', [
    makeLine(1, 'UPS-20K', 'Online Industrial UPS 20 kVA', 'EA', 2, 165000, 18),
  ]);

  // Missing PO invoice scenario
  pushInv('INV-2026-9001', undefined, undefined, 'sup-07', '2026-12-03', [
    makeLine(1, 'FRT-URG', 'Emergency Air Charter Surcharge', 'SHP', 1, 78500, 18),
  ], { notes: 'Invoice arrived without a Purchase Order reference.' });

  // Run deterministic reconciliations & sync exceptions
  const reconciliations = runAllReconciliations(documents, DEFAULT_SETTINGS.tolerances);
  const exceptions = syncExceptionsFromReconciliations(reconciliations, []);

  // Vendor Quotation Comparison Sets (RFQs)
  const rfqs: RfqComparison[] = [
    {
      id: 'rfq-2026-041',
      rfqNumber: 'RFQ-2026-041',
      title: 'High-Efficiency Industrial Air Compressor Package (75 kW)',
      category: 'Mechanical Components',
      currency: 'INR',
      requirementSummary: '2× 75 kW rotary screw oil-injected air compressors with integrated refrigerated dryer, 10 bar rated pressure, IE4 motor, site commissioning included.',
      targetBudget: 3400000,
      createdAt: '2026-11-28T10:00:00.000Z',
      weights: { ...DEFAULT_SETTINGS.defaultEvaluationWeights },
      dataSource: 'demo',
      quotations: [
        {
          id: 'qt-041-a',
          rfqId: 'rfq-2026-041',
          supplierName: 'Apex Industrial Valves Pvt. Ltd.',
          supplierEmail: 'ar@apexvalves.example',
          quotationNumber: 'Q-APX-2026-88',
          quotationDate: '2026-12-02',
          currency: 'INR',
          subtotal: 2980000,
          discountAmount: 90000,
          taxAmount: 520200,
          deliveryCharges: 65000,
          totalQuotedValue: 3475200,
          deliveryTimelineDays: 42,
          paymentTerms: 'Net 30',
          paymentTermsNetDays: 30,
          warrantyMonths: 24,
          technicalCompliance: 'Compliant',
          technicalScore: 88,
          commercialConditions: 'FOB Pune; commissioning included. 20% advance requested for custom dryer.',
          lineItems: [
            makeLine(1, 'CMP-75', '75 kW Rotary Screw Compressor w/ Dryer', 'SET', 2, 1490000, 18),
          ],
          uncertainFields: [],
          deviations: ['Requests 20% advance payment outside standard Net 30 policy'],
          dataSource: 'demo',
        },
        {
          id: 'qt-041-b',
          rfqId: 'rfq-2026-041',
          supplierName: 'Bharat Precision Bearings Ltd.',
          supplierEmail: 'billing@bharatbearings.example',
          quotationNumber: 'Q-BPB-1104',
          quotationDate: '2026-12-03',
          currency: 'INR',
          subtotal: 2890000,
          discountAmount: 144500,
          taxAmount: 494190,
          deliveryCharges: 45000,
          totalQuotedValue: 3284690,
          deliveryTimelineDays: 35,
          paymentTerms: 'Net 45',
          paymentTermsNetDays: 45,
          warrantyMonths: 36,
          technicalCompliance: 'Compliant',
          technicalScore: 94,
          commercialConditions: 'DDP Bengaluru Plant; 36-month airend & motor warranty; 2 scheduled PM visits included.',
          lineItems: [
            makeLine(1, 'CMP-75', '75 kW Rotary Screw Compressor w/ Dryer', 'SET', 2, 1445000, 18),
          ],
          uncertainFields: [],
          deviations: [],
          dataSource: 'demo',
        },
        {
          id: 'qt-041-c',
          rfqId: 'rfq-2026-041',
          supplierName: 'Solstice Energy Controls',
          supplierEmail: 'billing@solsticeenergy.example',
          quotationNumber: 'Q-SOL-449',
          quotationDate: '2026-12-04',
          currency: 'INR',
          subtotal: 2740000,
          discountAmount: 0,
          taxAmount: 493200,
          deliveryCharges: 0,
          totalQuotedValue: 3233200,
          deliveryTimelineDays: 60,
          paymentTerms: 'Net 15',
          paymentTermsNetDays: 15,
          warrantyMonths: null,
          technicalCompliance: 'Partial',
          technicalScore: 72,
          commercialConditions: 'Ex-works Bengaluru; freight billed at actuals. Warranty terms not stated in PDF.',
          lineItems: [
            makeLine(1, 'CMP-75', '75 kW Rotary Screw Compressor (External Dryer)', 'SET', 2, 1370000, 18),
          ],
          uncertainFields: ['Warranty Months', 'Delivery Charges'],
          deviations: ['Warranty period omitted', 'Freight excluded (billed at actuals)', 'External dryer rather than integrated'],
          dataSource: 'demo',
        },
      ],
    },
    {
      id: 'rfq-2026-052',
      rfqNumber: 'RFQ-2026-052',
      title: 'Annual Plant Telemetry & PLC Upgrade Kit',
      category: 'Electronics & Automation',
      currency: 'INR',
      requirementSummary: '15 modular PLC controllers with OPC-UA gateway, DIN-rail power supplies, and 24×7 remote support SLA.',
      targetBudget: 950000,
      createdAt: '2026-12-04T11:30:00.000Z',
      weights: { ...DEFAULT_SETTINGS.defaultEvaluationWeights },
      dataSource: 'demo',
      quotations: [
        {
          id: 'qt-052-a',
          rfqId: 'rfq-2026-052',
          supplierName: 'Deccan Automation Systems',
          supplierEmail: 'accounts@deccanauto.example',
          quotationNumber: 'DA-QT-992',
          quotationDate: '2026-12-06',
          currency: 'INR',
          subtotal: 795000,
          discountAmount: 39750,
          taxAmount: 135945,
          deliveryCharges: 12000,
          totalQuotedValue: 903195,
          deliveryTimelineDays: 21,
          paymentTerms: 'Net 30',
          paymentTermsNetDays: 30,
          warrantyMonths: 24,
          technicalCompliance: 'Compliant',
          technicalScore: 91,
          commercialConditions: 'Includes OPC-UA license and 1-year firmware updates.',
          lineItems: [makeLine(1, 'PLC-KIT', 'PLC Controller + OPC-UA Gateway Kit', 'SET', 15, 53000, 18)],
          uncertainFields: [],
          deviations: [],
          dataSource: 'demo',
        },
        {
          id: 'qt-052-b',
          rfqId: 'rfq-2026-052',
          supplierName: 'Vindhya Electricals Corp.',
          supplierEmail: 'billing@vindhyaelec.example',
          quotationNumber: 'VEC-QT-210',
          quotationDate: '2026-12-07',
          currency: 'INR',
          subtotal: 765000,
          discountAmount: 0,
          taxAmount: 137700,
          deliveryCharges: 18500,
          totalQuotedValue: 921200,
          deliveryTimelineDays: 28,
          paymentTerms: 'Net 45',
          paymentTermsNetDays: 45,
          warrantyMonths: 12,
          technicalCompliance: 'Compliant',
          technicalScore: 84,
          commercialConditions: 'DDP Plant. Remote SLA billed separately after Year 1.',
          lineItems: [makeLine(1, 'PLC-KIT', 'PLC Controller + Gateway Kit', 'SET', 15, 51000, 18)],
          uncertainFields: ['Post-Year-1 SLA Fee'],
          deviations: ['Shorter 12-month warranty', 'Annual support SLA pricing missing'],
          dataSource: 'demo',
        },
      ],
    },
  ];

  // Benchmark entries clearly labeled as demo seed observations (no fabricated efficiency claims)
  const benchmarks: BenchmarkEntry[] = [
    {
      id: 'bm-demo-1',
      documentId: documents.find((d) => d.documentNumber === 'INV-2026-1001')?.id,
      documentLabel: 'INV-2026-1001 (Mandatory Case)',
      documentType: 'SUPPLIER_INVOICE',
      dataSource: 'demo',
      extractionTimeMs: 1840,
      reconciliationTimeMs: 4,
      humanValidationTimeMs: 42000,
      totalFieldsChecked: 14,
      accurateFields: 14,
      discrepanciesExpected: 1,
      discrepanciesDetected: 1,
      recordedAt: '2026-11-15T10:15:00.000Z',
      notes: 'Synthetic demo record validating qty mismatch detection (100 vs 90 units).',
    },
    {
      id: 'bm-demo-2',
      documentId: documents.find((d) => d.documentNumber === 'INV-2026-1003')?.id,
      documentLabel: 'INV-2026-1003 (Price Variance)',
      documentType: 'SUPPLIER_INVOICE',
      dataSource: 'demo',
      extractionTimeMs: 2150,
      reconciliationTimeMs: 3,
      humanValidationTimeMs: 38000,
      totalFieldsChecked: 14,
      accurateFields: 13,
      discrepanciesExpected: 1,
      discrepanciesDetected: 1,
      recordedAt: '2026-10-17T11:20:00.000Z',
      notes: 'Synthetic demo record.',
    },
  ];

  return {
    version: 1,
    demoModeActive: true,
    dataFilter: 'all',
    suppliers,
    documents,
    reconciliations,
    exceptions,
    rfqs,
    benchmarks,
    communications: [],
    copilotHistory: [],
    settings: DEFAULT_SETTINGS,
  };
}
