import type {
  BenchmarkEntry,
  ExceptionRecord,
  ProcurementDocument,
  ReconciliationRecord,
} from '../types/procurement.ts';
import { addMoney, roundMoney } from './money.ts';

export interface DashboardMetrics {
  totalSpend: number;
  totalPurchaseOrders: number;
  totalInvoicesProcessed: number;
  pendingReconciliations: number;
  successfullyMatchedInvoices: number;
  openExceptions: number;
  potentialOverpayment: number;
  avgProcessingTimeMs: number | null;
  firstPassMatchRate: number;
}

export function computeDashboardMetrics(
  documents: ProcurementDocument[],
  reconciliations: ReconciliationRecord[],
  exceptions: ExceptionRecord[]
): DashboardMetrics {
  const pos = documents.filter((d) => d.documentType === 'PURCHASE_ORDER');
  const invoices = documents.filter((d) => d.documentType === 'SUPPLIER_INVOICE');

  const totalSpend = pos.reduce((acc, po) => addMoney(acc, po.totalAmount), 0);
  const reconciledIds = new Set(reconciliations.map((r) => r.invoiceId));
  const pendingReconciliations = invoices.filter((i) => !reconciledIds.has(i.id)).length;

  const matched = reconciliations.filter(
    (r) => r.status === 'Matched' || r.status === 'Matched Within Tolerance'
  );
  const openExceptions = exceptions.filter(
    (e) => e.status === 'Open' || e.status === 'Under Review'
  ).length;
  const potentialOverpayment = reconciliations
    .filter((r) => r.status !== 'Matched' && r.status !== 'Matched Within Tolerance')
    .reduce((acc, r) => addMoney(acc, r.potentialOverpayment), 0);

  const extractionTimes = documents
    .map((d) => d.extractionMetrics?.extractionTimeMs)
    .filter((v): v is number => typeof v === 'number' && v > 0);

  const avgProcessingTimeMs =
    extractionTimes.length > 0
      ? Math.round(extractionTimes.reduce((a, b) => a + b, 0) / extractionTimes.length)
      : null;

  const firstPassMatchRate =
    reconciliations.length > 0
      ? roundMoney((matched.length / reconciliations.length) * 100, 1)
      : 0;

  return {
    totalSpend,
    totalPurchaseOrders: pos.length,
    totalInvoicesProcessed: invoices.length,
    pendingReconciliations,
    successfullyMatchedInvoices: matched.length,
    openExceptions,
    potentialOverpayment,
    avgProcessingTimeMs,
    firstPassMatchRate,
  };
}

export function groupSpendBySupplier(documents: ProcurementDocument[], limit = 10) {
  const map = new Map<string, { supplier: string; poSpend: number; invoiceSpend: number; count: number }>();
  for (const doc of documents) {
    if (doc.documentType !== 'PURCHASE_ORDER' && doc.documentType !== 'SUPPLIER_INVOICE') continue;
    const key = doc.supplierName || 'Unknown Supplier';
    const entry = map.get(key) ?? { supplier: key, poSpend: 0, invoiceSpend: 0, count: 0 };
    if (doc.documentType === 'PURCHASE_ORDER') entry.poSpend = addMoney(entry.poSpend, doc.totalAmount);
    if (doc.documentType === 'SUPPLIER_INVOICE') entry.invoiceSpend = addMoney(entry.invoiceSpend, doc.totalAmount);
    entry.count += 1;
    map.set(key, entry);
  }
  return Array.from(map.values())
    .sort((a, b) => b.poSpend + b.invoiceSpend - (a.poSpend + a.invoiceSpend))
    .slice(0, limit);
}

export function groupSpendByCategory(documents: ProcurementDocument[]) {
  const map = new Map<string, { category: string; spend: number; count: number }>();
  for (const doc of documents) {
    if (doc.documentType !== 'PURCHASE_ORDER') continue;
    const key = doc.category || 'General';
    const entry = map.get(key) ?? { category: key, spend: 0, count: 0 };
    entry.spend = addMoney(entry.spend, doc.totalAmount);
    entry.count += 1;
    map.set(key, entry);
  }
  return Array.from(map.values()).sort((a, b) => b.spend - a.spend);
}

export function groupActivityTrends(documents: ProcurementDocument[]) {
  const map = new Map<string, { period: string; poValue: number; invoiceValue: number; docs: number }>();
  for (const doc of documents) {
    const period = doc.documentDate?.slice(0, 7) || 'Unknown';
    const entry = map.get(period) ?? { period, poValue: 0, invoiceValue: 0, docs: 0 };
    if (doc.documentType === 'PURCHASE_ORDER') entry.poValue = addMoney(entry.poValue, doc.totalAmount);
    if (doc.documentType === 'SUPPLIER_INVOICE') entry.invoiceValue = addMoney(entry.invoiceValue, doc.totalAmount);
    entry.docs += 1;
    map.set(period, entry);
  }
  return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
}

