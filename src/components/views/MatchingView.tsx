import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  MatchingTolerances,
  MatchStatus,
  ReconciliationRecord,
} from '../../types/procurement.ts';
import { formatCurrency } from '../../lib/money.ts';
import { exportReconciliationReport } from '../../lib/exporters.ts';
import { parseApiResponse } from '../../lib/api.ts';
import { DataSourceText, MatchStatusText } from '../shared/StatusText.tsx';

interface MatchingViewProps {
  reconciliations: ReconciliationRecord[];
  tolerances: MatchingTolerances;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onUpdateTolerances: (tolerances: MatchingTolerances) => void;
  onReRunAll: () => void;
  onHumanDecision: (
    recId: string,
    decision: 'Approved' | 'Held' | 'Rejected' | 'Escalated',
    note: string
  ) => void;
  onSaveAiExplanation: (
    recId: string,
    explanation: {
      summary: string;
      rootCauses: string[];
      recommendedActions: string[];
      generatedAt: string;
    }
  ) => void;
  onDraftCommunication: (rec: ReconciliationRecord) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const STATUS_OPTIONS: Array<'ALL' | MatchStatus> = [
  'ALL',
  'Matched',
  'Matched Within Tolerance',
  'Partial Match',
  'Hold for Review',
  'Missing Document',
  'Exception Detected',
];

export function MatchingView({
  reconciliations,
  tolerances,
  selectedId,
  onSelectId,
  onUpdateTolerances,
  onReRunAll,
  onHumanDecision,
  onSaveAiExplanation,
  onDraftCommunication,
  onNotify,
}: MatchingViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | MatchStatus>('ALL');
  const [sortBy, setSortBy] = useState<'discrepancy' | 'invoiceTotal' | 'date'>('discrepancy');
  const [explaining, setExplaining] = useState(false);
  const [decisionNote, setDecisionNote] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reconciliations
      .filter((r) => {
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.invoiceNumber.toLowerCase().includes(q) ||
          (r.poNumber ?? '').toLowerCase().includes(q) ||
          r.supplierName.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'discrepancy') return Math.abs(b.discrepancyAmount) - Math.abs(a.discrepancyAmount);
        if (sortBy === 'invoiceTotal') return b.invoiceTotal - a.invoiceTotal;
        return new Date(b.reconciledAt).getTime() - new Date(a.reconciledAt).getTime();
      });
  }, [reconciliations, search, statusFilter, sortBy]);

  const active =
    reconciliations.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  const handleExplainWithGemini = async (rec: ReconciliationRecord) => {
    setExplaining(true);
    try {
      const response = await fetch('/api/reconciliation/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reconciliation: {
            invoiceNumber: rec.invoiceNumber,
            poNumber: rec.poNumber,
            grnNumbers: rec.grnNumbers,
            supplierName: rec.supplierName,
            currency: rec.currency,
            poTotal: rec.poTotal,
            grnValue: rec.grnValue,
            invoiceTotal: rec.invoiceTotal,
            supportedInvoiceValue: rec.supportedInvoiceValue,
            discrepancyAmount: rec.discrepancyAmount,
            potentialOverpayment: rec.potentialOverpayment,
            status: rec.status,
            findings: rec.findings,
            lineComparisons: rec.lineComparisons,
          },
        }),
      });
      const data = await parseApiResponse<{
        summary: string;
        rootCauses?: string[];
        recommendedActions?: string[];
        generatedAt?: string;
      }>(response);
      onSaveAiExplanation(rec.id, {
        summary: data.summary,
        rootCauses: data.rootCauses ?? [],
        recommendedActions: data.recommendedActions ?? [],
        generatedAt: data.generatedAt ?? new Date().toISOString(),
      });
      onNotify('Discrepancy explanation generated from deterministic results.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to generate explanation.', 'error');
    } finally {
      setExplaining(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Three-Way Matching
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Deterministic PO vs Goods Receipt vs Supplier Invoice reconciliation using decimal-safe arithmetic.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportReconciliationReport(filtered, 'csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportReconciliationReport(filtered, 'xlsx')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportReconciliationReport(filtered, 'pdf')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={onReRunAll}
            className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 dark:bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-800 dark:hover:bg-teal-800 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reconcile All
          </button>
        </div>
      </div>

      {/* Inline Configurable Tolerance Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end gap-5 text-xs">
        <div className="space-y-1">
          <label className="block font-medium text-slate-600 dark:text-slate-400">
            Price Tolerance (%)
          </label>
          <input
            type="number"
            min={0}
            max={25}
            step={0.1}
            value={tolerances.priceVariancePercent}
            onChange={(e) =>
              onUpdateTolerances({ ...tolerances, priceVariancePercent: Number(e.target.value) })
            }
            className="w-24 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums"
          />
        </div>
        <div className="space-y-1">
          <label className="block font-medium text-slate-600 dark:text-slate-400">
            Qty Tolerance (%)
          </label>
          <input
            type="number"
            min={0}
            max={25}
            step={0.1}
            value={tolerances.quantityVariancePercent}
            onChange={(e) =>
              onUpdateTolerances({ ...tolerances, quantityVariancePercent: Number(e.target.value) })
            }
            className="w-24 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums"
          />
        </div>
        <div className="space-y-1">
          <label className="block font-medium text-slate-600 dark:text-slate-400">
            Tax Tolerance
          </label>
          <input
            type="number"
            min={0}
            step={1}
            value={tolerances.taxToleranceAmount}
            onChange={(e) =>
              onUpdateTolerances({ ...tolerances, taxToleranceAmount: Number(e.target.value) })
            }
            className="w-24 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums"
          />
        </div>
        <label className="inline-flex items-center gap-2 pb-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={tolerances.requireGoodsReceipt}
            onChange={(e) =>
              onUpdateTolerances({ ...tolerances, requireGoodsReceipt: e.target.checked })
            }
            className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
          />
          Require Goods Receipt
        </label>
        <div className="ml-auto text-slate-500 dark:text-slate-400 pb-1.5">
          Tolerance updates immediately recalculate match outcomes.
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice, PO, supplier…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | MatchStatus)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{s === 'ALL' ? 'All statuses' : s}</option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'discrepancy' | 'invoiceTotal' | 'date')}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            <option value="discrepancy">Sort: Highest discrepancy</option>
            <option value="invoiceTotal">Sort: Highest invoice total</option>
            <option value="date">Sort: Most recent</option>
          </select>
        </div>
      </div>

      {/* Reconciliation Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-medium">Invoice / PO / GRN</th>
                <th className="px-4 py-3 font-medium">Supplier</th>
                <th className="px-4 py-3 font-medium text-right">PO Total</th>
                <th className="px-4 py-3 font-medium text-right">Invoice Total</th>
                <th className="px-4 py-3 font-medium text-right">Supported</th>
                <th className="px-4 py-3 font-medium text-right">Discrepancy</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No reconciliation records match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => {
                  const isActive = active?.id === rec.id;
                  return (
                    <tr
                      key={rec.id}
                      onClick={() => {
                        onSelectId(rec.id);
                        setDecisionNote(rec.humanDecision?.note ?? '');
                      }}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-teal-50/70 dark:bg-teal-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{rec.invoiceNumber}</div>
                        <div className="text-[11px] text-slate-500">
                          {rec.poNumber ?? 'No PO'} · {rec.grnNumbers.length > 0 ? rec.grnNumbers.join(', ') : 'No GRN'}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-[180px]">
                        <div className="text-slate-800 dark:text-slate-200 truncate">{rec.supplierName}</div>
                        <DataSourceText source={rec.dataSource} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {rec.poTotal > 0 ? formatCurrency(rec.poTotal, rec.currency) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100 font-medium">
                        {formatCurrency(rec.invoiceTotal, rec.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-teal-700 dark:text-teal-400">
                        {formatCurrency(rec.supportedInvoiceValue, rec.currency)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${rec.discrepancyAmount !== 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-slate-500'}`}>
                        {rec.discrepancyAmount !== 0 ? formatCurrency(rec.discrepancyAmount, rec.currency) : '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <MatchStatusText status={rec.status} />
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {rec.humanDecision?.decision ?? 'Pending review'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Side-by-side Detail Inspector for Selected Match */}
      {active && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 py-4 bg-slate-50/70 dark:bg-slate-800/30">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base font-semibold font-mono text-slate-900 dark:text-slate-100">
                  {active.invoiceNumber}
                </h2>
                <MatchStatusText status={active.status} />
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {active.supplierName} · PO: {active.poNumber ?? 'Missing'} · GRN: {active.grnNumbers.join(', ') || 'Missing'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={explaining}
                onClick={() => handleExplainWithGemini(active)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {explaining ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Explain Discrepancy
              </button>
              <button
                type="button"
                onClick={() => onDraftCommunication(active)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Draft Supplier Email
              </button>
            </div>
          </div>

          {/* Deterministic Financial Impact Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-800">
            <ImpactCell label="PO Value" value={formatCurrency(active.poTotal, active.currency)} />
            <ImpactCell label="Billed Invoice Value" value={formatCurrency(active.invoiceTotal, active.currency)} />
            <ImpactCell label="Supported Invoice Value" value={formatCurrency(active.supportedInvoiceValue, active.currency)} highlight="teal" />
            <ImpactCell
              label="Financial Discrepancy"
              value={formatCurrency(active.discrepancyAmount, active.currency)}
              highlight={active.discrepancyAmount !== 0 ? 'rose' : 'teal'}
            />
          </div>

          {/* Line-Item Side-by-Side Comparison */}
          <div className="overflow-x-auto border-b border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Line Item</th>
                  <th className="px-4 py-2.5 font-medium text-right">PO Qty</th>
                  <th className="px-4 py-2.5 font-medium text-right">GRN Qty</th>
                  <th className="px-4 py-2.5 font-medium text-right">Prev. Inv Qty</th>
                  <th className="px-4 py-2.5 font-medium text-right">Inv Qty</th>
                  <th className="px-4 py-2.5 font-medium text-right">PO Price</th>
                  <th className="px-4 py-2.5 font-medium text-right">Inv Price</th>
                  <th className="px-4 py-2.5 font-medium text-right">Supported</th>
                  <th className="px-4 py-2.5 font-medium text-right">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {active.lineComparisons.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-6 text-center text-slate-500">
                      Line-item matching could not run because a referenced document is missing.
                    </td>
                  </tr>
                ) : (
                  active.lineComparisons.map((lc) => (
                    <tr key={lc.lineNumber} className={!lc.withinTolerance ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{lc.description}</div>
                        {lc.issues.length > 0 && (
                          <div className="mt-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                            {lc.issues.join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{lc.poQty}</td>
                      <td className={`px-4 py-3 text-right font-mono tabular-nums ${lc.grnQty < lc.invoiceQty ? 'text-rose-700 dark:text-rose-400 font-semibold' : ''}`}>
                        {lc.grnQty}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{lc.previouslyInvoicedQty}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">{lc.invoiceQty}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(lc.poUnitPrice, active.currency)}</td>
                      <td className={`px-4 py-3 text-right font-mono tabular-nums ${lc.priceDiff !== 0 ? 'text-amber-700 dark:text-amber-400 font-semibold' : ''}`}>
                        {formatCurrency(lc.invoiceUnitPrice, active.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">
                        {formatCurrency(lc.supportedLineTotal, active.currency)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${lc.varianceAmount !== 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-500'}`}>
                        {lc.varianceAmount !== 0 ? formatCurrency(lc.varianceAmount, active.currency) : '0.00'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Findings + AI Explanation + Human Review Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-5 space-y-4">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Deterministic Rule Findings ({active.findings.length})
              </h3>
              {active.findings.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  All line items, prices, quantities, taxes, and references passed validation.
                </div>
              ) : (
                <ul className="space-y-3">
                  {active.findings.map((f, i) => (
                    <li key={i} className="text-xs space-y-1 pb-3 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-400">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          {f.code} · {f.severity}
                        </span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {formatCurrency(f.financialImpact, active.currency)}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{f.message}</p>
                      <p className="text-slate-500 dark:text-slate-400">Action: {f.recommendedAction}</p>
                    </li>
                  ))}
                </ul>
              )}

              {active.aiExplanation && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                  <h4 className="font-semibold text-teal-800 dark:text-teal-300">
                    AI Discrepancy Explanation
                  </h4>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {active.aiExplanation.summary}
                  </p>
                  {active.aiExplanation.rootCauses.length > 0 && (
                    <div>
                      <span className="font-medium text-slate-600 dark:text-slate-400">Root causes:</span>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-300">
                        {active.aiExplanation.rootCauses.map((rc, i) => <li key={i}>{rc}</li>)}
                      </ul>
                    </div>
                  )}
                  {active.aiExplanation.recommendedActions.length > 0 && (
                    <div>
                      <span className="font-medium text-slate-600 dark:text-slate-400">Recommended next steps:</span>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-300">
                        {active.aiExplanation.recommendedActions.map((ra, i) => <li key={i}>{ra}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Human Review Sign-off */}
            <div className="p-5 space-y-3">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Human Payment Review
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Final payment approval or hold decisions require explicit human authorization. AI never executes payment actions.
              </p>
              {active.humanDecision && (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs space-y-0.5">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Current decision: {active.humanDecision.decision}
                  </div>
                  <div className="text-slate-500">
                    {active.humanDecision.decidedBy} · {new Date(active.humanDecision.decidedAt).toLocaleString()}
                  </div>
                  {active.humanDecision.note && (
                    <div className="text-slate-700 dark:text-slate-300 pt-1">{active.humanDecision.note}</div>
                  )}
                </div>
              )}
              <textarea
                rows={3}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder="Add reviewer rationale, credit note reference, or escalation instructions…"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onHumanDecision(active.id, 'Approved', decisionNote)}
                  className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => onHumanDecision(active.id, 'Held', decisionNote)}
                  className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-700 cursor-pointer"
                >
                  Hold for Review
                </button>
                <button
                  type="button"
                  onClick={() => onHumanDecision(active.id, 'Escalated', decisionNote)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Escalate
                </button>
                <button
                  type="button"
                  onClick={() => onHumanDecision(active.id, 'Rejected', decisionNote)}
                  className="rounded-lg border border-rose-200 dark:border-rose-900/60 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  Reject
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function ImpactCell({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: 'teal' | 'rose';
}) {
  return (
    <div className="bg-white dark:bg-slate-900 px-5 py-3.5">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div
        className={`mt-0.5 text-lg font-semibold font-mono tabular-nums ${
          highlight === 'rose'
            ? 'text-rose-700 dark:text-rose-400'
            : highlight === 'teal'
              ? 'text-teal-700 dark:text-teal-400'
              : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        {value}
      </div>
    </div>
  );
}
