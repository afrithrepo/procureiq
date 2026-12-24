import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  Sparkles,
} from 'lucide-react';
import type {
  EvaluationWeights,
  ProcurementDocument,
  RfqComparison,
  VendorQuotationEntry,
} from '../../types/procurement.ts';
import { evaluateRfqQuotations, normalizeWeights } from '../../lib/quotations.ts';
import { addMoney, formatCurrency } from '../../lib/money.ts';
import { exportSupplierEvaluationReport } from '../../lib/exporters.ts';
import { parseApiResponse } from '../../lib/api.ts';

interface QuotationsViewProps {
  rfqs: RfqComparison[];
  uploadedQuotes: ProcurementDocument[];
  isDark: boolean;
  onUpdateRfq: (rfq: RfqComparison) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function QuotationsView({
  rfqs,
  uploadedQuotes,
  isDark,
  onUpdateRfq,
  onNotify,
}: QuotationsViewProps) {
  const [selectedRfqId, setSelectedRfqId] = useState<string>(rfqs[0]?.id ?? '');
  const [evaluating, setEvaluating] = useState(false);

  const activeRfq = rfqs.find((r) => r.id === selectedRfqId) ?? rfqs[0] ?? null;

  const evaluated = useMemo(
    () => (activeRfq ? evaluateRfqQuotations(activeRfq) : []),
    [activeRfq]
  );

  const normWeights = activeRfq ? normalizeWeights(activeRfq.weights) : null;

  const chartData = evaluated.map((ev) => ({
    supplier: ev.quotation.supplierName.length > 18
      ? `${ev.quotation.supplierName.slice(0, 17)}…`
      : ev.quotation.supplierName,
    tco: ev.tco,
    score: ev.weightedScore,
  }));

  const updateWeight = (key: keyof EvaluationWeights, value: number) => {
    if (!activeRfq) return;
    onUpdateRfq({
      ...activeRfq,
      weights: { ...activeRfq.weights, [key]: Math.max(0, value) },
    });
  };

  const handleAttachUploadedQuote = (doc: ProcurementDocument) => {
    if (!activeRfq) return;
    if (activeRfq.quotations.some((q) => q.documentId === doc.id)) {
      onNotify('This uploaded quotation is already included in the active RFQ.', 'info');
      return;
    }
    const payMatch = doc.paymentTerms?.match(/\d+/);
    const entry: VendorQuotationEntry = {
      id: `qt-up-${Date.now()}`,
      rfqId: activeRfq.id,
      documentId: doc.id,
      supplierName: doc.supplierName || 'Unnamed Supplier',
      supplierEmail: doc.supplierEmail,
      quotationNumber: doc.documentNumber || 'UNNUMBERED',
      quotationDate: doc.documentDate,
      currency: doc.currency,
      subtotal: doc.subtotal,
      discountAmount: doc.discountTotal,
      taxAmount: doc.taxTotal,
      deliveryCharges: doc.deliveryCharges ?? 0,
      totalQuotedValue: doc.totalAmount || addMoney(doc.subtotal - doc.discountTotal, doc.taxTotal, doc.deliveryCharges ?? 0),
      deliveryTimelineDays: doc.deliveryTimelineDays ?? null,
      paymentTerms: doc.paymentTerms ?? null,
      paymentTermsNetDays: payMatch ? Number(payMatch[0]) : null,
      warrantyMonths: doc.warrantyMonths ?? null,
      technicalCompliance: 'Unverified',
      technicalScore: null,
      commercialConditions: doc.notes ?? 'Extracted from uploaded quotation. Verify commercial conditions.',
      lineItems: doc.lineItems,
      uncertainFields: doc.fieldFlags.filter((f) => f.status !== 'confirmed').map((f) => f.field),
      deviations: [],
      dataSource: 'uploaded',
    };
    onUpdateRfq({ ...activeRfq, quotations: [...activeRfq.quotations, entry] });
    onNotify(`Added quotation ${entry.quotationNumber} to ${activeRfq.rfqNumber}.`, 'success');
  };

  const handleAiEvaluate = async () => {
    if (!activeRfq) return;
    setEvaluating(true);
    try {
      const response = await fetch('/api/quotations/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rfqNumber: activeRfq.rfqNumber,
          title: activeRfq.title,
          currency: activeRfq.currency,
          requirementSummary: activeRfq.requirementSummary,
          targetBudget: activeRfq.targetBudget,
          weights: normWeights ?? activeRfq.weights,
          evaluatedQuotations: evaluated.map((ev) => ({
            rank: ev.rank,
            supplierName: ev.quotation.supplierName,
            quotationNumber: ev.quotation.quotationNumber,
            tco: ev.tco,
            deltaVsLowestTco: ev.deltaVsLowestTco,
            deliveryTimelineDays: ev.quotation.deliveryTimelineDays,
            paymentTerms: ev.quotation.paymentTerms,
            warrantyMonths: ev.quotation.warrantyMonths,
            technicalCompliance: ev.quotation.technicalCompliance,
            weightedScore: ev.weightedScore,
            missingCriteria: ev.missingCriteria,
            deviations: ev.quotation.deviations,
            uncertainFields: ev.quotation.uncertainFields,
          })),
        }),
      });
      const data = await parseApiResponse<{
        summary: string;
        commercialDeviations?: string[];
        negotiationPoints?: string[];
        cautionNotes?: string[];
        generatedAt?: string;
      }>(response);
      onUpdateRfq({
        ...activeRfq,
        aiEvaluation: {
          summary: data.summary,
          commercialDeviations: data.commercialDeviations ?? [],
          negotiationPoints: data.negotiationPoints ?? [],
          cautionNotes: data.cautionNotes ?? [],
          generatedAt: data.generatedAt ?? new Date().toISOString(),
        },
      });
      onNotify('Vendor evaluation summary generated. Final selection requires human approval.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to evaluate quotations.', 'error');
    } finally {
      setEvaluating(false);
    }
  };

  if (!activeRfq) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
        No RFQ quotation comparisons available. Load demo data in Settings or upload vendor quotations.
      </div>
    );
  }

  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Vendor Quotation Comparison
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Compare total cost of ownership, weighted commercial criteria, deviations, and missing terms.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportSupplierEvaluationReport(activeRfq, 'xlsx')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportSupplierEvaluationReport(activeRfq, 'pdf')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </button>
          <button
            type="button"
            disabled={evaluating}
            onClick={handleAiEvaluate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {evaluating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Generate AI Summary
          </button>
        </div>
      </div>

      {/* RFQ Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        {rfqs.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setSelectedRfqId(r.id)}
            className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
              r.id === activeRfq.id
                ? 'border-navy-900 bg-navy-900 text-white dark:border-teal-600 dark:bg-teal-700'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {r.rfqNumber} · {r.quotations.length} quotes
          </button>
        ))}

        {uploadedQuotes.length > 0 && (
          <select
            defaultValue=""
            onChange={(e) => {
              const doc = uploadedQuotes.find((d) => d.id === e.target.value);
              if (doc) handleAttachUploadedQuote(doc);
              e.target.value = '';
            }}
            className="rounded-lg border border-dashed border-teal-500 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-teal-800 dark:text-teal-300"
          >
            <option value="" disabled>+ Attach uploaded quotation…</option>
            {uploadedQuotes.map((uq) => (
              <option key={uq.id} value={uq.id}>
                {uq.documentNumber} — {uq.supplierName}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Requirement Brief + Weights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <div className="text-xs font-mono text-slate-500">{activeRfq.rfqNumber} · {activeRfq.category}</div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{activeRfq.title}</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{activeRfq.requirementSummary}</p>
          <div className="pt-2 text-xs text-slate-500 dark:text-slate-400">
            Target budget:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {formatCurrency(activeRfq.targetBudget, activeRfq.currency)}
            </span>
          </div>
          {activeRfq.humanApprovedSupplierId && (
            <div className="pt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Human-approved for award:{' '}
              {activeRfq.quotations.find((q) => q.id === activeRfq.humanApprovedSupplierId)?.supplierName}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Configurable Supplier Evaluation Weights
            </h3>
            <span className="text-[11px] text-slate-500">Auto-normalized to 100%</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {(
              [
                ['totalCost', 'Total Cost (TCO)'],
                ['deliveryTime', 'Delivery Timeline'],
                ['paymentTerms', 'Payment Terms'],
                ['warranty', 'Warranty Period'],
                ['technicalCompliance', 'Technical Compliance'],
              ] as Array<[keyof EvaluationWeights, string]>
            ).map(([key, label]) => (
              <label key={key} className="space-y-1.5 block">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{label}</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {normWeights?.[key] ?? 0}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={activeRfq.weights[key]}
                  onChange={(e) => updateWeight(key, Number(e.target.value))}
                  className="w-full accent-teal-700"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Comparison Matrix */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-medium">Rank</th>
                <th className="px-4 py-3 font-medium">Supplier / Quote</th>
                <th className="px-4 py-3 font-medium text-right">Subtotal</th>
                <th className="px-4 py-3 font-medium text-right">Discount</th>
                <th className="px-4 py-3 font-medium text-right">Tax & Freight</th>
                <th className="px-4 py-3 font-medium text-right">TCO</th>
                <th className="px-4 py-3 font-medium">Delivery</th>
                <th className="px-4 py-3 font-medium">Payment</th>
                <th className="px-4 py-3 font-medium">Warranty</th>
                <th className="px-4 py-3 font-medium">Compliance</th>
                <th className="px-4 py-3 font-medium text-right">Score</th>
                <th className="px-4 py-3 font-medium text-right">Award</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {evaluated.map((ev) => {
                const q = ev.quotation;
                const isApproved = activeRfq.humanApprovedSupplierId === q.id;
                return (
                  <tr key={q.id} className={isApproved ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      #{ev.rank}
                    </td>
                    <td className="px-4 py-3 min-w-[200px]">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{q.supplierName}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {q.quotationNumber} · {q.quotationDate}
                      </div>
                      {(q.deviations.length > 0 || q.uncertainFields.length > 0) && (
                        <div className="mt-1 flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                          <span>
                            {[...q.deviations, ...q.uncertainFields.map((u) => `${u} uncertain`)].join(' · ')}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatCurrency(q.subtotal, q.currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-teal-700 dark:text-teal-400">
                      {q.discountAmount > 0 ? `-${formatCurrency(q.discountAmount, q.currency)}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatCurrency(addMoney(q.taxAmount, q.deliveryCharges), q.currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatCurrency(ev.tco, q.currency)}
                      </div>
                      {ev.deltaVsLowestTco > 0 && (
                        <div className="text-[11px] text-slate-500">
                          +{formatCurrency(ev.deltaVsLowestTco, q.currency)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums">
                      {q.deliveryTimelineDays !== null ? `${q.deliveryTimelineDays} days` : <span className="text-amber-600">Missing</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {q.paymentTerms ?? <span className="text-amber-600">Missing</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums">
                      {q.warrantyMonths !== null ? `${q.warrantyMonths} mo` : <span className="text-amber-600">Missing</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{q.technicalCompliance}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                      {ev.weightedScore}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateRfq({
                            ...activeRfq,
                            humanApprovedSupplierId: isApproved ? undefined : q.id,
                          });
                          onNotify(
                            isApproved
                              ? 'Cleared award approval.'
                              : `Marked ${q.supplierName} as human-approved candidate.`,
                            'success'
                          );
                        }}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                          isApproved
                            ? 'bg-emerald-700 text-white'
                            : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isApproved ? 'Approved' : 'Approve'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* TCO Chart + AI Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Total Cost of Ownership Comparison
          </h3>
          <p className="text-xs text-slate-500 mb-4">Includes subtotal less discount plus tax and delivery charges</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="supplier" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(Number(v), activeRfq.currency, true)}
                />
                <Tooltip
                  formatter={(v) => formatCurrency(Number(v), activeRfq.currency)}
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="tco" name="TCO" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            AI Evaluation Summary & Negotiation Points
          </h3>
          {!activeRfq.aiEvaluation ? (
            <div className="py-8 text-center space-y-2 text-slate-500">
              <Plus className="h-5 w-5 mx-auto opacity-40" />
              <p>Click “Generate AI Summary” to synthesize commercial deviations and negotiation leverage.</p>
              <p className="text-[11px]">Supplier recommendations remain subject to human approval.</p>
            </div>
          ) : (
            <div className="space-y-3 leading-relaxed">
              <p className="text-slate-700 dark:text-slate-300">{activeRfq.aiEvaluation.summary}</p>
              {activeRfq.aiEvaluation.negotiationPoints.length > 0 && (
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Recommended negotiation points</h4>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    {activeRfq.aiEvaluation.negotiationPoints.map((p, i) => <li key={i}>{p}</li>)}
                  </ul>
                </div>
              )}
              {activeRfq.aiEvaluation.commercialDeviations.length > 0 && (
                <div>
                  <h4 className="font-semibold text-amber-800 dark:text-amber-300 mb-1">Commercial deviations</h4>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    {activeRfq.aiEvaluation.commercialDeviations.map((p, i) => <li key={i}>{p}</li>)}
                  </ul>
                </div>
              )}
              {activeRfq.aiEvaluation.cautionNotes.length > 0 && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {activeRfq.aiEvaluation.cautionNotes.join(' · ')}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
