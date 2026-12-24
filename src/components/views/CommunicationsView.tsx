import { useEffect, useState } from 'react';
import { Copy, Download, Loader2, Sparkles } from 'lucide-react';
import type {
  CommunicationDraft,
  CommunicationTone,
  MessageType,
  ProcurementDocument,
  ReconciliationRecord,
} from '../../types/procurement.ts';
import { downloadTextFile } from '../../lib/exporters.ts';
import { parseApiResponse } from '../../lib/api.ts';

interface CommunicationsViewProps {
  organizationName: string;
  documents: ProcurementDocument[];
  reconciliations: ReconciliationRecord[];
  drafts: CommunicationDraft[];
  preselectedRecId?: string | null;
  onSaveDraft: (draft: CommunicationDraft) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const MESSAGE_TYPES: MessageType[] = [
  'Invoice Discrepancy Notification',
  'Supplier Clarification',
  'Quotation Request',
  'Delivery Follow-Up',
  'Commercial Negotiation',
  'Missing Document Request',
  'Payment Status Enquiry',
  'Internal Escalation',
];

const TONES: CommunicationTone[] = ['Formal', 'Collaborative', 'Firm', 'Urgent'];

export function CommunicationsView({
  organizationName,
  documents,
  reconciliations,
  drafts,
  preselectedRecId,
  onSaveDraft,
  onNotify,
}: CommunicationsViewProps) {
  const [messageType, setMessageType] = useState<MessageType>('Invoice Discrepancy Notification');
  const [tone, setTone] = useState<CommunicationTone>('Formal');
  const [recordKey, setRecordKey] = useState<string>('');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [generating, setGenerating] = useState(false);

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [refNumber, setRefNumber] = useState('');

  useEffect(() => {
    if (preselectedRecId) {
      setRecordKey(`rec:${preselectedRecId}`);
    } else if (!recordKey && reconciliations.length > 0) {
      const flagged = reconciliations.find((r) => r.discrepancyAmount > 0) ?? reconciliations[0];
      setRecordKey(`rec:${flagged.id}`);
    }
  }, [preselectedRecId, reconciliations, recordKey]);

  const resolveRecord = () => {
    if (recordKey.startsWith('rec:')) {
      const id = recordKey.slice(4);
      const rec = reconciliations.find((r) => r.id === id);
      if (rec) {
        const doc = documents.find((d) => d.id === rec.invoiceId);
        return {
          recipientName: rec.supplierName,
          recipientEmail: doc?.supplierEmail ?? '',
          referenceDocNumber: rec.invoiceNumber,
          recordContext: {
            invoiceNumber: rec.invoiceNumber,
            poNumber: rec.poNumber,
            grnNumbers: rec.grnNumbers,
            supplierName: rec.supplierName,
            currency: rec.currency,
            poTotal: rec.poTotal,
            invoiceTotal: rec.invoiceTotal,
            supportedInvoiceValue: rec.supportedInvoiceValue,
            discrepancyAmount: rec.discrepancyAmount,
            status: rec.status,
            findings: rec.findings,
          },
        };
      }
    }
    if (recordKey.startsWith('doc:')) {
      const id = recordKey.slice(4);
      const doc = documents.find((d) => d.id === id);
      if (doc) {
        return {
          recipientName: doc.supplierName || 'Supplier Accounts Team',
          recipientEmail: doc.supplierEmail ?? '',
          referenceDocNumber: doc.documentNumber,
          recordContext: {
            documentType: doc.documentType,
            documentNumber: doc.documentNumber,
            poReference: doc.poReference,
            documentDate: doc.documentDate,
            currency: doc.currency,
            totalAmount: doc.totalAmount,
            paymentTerms: doc.paymentTerms,
            lineItems: doc.lineItems,
          },
        };
      }
    }
    return null;
  };

  const handleGenerate = async () => {
    const resolved = resolveRecord();
    if (!resolved) {
      onNotify('Select a procurement record first.', 'error');
      return;
    }

    setGenerating(true);
    try {
      const response = await fetch('/api/communications/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageType,
          tone,
          recipientName: resolved.recipientName,
          organizationName,
          referenceDocNumber: resolved.referenceDocNumber,
          recordContext: resolved.recordContext,
          additionalNotes: additionalNotes.trim() || undefined,
        }),
      });
      const data = await parseApiResponse<{ subject: string; body: string; createdAt?: string }>(response);

