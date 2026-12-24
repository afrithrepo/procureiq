import { useRef } from 'react';
import { Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import type { AppSettings, CurrencyCode, ProcureIQState } from '../../types/procurement.ts';
import { downloadTextFile } from '../../lib/exporters.ts';

interface SettingsViewProps {
  settings: AppSettings;
  state: ProcureIQState;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onImportJson: (parsed: ProcureIQState) => void;
  onResetDemo: () => void;
  onClearDemo: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function SettingsView({
  settings,
  state,
  onUpdateSettings,
  onImportJson,
  onResetDemo,
  onClearDemo,
  onNotify,
}: SettingsViewProps) {
  const importRef = useRef<HTMLInputElement | null>(null);

  const handleExportBackup = () => {
    downloadTextFile(
      JSON.stringify(state, null, 2),
      `procureiq-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    onNotify('Workspace JSON backup exported.', 'success');
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ProcureIQState;
      if (!parsed || !Array.isArray(parsed.documents)) {
        throw new Error('Invalid ProcureIQ backup format.');
      }
      onImportJson(parsed);
      onNotify('Workspace data imported successfully.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to import JSON file.', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Configure organization profile, matching tolerances, supplier evaluation weights, theme, and data storage.
        </p>
      </div>

      {/* Organization */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Organization & Currency</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1 block">
            <span className="font-medium text-slate-600 dark:text-slate-400">Organization Name</span>
            <input
              value={settings.organizationName}
              onChange={(e) => onUpdateSettings({ organizationName: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-medium text-slate-600 dark:text-slate-400">Operating Entity</span>
            <input
              value={settings.organizationEntity}
              onChange={(e) => onUpdateSettings({ organizationEntity: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-medium text-slate-600 dark:text-slate-400">Default Currency</span>
            <select
              value={settings.defaultCurrency}
              onChange={(e) => onUpdateSettings({ defaultCurrency: e.target.value as CurrencyCode })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            >
              {(['INR', 'USD', 'EUR', 'GBP', 'SGD'] as CurrencyCode[]).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="font-medium text-slate-600 dark:text-slate-400">Appearance Theme</span>
            <select
              value={settings.theme}
              onChange={(e) => onUpdateSettings({ theme: e.target.value as 'light' | 'dark' })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              <option value="light">Light Mode</option>
              <option value="dark">Dark Mode</option>
            </select>
          </label>
        </div>
      </section>

      {/* Tolerances */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Three-Way Matching Tolerances</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <label className="space-y-1 block">
            <span className="text-slate-600 dark:text-slate-400">Price Variance (%)</span>
            <input
              type="number"
              step={0.1}
              value={settings.tolerances.priceVariancePercent}
              onChange={(e) =>
                onUpdateSettings({
                  tolerances: { ...settings.tolerances, priceVariancePercent: Number(e.target.value) },
                })
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-slate-600 dark:text-slate-400">Qty Variance (%)</span>
            <input
              type="number"
              step={0.1}
              value={settings.tolerances.quantityVariancePercent}
              onChange={(e) =>
                onUpdateSettings({
                  tolerances: { ...settings.tolerances, quantityVariancePercent: Number(e.target.value) },
                })
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-slate-600 dark:text-slate-400">Tax Tolerance</span>
            <input
              type="number"
              value={settings.tolerances.taxToleranceAmount}
              onChange={(e) =>
                onUpdateSettings({
                  tolerances: { ...settings.tolerances, taxToleranceAmount: Number(e.target.value) },
                })
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-slate-600 dark:text-slate-400">Duplicate Window (days)</span>
            <input
              type="number"
              value={settings.tolerances.flagDuplicateWindowDays}
              onChange={(e) =>
                onUpdateSettings({
                  tolerances: { ...settings.tolerances, flagDuplicateWindowDays: Number(e.target.value) },
                })
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums"
            />
          </label>
        </div>
      </section>

      {/* AI Preferences */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">AI Preferences & ERP Architecture</h2>
        <label className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.aiPreferences.includeCitations}
            onChange={(e) =>
              onUpdateSettings({
                aiPreferences: { ...settings.aiPreferences, includeCitations: e.target.checked },
              })
            }
            className="rounded border-slate-300 text-teal-700"
          />
          Require source document citations in Copilot responses
        </label>
        <label className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.aiPreferences.cautiousConfidenceMode}
            onChange={(e) =>
              onUpdateSettings({
                aiPreferences: { ...settings.aiPreferences, cautiousConfidenceMode: e.target.checked },
              })
            }
            className="rounded border-slate-300 text-teal-700"
          />
          Flag uncertain or unreadable document fields strictly for manual review
        </label>
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1 block">
            <span className="text-slate-600 dark:text-slate-400">ERP Adapter Mode</span>
            <select
              value={settings.erpIntegration.mode}
              onChange={(e) =>
                onUpdateSettings({
                  erpIntegration: {
                    ...settings.erpIntegration,
                    mode: e.target.value as AppSettings['erpIntegration']['mode'],
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              <option value="standalone">Standalone (Browser localStorage MVP)</option>
              <option value="sap_s4hana_planned">SAP S/4HANA Adapter Ready</option>
              <option value="sap_ariba_planned">SAP Ariba Adapter Ready</option>
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="text-slate-600 dark:text-slate-400">Company Code</span>
            <input
              value={settings.erpIntegration.companyCode}
              onChange={(e) =>
                onUpdateSettings({
                  erpIntegration: { ...settings.erpIntegration, companyCode: e.target.value },
                })
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </label>
        </div>
      </section>

      {/* Data Import/Export & Demo Reset */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Data Management</h2>
        <p className="text-slate-500 dark:text-slate-400">
          MVP persistence uses browser localStorage. Export JSON backups to migrate or share snapshots across sessions.
        </p>
        <input
          ref={importRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleImportFile(f);
            e.target.value = '';
          }}
        />
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON Backup
          </button>
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Import JSON Backup
          </button>
          <button
            type="button"
            onClick={onClearDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-900/60 px-3.5 py-2 font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Demo Records
          </button>
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 dark:bg-teal-700 px-3.5 py-2 font-medium text-white hover:bg-navy-800 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Dataset
          </button>
        </div>
      </section>
    </div>
  );
}
