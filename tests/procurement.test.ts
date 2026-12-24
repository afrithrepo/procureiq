import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDemoState, DEFAULT_SETTINGS } from '../src/data/demoDataset.ts';
import { calcTimeSavedPercent, computeDashboardMetrics } from '../src/lib/analytics.ts';
import { addMoney, calcLineNet, calcLineTax, mulMoney, subMoney } from '../src/lib/money.ts';
import { calculateQuotationTco, evaluateRfqQuotations } from '../src/lib/quotations.ts';
import { runAllReconciliations } from '../src/lib/reconciliation.ts';

test('Decimal-safe arithmetic avoids floating-point drift', () => {
  assert.equal(addMoney(0.1, 0.2), 0.3);
  assert.equal(subMoney(1000.1, 0.3), 999.8);
  assert.equal(mulMoney(100, 500), 50000);
  const net = calcLineNet(10, 199.99, 5);
  assert.equal(net, 1899.91);
  assert.equal(calcLineTax(net, 18), 341.98);
});

test('Demo dataset contains at least 10 suppliers and 20 purchase orders', () => {
  const demo = buildDemoState();
  assert.ok(demo.suppliers.length >= 10, `Expected >= 10 suppliers, got ${demo.suppliers.length}`);
  const poCount = demo.documents.filter((d) => d.documentType === 'PURCHASE_ORDER').length;
  assert.equal(poCount, 20, `Expected 20 POs, got ${poCount}`);
});

test('Mandatory validation case: PO 100x500, GRN 90, Invoice 100x500 -> Hold for Review', () => {
  const demo = buildDemoState();
  const rec = demo.reconciliations.find((r) => r.invoiceNumber === 'INV-2026-1001');
  assert.ok(rec, 'Expected reconciliation for INV-2026-1001');
  assert.equal(rec.poTotal, 50000);
  assert.equal(rec.invoiceTotal, 50000);
  assert.equal(rec.supportedInvoiceValue, 45000);
  assert.equal(rec.discrepancyAmount, 5000);
  assert.equal(rec.potentialOverpayment, 5000);
  assert.equal(rec.status, 'Hold for Review');
  assert.ok(rec.findings.some((f) => f.code === 'Quantity Mismatch'));
});

test('Three-way matching detects duplicate invoice, missing PO, missing GRN, price/tax variances, partial & tolerance matches', () => {
  const demo = buildDemoState();
  const byInv = (num: string) => demo.reconciliations.find((r) => r.invoiceNumber === num);

  // Clean match
  assert.equal(byInv('INV-2026-1002')?.status, 'Matched');
  assert.equal(byInv('INV-2026-1002')?.discrepancyAmount, 0);

  // Price mismatch
  assert.equal(byInv('INV-2026-1003')?.status, 'Exception Detected');
  assert.ok(byInv('INV-2026-1003')?.findings.some((f) => f.code === 'Price Mismatch'));

  // Duplicate invoice
  assert.equal(byInv('INV-2026-1005-DUP')?.status, 'Exception Detected');
  assert.ok(byInv('INV-2026-1005-DUP')?.findings.some((f) => f.code === 'Duplicate Invoice'));

  // Missing GRN
  assert.equal(byInv('INV-2026-1006')?.status, 'Missing Document');
  assert.ok(byInv('INV-2026-1006')?.findings.some((f) => f.code === 'Missing Goods Receipt'));

  // Partial delivery matched cleanly
  assert.equal(byInv('INV-2026-1007')?.status, 'Partial Match');
  assert.equal(byInv('INV-2026-1007')?.discrepancyAmount, 0);

  // Matched within tolerance (+0.9% price variance <= 1.5%)
  assert.equal(byInv('INV-2026-1008')?.status, 'Matched Within Tolerance');

  // Tax calculation mismatch
  assert.ok(byInv('INV-2026-1009')?.findings.some((f) => f.code === 'Incorrect Tax Calculation'));

  // Missing PO
  assert.equal(byInv('INV-2026-9001')?.status, 'Missing Document');
  assert.ok(byInv('INV-2026-9001')?.findings.some((f) => f.code === 'Missing Purchase Order'));
});

test('Reconciliation reacts to tolerance updates deterministically', () => {
  const demo = buildDemoState();
  const strict = runAllReconciliations(demo.documents, {
    ...DEFAULT_SETTINGS.tolerances,
    priceVariancePercent: 0.1,
  });
  const inv1008 = strict.find((r) => r.invoiceNumber === 'INV-2026-1008');
  assert.equal(inv1008?.status, 'Exception Detected');
});

test('Vendor quotation TCO and weighted ranking calculations are deterministic', () => {
  const demo = buildDemoState();
  const rfq = demo.rfqs.find((r) => r.rfqNumber === 'RFQ-2026-041');
  assert.ok(rfq);
  const evaluated = evaluateRfqQuotations(rfq);
  assert.equal(evaluated.length, 3);
  assert.equal(evaluated[0].rank, 1);
  for (const ev of evaluated) {
    assert.equal(ev.tco, calculateQuotationTco(ev.quotation));
  }
  const missingWarrantyQuote = evaluated.find((e) => e.quotation.warrantyMonths === null);
  assert.ok(missingWarrantyQuote?.missingCriteria.includes('Warranty'));
});

test('Dashboard metrics and Time Saved (%) formula compute accurately', () => {
  const demo = buildDemoState();
  const metrics = computeDashboardMetrics(demo.documents, demo.reconciliations, demo.exceptions);
  assert.equal(metrics.totalPurchaseOrders, 20);
  assert.ok(metrics.totalSpend > 0);
  assert.ok(metrics.potentialOverpayment >= 5000);

  assert.equal(calcTimeSavedPercent(20, 5), 75);
  assert.equal(calcTimeSavedPercent(null, 5), null);
  assert.equal(calcTimeSavedPercent(0, 5), null);
});
