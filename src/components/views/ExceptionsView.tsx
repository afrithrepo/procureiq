import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type {
  ExceptionRecord,
  ExceptionSeverity,
  ExceptionStatus,
} from '../../types/procurement.ts';
import { calcExceptionAgeDays } from '../../lib/analytics.ts';
import { formatCurrency } from '../../lib/money.ts';
import { exportExceptionRegister } from '../../lib/exporters.ts';
import { ExceptionStatusText, SeverityText } from '../shared/StatusText.tsx';

interface ExceptionsViewProps {
  exceptions: ExceptionRecord[];
  onUpdateException: (
    id: string,
    patch: { status?: ExceptionStatus; owner?: string; resolutionNotes?: string },
    actionSummary: string
  ) => void;
}

const OWNERS = ['AP Controls', 'Category Manager', 'Warehouse / Receiving', 'Procurement Ops', 'Finance Controller'];

export function ExceptionsView({ exceptions, onUpdateException }: ExceptionsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ExceptionStatus>('ALL');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | ExceptionSeverity>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(exceptions[0]?.id ?? null);
  const [noteDraft, setNoteDraft] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exceptions.filter((e) => {
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (severityFilter !== 'ALL' && e.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        e.documentNumber.toLowerCase().includes(q) ||
        e.supplierName.toLowerCase().includes(q) ||
        e.exceptionCategory.toLowerCase().includes(q) ||
        (e.poNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [exceptions, search, statusFilter, severityFilter]);

  const active = exceptions.find((e) => e.id === selectedId) ?? filtered[0] ?? null;

  const openCount = exceptions.filter((e) => e.status === 'Open').length;
  const reviewCount = exceptions.filter((e) => e.status === 'Under Review').length;
  const resolvedCount = exceptions.filter((e) => e.status === 'Resolved').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Exception Management
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {openCount} open · {reviewCount} under review · {resolvedCount} resolved
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportExceptionRegister(filtered, 'csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportExceptionRegister(filtered, 'xlsx')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportExceptionRegister(filtered, 'pdf')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search doc, PO, supplier, category…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ExceptionStatus)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        >
          <option value="ALL">All statuses</option>
          <option value="Open">Open</option>
          <option value="Under Review">Under Review</option>
          <option value="Resolved">Resolved</option>
          <option value="Rejected">Rejected</option>
        </select>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as 'ALL' | ExceptionSeverity)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        >
          <option value="ALL">All severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-medium">Document</th>
                  <th className="px-4 py-3 font-medium">Exception</th>
                  <th className="px-4 py-3 font-medium">Severity</th>
                  <th className="px-4 py-3 font-medium text-right">Exposure</th>
                  <th className="px-4 py-3 font-medium text-right">Age</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No exceptions match the current filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((ex) => {
                    const isSelected = active?.id === ex.id;
                    return (
                      <tr
                        key={ex.id}
                        onClick={() => {
                          setSelectedId(ex.id);
                          setNoteDraft(ex.resolutionNotes);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-teal-50/70 dark:bg-teal-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {ex.documentNumber}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                            {ex.supplierName}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-800 dark:text-slate-200">{ex.exceptionCategory}</td>
                        <td className="px-4 py-3"><SeverityText severity={ex.severity} /></td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(ex.financialExposure, ex.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {calcExceptionAgeDays(ex.createdAt)}d
                        </td>
                        <td className="px-4 py-3"><ExceptionStatusText status={ex.status} /></td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detail & Audit Log */}
        <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
          {!active ? (
            <p className="text-center text-slate-500 py-8">Select an exception to manage status and view history.</p>
          ) : (
            <>
              <div className="space-y-1 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {active.documentNumber}
                  </span>
                  <SeverityText severity={active.severity} />
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  {active.exceptionCategory} · {active.supplierName}
                </div>
                <div className="text-base font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400 pt-1">
                  Exposure: {formatCurrency(active.financialExposure, active.currency)}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-medium text-slate-600 dark:text-slate-400">Finding detail</div>
                <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{active.description}</p>
              </div>

              <div className="space-y-1.5">
                <div className="font-medium text-slate-600 dark:text-slate-400">Recommended corrective action</div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{active.recommendedAction}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="space-y-1 block">
                  <span className="font-medium text-slate-600 dark:text-slate-400">Assigned Owner</span>
                  <select
                    value={active.owner}
                    onChange={(e) =>
                      onUpdateException(
                        active.id,
                        { owner: e.target.value },
                        `Reassigned owner to ${e.target.value}`
                      )
                    }
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    {OWNERS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="font-medium text-slate-600 dark:text-slate-400">Status</span>
                  <select
                    value={active.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as ExceptionStatus;
                      onUpdateException(
                        active.id,
                        { status: nextStatus, resolutionNotes: noteDraft || active.resolutionNotes },
                        `Status changed from ${active.status} to ${nextStatus}`
                      );
                    }}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    <option value="Open">Open</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                </label>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-600 dark:text-slate-400 block">Resolution Notes</label>
                <textarea
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Record credit note number, supplier confirmation, or variance approval…"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateException(active.id, { resolutionNotes: noteDraft }, 'Updated resolution notes')
                  }
                  className="rounded-lg bg-navy-900 dark:bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-800 cursor-pointer"
                >
                  Save Notes
                </button>
              </div>

              <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="font-semibold text-slate-900 dark:text-slate-100">Activity History</div>
                <ul className="space-y-2 max-h-44 overflow-y-auto">
                  {[...active.activityLog].reverse().map((act) => (
                    <li key={act.id} className="text-[11px] space-y-0.5 pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{act.action}</div>
                      <div className="text-slate-500">
                        {act.actor} · {new Date(act.timestamp).toLocaleString()}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
