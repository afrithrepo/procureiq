import { useState } from 'react';
import { Bot, Loader2, Send, Trash2, X, FileText, AlertCircle } from 'lucide-react';
import type {
  CopilotMessage,
  ExceptionRecord,
  ModuleKey,
  ProcurementDocument,
  ReconciliationRecord,
  RfqComparison,
} from '../../types/procurement.ts';
import { computeDashboardMetrics } from '../../lib/analytics.ts';
import { parseApiResponse } from '../../lib/api.ts';

interface CopilotPanelProps {
  messages: CopilotMessage[];
  documents: ProcurementDocument[];
  reconciliations: ReconciliationRecord[];
  exceptions: ExceptionRecord[];
  rfqs: RfqComparison[];
  onAddMessages: (userMsg: CopilotMessage, assistantMsg: CopilotMessage) => void;
  onClearHistory: () => void;
  onNavigateToDoc: (docNumber: string, module?: ModuleKey) => void;
  onClose?: () => void;
  fullPage?: boolean;
}

const SUGGESTIONS = [
  'Which invoices have discrepancies and what is the financial impact?',
  'Why was INV-2026-1001 placed on Hold for Review?',
  'Which supplier provides the lowest evaluated cost on RFQ-2026-041?',
  'What are the open high-severity procurement exceptions?',
  'Summarize total potential overpayments across active invoices.',
  'Recommend negotiation points for RFQ-2026-041.',
];

export function CopilotPanel({
  messages,
  documents,
  reconciliations,
  exceptions,
  rfqs,
  onAddMessages,
  onClearHistory,
  onNavigateToDoc,
  onClose,
  fullPage = false,
}: CopilotPanelProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const buildContextSummary = () => {
    const metrics = computeDashboardMetrics(documents, reconciliations, exceptions);
    return {
      metrics: { ...metrics },
      documents: documents.slice(0, 80).map((d) => ({
        documentType: d.documentType,
        documentNumber: d.documentNumber,
        supplierName: d.supplierName,
        poReference: d.poReference,
        grnReference: d.grnReference,
        documentDate: d.documentDate,
        currency: d.currency,
        totalAmount: d.totalAmount,
        paymentTerms: d.paymentTerms,
        category: d.category,
        dataSource: d.dataSource,
        items: d.lineItems.slice(0, 6).map((li) => ({
          desc: li.description,
          qty: li.quantity,
          unitPrice: li.unitPrice,
          taxRate: li.taxRate,
          lineTotal: li.lineTotal,
        })),
      })),
      reconciliations: reconciliations.slice(0, 60).map((r) => ({
        invoiceNumber: r.invoiceNumber,
        poNumber: r.poNumber,
        grnNumbers: r.grnNumbers,
        supplierName: r.supplierName,
        currency: r.currency,
        poTotal: r.poTotal,
        invoiceTotal: r.invoiceTotal,
        supportedInvoiceValue: r.supportedInvoiceValue,
        discrepancyAmount: r.discrepancyAmount,
        potentialOverpayment: r.potentialOverpayment,
        status: r.status,
        findings: r.findings.map((f) => `${f.code}: ${f.message}`),
      })),
      exceptions: exceptions.slice(0, 60).map((e) => ({
        documentNumber: e.documentNumber,
        poNumber: e.poNumber,
        supplierName: e.supplierName,
        exceptionCategory: e.exceptionCategory,
        severity: e.severity,
        currency: e.currency,
        financialExposure: e.financialExposure,
        status: e.status,
        owner: e.owner,
        description: e.description,
      })),
      rfqs: rfqs.slice(0, 10).map((q) => ({
        rfqNumber: q.rfqNumber,
        title: q.title,
        currency: q.currency,
        targetBudget: q.targetBudget,
        weights: q.weights,
        quotations: q.quotations.map((vq) => ({
          supplierName: vq.supplierName,
          quotationNumber: vq.quotationNumber,
          totalQuotedValue: vq.totalQuotedValue,
          deliveryTimelineDays: vq.deliveryTimelineDays,
          paymentTerms: vq.paymentTerms,
          warrantyMonths: vq.warrantyMonths,
          technicalCompliance: vq.technicalCompliance,
          deviations: vq.deviations,
          uncertainFields: vq.uncertainFields,
        })),
      })),
    };
  };

  const askCopilot = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    setInput('');
    setLoading(true);
    const userMsg: CopilotMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };

    try {
      const response = await fetch('/api/copilot/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          contextSummary: buildContextSummary(),
        }),
      });
      const data = await parseApiResponse<{ answer: string; citations?: CopilotMessage['citations']; timestamp?: string }>(response);

      const assistantMsg: CopilotMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        content: data.answer,
        citations: Array.isArray(data.citations) ? data.citations : [],
        timestamp: data.timestamp ?? new Date().toISOString(),
      };
      onAddMessages(userMsg, assistantMsg);
    } catch (err) {
      const assistantMsg: CopilotMessage = {
        id: `msg-err-${Date.now()}`,
        role: 'assistant',
        content:
          err instanceof Error
            ? err.message
            : 'Unable to reach AI Copilot. Check server connectivity and Gemini API configuration.',
        timestamp: new Date().toISOString(),
        error: true,
      };
      onAddMessages(userMsg, assistantMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`flex flex-col bg-white dark:bg-slate-900 ${fullPage ? 'h-[calc(100vh-11rem)] rounded-xl border border-slate-200 dark:border-slate-800' : 'h-full'}`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Bot className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              AI Procurement Copilot
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Read-only · {documents.length} docs · {exceptions.filter((e) => e.status === 'Open').length} open exceptions
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              title="Clear conversation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Copilot"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="space-y-4 pt-2">
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Ask questions grounded strictly in your current purchase orders, goods receipts, invoices, exceptions, and RFQ comparisons. All financial figures are referenced from deterministic records.
            </p>
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Suggested questions</p>
              <div className={`grid gap-2 ${fullPage ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => askCopilot(s)}
                    className="text-left rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 hover:border-teal-600/50 hover:bg-teal-50/50 dark:hover:bg-teal-950/30 transition-colors cursor-pointer"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-lg px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-navy-900 text-white dark:bg-teal-700 dark:text-white'
                    : msg.error
                      ? 'border border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200'
                      : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-100'
                }`}
              >
                {msg.error && (
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Copilot Error
                  </div>
                )}
                {msg.content}
              </div>

              {msg.citations && msg.citations.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 max-w-[90%]">
                  {msg.citations.map((cit, idx) => (
                    <button
                      key={`${msg.id}-cit-${idx}`}
                      type="button"
                      onClick={() => onNavigateToDoc(cit.documentNumber)}
                      title={cit.reason}
                      className="inline-flex items-center gap-1 text-xs font-mono text-teal-700 hover:text-teal-900 dark:text-teal-400 dark:hover:text-teal-200 underline underline-offset-2 cursor-pointer"
                    >
                      <FileText className="h-3 w-3 shrink-0" />
                      {cit.documentNumber}
                    </button>
                  ))}
                </div>
              )}
              <span className="mt-1 text-[11px] text-slate-400 tabular-nums">
                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-2">
            <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
            Analyzing procurement records…
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          askCopilot(input);
        }}
        className="border-t border-slate-200 dark:border-slate-800 p-4 shrink-0"
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                askCopilot(input);
              }
            }}
            placeholder="Ask about discrepancies, spend, supplier terms, or RFQs…"
            className="flex-1 resize-none rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            Ask
          </button>
        </div>
        <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
          AI Copilot cannot modify records or approve payments. Verify decisions in the workspace.
        </p>
      </form>
    </div>
  );
}
