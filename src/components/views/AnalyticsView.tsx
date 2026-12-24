import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Line,
  LineChart,
} from 'recharts';
import { Download } from 'lucide-react';
import type {
  CurrencyCode,
  ExceptionRecord,
  ProcurementDocument,
  ReconciliationRecord,
  RfqComparison,
} from '../../types/procurement.ts';
import {
  computeExceptionAgeing,
  groupActivityTrends,
  groupExceptionsByCategory,
  groupMatchStatus,
  groupSpendByCategory,
  groupSpendBySupplier,
} from '../../lib/analytics.ts';
import { formatCurrency } from '../../lib/money.ts';
import {
  exportCsvFile,
  exportExceptionRegister,
  exportProcurementSummary,
  exportReconciliationReport,
  exportSupplierEvaluationReport,
} from '../../lib/exporters.ts';

interface AnalyticsViewProps {
  documents: ProcurementDocument[];
  reconciliations: ReconciliationRecord[];
  exceptions: ExceptionRecord[];
  rfqs: RfqComparison[];
  currency: CurrencyCode;
  isDark: boolean;
}

const CHART_COLORS = ['#0f766e', '#102a43', '#0284c7', '#d97706', '#dc2626', '#64748b'];

export function AnalyticsView({
  documents,
  reconciliations,
  exceptions,
  rfqs,
  currency,
  isDark,
}: AnalyticsViewProps) {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const suppliers = useMemo(
    () => Array.from(new Set(documents.map((d) => d.supplierName).filter(Boolean))).sort(),
    [documents]
  );
  const categories = useMemo(
    () => Array.from(new Set(documents.map((d) => d.category).filter(Boolean))).sort(),
    [documents]
  );

  const filteredDocs = useMemo(
    () =>
      documents.filter((d) => {
        if (dateFrom && d.documentDate < dateFrom) return false;
        if (dateTo && d.documentDate > dateTo) return false;
        if (supplierFilter !== 'ALL' && d.supplierName !== supplierFilter) return false;
        if (categoryFilter !== 'ALL' && d.category !== categoryFilter) return false;
        return true;
      }),
    [documents, dateFrom, dateTo, supplierFilter, categoryFilter]
  );

  const filteredDocIds = useMemo(() => new Set(filteredDocs.map((d) => d.id)), [filteredDocs]);
  const filteredRecs = useMemo(
    () => reconciliations.filter((r) => filteredDocIds.has(r.invoiceId)),
    [reconciliations, filteredDocIds]
  );
  const filteredEx = useMemo(
    () => exceptions.filter((e) => filteredDocIds.has(e.documentId)),
    [exceptions, filteredDocIds]
  );

  const spendBySupplier = groupSpendBySupplier(filteredDocs, 8).map((s) => ({
    ...s,
    short: s.supplier.length > 16 ? `${s.supplier.slice(0, 15)}…` : s.supplier,
  }));
  const spendByCategory = groupSpendByCategory(filteredDocs);
  const exByCategory = groupExceptionsByCategory(filteredEx);
  const matchStatusData = groupMatchStatus(filteredRecs);
  const ageingData = computeExceptionAgeing(filteredEx);
  const trendData = groupActivityTrends(filteredDocs);
  const turnaroundData = filteredDocs
    .filter((d) => d.extractionMetrics?.extractionTimeMs)
    .slice(0, 12)
    .map((d) => ({
      doc: d.documentNumber,
      seconds: Number(((d.extractionMetrics?.extractionTimeMs ?? 0) / 1000).toFixed(2)),
    }));

  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    borderColor: isDark ? '#334155' : '#e2e8f0',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Procurement Analytics & Reporting
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Filter by date, supplier, and category to inspect spend, match performance, exceptions, and turnaround times.
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end gap-4 text-xs">
        <label className="space-y-1">
          <span className="block font-medium text-slate-600 dark:text-slate-400">From Date</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
          />
        </label>
        <label className="space-y-1">
          <span className="block font-medium text-slate-600 dark:text-slate-400">To Date</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
          />
        </label>
        <label className="space-y-1">
          <span className="block font-medium text-slate-600 dark:text-slate-400">Supplier</span>
          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 max-w-[200px]"
          >
            <option value="ALL">All suppliers</option>
            {suppliers.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="block font-medium text-slate-600 dark:text-slate-400">Category</span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
          >
            <option value="ALL">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        {(dateFrom || dateTo || supplierFilter !== 'ALL' || categoryFilter !== 'ALL') && (
          <button
            type="button"
            onClick={() => {
              setDateFrom('');
              setDateTo('');
              setSupplierFilter('ALL');
              setCategoryFilter('ALL');
            }}
            className="pb-1.5 text-teal-700 dark:text-teal-400 font-medium hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Downloadable Reports Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Downloadable Reports</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <ExportCard
            title="Three-Way Matching"
            onCsv={() => exportReconciliationReport(filteredRecs, 'csv')}
            onXlsx={() => exportReconciliationReport(filteredRecs, 'xlsx')}
            onPdf={() => exportReconciliationReport(filteredRecs, 'pdf')}
          />
          <ExportCard
            title="Exception Register"
            onCsv={() => exportExceptionRegister(filteredEx, 'csv')}
            onXlsx={() => exportExceptionRegister(filteredEx, 'xlsx')}
            onPdf={() => exportExceptionRegister(filteredEx, 'pdf')}
          />
          <ExportCard
            title="Supplier Evaluation"
            disabled={rfqs.length === 0}
            onCsv={() => rfqs[0] && exportSupplierEvaluationReport(rfqs[0], 'csv')}
            onXlsx={() => rfqs[0] && exportSupplierEvaluationReport(rfqs[0], 'xlsx')}
            onPdf={() => rfqs[0] && exportSupplierEvaluationReport(rfqs[0], 'pdf')}
          />
          <ExportCard
            title="Procurement Summary"
            onCsv={() => exportProcurementSummary(filteredDocs, filteredRecs, filteredEx, 'csv')}
            onXlsx={() => exportProcurementSummary(filteredDocs, filteredRecs, filteredEx, 'xlsx')}
            onPdf={() => exportProcurementSummary(filteredDocs, filteredRecs, filteredEx, 'pdf')}
          />
          <ExportCard
            title="Dashboard Dataset"
            onCsv={() =>
              exportCsvFile(
                filteredDocs.map((d) => ({
                  Type: d.documentType,
                  Number: d.documentNumber,
                  Supplier: d.supplierName,
                  Date: d.documentDate,
                  Currency: d.currency,
                  Total: d.totalAmount,
                  Category: d.category,
                  Source: d.dataSource,
                })),
                'procureiq-dashboard-data.csv'
              )
            }
          />
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Spend by Supplier" subtitle="PO vs Invoice billed value">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={spendBySupplier}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="short" tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCurrency(Number(v), currency, true)} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatCurrency(Number(v), currency)} />
              <Bar dataKey="poSpend" name="PO Value" fill="#102a43" radius={[3, 3, 0, 0]} />
              <Bar dataKey="invoiceSpend" name="Invoice Value" fill="#0d9488" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Spend by Category" subtitle="Purchase order distribution">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={spendByCategory} dataKey="spend" nameKey="category" innerRadius={56} outerRadius={88} paddingAngle={2}>
                {spendByCategory.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatCurrency(Number(v), currency)} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Exception Financial Impact" subtitle="Exposure grouped by exception category">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={exByCategory} layout="vertical" margin={{ left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
              <XAxis type="number" tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCurrency(Number(v), currency, true)} />
              <YAxis type="category" dataKey="category" width={135} tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatCurrency(Number(v), currency)} />
              <Bar dataKey="exposure" name="Exposure" fill="#dc2626" radius={[0, 3, 3, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Invoice Match Status Distribution" subtitle="Count by deterministic reconciliation status">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={matchStatusData}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="status" tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Invoices" fill="#0f766e" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Open Exception Ageing" subtitle="Active exception counts across ageing buckets">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={ageingData}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="bucket" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Open Exceptions" fill="#d97706" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Document Processing Turnaround" subtitle="Measured extraction time (seconds) per document">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={turnaroundData}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="doc" tick={{ fill: axisColor, fontSize: 9 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${v} s`} />
              <Line type="monotone" dataKey="seconds" name="Seconds" stroke="#0284c7" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Procurement Activity Summary Table */}
      <ChartCard title="Procurement Volume Trend" subtitle="Documents processed per month">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={trendData}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
            <XAxis dataKey="period" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Bar dataKey="docs" name="Documents" fill="#102a43" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">{subtitle}</p>
      <div className="h-60">{children}</div>
    </section>
  );
}

function ExportCard({
  title,
  disabled,
  onCsv,
  onXlsx,
  onPdf,
}: {
  title: string;
  disabled?: boolean;
  onCsv: () => void;
  onXlsx?: () => void;
  onPdf?: () => void;
}) {
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
      <div className="font-medium text-slate-900 dark:text-slate-100">{title}</div>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={onCsv}
          className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-medium hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
        >
          <Download className="h-3 w-3" />
          CSV
        </button>
        {onXlsx && (
          <button
            type="button"
            disabled={disabled}
            onClick={onXlsx}
            className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-medium hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            Excel
          </button>
        )}
        {onPdf && (
          <button
            type="button"
            disabled={disabled}
            onClick={onPdf}
            className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-medium hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            PDF
          </button>
        )}
      </div>
    </div>
  );
}
