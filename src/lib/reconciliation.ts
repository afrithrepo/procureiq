import Decimal from 'decimal.js';
import type {
  ExceptionRecord,
  ExceptionSeverity,
  LineItem,
  LineMatchComparison,
  MatchingTolerances,
  MatchStatus,
  ProcurementDocument,
  ReconciliationFinding,
  ReconciliationRecord,
} from '../types/procurement.ts';
import {
  absMoney,
  addMoney,
  calcLineNet,
  mulMoney,
  pctChange,
  roundMoney,
  subMoney,
  toDecimal,
} from './money.ts';

function normalizeRef(value?: string): string {
  return (value ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

function normalizeSupplier(name?: string): string {
  return (name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\b(pvt|ltd|limited|private|inc|llc|corp|corporation|llp|co)\b\.?/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchLineItem(poLines: LineItem[], invLine: LineItem, index: number): LineItem | undefined {
  if (invLine.itemCode) {
    const byCode = poLines.find(
      (p) => p.itemCode && normalizeRef(p.itemCode) === normalizeRef(invLine.itemCode)
    );
    if (byCode) return byCode;
  }
  const byDesc = poLines.find(
    (p) =>
      p.description.trim().toLowerCase() === invLine.description.trim().toLowerCase()
  );
  if (byDesc) return byDesc;

  const byLineNum = poLines.find((p) => p.lineNumber === invLine.lineNumber);
  if (byLineNum) return byLineNum;

  return poLines[index];
}

function sumGrnQtyForLine(grns: ProcurementDocument[], poLine: LineItem | undefined, invLine: LineItem, index: number): number {
  let total = new Decimal(0);
  for (const grn of grns) {
    let matched: LineItem | undefined;
    if (poLine?.itemCode) {
      matched = grn.lineItems.find(
        (g) => g.itemCode && normalizeRef(g.itemCode) === normalizeRef(poLine.itemCode)
      );
    }
    if (!matched && invLine.itemCode) {
      matched = grn.lineItems.find(
        (g) => g.itemCode && normalizeRef(g.itemCode) === normalizeRef(invLine.itemCode)
      );
    }
    if (!matched) {
      const targetDesc = (poLine?.description ?? invLine.description).trim().toLowerCase();
      matched = grn.lineItems.find((g) => g.description.trim().toLowerCase() === targetDesc);
    }
    if (!matched) {
      matched = grn.lineItems.find((g) => g.lineNumber === (poLine?.lineNumber ?? invLine.lineNumber));
    }
    if (!matched && grn.lineItems[index]) {
      matched = grn.lineItems[index];
    }
    if (matched) {
      total = total.plus(toDecimal(matched.quantity));
    }
  }
  return roundMoney(total, 4);
}

function sumPrevInvoicedQty(
  priorInvoices: ProcurementDocument[],
  poLine: LineItem | undefined,
  invLine: LineItem,
  index: number
): number {
  let total = new Decimal(0);
  for (const prev of priorInvoices) {
    const matched = matchLineItem(prev.lineItems, poLine ?? invLine, index);
    if (matched) {
      total = total.plus(toDecimal(matched.quantity));
    }
  }
  return roundMoney(total, 4);
}

function calcEffectiveLineUnitNet(line: LineItem): number {
  if (line.quantity <= 0) return roundMoney(line.unitPrice);
  const net = calcLineNet(line.quantity, line.unitPrice, line.discountPercent, line.discountAmount);
  return roundMoney(toDecimal(net).dividedBy(toDecimal(line.quantity)), 4);
}

function calcEffectiveLineUnitTax(line: LineItem): number {
  if (line.quantity <= 0) return 0;
  const net = calcLineNet(line.quantity, line.unitPrice, line.discountPercent, line.discountAmount);
  const tax =
    line.taxAmount !== undefined
      ? toDecimal(line.taxAmount)
      : toDecimal(net).times(toDecimal(line.taxRate ?? 0).dividedBy(100));
  return roundMoney(tax.dividedBy(toDecimal(line.quantity)), 4);
}

function detectDuplicateInvoice(
  invoice: ProcurementDocument,
  allInvoices: ProcurementDocument[],
  windowDays: number
): ProcurementDocument | undefined {
  const normNum = normalizeRef(invoice.documentNumber);
  const normSup = normalizeSupplier(invoice.supplierName);
  const invDate = new Date(invoice.documentDate).getTime();

  return allInvoices.find((other) => {
    if (other.id === invoice.id) return false;
    const sameSupplier =
      (other.supplierId && invoice.supplierId && other.supplierId === invoice.supplierId) ||
      normalizeSupplier(other.supplierName) === normSup;
    if (!sameSupplier) return false;

    // Exact invoice number match from same supplier
    if (normNum && normalizeRef(other.documentNumber) === normNum) {
      return true;
    }

    // Same PO + identical amount within duplicate detection window
    const samePo =
      normalizeRef(invoice.poReference) !== '' &&
      normalizeRef(other.poReference) === normalizeRef(invoice.poReference);
    const sameAmount = absMoney(subMoney(other.totalAmount, invoice.totalAmount)) <= 0.01;
    const otherDate = new Date(other.documentDate).getTime();
    const diffDays = Number.isFinite(invDate) && Number.isFinite(otherDate)
      ? Math.abs(invDate - otherDate) / (1000 * 60 * 60 * 24)
      : 0;

    return samePo && sameAmount && diffDays <= windowDays;
  });
}

function daysBetween(a: string, b: string): number {
  const da = new Date(a).getTime();
  const db = new Date(b).getTime();
  if (!Number.isFinite(da) || !Number.isFinite(db)) return 0;
  return Math.abs(da - db) / (1000 * 60 * 60 * 24);
}

export function runThreeWayMatchForInvoice(
  invoice: ProcurementDocument,
  allDocuments: ProcurementDocument[],
  tolerances: MatchingTolerances,
  existingRecord?: ReconciliationRecord
): ReconciliationRecord {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const findings: ReconciliationFinding[] = [];
  const lineComparisons: LineMatchComparison[] = [];

  const allPos = allDocuments.filter((d) => d.documentType === 'PURCHASE_ORDER');
  const allGrns = allDocuments.filter(
    (d) => d.documentType === 'GOODS_RECEIPT' || d.documentType === 'SERVICE_ENTRY_SHEET'
  );
  const allInvoices = allDocuments.filter((d) => d.documentType === 'SUPPLIER_INVOICE');

  // 1. Locate matching PO
  const po = invoice.poReference
    ? allPos.find((p) => normalizeRef(p.documentNumber) === normalizeRef(invoice.poReference))
    : undefined;

  // 2. Duplicate invoice check
  const duplicate = detectDuplicateInvoice(invoice, allInvoices, tolerances.flagDuplicateWindowDays);
  if (duplicate) {
    findings.push({
      code: 'Duplicate Invoice',
      severity: 'Critical',
      message: `Potential duplicate of invoice ${duplicate.documentNumber} dated ${duplicate.documentDate} for ${invoice.currency} ${roundMoney(duplicate.totalAmount).toLocaleString()}.`,
      financialImpact: roundMoney(invoice.totalAmount),
      recommendedAction: `Block payment immediately and verify with AP/supplier whether ${invoice.documentNumber} duplicates ${duplicate.documentNumber}.`,
    });
  }

  // 3. Invoice internal math validation (header vs lines)
  const sumLinesNet = invoice.lineItems.reduce(
    (acc, li) => addMoney(acc, calcLineNet(li.quantity, li.unitPrice, li.discountPercent, li.discountAmount)),
    0
  );
  const sumLinesTax = invoice.lineItems.reduce((acc, li) => {
    const net = calcLineNet(li.quantity, li.unitPrice, li.discountPercent, li.discountAmount);
    const computedTax = roundMoney(toDecimal(net).times(toDecimal(li.taxRate ?? 0).dividedBy(100)));
    const actualTax = li.taxAmount !== undefined ? roundMoney(li.taxAmount) : computedTax;
    if (li.taxRate !== undefined && li.taxAmount !== undefined && absMoney(subMoney(actualTax, computedTax)) > tolerances.taxToleranceAmount) {
      findings.push({
        code: 'Incorrect Tax Calculation',
        severity: 'Medium',
        message: `Line ${li.lineNumber} tax (${actualTax}) differs from ${li.taxRate}% of net amount (${computedTax}).`,
        financialImpact: absMoney(subMoney(actualTax, computedTax)),
        recommendedAction: 'Request a revised tax invoice matching the applicable statutory tax rate.',
      });
    }
    return addMoney(acc, actualTax);
  }, 0);

  const expectedInvoiceTotal = addMoney(sumLinesNet, sumLinesTax, invoice.deliveryCharges ?? 0);
  if (
    invoice.lineItems.length > 0 &&
    absMoney(subMoney(invoice.totalAmount, expectedInvoiceTotal)) >
      Math.max(tolerances.roundingToleranceAmount, tolerances.taxToleranceAmount)
  ) {
    const headerTaxDiff = absMoney(subMoney(invoice.taxTotal, sumLinesTax));
    const isTaxDiff = headerTaxDiff > tolerances.taxToleranceAmount;
    findings.push({
      code: isTaxDiff ? 'Incorrect Tax Calculation' : 'Contract Deviation',
      severity: 'Medium',
      message: `Invoice header total (${roundMoney(invoice.totalAmount)}) does not match calculated line-item total (${expectedInvoiceTotal}).`,
      financialImpact: absMoney(subMoney(invoice.totalAmount, expectedInvoiceTotal)),
      recommendedAction: 'Verify invoice subtotal, discounts, delivery charges, and tax summary before approval.',
    });
  }

  // 4. Missing PO check
  if (!po) {
    findings.push({
      code: 'Missing Purchase Order',
      severity: 'High',
      message: invoice.poReference
        ? `Referenced PO ${invoice.poReference} was not found in procurement records.`
        : 'Supplier invoice has no purchase order reference.',
      financialImpact: roundMoney(invoice.totalAmount),
      recommendedAction: 'Obtain an approved purchase order or confirm non-PO exception authorization with procurement lead.',
    });

    const elapsed = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt));
    return {
      id: existingRecord?.id ?? `rec-${invoice.id}`,
      poNumber: invoice.poReference,
      grnIds: [],
      grnNumbers: [],
      invoiceId: invoice.id,
      invoiceNumber: invoice.documentNumber,
      supplierId: invoice.supplierId,
      supplierName: invoice.supplierName,
      category: invoice.category,
      currency: invoice.currency,
      poTotal: 0,
      grnValue: 0,
      invoiceTotal: roundMoney(invoice.totalAmount),
      supportedInvoiceValue: 0,
      discrepancyAmount: roundMoney(invoice.totalAmount),
      potentialOverpayment: roundMoney(invoice.totalAmount),
      status: duplicate ? 'Exception Detected' : 'Missing Document',
      findings,
      lineComparisons: [],
      processingTimeMs: elapsed,
      reconciledAt: new Date().toISOString(),
      dataSource: invoice.dataSource,
      humanDecision: existingRecord?.humanDecision,
      aiExplanation: existingRecord?.aiExplanation,
    };
  }

  // 5. Locate matching GRNs / SES
  const matchedGrns = allGrns.filter((g) => {
    if (invoice.grnReference && normalizeRef(g.documentNumber) === normalizeRef(invoice.grnReference)) {
      return true;
    }
    return normalizeRef(g.poReference) === normalizeRef(po.documentNumber);
  });

  // 6. Supplier mismatch check
  const supplierMatches =
    (po.supplierId && invoice.supplierId && po.supplierId === invoice.supplierId) ||
    normalizeSupplier(po.supplierName) === normalizeSupplier(invoice.supplierName);
  if (!supplierMatches) {
    findings.push({
      code: 'Supplier Discrepancy',
      severity: 'High',
      message: `Invoice supplier "${invoice.supplierName}" does not match PO supplier "${po.supplierName}".`,
      financialImpact: roundMoney(invoice.totalAmount),
      recommendedAction: 'Confirm legal entity name and GST/Tax ID with vendor master data before releasing payment.',
    });
  }

  // 7. Currency consistency check
  if (po.currency !== invoice.currency) {
    findings.push({
      code: 'Currency Inconsistency',
      severity: 'High',
      message: `Currency mismatch: PO is in ${po.currency}, invoice is billed in ${invoice.currency}.`,
      financialImpact: roundMoney(invoice.totalAmount),
      recommendedAction: 'Re-issue invoice in contracted PO currency or document authorized FX conversion rate.',
    });
  }

  // 8. Missing GRN check
  const missingGrn = matchedGrns.length === 0 && tolerances.requireGoodsReceipt;
  if (missingGrn) {
    findings.push({
      code: 'Missing Goods Receipt',
      severity: 'High',
      message: `No Goods Receipt Note or Service Entry Sheet recorded against PO ${po.documentNumber}.`,
      financialImpact: roundMoney(invoice.totalAmount),
      recommendedAction: 'Confirm physical receipt or service completion with the warehouse/business owner before payment.',
    });
  }

  // 9. Prior invoices for the same PO (excluding duplicates and current invoice)
  const priorInvoices = allInvoices.filter((other) => {
    if (other.id === invoice.id) return false;
    if (duplicate && other.id === duplicate.id) return false;
    if (normalizeRef(other.poReference) !== normalizeRef(po.documentNumber)) return false;
    const otherTime = new Date(other.documentDate).getTime();
    const invTime = new Date(invoice.documentDate).getTime();
    if (otherTime < invTime) return true;
    if (otherTime === invTime) return other.id < invoice.id;
    return false;
  });

  // 10. Line-by-line deterministic 3-way comparison
  let supportedTotal = 0;
  let grnTotalValue = 0;
  let hasPriceBreach = false;
  let hasQtyOverBilledVsGrn = false;
  let hasPartialDelivery = false;
  let hasToleranceHit = false;
  let hasOverCumulativePo = false;

  invoice.lineItems.forEach((invLine, idx) => {
    const poLine = matchLineItem(po.lineItems, invLine, idx);
    const poQty = poLine ? roundMoney(poLine.quantity, 4) : 0;
    const poUnitPrice = poLine ? roundMoney(poLine.unitPrice, 4) : 0;
    const grnQty = sumGrnQtyForLine(matchedGrns, poLine, invLine, idx);
    const previouslyInvoicedQty = sumPrevInvoicedQty(priorInvoices, poLine, invLine, idx);
    const invoiceQty = roundMoney(invLine.quantity, 4);
    const invoiceUnitPrice = roundMoney(invLine.unitPrice, 4);

    const poUnitNet = poLine ? calcEffectiveLineUnitNet(poLine) : 0;
    const poUnitTax = poLine ? calcEffectiveLineUnitTax(poLine) : 0;
    const poUnitGross = addMoney(poUnitNet, poUnitTax);

    const invUnitNet = calcEffectiveLineUnitNet(invLine);
    const invUnitTax = calcEffectiveLineUnitTax(invLine);
    const invLineNet = calcLineNet(invLine.quantity, invLine.unitPrice, invLine.discountPercent, invLine.discountAmount);
    const invLineTax =
      invLine.taxAmount !== undefined
        ? roundMoney(invLine.taxAmount)
        : roundMoney(toDecimal(invLineNet).times(toDecimal(invLine.taxRate ?? 0).dividedBy(100)));
    const invoicedLineTotal = addMoney(invLineNet, invLineTax);

    const poExpectedLineTotal = poLine
      ? mulMoney(poQty, poUnitGross)
      : 0;

    // Supported quantity for this invoice cannot exceed available received quantity (unless no GRN is required)
    const availableGrnQty = matchedGrns.length > 0
      ? Math.max(0, subMoney(grnQty, previouslyInvoicedQty))
      : tolerances.requireGoodsReceipt
        ? 0
        : poQty;

    const supportedQty = Math.min(invoiceQty, availableGrnQty);
    const supportedUnitGross = Math.min(poUnitGross || addMoney(invUnitNet, invUnitTax), addMoney(invUnitNet, invUnitTax));
    const lineSupportedTotal = poLine
      ? mulMoney(supportedQty, po.currency === invoice.currency ? Math.min(poUnitGross, addMoney(invUnitNet, invUnitTax)) : 0)
      : 0;

    const lineGrnValue = poLine ? mulMoney(grnQty, poUnitGross) : 0;
    grnTotalValue = addMoney(grnTotalValue, lineGrnValue);

    const priceDiff = subMoney(invoiceUnitPrice, poUnitPrice);
    const priceDiffPercent = pctChange(invoiceUnitPrice, poUnitPrice);
    const qtyDiffVsGrn = subMoney(invoiceQty, availableGrnQty);
    const qtyDiffVsPo = subMoney(addMoney(previouslyInvoicedQty, invoiceQty), poQty);
    const remainingReceivableQty = Math.max(0, subMoney(poQty, grnQty));

    const issues: string[] = [];
    let lineWithinTolerance = true;

    if (!poLine) {
      issues.push('Unmatched invoice line not present on PO');
      lineWithinTolerance = false;
      findings.push({
        code: 'Contract Deviation',
        severity: 'High',
        message: `Invoice line "${invLine.description}" is not listed on PO ${po.documentNumber}.`,
        financialImpact: invoicedLineTotal,
        recommendedAction: 'Confirm whether this line item was authorized via a PO amendment.',
      });
    } else {
      // Price variance check (only when currencies match)
      if (po.currency === invoice.currency && Math.abs(priceDiff) > 0.009) {
        const absPct = Math.abs(priceDiffPercent);
        if (absPct <= tolerances.priceVariancePercent) {
          hasToleranceHit = true;
          issues.push(`Unit price variance (${priceDiffPercent > 0 ? '+' : ''}${priceDiffPercent}%) within ${tolerances.priceVariancePercent}% tolerance`);
        } else {
          hasPriceBreach = true;
          lineWithinTolerance = false;
          const impact = roundMoney(toDecimal(Math.max(0, priceDiff)).times(toDecimal(invoiceQty)));
          issues.push(`Unit price ${invoiceUnitPrice} exceeds PO price ${poUnitPrice} by ${priceDiffPercent}%`);
          findings.push({
            code: 'Price Mismatch',
            severity: absPct > 10 ? 'High' : 'Medium',
            message: `Line ${invLine.lineNumber} (${invLine.description}): Invoiced unit price ${invoice.currency} ${invoiceUnitPrice} vs PO price ${po.currency} ${poUnitPrice} (${priceDiffPercent > 0 ? '+' : ''}${priceDiffPercent}%).`,
            financialImpact: impact > 0 ? impact : absMoney(mulMoney(priceDiff, invoiceQty)),
            recommendedAction: 'Hold excess price variance and request a revised invoice or approved price amendment.',
          });
        }
      }

      // Quantity variance against GRN (when GRNs exist)
      if (matchedGrns.length > 0 && qtyDiffVsGrn > 0) {
        const overPct = availableGrnQty > 0 ? pctChange(invoiceQty, availableGrnQty) : 100;
        if (Math.abs(overPct) <= tolerances.quantityVariancePercent && availableGrnQty > 0) {
          hasToleranceHit = true;
          issues.push(`Quantity variance (+${overPct}%) within ${tolerances.quantityVariancePercent}% tolerance`);
        } else {
          hasQtyOverBilledVsGrn = true;
          lineWithinTolerance = false;
          const unreceivedImpact = mulMoney(qtyDiffVsGrn, poUnitGross);
          issues.push(`Invoiced ${invoiceQty} vs available received ${availableGrnQty} (${qtyDiffVsGrn} unreceived)`);
          findings.push({
            code: 'Quantity Mismatch',
            severity: 'High',
            message: `Line ${invLine.lineNumber} (${invLine.description}): Invoiced ${invoiceQty} units, but only ${availableGrnQty} received units are available for billing (PO qty: ${poQty}${previouslyInvoicedQty > 0 ? `, previously invoiced: ${previouslyInvoicedQty}` : ''}).`,
            financialImpact: unreceivedImpact,
            recommendedAction: `Hold ${invoice.currency} ${unreceivedImpact.toLocaleString()} until remaining ${qtyDiffVsGrn} units are received or request a credit note for the short-shipped quantity.`,
          });
        }
      } else if (matchedGrns.length > 0 && grnQty < poQty && qtyDiffVsGrn === 0) {
        hasPartialDelivery = true;
        issues.push(`Partial delivery billed accurately (${invoiceQty} of ${poQty} ordered)`);
      }

      // Cumulative PO quantity over-billing check
      if (qtyDiffVsPo > 0) {
        hasOverCumulativePo = true;
        lineWithinTolerance = false;
        const poOverImpact = mulMoney(qtyDiffVsPo, poUnitGross);
        issues.push(`Cumulative billed qty (${addMoney(previouslyInvoicedQty, invoiceQty)}) exceeds PO qty (${poQty})`);
        if (!hasQtyOverBilledVsGrn) {
          findings.push({
            code: 'Quantity Mismatch',
            severity: 'High',
            message: `Line ${invLine.lineNumber} (${invLine.description}): Cumulative invoiced quantity (${addMoney(previouslyInvoicedQty, invoiceQty)}) exceeds PO ordered quantity (${poQty}).`,
            financialImpact: poOverImpact,
            recommendedAction: 'Verify duplicate shipment or amend PO quantity prior to releasing payment.',
          });
        }
      } else if (matchedGrns.length > 0 && invoiceQty < poQty && addMoney(previouslyInvoicedQty, invoiceQty) < poQty) {
        hasPartialDelivery = true;
      }

      // Tax amount mismatch vs PO unit tax ratio
      if (po.currency === invoice.currency && poLine.taxRate !== undefined && invLine.taxRate !== undefined && poLine.taxRate !== invLine.taxRate) {
        const expectedTax = roundMoney(toDecimal(invLineNet).times(toDecimal(poLine.taxRate).dividedBy(100)));
        const diff = absMoney(subMoney(invLineTax, expectedTax));
        if (diff > tolerances.taxToleranceAmount) {
          lineWithinTolerance = false;
          issues.push(`Tax rate ${invLine.taxRate}% differs from PO tax rate ${poLine.taxRate}%`);
          findings.push({
            code: 'Incorrect Tax Calculation',
            severity: 'Medium',
            message: `Line ${invLine.lineNumber}: Invoice tax rate ${invLine.taxRate}% vs PO tax rate ${poLine.taxRate}% (difference ${invoice.currency} ${diff}).`,
            financialImpact: diff,
            recommendedAction: 'Verify HSN/SAC classification and statutory tax rate with supplier.',
          });
        }
      }
    }

    supportedTotal = addMoney(supportedTotal, lineSupportedTotal);
    const varianceAmount = subMoney(invoicedLineTotal, lineSupportedTotal);

    lineComparisons.push({
      lineNumber: invLine.lineNumber,
      description: invLine.description,
      poItemCode: poLine?.itemCode ?? invLine.itemCode,
      poQty,
      grnQty,
      previouslyInvoicedQty,
      invoiceQty,
      remainingReceivableQty,
      poUnitPrice,
      invoiceUnitPrice,
      priceDiff,
      priceDiffPercent,
      qtyDiffVsGrn,
      qtyDiffVsPo,
      poTaxAmount: roundMoney(poLine?.taxAmount ?? mulMoney(poQty, poUnitTax)),
      invoiceTaxAmount: invLineTax,
      expectedLineTotal: poExpectedLineTotal,
      invoicedLineTotal,
      supportedLineTotal: lineSupportedTotal,
      varianceAmount,
      issues,
      withinTolerance: lineWithinTolerance,
    });
  });

  // Include rounding tolerance for supported total when no hard breaches exist
  const invoiceTotal = roundMoney(invoice.totalAmount);
  const rawDiscrepancy = subMoney(invoiceTotal, supportedTotal);
  const discrepancyAmount = missingGrn
    ? invoiceTotal
    : absMoney(rawDiscrepancy) <= tolerances.roundingToleranceAmount && !hasPriceBreach && !hasQtyOverBilledVsGrn && !duplicate
      ? 0
      : roundMoney(rawDiscrepancy);

  const potentialOverpayment =
    duplicate
      ? invoiceTotal
      : po.currency !== invoice.currency || !supplierMatches
        ? invoiceTotal
        : Math.max(0, discrepancyAmount);

  // Determine deterministic status
  let status: MatchStatus;
  if (duplicate) {
    status = 'Exception Detected';
  } else if (missingGrn) {
    status = 'Missing Document';
  } else if (po.currency !== invoice.currency || !supplierMatches) {
    status = 'Exception Detected';
  } else if (hasQtyOverBilledVsGrn && !hasPriceBreach && findings.every((f) => f.code === 'Quantity Mismatch')) {
    // Classic quantity hold (e.g., PO 100, GRN 90, Invoice 100 -> Hold for Review)
    status = 'Hold for Review';
  } else if (hasQtyOverBilledVsGrn || hasPriceBreach || hasOverCumulativePo) {
    status = potentialOverpayment > 0 && hasQtyOverBilledVsGrn ? 'Hold for Review' : 'Exception Detected';
  } else if (findings.some((f) => f.severity === 'High' || f.severity === 'Critical' || f.severity === 'Medium')) {
    status = 'Exception Detected';
  } else if (hasPartialDelivery) {
    status = 'Partial Match';
  } else if (hasToleranceHit || absMoney(subMoney(invoiceTotal, supportedTotal)) > 0) {
    status = 'Matched Within Tolerance';
  } else {
    status = 'Matched';
  }

  // Silence unused helper warning
  void daysBetween;

  const elapsed = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt));

  return {
    id: existingRecord?.id ?? `rec-${invoice.id}`,
    poNumber: po.documentNumber,
    poId: po.id,
    grnIds: matchedGrns.map((g) => g.id),
    grnNumbers: matchedGrns.map((g) => g.documentNumber),
    invoiceId: invoice.id,
    invoiceNumber: invoice.documentNumber,
    supplierId: invoice.supplierId ?? po.supplierId,
    supplierName: invoice.supplierName,
    category: invoice.category || po.category,
    currency: invoice.currency,
    poTotal: roundMoney(po.totalAmount),
    grnValue: roundMoney(grnTotalValue),
    invoiceTotal,
    supportedInvoiceValue: missingGrn ? 0 : roundMoney(supportedTotal),
    discrepancyAmount,
    potentialOverpayment: roundMoney(potentialOverpayment),
    status,
    findings,
    lineComparisons,
    processingTimeMs: elapsed,
    reconciledAt: new Date().toISOString(),
    dataSource: invoice.dataSource,
    humanDecision: existingRecord?.humanDecision,
    aiExplanation: existingRecord?.aiExplanation,
  };
}