      setSubject(data.subject);
      setBody(data.body);
      setRecipientName(resolved.recipientName);
      setRecipientEmail(resolved.recipientEmail);
      setRefNumber(resolved.referenceDocNumber);

      onSaveDraft({
        id: `comm-${Date.now()}`,
        messageType,
        tone,
        recipientName: resolved.recipientName,
        recipientEmail: resolved.recipientEmail,
        subject: data.subject,
        body: data.body,
        referenceDocNumber: resolved.referenceDocNumber,
        createdAt: data.createdAt ?? new Date().toISOString(),
      });
      onNotify('Draft generated. Review before copying or downloading — emails are never auto-sent.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to generate draft.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const copyDraft = async () => {
    const full = `To: ${recipientEmail || recipientName}\nSubject: ${subject}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(full);
      onNotify('Draft copied to clipboard.', 'success');
    } catch {
      onNotify('Unable to access clipboard.', 'error');
    }
  };

  const downloadDraft = () => {
    const eml = `To: ${recipientEmail || recipientName}\nSubject: ${subject}\nContent-Type: text/plain; charset=utf-8\n\n${body}`;
    downloadTextFile(eml, `procureiq-${refNumber || 'draft'}.eml`, 'message/rfc822;charset=utf-8');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Smart Supplier Communication
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Generate accurate, editable procurement notices from live records. Communications are never sent automatically.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Controls */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
          <label className="block space-y-1.5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Communication Type</span>
            <select
              value={messageType}
              onChange={(e) => setMessageType(e.target.value as MessageType)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {MESSAGE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Reference Record</span>
            <select
              value={recordKey}
              onChange={(e) => setRecordKey(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <optgroup label="Reconciliation Cases">
                {reconciliations.map((r) => (
                  <option key={r.id} value={`rec:${r.id}`}>
                    {r.invoiceNumber} — {r.supplierName} ({r.status})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Purchase Orders & Documents">
                {documents.filter((d) => d.documentType === 'PURCHASE_ORDER').map((d) => (
                  <option key={d.id} value={`doc:${d.id}`}>
                    {d.documentNumber} — {d.supplierName}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>

          <div className="space-y-1.5">
            <span className="font-medium text-slate-700 dark:text-slate-300 block">Tone</span>
            <div className="grid grid-cols-4 gap-1.5">
              {TONES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTone(t)}
                  className={`rounded-md py-2 text-xs font-medium cursor-pointer ${
                    tone === t
                      ? 'bg-navy-900 text-white dark:bg-teal-700'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Additional Context (Optional)</span>
            <textarea
              rows={3}
              value={additionalNotes}
              onChange={(e) => setAdditionalNotes(e.target.value)}
              placeholder="e.g., Request credit note within 5 business days or confirm revised delivery ETA."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </label>

          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Generate Draft
          </button>

          {drafts.length > 0 && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-semibold text-slate-700 dark:text-slate-300">Saved Drafts ({drafts.length})</div>
              <div className="max-h-44 overflow-y-auto space-y-1.5">
                {drafts.slice(0, 8).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setSubject(d.subject);
                      setBody(d.body);
                      setRecipientName(d.recipientName);
                      setRecipientEmail(d.recipientEmail);
                      setRefNumber(d.referenceDocNumber);
                    }}
                    className="w-full text-left rounded-md border border-slate-200 dark:border-slate-800 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                  >
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{d.subject}</div>
                    <div className="text-[11px] text-slate-500">{d.referenceDocNumber} · {d.tone}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Editable Composer */}
        <section className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Editable Draft</h2>
              <p className="text-[11px] text-slate-500">Review all figures and terms before sending via your corporate email client.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!body}
                onClick={copyDraft}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
              <button
                type="button"
                disabled={!body}
                onClick={downloadDraft}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download .eml
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="font-medium text-slate-600 dark:text-slate-400">Recipient</span>
              <input
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Supplier name"
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </label>
            <label className="space-y-1 block">
              <span className="font-medium text-slate-600 dark:text-slate-400">Email</span>
              <input
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="accounts@supplier.example"
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium text-slate-600 dark:text-slate-400">Subject</span>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Generated subject line appears here"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-medium"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-slate-600 dark:text-slate-400">Message Body</span>
            <textarea
              rows={14}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Select a record and click Generate Draft to compose a tailored procurement email…"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-3 leading-relaxed font-sans"
            />
          </label>
        </section>
      </div>
    </div>
  );
}
