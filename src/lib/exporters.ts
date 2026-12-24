import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type {
  ExceptionRecord,
  ProcurementDocument,
  ReconciliationRecord,
  RfqComparison,
} from '../types/procurement.ts';
import { calcExceptionAgeDays, computeDashboardMetrics } from './analytics.ts';
import { roundMoney } from './money.ts';
import { evaluateRfqQuotations } from './quotations.ts';

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportCsvFile(rows: Record<string, unknown>[], fileName: string) {
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, fileName.endsWith('.csv') ? fileName : `${fileName}.csv`);
}

export function exportExcelWorkbook(
  sheets: Array<{ name: string; rows: Record<string, unknown>[] }>,
  fileName: string
) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const safeName = sheet.name.slice(0, 31).replace(/[\\/?*[\]]/g, ' ');
    const ws = XLSX.utils.json_to_sheet(sheet.rows.length > 0 ? sheet.rows : [{ Info: 'No records' }]);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export function exportPdfTable(
  title: string,
  subtitle: string,
  columns: string[],
  rows: Array<Array<string | number>>,
  fileName: string
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFillColor(16, 42, 67);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 54, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(`ProcureIQ — ${title}`, 32, 26);
  doc.setFontSize(9);
  doc.setTextColor(204, 251, 241);
  doc.text(subtitle, 32, 42);

  autoTable(doc, {
    head: [columns],
    body: rows,
    startY: 70,
    styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 28, right: 28 },
  });

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

export function exportReconciliationReport(
  records: ReconciliationRecord[],
  format: 'csv' | 'xlsx' | 'pdf'
) {
  const rows = records.map((r) => ({
    Invoice: r.invoiceNumber,
    PO: r.poNumber ?? 'Missing',
    GRNs: r.grnNumbers.join(', ') || 'Missing',
    Supplier: r.supplierName,
    Category: r.category,
    Currency: r.currency,
    POTotal: roundMoney(r.poTotal),
    InvoiceTotal: roundMoney(r.invoiceTotal),
    SupportedValue: roundMoney(r.supportedInvoiceValue),
    Discrepancy: roundMoney(r.discrepancyAmount),
    PotentialOverpayment: roundMoney(r.potentialOverpayment),
    Status: r.status,
    Source: r.dataSource,
    HumanDecision: r.humanDecision?.decision ?? 'Pending',
  }));

  if (format === 'csv') {
    exportCsvFile(rows, 'procureiq-three-way-matching.csv');
  } else if (format === 'xlsx') {
    exportExcelWorkbook([{ name: 'Three-Way Matching', rows }], 'procureiq-three-way-matching.xlsx');
  } else {
    exportPdfTable(
      'Three-Way Matching Report',
      `Generated ${new Date().toISOString().slice(0, 10)} · ${records.length} invoice reconciliations`,
      ['Invoice', 'PO', 'Supplier', 'Cur', 'PO Total', 'Inv Total', 'Supported', 'Discrepancy', 'Status'],
      rows.map((r) => [
        r.Invoice,
        r.PO,
        r.Supplier,
        r.Currency,
        r.POTotal.toLocaleString(),
        r.InvoiceTotal.toLocaleString(),
        r.SupportedValue.toLocaleString(),
        r.Discrepancy.toLocaleString(),
        r.Status,
      ]),
      'procureiq-three-way-matching.pdf'
    );
  }
}

export function exportExceptionRegister(exceptions: ExceptionRecord[], format: 'csv' | 'xlsx' | 'pdf') {
  const rows = exceptions.map((e) => ({
    ID: e.id,
    Document: e.documentNumber,
    PO: e.poNumber ?? '—',
    Supplier: e.supplierName,
    Category: e.exceptionCategory,
    Severity: e.severity,
    Currency: e.currency,
    Exposure: roundMoney(e.financialExposure),
    Status: e.status,
    Owner: e.owner,
    AgeDays: calcExceptionAgeDays(e.createdAt),
    RecommendedAction: e.recommendedAction,
    ResolutionNotes: e.resolutionNotes,
  }));

  if (format === 'csv') {
    exportCsvFile(rows, 'procureiq-exception-register.csv');
  } else if (format === 'xlsx') {
    exportExcelWorkbook([{ name: 'Exception Register', rows }], 'procureiq-exception-register.xlsx');
  } else {
    exportPdfTable(
      'Exception Register',
      `Generated ${new Date().toISOString().slice(0, 10)} · ${exceptions.length} records`,
      ['Document', 'PO', 'Supplier', 'Category', 'Severity', 'Exposure', 'Status', 'Owner', 'Age (d)'],
      rows.map((r) => [
        r.Document,
        r.PO,
        r.Supplier,
        r.Category,
        r.Severity,
        `${r.Currency} ${r.Exposure.toLocaleString()}`,
        r.Status,
        r.Owner,
        r.AgeDays,
      ]),
      'procureiq-exception-register.pdf'
    );
  }
}