export function groupExceptionsByCategory(exceptions: ExceptionRecord[]) {
  const map = new Map<string, { category: string; count: number; exposure: number }>();
  for (const ex of exceptions) {
    const entry = map.get(ex.exceptionCategory) ?? {
      category: ex.exceptionCategory,
      count: 0,
      exposure: 0,
    };
    entry.count += 1;
    entry.exposure = addMoney(entry.exposure, ex.financialExposure);
    map.set(ex.exceptionCategory, entry);
  }
  return Array.from(map.values()).sort((a, b) => b.exposure - a.exposure);
}

export function computeExceptionAgeing(exceptions: ExceptionRecord[], nowMs = Date.now()) {
  const buckets = [
    { bucket: '0–7 days', count: 0, exposure: 0 },
    { bucket: '8–15 days', count: 0, exposure: 0 },
    { bucket: '16–30 days', count: 0, exposure: 0 },
    { bucket: '30+ days', count: 0, exposure: 0 },
  ];
  for (const ex of exceptions) {
    if (ex.status === 'Resolved' || ex.status === 'Rejected') continue;
    const ageDays = Math.max(0, (nowMs - new Date(ex.createdAt).getTime()) / (1000 * 60 * 60 * 24));
    const idx = ageDays <= 7 ? 0 : ageDays <= 15 ? 1 : ageDays <= 30 ? 2 : 3;
    buckets[idx].count += 1;
    buckets[idx].exposure = addMoney(buckets[idx].exposure, ex.financialExposure);
  }
  return buckets;
}

export function groupMatchStatus(reconciliations: ReconciliationRecord[]) {
  const counts = new Map<string, { status: string; count: number; value: number }>();
  for (const r of reconciliations) {
    const entry = counts.get(r.status) ?? { status: r.status, count: 0, value: 0 };
    entry.count += 1;
    entry.value = addMoney(entry.value, r.invoiceTotal);
    counts.set(r.status, entry);
  }
  return Array.from(counts.values()).sort((a, b) => b.count - a.count);
}

export function calcExceptionAgeDays(createdAt: string, nowMs = Date.now()): number {
  const ts = new Date(createdAt).getTime();
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / (1000 * 60 * 60 * 24)));
}

export function calcTimeSavedPercent(manualMinutes: number | null, aiAssistedMinutes: number | null): number | null {
  if (manualMinutes === null || aiAssistedMinutes === null || manualMinutes <= 0) {
    return null;
  }
  return roundMoney(((manualMinutes - aiAssistedMinutes) / manualMinutes) * 100, 1);
}

export function computeBenchmarkSummary(
  entries: BenchmarkEntry[],
  manualBaselineMinutesPerDoc: number | null
) {
  const extractionTimes = entries
    .map((e) => e.extractionTimeMs)
    .filter((v): v is number => v !== null && v >= 0);
  const reconciliationTimes = entries
    .map((e) => e.reconciliationTimeMs)
    .filter((v): v is number => v !== null && v >= 0);
  const endToEndTimes = entries
    .map((e) => {
      if (e.extractionTimeMs === null && e.reconciliationTimeMs === null && e.humanValidationTimeMs === null) {
        return null;
      }
      return (e.extractionTimeMs ?? 0) + (e.reconciliationTimeMs ?? 0) + (e.humanValidationTimeMs ?? 0);
    })
    .filter((v): v is number => v !== null && v >= 0);

  const avgExtractionMs =
    extractionTimes.length > 0 ? extractionTimes.reduce((a, b) => a + b, 0) / extractionTimes.length : null;
  const avgReconciliationMs =
    reconciliationTimes.length > 0 ? reconciliationTimes.reduce((a, b) => a + b, 0) / reconciliationTimes.length : null;
  const avgEndToEndMs =
    endToEndTimes.length > 0 ? endToEndTimes.reduce((a, b) => a + b, 0) / endToEndTimes.length : null;

  const totalFields = entries.reduce((a, e) => a + e.totalFieldsChecked, 0);
  const accurateFields = entries.reduce((a, e) => a + e.accurateFields, 0);
  const accuracyPercent = totalFields > 0 ? roundMoney((accurateFields / totalFields) * 100, 1) : null;

  const discEntries = entries.filter(
    (e) => e.discrepanciesExpected !== null && e.discrepanciesDetected !== null
  );
  const totalExpectedDisc = discEntries.reduce((a, e) => a + (e.discrepanciesExpected ?? 0), 0);
  const totalDetectedDisc = discEntries.reduce((a, e) => a + (e.discrepanciesDetected ?? 0), 0);
  const discrepancyDetectionRate =
    totalExpectedDisc > 0
      ? roundMoney(Math.min(100, (totalDetectedDisc / totalExpectedDisc) * 100), 1)
      : null;

  const avgEndToEndMinutes = avgEndToEndMs !== null ? roundMoney(avgEndToEndMs / 60_000, 2) : null;
  const timeSavedPercent = calcTimeSavedPercent(manualBaselineMinutesPerDoc, avgEndToEndMinutes);

  return {
    totalDocumentsMeasured: entries.length,
    avgExtractionMs,
    avgReconciliationMs,
    avgEndToEndMs,
    avgEndToEndMinutes,
    accuracyPercent,
    totalFields,
    accurateFields,
    discrepancyDetectionRate,
    totalExpectedDisc,
    totalDetectedDisc,
    timeSavedPercent,
  };
}
