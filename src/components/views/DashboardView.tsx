import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Area,
  AreaChart,
} from 'recharts';
import { ArrowRight, Download } from 'lucide-react';
import type {
  CurrencyCode,
  ExceptionRecord,
  ModuleKey,
  ProcurementDocument,
  ReconciliationRecord,
} from '../../types/procurement.ts';
import {
  computeDashboardMetrics,
  groupActivityTrends,
  groupSpendByCategory,
  groupSpendBySupplier,
} from '../../lib/analytics.ts';
import { formatCurrency, formatDurationMs } from '../../lib/money.ts';
import { exportProcurementSummary } from '../../lib/exporters.ts';
import { MatchStatusText } from '../shared/StatusText.tsx';

interface DashboardViewProps {
  documents: ProcurementDocument[];
  reconciliations: ReconciliationRecord[];
  exceptions: ExceptionRecord[];
  currency: CurrencyCode;
  isDark: boolean;
  onNavigate: (module: ModuleKey) => void;
  onSelectReconciliation: (id: string) => void;
}

export function DashboardView({
  documents,
  reconciliations,
  exceptions,
  currency,
  isDark,
  onNavigate,
  onSelectReconciliation,
}: DashboardViewProps) {
  const metrics = computeDashboardMetrics(documents, reconciliations, exceptions);
  const spendBySupplier = groupSpendBySupplier(documents, 7).map((s) => ({
    ...s,
    shortName: s.supplier.length > 18 ? `${s.supplier.slice(0, 17)}…` : s.supplier,
  }));
  const spendByCategory = groupSpendByCategory(documents);
  const trends = groupActivityTrends(documents);
  const recentRecs = [...reconciliations]
    .sort((a, b) => new Date(b.reconciledAt).getTime() - new Date(a.reconciledAt).getTime())
    .slice(0, 8);

  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    borderColor: isDark ? '#334155' : '#e2e8f0',
    borderRadius: '8px',
    fontSize: '12px',
    color: isDark ? '#f1f5f9' : '#0f172a',
  };

  if (documents.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          No procurement records in this view
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Upload a purchase order, goods receipt, or supplier invoice to start extracting structured data and running three-way reconciliation, or switch to the demo dataset in Settings.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 cursor-pointer"
          >
            Upload First Document
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Open Settings
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header strip */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Procurement Dashboard
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Live figures computed from {documents.length} documents · {reconciliations.length} reconciliations
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportProcurementSummary(documents, reconciliations, exceptions, 'xlsx')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Summary
          </button>
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 dark:bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-800 dark:hover:bg-teal-800 cursor-pointer whitespace-nowrap"
          >
            Upload Document
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Primary KPI Grid — single elevation hairline surface */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <KpiCell label="Total Procurement Spend" value={formatCurrency(metrics.totalSpend, currency, true)} detail={`${metrics.totalPurchaseOrders} purchase orders`} />
        <KpiCell label="Invoices Processed" value={String(metrics.totalInvoicesProcessed)} detail={`${metrics.pendingReconciliations} pending reconciliation`} />
        <KpiCell label="First-Pass Match Rate" value={`${metrics.firstPassMatchRate}%`} detail={`${metrics.successfullyMatchedInvoices} matched invoices`} accent="teal" />
        <KpiCell label="Potential Overpayment" value={formatCurrency(metrics.potentialOverpayment, currency)} detail={`${metrics.openExceptions} open exceptions`} accent={metrics.potentialOverpayment > 0 ? 'rose' : 'teal'} />
      </div>

      {/* Secondary operational metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 text-sm">
        <MiniStat label="Purchase Orders" value={String(metrics.totalPurchaseOrders)} />
        <MiniStat label="Matched Invoices" value={String(metrics.successfullyMatchedInvoices)} />
        <MiniStat label="Pending Reconciliations" value={String(metrics.pendingReconciliations)} />
        <MiniStat label="Open Exceptions" value={String(metrics.openExceptions)} />
        <MiniStat label="Avg. Extraction Time" value={formatDurationMs(metrics.avgProcessingTimeMs)} />
      </div>

      {/* Charts row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Procurement Activity Trends
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Purchase order commitment vs billed invoice value by month
              </p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trends} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="poGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#102a43" stopOpacity={isDark ? 0.45 : 0.2} />
                    <stop offset="95%" stopColor="#102a43" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="invGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0d9488" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#0d9488" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="period" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(Number(v), currency, true)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v) => formatCurrency(Number(v), currency)}
                />
                <Area type="monotone" dataKey="poValue" name="PO Value" stroke={isDark ? '#60a5fa' : '#102a43'} strokeWidth={2} fill="url(#poGrad)" />
                <Area type="monotone" dataKey="invoiceValue" name="Invoice Value" stroke="#0d9488" strokeWidth={2} fill="url(#invGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Spend by Category
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Purchase order value distribution
            </p>
          </div>
          <div className="space-y-3">
            {spendByCategory.slice(0, 7).map((cat) => {
              const pct = metrics.totalSpend > 0 ? (cat.spend / metrics.totalSpend) * 100 : 0;
              return (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-slate-700 dark:text-slate-300 truncate">{cat.category}</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                      {formatCurrency(cat.spend, currency, true)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-600 dark:bg-teal-500"
                      style={{ width: `${Math.max(2, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Charts row 2 + Recent Reconciliation */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <section className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Spend by Supplier
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Top suppliers by PO commitment
            </p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={spendBySupplier} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: axisColor, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(Number(v), currency, true)}
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={118}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatCurrency(Number(v), currency)} />
                <Bar dataKey="poSpend" name="PO Spend" fill="#0f766e" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Reconciliation Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any invoice to inspect line-item comparison
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('matching')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-300 whitespace-nowrap cursor-pointer"
            >
              View all
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Invoice / PO</th>
                  <th className="px-4 py-2.5 font-medium">Supplier</th>
                  <th className="px-4 py-2.5 font-medium text-right">Invoice Value</th>
                  <th className="px-4 py-2.5 font-medium text-right">Discrepancy</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentRecs.map((rec) => (
                  <tr
                    key={rec.id}
                    onClick={() => onSelectReconciliation(rec.id)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                      <div className="text-slate-900 dark:text-slate-100 font-medium">{rec.invoiceNumber}</div>
                      <div className="text-[11px] text-slate-500">{rec.poNumber ?? 'No PO'}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300 max-w-[180px] truncate">
                      {rec.supplierName}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(rec.invoiceTotal, rec.currency)}
                    </td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${rec.discrepancyAmount > 0 ? 'text-rose-700 dark:text-rose-400 font-medium' : 'text-slate-500'}`}>
                      {rec.discrepancyAmount > 0 ? formatCurrency(rec.discrepancyAmount, rec.currency) : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <MatchStatusText status={rec.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function KpiCell({
  label,
  value,
  detail,
  accent,
}: {
  label: string;
  value: string;
  detail: string;
  accent?: 'teal' | 'rose';
}) {
  return (
    <div className="bg-white dark:bg-slate-900 p-5 space-y-1.5">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p
        className={`text-2xl font-semibold font-mono tabular-nums tracking-tight ${
          accent === 'rose'
            ? 'text-rose-700 dark:text-rose-400'
            : accent === 'teal'
              ? 'text-teal-700 dark:text-teal-400'
              : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        {value}
      </p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{detail}</p>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
        {value}
      </div>
    </div>
  );
}
