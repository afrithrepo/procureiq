import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  DocumentType,
  ExtractedFieldMeta,
  LineItem,
  ProcurementDocument,
} from '../../types/procurement.ts';
import { addMoney, calcLineNet, formatCurrency, mulMoney, roundMoney } from '../../lib/money.ts';
import { parseApiResponse } from '../../lib/api.ts';
import { DOC_TYPE_LABELS, DataSourceText } from '../shared/StatusText.tsx';

interface DocumentsViewProps {
  documents: ProcurementDocument[];
  defaultCurrency: CurrencyCode;
  onSaveDocument: (doc: ProcurementDocument, humanValidationMs?: number) => void;
  onDeleteDocument: (id: string) => void;
  onRunReconciliation: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const ACCEPTED = '.pdf,.png,.jpg,.jpeg,.csv,.xlsx';

export function DocumentsView({
  documents,
  defaultCurrency,
  onSaveDocument,
  onDeleteDocument,
  onRunReconciliation,
  onNotify,
}: DocumentsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | DocumentType>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProcurementDocument | null>(null);
  const [reviewStartedAt, setReviewStartedAt] = useState<number | null>(null);

  const selectedDoc = draft ?? documents.find((d) => d.id === selectedId) ?? null;

  const filteredDocs = documents.filter((doc) => {
    if (typeFilter !== 'ALL' && doc.documentType !== typeFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      doc.documentNumber.toLowerCase().includes(q) ||
      doc.supplierName.toLowerCase().includes(q) ||
      (doc.poReference ?? '').toLowerCase().includes(q) ||
      doc.category.toLowerCase().includes(q)
    );
  });

  const handleFile = async (file: File) => {
    setExtractError(null);
    const maxBytes = 15 * 1024 * 1024;
    if (file.size > maxBytes) {
      setExtractError('File exceeds the 15 MB upload limit.');
      return;
    }

    setExtracting(true);
    setProgress(20);

    // Optional lightweight preview for images/small PDFs
    let previewDataUrl: string | undefined;
    if (file.type.startsWith('image/') && file.size <= 1_800_000) {
      previewDataUrl = await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
      });
    }

