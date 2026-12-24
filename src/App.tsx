import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  Gauge,
  GitCompareArrows,
  LayoutDashboard,
  Mail,
  Menu,
  Moon,
  Scale,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  BenchmarkEntry,
  CommunicationDraft,
  CopilotMessage,
  ExceptionStatus,
  ModuleKey,
  ProcurementDocument,
  ProcureIQState,
  ReconciliationRecord,
  RfqComparison,
} from './types/procurement.ts';
import { loadState, saveState, clearDemoRecords, resetToDemoState } from './lib/storage.ts';
import { runAllReconciliations, syncExceptionsFromReconciliations } from './lib/reconciliation.ts';
import { CopilotPanel } from './components/shared/CopilotDrawer.tsx';
import { ToastStack, type ToastItem } from './components/shared/StatusText.tsx';
import { DashboardView } from './components/views/DashboardView.tsx';
import { DocumentsView } from './components/views/DocumentsView.tsx';
import { MatchingView } from './components/views/MatchingView.tsx';
import { QuotationsView } from './components/views/QuotationsView.tsx';
import { ExceptionsView } from './components/views/ExceptionsView.tsx';
import { CommunicationsView } from './components/views/CommunicationsView.tsx';
import { AnalyticsView } from './components/views/AnalyticsView.tsx';
import { BenchmarkingView } from './components/views/BenchmarkingView.tsx';
import { SettingsView } from './components/views/SettingsView.tsx';

