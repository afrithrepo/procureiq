import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  PauseCircle,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  DataSource,
  DocumentType,
  ExceptionSeverity,
  ExceptionStatus,
  MatchStatus,
} from '../../types/procurement.ts';

export const DOC_TYPE_LABELS: Record<DocumentType, string> = {
  PURCHASE_REQUISITION: 'Purchase Requisition',
  PURCHASE_ORDER: 'Purchase Order',
  GOODS_RECEIPT: 'Goods Receipt',
  SERVICE_ENTRY_SHEET: 'Service Entry Sheet',
  SUPPLIER_INVOICE: 'Supplier Invoice',
  VENDOR_QUOTATION: 'Vendor Quotation',
  CONTRACT: 'Contract',
  UNKNOWN: 'Unclassified',
};

export function MatchStatusText({ status }: { status: MatchStatus }) {
  switch (status) {
    case 'Matched':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          Matched
        </span>
      );
    case 'Matched Within Tolerance':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          Within Tolerance
        </span>
      );
    case 'Partial Match':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          Partial Match
        </span>
      );
    case 'Hold for Review':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <PauseCircle className="h-3.5 w-3.5 shrink-0" />
          Hold for Review
        </span>
      );
    case 'Missing Document':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-700 dark:text-orange-400 whitespace-nowrap">
          <FileWarning className="h-3.5 w-3.5 shrink-0" />
          Missing Document
        </span>
      );
    case 'Exception Detected':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          Exception Detected
        </span>
      );
  }
}

export function SeverityText({ severity }: { severity: ExceptionSeverity }) {
  switch (severity) {
    case 'Critical':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          Critical
        </span>
      );
    case 'High':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-orange-700 dark:text-orange-400 whitespace-nowrap">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          High
        </span>
      );
    case 'Medium':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          Medium
        </span>
      );
    case 'Low':
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          Low
        </span>
      );
  }
}

export function ExceptionStatusText({ status }: { status: ExceptionStatus }) {
  switch (status) {
    case 'Resolved':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          Resolved
        </span>
      );
    case 'Rejected':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
          <XCircle className="h-3.5 w-3.5 shrink-0" />
          Rejected
        </span>
      );
    case 'Under Review':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          Under Review
        </span>
      );
    case 'Open':
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          Open
        </span>
      );
  }
}

export function DataSourceText({ source }: { source: DataSource }) {
  return (
    <span
      className={`text-xs font-medium whitespace-nowrap ${
        source === 'uploaded'
          ? 'text-teal-700 dark:text-teal-400'
          : 'text-slate-500 dark:text-slate-400'
      }`}
    >
      {source === 'uploaded' ? 'Live Upload' : 'Demo'}
    </span>
  );
}

export interface ToastItem {
  id: string;
  title: string;
  type: 'success' | 'error' | 'info';
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg transition-all ${
            t.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950 dark:text-rose-100'
              : t.type === 'success'
                ? 'border-teal-200 bg-teal-50 text-teal-950 dark:border-teal-900/60 dark:bg-teal-950 dark:text-teal-100'
                : 'border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
          }`}
        >
          <span className="leading-snug">{t.title}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="text-xs font-medium opacity-70 hover:opacity-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Close
          </button>
        </div>
      ))}
    </div>
  );
}
