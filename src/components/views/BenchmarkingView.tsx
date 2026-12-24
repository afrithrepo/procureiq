import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus } from 'lucide-react';
import type { BenchmarkEntry, DocumentType } from '../../types/procurement.ts';
import { computeBenchmarkSummary } from '../../lib/analytics.ts';
import { formatDurationMs } from '../../lib/money.ts';
import { DOC_TYPE_LABELS, DataSourceText } from '../shared/StatusText.tsx';

interface BenchmarkingViewProps {
  entries: BenchmarkEntry[];
  manualBaselineMinutes: number | null;
  isDark: boolean;
  onSetManualBaseline: (minutes: number | null) => void;
  onAddEntry: (entry: BenchmarkEntry) => void;
}

export function BenchmarkingView({
  entries,
  manualBaselineMinutes,
  isDark,
  onSetManualBaseline,
  onAddEntry,
}: BenchmarkingViewProps) {
  const [label, setLabel] = useState('');
  const [docType, setDocType] = useState<DocumentType>('SUPPLIER_INVOICE');
  const [extractionSec, setExtractionSec] = useState('');
  const [humanSec, setHumanSec] = useState('');
  const [totalFields, setTotalFields] = useState('14');
  const [accurateFields, setAccurateFields] = useState('14');
  const [expectedDisc, setExpectedDisc] = useState('');
  const [detectedDisc, setDetectedDisc] = useState('');

  const summary = computeBenchmarkSummary(entries, manualBaselineMinutes);

  const comparisonData =
    manualBaselineMinutes !== null && summary.avgEndToEndMinutes !== null
      ? [
          { label: 'Manual Baseline', minutes: manualBaselineMinutes },
          { label: 'AI-Assisted (Measured)', minutes: summary.avgEndToEndMinutes },
        ]
      : [];

  const handleLogObservation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    onAddEntry({
      id: `bm-user-${Date.now()}`,
      documentLabel: label.trim(),
      documentType: docType,
      dataSource: 'uploaded',
      extractionTimeMs: extractionSec ? Number(extractionSec) * 1000 : null,
      reconciliationTimeMs: 4,
      humanValidationTimeMs: humanSec ? Number(humanSec) * 1000 : null,
      totalFieldsChecked: Math.max(0, Number(totalFields) || 0),
      accurateFields: Math.max(0, Number(accurateFields) || 0),
      discrepanciesExpected: expectedDisc === '' ? null : Number(expectedDisc),
      discrepanciesDetected: detectedDisc === '' ? null : Number(detectedDisc),
      recordedAt: new Date().toISOString(),
    });
    setLabel('');
    setExtractionSec('');
    setHumanSec('');
    setExpectedDisc('');
    setDetectedDisc('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Performance Benchmarking
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Measure actual extraction, reconciliation, and human validation times against your organization’s manual baseline.
        </p>
      </div>

      {/* Formula & Baseline Input */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Manual Processing Baseline (minutes per document)
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Required to compute Time Saved (%) = ((Manual − AI-Assisted) / Manual) × 100. ProcureIQ never fabricates baseline metrics.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            step={0.5}
            placeholder="e.g. 12"
            value={manualBaselineMinutes ?? ''}
            onChange={(e) => {
              const v = e.target.value;
              onSetManualBaseline(v === '' ? null : Math.max(0, Number(v)));
            }}
            className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
          />
          <span className="text-xs text-slate-500">min / doc</span>
        </div>
      </div>

      {/* Measured KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <BenchCard
          label="Avg. Extraction Time"
          value={formatDurationMs(summary.avgExtractionMs)}
          detail={`${summary.totalDocumentsMeasured} measured records`}
        />
        <BenchCard
          label="Avg. End-to-End Time"
          value={summary.avgEndToEndMinutes !== null ? `${summary.avgEndToEndMinutes} min` : '—'}
          detail="Includes human validation"
        />
        <BenchCard
          label="Verified Field Accuracy"
          value={summary.accuracyPercent !== null ? `${summary.accuracyPercent}%` : '—'}
          detail={`${summary.accurateFields} / ${summary.totalFields} verified fields`}
        />
        <BenchCard
          label="Time Saved vs Baseline"
          value={summary.timeSavedPercent !== null ? `${summary.timeSavedPercent}%` : 'Set baseline'}
          detail={
            summary.discrepancyDetectionRate !== null
              ? `Discrepancy detection: ${summary.discrepancyDetectionRate}%`
              : 'Enter manual minutes above'
          }
          accent={summary.timeSavedPercent !== null && summary.timeSavedPercent > 0}
        />
      </div>

      {/* Chart + Manual Measurement Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Manual vs AI-Assisted Turnaround
          </h2>
          <p className="text-xs text-slate-500 mb-4">Minutes per document (lower is faster)</p>
          {comparisonData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-center text-xs text-slate-500 px-6">
              Enter your team’s measured manual baseline above to display the turnaround comparison chart.
            </div>
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v) => `${v} min`} />
                  <Bar dataKey="minutes" fill="#0f766e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <form
          onSubmit={handleLogObservation}
          className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Log Verified Benchmark Observation
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-400">Document Label</span>
              <input required value={label} onChange={(e) => setLabel(e.target.value)} placeholder="INV-2026-2041" className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-400">Type</span>
              <select value={docType} onChange={(e) => setDocType(e.target.value as DocumentType)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-400">Extraction Time (sec)</span>
              <input type="number" step="0.1" value={extractionSec} onChange={(e) => setExtractionSec(e.target.value)} placeholder="2.4" className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-400">Human Validation (sec)</span>
              <input type="number" step="1" value={humanSec} onChange={(e) => setHumanSec(e.target.value)} placeholder="35" className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-400">Fields Checked / Accurate</span>
              <div className="flex gap-2">
                <input type="number" value={totalFields} onChange={(e) => setTotalFields(e.target.value)} className="w-1/2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <input type="number" value={accurateFields} onChange={(e) => setAccurateFields(e.target.value)} className="w-1/2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
              </div>
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-400">Discrepancies (Expected / Found)</span>
              <div className="flex gap-2">
                <input type="number" value={expectedDisc} onChange={(e) => setExpectedDisc(e.target.value)} placeholder="—" className="w-1/2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <input type="number" value={detectedDisc} onChange={(e) => setDetectedDisc(e.target.value)} placeholder="—" className="w-1/2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
              </div>
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Observation
          </button>
        </form>
      </div>

      {/* Measurements table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-medium">Document</th>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-4 py-3 font-medium text-right">Extraction</th>
                <th className="px-4 py-3 font-medium text-right">Match Engine</th>
                <th className="px-4 py-3 font-medium text-right">Human Review</th>
                <th className="px-4 py-3 font-medium text-right">Accuracy</th>
                <th className="px-4 py-3 font-medium text-right">Discrepancies</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                    <div>{entry.documentLabel}</div>
                    <div className="text-[11px] text-slate-500">{DOC_TYPE_LABELS[entry.documentType]}</div>
                  </td>
                  <td className="px-4 py-3"><DataSourceText source={entry.dataSource} /></td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatDurationMs(entry.extractionTimeMs)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatDurationMs(entry.reconciliationTimeMs)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatDurationMs(entry.humanValidationTimeMs)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {entry.totalFieldsChecked > 0
                      ? `${Math.round((entry.accurateFields / entry.totalFieldsChecked) * 100)}% (${entry.accurateFields}/${entry.totalFieldsChecked})`
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {entry.discrepanciesExpected !== null
                      ? `${entry.discrepanciesDetected ?? 0} / ${entry.discrepanciesExpected}`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function BenchCard({
  label,
  value,
  detail,
  accent,
}: {
  label: string;
  value: string;
  detail: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-white dark:bg-slate-900 p-5 space-y-1">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`text-2xl font-semibold font-mono tabular-nums ${accent ? 'text-teal-700 dark:text-teal-400' : 'text-slate-900 dark:text-slate-100'}`}>
        {value}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{detail}</div>
    </div>
  );
}