    try {
      const formData = new FormData();
      formData.append('file', file);
      setProgress(48);

      const response = await fetch('/api/documents/extract', {
        method: 'POST',
        body: formData,
      });
      setProgress(82);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const payload = await parseApiResponse<any>(response);

      const ext = payload.extracted;
      const lines: LineItem[] = (ext.lineItems ?? []).map((li: Partial<LineItem>, idx: number) => {
        const qty = Number(li.quantity ?? 0);
        const price = Number(li.unitPrice ?? 0);
        const discPct = Number(li.discountPercent ?? 0);
        const taxRate = Number(li.taxRate ?? 0);
        const net = calcLineNet(qty, price, discPct, li.discountAmount ?? undefined);
        const taxAmount = li.taxAmount !== null && li.taxAmount !== undefined ? roundMoney(li.taxAmount) : mulMoney(net, taxRate / 100);
        return {
          id: `li-ext-${Date.now()}-${idx}`,
          lineNumber: li.lineNumber ?? idx + 1,
          itemCode: li.itemCode ?? undefined,
          description: li.description ?? 'Unspecified item',
          unit: li.unit ?? 'EA',
          quantity: qty,
          unitPrice: price,
          discountPercent: discPct || undefined,
          discountAmount: li.discountAmount ?? undefined,
          taxRate: taxRate || undefined,
          taxAmount,
          lineTotal: li.lineTotal ? roundMoney(li.lineTotal) : addMoney(net, taxAmount),
          confidence: li.confidence ?? 'medium',
        };
      });

      const computedSubtotal = lines.reduce((a, l) => addMoney(a, mulMoney(l.quantity, l.unitPrice)), 0);
      const computedTax = lines.reduce((a, l) => addMoney(a, l.taxAmount ?? 0), 0);
      const computedTotal = addMoney(computedSubtotal - Number(ext.discountTotal ?? 0), computedTax, Number(ext.deliveryCharges ?? 0));

      const doc: ProcurementDocument = {
        id: `doc-up-${Date.now()}`,
        documentType: ext.documentType ?? 'UNKNOWN',
        documentNumber: ext.documentNumber ?? '',
        supplierName: ext.supplierName ?? '',
        supplierTaxId: ext.supplierTaxId ?? undefined,
        supplierEmail: ext.supplierEmail ?? undefined,
        poReference: ext.poReference ?? undefined,
        grnReference: ext.grnReference ?? undefined,
        rfqReference: ext.rfqReference ?? undefined,
        documentDate: ext.documentDate ?? new Date().toISOString().slice(0, 10),
        dueDate: ext.dueDate ?? undefined,
        currency: ext.currency ?? defaultCurrency,
        subtotal: ext.subtotal ?? computedSubtotal,
        discountTotal: ext.discountTotal ?? 0,
        taxTotal: ext.taxTotal ?? computedTax,
        deliveryCharges: ext.deliveryCharges ?? 0,
        totalAmount: ext.totalAmount ?? computedTotal,
        paymentTerms: ext.paymentTerms ?? undefined,
        deliveryTerms: ext.deliveryTerms ?? undefined,
        deliveryTimelineDays: ext.deliveryTimelineDays ?? undefined,
        warrantyMonths: ext.warrantyMonths ?? undefined,
        category: ext.category ?? 'General Procurement',
        lineItems: lines,
        notes: ext.notes ?? undefined,
        status: 'Needs Review',
        dataSource: 'uploaded',
        fieldFlags: (ext.fieldFlags ?? []) as ExtractedFieldMeta[],
        originalFile: {
          fileName: payload.fileMeta.fileName,
          mimeType: payload.fileMeta.mimeType,
          sizeBytes: payload.fileMeta.sizeBytes,
          previewDataUrl,
          rawTextPreview: payload.previewText,
          uploadedAt: new Date().toISOString(),
        },
        extractionMetrics: {
          modelUsed: payload.modelUsed,
          extractionTimeMs: payload.extractionTimeMs,
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      setProgress(100);
      setDraft(doc);
      setSelectedId(doc.id);
      setReviewStartedAt(Date.now());
      onNotify(`Extracted ${DOC_TYPE_LABELS[doc.documentType]} from ${file.name}. Please review before saving.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Extraction failed.';
      setExtractError(msg);
      onNotify(msg, 'error');
    } finally {
      setTimeout(() => {
        setExtracting(false);
        setProgress(0);
      }, 300);
    }
  };

  const openForEdit = (doc: ProcurementDocument) => {
    setDraft(structuredClone(doc));
    setSelectedId(doc.id);
    setReviewStartedAt(Date.now());
  };

  const updateDraftLine = (idx: number, patch: Partial<LineItem>) => {
    if (!draft) return;
    const nextLines = draft.lineItems.map((l, i) => {
      if (i !== idx) return l;
      const merged = { ...l, ...patch };
      const net = calcLineNet(merged.quantity, merged.unitPrice, merged.discountPercent, merged.discountAmount);
      const tax = patch.taxAmount !== undefined
        ? roundMoney(patch.taxAmount)
        : mulMoney(net, (merged.taxRate ?? 0) / 100);
      return {
        ...merged,
        taxAmount: tax,
        lineTotal: addMoney(net, tax),
      };
    });
    const subtotal = nextLines.reduce((a, l) => addMoney(a, mulMoney(l.quantity, l.unitPrice)), 0);
    const discountTotal = nextLines.reduce((a, l) => addMoney(a, l.discountAmount ?? 0), 0);
    const taxTotal = nextLines.reduce((a, l) => addMoney(a, l.taxAmount ?? 0), 0);
    setDraft({
      ...draft,
      lineItems: nextLines,
      subtotal,
      discountTotal,
      taxTotal,
      totalAmount: addMoney(subtotal - discountTotal, taxTotal, draft.deliveryCharges ?? 0),
    });
  };

  const handleSaveDraft = () => {
    if (!draft) return;
    if (!draft.documentNumber.trim()) {
      onNotify('Enter a document number before saving.', 'error');
      return;
    }
    const validationMs = reviewStartedAt ? Math.max(500, Date.now() - reviewStartedAt) : undefined;
    const saved: ProcurementDocument = {
      ...draft,
      status: 'Verified',
      updatedAt: new Date().toISOString(),
      extractionMetrics: draft.extractionMetrics
        ? {
            ...draft.extractionMetrics,
            verifiedAt: new Date().toISOString(),
            humanValidationTimeMs: validationMs,
          }
        : undefined,
    };
    onSaveDocument(saved, validationMs);
    setDraft(null);
    setSelectedId(saved.id);
    setReviewStartedAt(null);
  };

  const handleCreateManual = () => {
    const newDoc: ProcurementDocument = {
      id: `doc-up-${Date.now()}`,
      documentType: 'SUPPLIER_INVOICE',
      documentNumber: '',
      supplierName: '',
      documentDate: new Date().toISOString().slice(0, 10),
      currency: defaultCurrency,
      subtotal: 0,
      discountTotal: 0,
      taxTotal: 0,
      totalAmount: 0,
      category: 'General Procurement',
      lineItems: [
        {
          id: `li-new-${Date.now()}`,
          lineNumber: 1,
          description: '',
          unit: 'EA',
          quantity: 1,
          unitPrice: 0,
          taxRate: 0,
          taxAmount: 0,
          lineTotal: 0,
          confidence: 'high',
        },
      ],
      status: 'Draft',
      dataSource: 'uploaded',
      fieldFlags: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setDraft(newDoc);
    setSelectedId(newDoc.id);
    setReviewStartedAt(Date.now());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Intelligent Document Processing
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Upload PDF, PNG, JPG, CSV, or XLSX files for structured multimodal extraction and human verification.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCreateManual}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            New Record
          </button>
          <button
            type="button"
            onClick={onRunReconciliation}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer whitespace-nowrap"
          >
            Re-run 3-Way Match
          </button>
        </div>
      </div>

      {/* Drag & drop upload zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) handleFile(dropped);
        }}
        className={`rounded-xl border-2 border-dashed p-6 transition-colors text-center ${
          dragActive
            ? 'border-teal-600 bg-teal-50/50 dark:bg-teal-950/30'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        {extracting ? (
          <div className="max-w-md mx-auto space-y-3 py-2">
            <div className="flex items-center justify-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100">
              <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
              Classifying and extracting document fields…
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-teal-600 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs text-slate-500">
              Uploaded content is processed strictly as untrusted data. Missing fields are never fabricated.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <Upload className="h-6 w-6 mx-auto text-teal-700 dark:text-teal-400" />
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Drop a procurement document here, or{' '}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-teal-700 dark:text-teal-400 underline underline-offset-2 hover:text-teal-800 cursor-pointer"
              >
                browse files
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Supports PR, PO, GRN, Service Entry Sheet, Supplier Invoice, Vendor Quotation & Contract · PDF, PNG, JPG, CSV, XLSX (max 15 MB)
            </p>
          </div>
        )}

        {extractError && (
          <div className="mt-4 max-w-xl mx-auto rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/50 px-4 py-2.5 text-xs text-rose-800 dark:text-rose-200 text-left flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{extractError}</span>
          </div>
        )}
      </div>

      {/* Main Split: Document List + Side-by-side Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search number, supplier, PO ref…"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(['ALL', 'PURCHASE_ORDER', 'GOODS_RECEIPT', 'SUPPLIER_INVOICE', 'VENDOR_QUOTATION'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    typeFilter === t
                      ? 'bg-navy-900 text-white dark:bg-teal-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {t === 'ALL' ? 'All' : DOC_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
            {filteredDocs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No documents match the current filter.
              </div>
            ) : (
              filteredDocs.map((doc) => {
                const isActive = selectedDoc?.id === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      setDraft(null);
                      setSelectedId(doc.id);
                    }}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
                      isActive ? 'bg-teal-50/70 dark:bg-teal-950/30' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {doc.documentNumber || 'Untitled'}
                          </span>
                          <span className="text-[11px] text-slate-500">·</span>
                          <DataSourceText source={doc.dataSource} />
                        </div>
                        <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 truncate">
                          {doc.supplierName || 'Supplier missing'}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {DOC_TYPE_LABELS[doc.documentType]} · {doc.documentDate}
                          {doc.poReference ? ` · Ref ${doc.poReference}` : ''}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {formatCurrency(doc.totalAmount, doc.currency)}
                        </div>
                        <div className={`text-[11px] mt-0.5 ${doc.status === 'Needs Review' ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {doc.status}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Side-by-side Detail / Review Editor */}
        <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {!selectedDoc ? (
            <div className="p-12 text-center space-y-2">
              <FileText className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-700" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Select a document to inspect or verify
              </p>
              <p className="text-xs text-slate-500">
                Original file previews appear alongside extracted structured fields.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {/* Top Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-slate-50/70 dark:bg-slate-800/30">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {draft ? 'Review & Edit Extracted Data' : selectedDoc.documentNumber}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {DOC_TYPE_LABELS[selectedDoc.documentType]} · {selectedDoc.dataSource === 'uploaded' ? 'Live Upload' : 'Demo Record'}
                    {selectedDoc.extractionMetrics?.extractionTimeMs
                      ? ` · Extracted in ${(selectedDoc.extractionMetrics.extractionTimeMs / 1000).toFixed(1)}s`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {draft ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(null);
                          if (!documents.some((d) => d.id === selectedId)) setSelectedId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveDraft}
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verify & Save
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openForEdit(selectedDoc)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Edit Fields
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteDocument(selectedDoc.id);
                          setSelectedId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900/60 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Uncertain / Missing field flags */}
              {selectedDoc.fieldFlags.filter((f) => f.status !== 'confirmed').length > 0 && (
                <div className="px-5 py-3 bg-amber-50/70 dark:bg-amber-950/30 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Fields requiring manual review
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-amber-900/90 dark:text-amber-200">
                    {selectedDoc.fieldFlags
                      .filter((f) => f.status !== 'confirmed')
                      .map((f, i) => (
                        <span key={`${f.field}-${i}`}>
                          <strong>{f.field}</strong> ({f.status}){f.note ? `: ${f.note}` : ''}
                        </span>
                      ))}
                  </div>
                </div>
              )}

              {/* Original file preview (if attached) */}
              {selectedDoc.originalFile && (
                <div className="p-5 bg-slate-50/40 dark:bg-slate-950/40 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Original file: {selectedDoc.originalFile.fileName}
                    </span>
                    <span className="tabular-nums">
                      {(selectedDoc.originalFile.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  {selectedDoc.originalFile.previewDataUrl && (
                    <img
                      src={selectedDoc.originalFile.previewDataUrl}
                      alt={`Uploaded document ${selectedDoc.originalFile.fileName}`}
                      referrerPolicy="no-referrer"
                      className="max-h-56 rounded-lg border border-slate-200 dark:border-slate-800 object-contain bg-white"
                    />
                  )}
                  {selectedDoc.originalFile.rawTextPreview && (
                    <pre className="max-h-40 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                      {selectedDoc.originalFile.rawTextPreview}
                    </pre>
                  )}
                </div>
              )}

              {/* Structured header fields */}
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <FieldControl
                  label="Document Type"
                  editing={Boolean(draft)}
                  value={DOC_TYPE_LABELS[selectedDoc.documentType]}
                >
                  <select
                    value={draft?.documentType ?? 'UNKNOWN'}
                    onChange={(e) => draft && setDraft({ ...draft, documentType: e.target.value as DocumentType })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </FieldControl>

                <FieldControl label="Document Number" editing={Boolean(draft)} value={selectedDoc.documentNumber || '—'}>
                  <input
                    value={draft?.documentNumber ?? ''}
                    onChange={(e) => draft && setDraft({ ...draft, documentNumber: e.target.value })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                  />
                </FieldControl>

                <FieldControl label="Supplier Name" editing={Boolean(draft)} value={selectedDoc.supplierName || '—'}>
                  <input
                    value={draft?.supplierName ?? ''}
                    onChange={(e) => draft && setDraft({ ...draft, supplierName: e.target.value })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  />
                </FieldControl>

                <FieldControl label="PO Reference" editing={Boolean(draft)} value={selectedDoc.poReference || '—'}>
                  <input
                    value={draft?.poReference ?? ''}
                    onChange={(e) => draft && setDraft({ ...draft, poReference: e.target.value || undefined })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                  />
                </FieldControl>

                <FieldControl label="GRN Reference" editing={Boolean(draft)} value={selectedDoc.grnReference || '—'}>
                  <input
                    value={draft?.grnReference ?? ''}
                    onChange={(e) => draft && setDraft({ ...draft, grnReference: e.target.value || undefined })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                  />
                </FieldControl>

                <FieldControl label="Document Date" editing={Boolean(draft)} value={selectedDoc.documentDate}>
                  <input
                    type="date"
                    value={draft?.documentDate ?? ''}
                    onChange={(e) => draft && setDraft({ ...draft, documentDate: e.target.value })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                  />
                </FieldControl>

                <FieldControl label="Currency" editing={Boolean(draft)} value={selectedDoc.currency}>
                  <select
                    value={draft?.currency ?? 'INR'}
                    onChange={(e) => draft && setDraft({ ...draft, currency: e.target.value as CurrencyCode })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                  >
                    {(['INR', 'USD', 'EUR', 'GBP', 'SGD'] as CurrencyCode[]).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </FieldControl>

                <FieldControl label="Payment Terms" editing={Boolean(draft)} value={selectedDoc.paymentTerms || '—'}>
                  <input
                    value={draft?.paymentTerms ?? ''}
                    onChange={(e) => draft && setDraft({ ...draft, paymentTerms: e.target.value || undefined })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  />
                </FieldControl>

                <FieldControl label="Category" editing={Boolean(draft)} value={selectedDoc.category || '—'}>
                  <input
                    value={draft?.category ?? ''}
                    onChange={(e) => draft && setDraft({ ...draft, category: e.target.value })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  />
                </FieldControl>
              </div>

              {/* Line Items Table */}
              <div className="overflow-x-auto">
                <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Line Items ({selectedDoc.lineItems.length})
                  </h3>
                  {draft && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          lineItems: [
                            ...draft.lineItems,
                            {
                              id: `li-add-${Date.now()}`,
                              lineNumber: draft.lineItems.length + 1,
                              description: '',
                              unit: 'EA',
                              quantity: 1,
                              unitPrice: 0,
                              taxRate: 0,
                              taxAmount: 0,
                              lineTotal: 0,
                              confidence: 'high',
                            },
                          ],
                        })
                      }
                      className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      + Add line
                    </button>
                  )}
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2 font-medium">#</th>
                      <th className="px-4 py-2 font-medium">Description</th>
                      <th className="px-4 py-2 font-medium text-right">Qty</th>
                      <th className="px-4 py-2 font-medium text-right">Unit Price</th>
                      <th className="px-4 py-2 font-medium text-right">Tax %</th>
                      <th className="px-4 py-2 font-medium text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {selectedDoc.lineItems.map((li, idx) => (
                      <tr key={li.id}>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">{li.lineNumber}</td>
                        <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">
                          {draft ? (
                            <input
                              value={li.description}
                              onChange={(e) => updateDraftLine(idx, { description: e.target.value })}
                              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                            />
                          ) : (
                            <div>
                              <span>{li.description}</span>
                              {li.itemCode && <span className="ml-2 font-mono text-[11px] text-slate-400">{li.itemCode}</span>}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {draft ? (
                            <input
                              type="number"
                              value={li.quantity}
                              onChange={(e) => updateDraftLine(idx, { quantity: Number(e.target.value) })}
                              className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right text-xs"
                            />
                          ) : (
                            `${li.quantity} ${li.unit}`
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {draft ? (
                            <input
                              type="number"
                              value={li.unitPrice}
                              onChange={(e) => updateDraftLine(idx, { unitPrice: Number(e.target.value) })}
                              className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right text-xs"
                            />
                          ) : (
                            formatCurrency(li.unitPrice, selectedDoc.currency)
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {draft ? (
                            <input
                              type="number"
                              value={li.taxRate ?? 0}
                              onChange={(e) => updateDraftLine(idx, { taxRate: Number(e.target.value) })}
                              className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right text-xs"
                            />
                          ) : (
                            `${li.taxRate ?? 0}%`
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(li.lineTotal, selectedDoc.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals Footer */}
              <div className="px-5 py-4 bg-slate-50/70 dark:bg-slate-800/30 flex flex-wrap items-center justify-end gap-6 text-xs">
                <div>
                  <span className="text-slate-500 mr-2">Subtotal</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatCurrency(selectedDoc.subtotal, selectedDoc.currency)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 mr-2">Discount</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatCurrency(selectedDoc.discountTotal, selectedDoc.currency)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 mr-2">Tax</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatCurrency(selectedDoc.taxTotal, selectedDoc.currency)}
                  </span>
                </div>
                <div className="text-sm font-semibold">
                  <span className="text-slate-600 dark:text-slate-400 mr-2">Total</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatCurrency(selectedDoc.totalAmount, selectedDoc.currency)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FieldControl({
  label,
  value,
  editing,
  children,
}: {
  label: string;
  value: string;
  editing: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
      {editing ? children : <div className="text-slate-900 dark:text-slate-100 font-medium break-words">{value}</div>}
    </div>
  );
}