const NAV_ITEMS: Array<{ key: ModuleKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'documents', label: 'Documents', icon: FileSearch },
  { key: 'matching', label: 'Three-Way Match', icon: GitCompareArrows },
  { key: 'quotations', label: 'Quotations', icon: Scale },
  { key: 'exceptions', label: 'Exceptions', icon: AlertTriangle },
  { key: 'copilot', label: 'AI Copilot', icon: Bot },
  { key: 'communications', label: 'Communications', icon: Mail },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'benchmarking', label: 'Benchmarking', icon: Gauge },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [state, setState] = useState<ProcureIQState>(() => loadState());
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [selectedRecId, setSelectedRecId] = useState<string | null>(null);
  const [commRecId, setCommRecId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const isDark = state.settings.theme === 'dark';

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Persist state to localStorage
  useEffect(() => {
    const result = saveState(state);
    if (!result.ok && result.error) {
      notify(result.error, 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const notify = (title: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  // Apply Demo / Uploaded / All separation cleanly across modules
  const visibleDocuments = useMemo(
    () =>
      state.dataFilter === 'all'
        ? state.documents
        : state.documents.filter((d) => d.dataSource === state.dataFilter),
    [state.documents, state.dataFilter]
  );

  const visibleReconciliations = useMemo(
    () =>
      state.dataFilter === 'all'
        ? state.reconciliations
        : state.reconciliations.filter((r) => r.dataSource === state.dataFilter),
    [state.reconciliations, state.dataFilter]
  );

  const visibleExceptions = useMemo(
    () =>
      state.dataFilter === 'all'
        ? state.exceptions
        : state.exceptions.filter((e) => e.dataSource === state.dataFilter),
    [state.exceptions, state.dataFilter]
  );

  const visibleRfqs = useMemo(
    () =>
      state.dataFilter === 'all'
        ? state.rfqs
        : state.rfqs.filter((q) => q.dataSource === state.dataFilter),
    [state.rfqs, state.dataFilter]
  );

  const visibleBenchmarks = useMemo(
    () =>
      state.dataFilter === 'all'
        ? state.benchmarks
        : state.benchmarks.filter((b) => b.dataSource === state.dataFilter),
    [state.benchmarks, state.dataFilter]
  );

  const openExceptionCount = visibleExceptions.filter(
    (e) => e.status === 'Open' || e.status === 'Under Review'
  ).length;

  const handleSaveDocument = (doc: ProcurementDocument, humanValidationMs?: number) => {
    setState((prev) => {
      const exists = prev.documents.some((d) => d.id === doc.id);
      const nextDocs = exists
        ? prev.documents.map((d) => (d.id === doc.id ? doc : d))
        : [doc, ...prev.documents];
      const nextRecs = runAllReconciliations(nextDocs, prev.settings.tolerances, prev.reconciliations);
      const nextExcs = syncExceptionsFromReconciliations(nextRecs, prev.exceptions);

      const nextBenchmarks =
        doc.dataSource === 'uploaded' && doc.extractionMetrics?.extractionTimeMs
          ? [
              {
                id: `bm-up-${doc.id}`,
                documentId: doc.id,
                documentLabel: doc.documentNumber,
                documentType: doc.documentType,
                dataSource: 'uploaded' as const,
                extractionTimeMs: doc.extractionMetrics.extractionTimeMs,
                reconciliationTimeMs: nextRecs.find((r) => r.invoiceId === doc.id)?.processingTimeMs ?? null,
                humanValidationTimeMs: humanValidationMs ?? null,
                totalFieldsChecked: Math.max(1, doc.fieldFlags.length || 10),
                accurateFields: Math.max(
                  0,
                  (doc.fieldFlags.length || 10) - doc.fieldFlags.filter((f) => f.status !== 'confirmed').length
                ),
                discrepanciesExpected: null,
                discrepanciesDetected: nextRecs.find((r) => r.invoiceId === doc.id)?.findings.length ?? null,
                recordedAt: new Date().toISOString(),
              },
              ...prev.benchmarks.filter((b) => b.documentId !== doc.id),
            ]
          : prev.benchmarks;

      return {
        ...prev,
        documents: nextDocs,
        reconciliations: nextRecs,
        exceptions: nextExcs,
        benchmarks: nextBenchmarks,
      };
    });
    notify(`Saved ${doc.documentNumber} and refreshed three-way matching.`, 'success');
  };

  const handleDeleteDocument = (id: string) => {
    setState((prev) => {
      const nextDocs = prev.documents.filter((d) => d.id !== id);
      const nextRecs = runAllReconciliations(nextDocs, prev.settings.tolerances, prev.reconciliations);
      const nextExcs = syncExceptionsFromReconciliations(nextRecs, prev.exceptions);
      return { ...prev, documents: nextDocs, reconciliations: nextRecs, exceptions: nextExcs };
    });
    notify('Document removed and reconciliations updated.', 'info');
  };

  const handleReRunReconciliation = () => {
    setState((prev) => {
      const nextRecs = runAllReconciliations(prev.documents, prev.settings.tolerances, prev.reconciliations);
      const nextExcs = syncExceptionsFromReconciliations(nextRecs, prev.exceptions);
      return { ...prev, reconciliations: nextRecs, exceptions: nextExcs };
    });
    notify('Three-way matching re-executed across all invoices.', 'success');
  };

  const handleUpdateTolerances = (tolerances: AppSettings['tolerances']) => {
    setState((prev) => {
      const nextSettings = { ...prev.settings, tolerances };
      const nextRecs = runAllReconciliations(prev.documents, tolerances, prev.reconciliations);
      const nextExcs = syncExceptionsFromReconciliations(nextRecs, prev.exceptions);
      return { ...prev, settings: nextSettings, reconciliations: nextRecs, exceptions: nextExcs };
    });
  };

  const handleHumanDecision = (
    recId: string,
    decision: 'Approved' | 'Held' | 'Rejected' | 'Escalated',
    note: string
  ) => {
    setState((prev) => ({
      ...prev,
      reconciliations: prev.reconciliations.map((r) =>
        r.id === recId
          ? {
              ...r,
              humanDecision: {
                decision,
                decidedBy: 'Procurement Reviewer',
                decidedAt: new Date().toISOString(),
                note,
              },
            }
          : r
      ),
    }));
    notify(`Recorded human decision: ${decision}.`, 'success');
  };

  const handleSaveAiExplanation = (
    recId: string,
    aiExplanation: NonNullable<ReconciliationRecord['aiExplanation']>
  ) => {
    setState((prev) => ({
      ...prev,
      reconciliations: prev.reconciliations.map((r) =>
        r.id === recId ? { ...r, aiExplanation } : r
      ),
    }));
  };

  const handleUpdateRfq = (rfq: RfqComparison) => {
    setState((prev) => ({
      ...prev,
      rfqs: prev.rfqs.map((r) => (r.id === rfq.id ? rfq : r)),
    }));
  };

  const handleUpdateException = (
    id: string,
    patch: { status?: ExceptionStatus; owner?: string; resolutionNotes?: string },
    actionSummary: string
  ) => {
    setState((prev) => ({
      ...prev,
      exceptions: prev.exceptions.map((e) => {
        if (e.id !== id) return e;
        const now = new Date().toISOString();
        return {
          ...e,
          ...patch,
          updatedAt: now,
          activityLog: [
            ...e.activityLog,
            {
              id: `act-${Date.now()}`,
              timestamp: now,
              actor: 'Procurement Reviewer',
              action: actionSummary,
              fromStatus: e.status,
              toStatus: patch.status ?? e.status,
              note: patch.resolutionNotes,
            },
          ],
        };
      }),
    }));
    notify('Exception updated.', 'success');
  };

  const handleAddCopilotMessages = (userMsg: CopilotMessage, assistantMsg: CopilotMessage) => {
    setState((prev) => ({
      ...prev,
      copilotHistory: [...prev.copilotHistory, userMsg, assistantMsg],
    }));
  };

  const handleSaveDraft = (draft: CommunicationDraft) => {
    setState((prev) => ({
      ...prev,
      communications: [draft, ...prev.communications].slice(0, 30),
    }));
  };

  const handleAddBenchmark = (entry: BenchmarkEntry) => {
    setState((prev) => ({
      ...prev,
      benchmarks: [entry, ...prev.benchmarks],
    }));
    notify('Benchmark observation logged.', 'success');
  };

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setState((prev) => {
      const nextSettings = { ...prev.settings, ...patch };
      const tolerancesChanged = Boolean(patch.tolerances);
      const nextRecs = tolerancesChanged
        ? runAllReconciliations(prev.documents, nextSettings.tolerances, prev.reconciliations)
        : prev.reconciliations;
      const nextExcs = tolerancesChanged
        ? syncExceptionsFromReconciliations(nextRecs, prev.exceptions)
        : prev.exceptions;
      return { ...prev, settings: nextSettings, reconciliations: nextRecs, exceptions: nextExcs };
    });
  };

  const handleNavigateToDoc = (docNumber: string) => {
    const rec = state.reconciliations.find(
      (r) => r.invoiceNumber === docNumber || r.poNumber === docNumber
    );
    if (rec) {
      setSelectedRecId(rec.id);
      setActiveModule('matching');
      setCopilotOpen(false);
      return;
    }
    const rfq = state.rfqs.find((r) => r.rfqNumber === docNumber);
    if (rfq) {
      setActiveModule('quotations');
      setCopilotOpen(false);
      return;
    }
    setActiveModule('documents');
    setCopilotOpen(false);
  };

  const currentLabel = NAV_ITEMS.find((n) => n.key === activeModule)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen flex flex-col bg-navy-950 text-slate-200 border-r border-navy-800/80 transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'lg:w-16' : 'lg:w-60'
        } ${mobileMenuOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-navy-800/80 shrink-0">
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight text-white whitespace-nowrap">
                ProcureIQ
              </div>
              <div className="text-[10px] text-teal-300/80 truncate">
                Procurement Intelligence
              </div>
            </div>
          )}
          {sidebarCollapsed && (
            <span className="mx-auto text-sm font-bold text-teal-300">PQ</span>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
            const active = activeModule === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveModule(key);
                  setMobileMenuOpen(false);
                }}
                title={sidebarCollapsed ? label : undefined}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-700/90 text-white'
                    : 'text-slate-300 hover:bg-navy-800/70 hover:text-white'
                } ${sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''}`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>{label}</span>
                {key === 'exceptions' && openExceptionCount > 0 && !sidebarCollapsed && (
                  <span className="ml-auto font-mono text-[11px] text-teal-200 tabular-nums">
                    {openExceptionCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Collapse Toggle */}
        <div className="hidden lg:flex items-center justify-end p-2 border-t border-navy-800/80">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-navy-800 hover:text-white cursor-pointer"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
              <span className="hidden sm:inline truncate">{state.settings.organizationName}</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {currentLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Data Scope Switcher: All / Demo / Live */}
            <div className="hidden sm:flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-medium">
              {(['all', 'demo', 'uploaded'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, dataFilter: mode }))}
                  className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap cursor-pointer ${
                    state.dataFilter === mode
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {mode === 'all' ? 'All Data' : mode === 'demo' ? 'Demo' : 'Live Uploads'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({ theme: isDark ? 'light' : 'dark' })
              }
              aria-label="Toggle theme"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setCopilotOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bot className="h-3.5 w-3.5" />
              Copilot
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardView
              documents={visibleDocuments}
              reconciliations={visibleReconciliations}
              exceptions={visibleExceptions}
              currency={state.settings.defaultCurrency}
              isDark={isDark}
              onNavigate={setActiveModule}
              onSelectReconciliation={(id) => {
                setSelectedRecId(id);
                setActiveModule('matching');
              }}
            />
          )}

          {activeModule === 'documents' && (
            <DocumentsView
              documents={visibleDocuments}
              defaultCurrency={state.settings.defaultCurrency}
              onSaveDocument={handleSaveDocument}
              onDeleteDocument={handleDeleteDocument}
              onRunReconciliation={handleReRunReconciliation}
              onNotify={notify}
            />
          )}

          {activeModule === 'matching' && (
            <MatchingView
              reconciliations={visibleReconciliations}
              tolerances={state.settings.tolerances}
              selectedId={selectedRecId}
              onSelectId={setSelectedRecId}
              onUpdateTolerances={handleUpdateTolerances}
              onReRunAll={handleReRunReconciliation}
              onHumanDecision={handleHumanDecision}
              onSaveAiExplanation={handleSaveAiExplanation}
              onDraftCommunication={(rec) => {
                setCommRecId(rec.id);
                setActiveModule('communications');
              }}
              onNotify={notify}
            />
          )}

          {activeModule === 'quotations' && (
            <QuotationsView
              rfqs={visibleRfqs}
              uploadedQuotes={state.documents.filter(
                (d) => d.documentType === 'VENDOR_QUOTATION' && d.dataSource === 'uploaded'
              )}
              isDark={isDark}
              onUpdateRfq={handleUpdateRfq}
              onNotify={notify}
            />
          )}

          {activeModule === 'exceptions' && (
            <ExceptionsView
              exceptions={visibleExceptions}
              onUpdateException={handleUpdateException}
            />
          )}

          {activeModule === 'copilot' && (
            <CopilotPanel
              messages={state.copilotHistory}
              documents={visibleDocuments}
              reconciliations={visibleReconciliations}
              exceptions={visibleExceptions}
              rfqs={visibleRfqs}
              onAddMessages={handleAddCopilotMessages}
              onClearHistory={() => setState((prev) => ({ ...prev, copilotHistory: [] }))}
              onNavigateToDoc={handleNavigateToDoc}
              fullPage
            />
          )}

          {activeModule === 'communications' && (
            <CommunicationsView
              organizationName={state.settings.organizationName}
              documents={visibleDocuments}
              reconciliations={visibleReconciliations}
              drafts={state.communications}
              preselectedRecId={commRecId}
              onSaveDraft={handleSaveDraft}
              onNotify={notify}
            />
          )}

          {activeModule === 'analytics' && (
            <AnalyticsView
              documents={visibleDocuments}
              reconciliations={visibleReconciliations}
              exceptions={visibleExceptions}
              rfqs={visibleRfqs}
              currency={state.settings.defaultCurrency}
              isDark={isDark}
            />
          )}

          {activeModule === 'benchmarking' && (
            <BenchmarkingView
              entries={visibleBenchmarks}
              manualBaselineMinutes={state.settings.manualBaselineMinutesPerDoc}
              isDark={isDark}
              onSetManualBaseline={(minutes) =>
                handleUpdateSettings({ manualBaselineMinutesPerDoc: minutes })
              }
              onAddEntry={handleAddBenchmark}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsView
              settings={state.settings}
              state={state}
              onUpdateSettings={handleUpdateSettings}
              onImportJson={(parsed) => setState(parsed)}
              onResetDemo={() => {
                setState(resetToDemoState());
                notify('Demo dataset restored.', 'success');
              }}
              onClearDemo={() => {
                setState((prev) => clearDemoRecords(prev));
                notify('Demo records cleared. Live uploads preserved.', 'info');
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Context-Aware Slide-Over Copilot Drawer */}
      {copilotOpen && activeModule !== 'copilot' && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md border-l border-slate-200 dark:border-slate-800 shadow-2xl bg-white dark:bg-slate-900">
          <CopilotPanel
            messages={state.copilotHistory}
            documents={visibleDocuments}
            reconciliations={visibleReconciliations}
            exceptions={visibleExceptions}
            rfqs={visibleRfqs}
            onAddMessages={handleAddCopilotMessages}
            onClearHistory={() => setState((prev) => ({ ...prev, copilotHistory: [] }))}
            onNavigateToDoc={handleNavigateToDoc}
            onClose={() => setCopilotOpen(false)}
          />
        </div>
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