export function exportSupplierEvaluationReport(rfq: RfqComparison, format: 'csv' | 'xlsx' | 'pdf') {
  const evaluated = evaluateRfqQuotations(rfq);
  const rows = evaluated.map((ev) => ({
    Rank: ev.rank,
    Supplier: ev.quotation.supplierName,
    QuotationNo: ev.quotation.quotationNumber,
    Currency: ev.quotation.currency,
    Subtotal: roundMoney(ev.quotation.subtotal),
    Discount: roundMoney(ev.quotation.discountAmount),
    Tax: roundMoney(ev.quotation.taxAmount),
    DeliveryCharges: roundMoney(ev.quotation.deliveryCharges),
    TCO: roundMoney(ev.tco),
    DeliveryDays: ev.quotation.deliveryTimelineDays ?? 'Missing',
    PaymentTerms: ev.quotation.paymentTerms ?? 'Missing',
    WarrantyMonths: ev.quotation.warrantyMonths ?? 'Missing',
    TechnicalCompliance: ev.quotation.technicalCompliance,
    WeightedScore: ev.weightedScore,
    MissingCriteria: ev.missingCriteria.join(', ') || 'None',
  }));

  if (format === 'csv') {
    exportCsvFile(rows, `procureiq-rfq-${rfq.rfqNumber}.csv`);
  } else if (format === 'xlsx') {
    exportExcelWorkbook([{ name: 'Supplier Evaluation', rows }], `procureiq-rfq-${rfq.rfqNumber}.xlsx`);
  } else {
    exportPdfTable(
      `Supplier Evaluation — ${rfq.rfqNumber}`,
      `${rfq.title} · Generated ${new Date().toISOString().slice(0, 10)} (Human approval required)`,
      ['Rank', 'Supplier', 'Quote #', 'TCO', 'Delivery (d)', 'Payment', 'Warranty (m)', 'Compliance', 'Score'],
      rows.map((r) => [
        r.Rank,
        r.Supplier,
        r.QuotationNo,
        `${r.Currency} ${r.TCO.toLocaleString()}`,
        r.DeliveryDays,
        r.PaymentTerms,
        r.WarrantyMonths,
        r.TechnicalCompliance,
        r.WeightedScore,
      ]),
      `procureiq-rfq-${rfq.rfqNumber}.pdf`
    );
  }
}

export function exportProcurementSummary(
  documents: ProcurementDocument[],
  reconciliations: ReconciliationRecord[],
  exceptions: ExceptionRecord[],
  format: 'csv' | 'xlsx' | 'pdf'
) {
  const m = computeDashboardMetrics(documents, reconciliations, exceptions);
  const summaryRows = [
    { Metric: 'Total Procurement Spend (PO)', Value: roundMoney(m.totalSpend) },
    { Metric: 'Total Purchase Orders', Value: m.totalPurchaseOrders },
    { Metric: 'Total Invoices Processed', Value: m.totalInvoicesProcessed },
    { Metric: 'Pending Reconciliations', Value: m.pendingReconciliations },
    { Metric: 'Successfully Matched Invoices', Value: m.successfullyMatchedInvoices },
    { Metric: 'Open Procurement Exceptions', Value: m.openExceptions },
    { Metric: 'Potential Overpayment Identified', Value: roundMoney(m.potentialOverpayment) },
    { Metric: 'First-Pass Match Rate (%)', Value: m.firstPassMatchRate },
    {
      Metric: 'Average Document Processing Time (ms)',
      Value: m.avgProcessingTimeMs ?? 'Not measured',
    },
  ];

  if (format === 'csv') {
    exportCsvFile(summaryRows, 'procureiq-procurement-summary.csv');
  } else if (format === 'xlsx') {
    exportExcelWorkbook(
      [
        { name: 'Summary KPIs', rows: summaryRows },
        {
          name: 'Documents',
          rows: documents.map((d) => ({
            Type: d.documentType,
            Number: d.documentNumber,
            Supplier: d.supplierName,
            Date: d.documentDate,
            Currency: d.currency,
            Total: d.totalAmount,
            Category: d.category,
            Source: d.dataSource,
          })),
        },
        {
          name: 'Reconciliations',
          rows: reconciliations.map((r) => ({
            Invoice: r.invoiceNumber,
            PO: r.poNumber ?? 'Missing',
            Supplier: r.supplierName,
            Supported: r.supportedInvoiceValue,
            Discrepancy: r.discrepancyAmount,
            Status: r.status,
          })),
        },
      ],
      'procureiq-procurement-summary.xlsx'
    );
  } else {
    exportPdfTable(
      'Executive Procurement Summary',
      `Generated ${new Date().toISOString().slice(0, 10)} · ${documents.length} documents`,
      ['Metric', 'Value'],
      summaryRows.map((r) => [r.Metric, String(r.Value)]),
      'procureiq-procurement-summary.pdf'
    );
  }
}

export function downloadTextFile(content: string, fileName: string, mime = 'text/plain;charset=utf-8') {
  triggerDownload(new Blob([content], { type: mime }), fileName);
}