export function runAllReconciliations(
  documents: ProcurementDocument[],
  tolerances: MatchingTolerances,
  existingReconciliations: ReconciliationRecord[] = []
): ReconciliationRecord[] {
  const existingMap = new Map(existingReconciliations.map((r) => [r.invoiceId, r]));
  const invoices = documents.filter((d) => d.documentType === 'SUPPLIER_INVOICE');
  return invoices.map((inv) =>
    runThreeWayMatchForInvoice(inv, documents, tolerances, existingMap.get(inv.id))
  );
}

export function syncExceptionsFromReconciliations(
  reconciliations: ReconciliationRecord[],
  existingExceptions: ExceptionRecord[]
): ExceptionRecord[] {
  const existingByKey = new Map<string, ExceptionRecord>();
  for (const ex of existingExceptions) {
    existingByKey.set(`${ex.documentId}::${ex.exceptionCategory}`, ex);
  }

  const next: ExceptionRecord[] = [];
  const seenKeys = new Set<string>();

  for (const rec of reconciliations) {
    for (const finding of rec.findings) {
      const key = `${rec.invoiceId}::${finding.code}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const prior = existingByKey.get(key);
      if (prior) {
        next.push({
          ...prior,
          reconciliationId: rec.id,
          financialExposure: roundMoney(finding.financialImpact),
          description: finding.message,
          recommendedAction: finding.recommendedAction,
          severity: higherSeverity(prior.severity, finding.severity),
        });
      } else {
        next.push({
          id: `exc-${rec.invoiceId}-${finding.code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          reconciliationId: rec.id,
          documentId: rec.invoiceId,
          documentNumber: rec.invoiceNumber,
          poNumber: rec.poNumber,
          supplierName: rec.supplierName,
          category: rec.category,
          exceptionCategory: finding.code,
          severity: finding.severity,
          currency: rec.currency,
          financialExposure: roundMoney(finding.financialImpact),
          description: finding.message,
          recommendedAction: finding.recommendedAction,
          owner: defaultOwnerForCategory(finding.code),
          status: 'Open',
          resolutionNotes: '',
          createdAt: rec.reconciledAt,
          updatedAt: rec.reconciledAt,
          dataSource: rec.dataSource,
          activityLog: [
            {
              id: `act-${rec.invoiceId}-${Date.now()}-${next.length}`,
              timestamp: rec.reconciledAt,
              actor: 'Reconciliation Engine',
              action: `Detected ${finding.code} (${finding.severity} severity)`,
              toStatus: 'Open',
              note: finding.message,
            },
          ],
        });
      }
    }
  }

  // Keep manually closed/rejected historical exceptions that are no longer flagged
  for (const ex of existingExceptions) {
    const key = `${ex.documentId}::${ex.exceptionCategory}`;
    if (!seenKeys.has(key) && (ex.status === 'Resolved' || ex.status === 'Rejected')) {
      next.push(ex);
    }
  }

  return next.sort((a, b) => b.financialExposure - a.financialExposure);
}

function higherSeverity(a: ExceptionSeverity, b: ExceptionSeverity): ExceptionSeverity {
  const rank: Record<ExceptionSeverity, number> = { Low: 1, Medium: 2, High: 3, Critical: 4 };
  return rank[a] >= rank[b] ? a : b;
}

function defaultOwnerForCategory(category: string): string {
  switch (category) {
    case 'Duplicate Invoice':
    case 'Incorrect Tax Calculation':
      return 'AP Controls';
    case 'Price Mismatch':
    case 'Contract Deviation':
    case 'Currency Inconsistency':
      return 'Category Manager';
    case 'Missing Goods Receipt':
    case 'Quantity Mismatch':
      return 'Warehouse / Receiving';
    default:
      return 'Procurement Ops';
  }
}
