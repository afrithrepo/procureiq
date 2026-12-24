import { buildDemoState, DEFAULT_SETTINGS } from '../data/demoDataset.ts';
import type { ProcureIQState } from '../types/procurement.ts';

const STORAGE_KEY = 'procureiq_state_v1';

export function loadState(): ProcureIQState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return buildDemoState();
    }
    const parsed = JSON.parse(raw) as Partial<ProcureIQState>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.documents)) {
      return buildDemoState();
    }
    return {
      version: 1,
      demoModeActive: parsed.demoModeActive ?? true,
      dataFilter: parsed.dataFilter ?? 'all',
      suppliers: parsed.suppliers ?? [],
      documents: parsed.documents ?? [],
      reconciliations: parsed.reconciliations ?? [],
      exceptions: parsed.exceptions ?? [],
      rfqs: parsed.rfqs ?? [],
      benchmarks: parsed.benchmarks ?? [],
      communications: parsed.communications ?? [],
      copilotHistory: parsed.copilotHistory ?? [],
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
        tolerances: {
          ...DEFAULT_SETTINGS.tolerances,
          ...(parsed.settings?.tolerances ?? {}),
        },
        defaultEvaluationWeights: {
          ...DEFAULT_SETTINGS.defaultEvaluationWeights,
          ...(parsed.settings?.defaultEvaluationWeights ?? {}),
        },
        aiPreferences: {
          ...DEFAULT_SETTINGS.aiPreferences,
          ...(parsed.settings?.aiPreferences ?? {}),
        },
        erpIntegration: {
          ...DEFAULT_SETTINGS.erpIntegration,
          ...(parsed.settings?.erpIntegration ?? {}),
        },
      },
    };
  } catch {
    return buildDemoState();
  }
}

export function saveState(state: ProcureIQState): { ok: boolean; error?: string } {
  try {
    const serialized = JSON.stringify(state);
    localStorage.setItem(STORAGE_KEY, serialized);
    return { ok: true };
  } catch (err) {
    // Strip large inline image preview data URLs on quota overflow so structured records still persist
    try {
      const stripped: ProcureIQState = {
        ...state,
        documents: state.documents.map((d) =>
          d.originalFile?.previewDataUrl
            ? {
                ...d,
                originalFile: { ...d.originalFile, previewDataUrl: undefined },
              }
            : d
        ),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
      return {
        ok: true,
        error: 'Storage limit reached; structured data saved without large embedded file preview.',
      };
    } catch {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save state to browser storage.',
      };
    }
  }
}

export function clearDemoRecords(state: ProcureIQState): ProcureIQState {
  return {
    ...state,
    demoModeActive: false,
    dataFilter: 'uploaded',
    suppliers: state.suppliers.filter((s) => s.dataSource === 'uploaded'),
    documents: state.documents.filter((d) => d.dataSource === 'uploaded'),
    reconciliations: state.reconciliations.filter((r) => r.dataSource === 'uploaded'),
    exceptions: state.exceptions.filter((e) => e.dataSource === 'uploaded'),
    rfqs: state.rfqs.filter((q) => q.dataSource === 'uploaded'),
    benchmarks: state.benchmarks.filter((b) => b.dataSource === 'uploaded'),
  };
}

export function resetToDemoState(): ProcureIQState {
  const fresh = buildDemoState();
  saveState(fresh);
  return fresh;
}
