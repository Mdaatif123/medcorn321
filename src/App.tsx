import { useEffect, useMemo, useState } from 'react';
import { CLINICAL_CASES } from './data/cases';
import { reconcileMedications } from './lib/reconcileEngine';
import {
  AiReconciliationResponse,
  AuditLogEntry,
  CareStage,
  ClinicalCase,
  DiscrepancyItem,
  MedicationEntry,
} from './types/medrecon';
import { ReconciliationWorkspace } from './components/ReconciliationWorkspace';
import { MoleculeExplorer3D } from './components/MoleculeExplorer3D';
import { PkSimulator } from './components/PkSimulator';
import { WorkflowDesigner } from './components/WorkflowDesigner';
import { ArchitectureView } from './components/ArchitectureView';

type TabKey = 'reconcile' | 'explorer' | 'pk' | 'workflow' | 'architecture';

const STORAGE_REVIEWS_KEY = 'medrecon_reviews_v1';
const STORAGE_AUDIT_KEY = 'medrecon_audit_v1';

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('reconcile');
  const [casesState, setCasesState] = useState<ClinicalCase[]>(CLINICAL_CASES);
  const [activeCaseId, setActiveCaseId] = useState<string>(CLINICAL_CASES[0].id);
  const [inspectDrug, setInspectDrug] = useState<string>('Warfarin');
  const [reviews, setReviews] = useState<
    Record<string, Record<string, { status: DiscrepancyItem['reviewStatus']; note: string; at: string }>>
  >(() => loadJson(STORAGE_REVIEWS_KEY, {}));
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>(() => loadJson(STORAGE_AUDIT_KEY, []));
  const [aiResponseByCase, setAiResponseByCase] = useState<Record<string, AiReconciliationResponse | null>>({});
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_REVIEWS_KEY, JSON.stringify(reviews));
    } catch {
      // ignore storage quota failures
    }
  }, [reviews]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AUDIT_KEY, JSON.stringify(auditLog));
    } catch {
      // ignore storage quota failures
    }
  }, [auditLog]);

  const activeCase = useMemo(
    () => casesState.find((c) => c.id === activeCaseId) ?? casesState[0],
    [casesState, activeCaseId]
  );

  const reconciliationResult = useMemo(
    () =>
      reconcileMedications(
        activeCase.patient,
        activeCase.admission,
        activeCase.transfer,
        activeCase.discharge
      ),
    [activeCase]
  );

  const availableDrugs = useMemo(() => {
    const names = new Set<string>();
    [...activeCase.admission, ...activeCase.transfer, ...activeCase.discharge].forEach((m) =>
      names.add(m.name)
    );
    return Array.from(names);
  }, [activeCase]);

  const pushAudit = (action: string, detail: string, drugName?: string) => {
    const entry: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      caseId: activeCase.id,
      actor: 'Clinical Pharmacist',
      action,
      drugName,
      detail,
    };
    setAuditLog((prev) => [entry, ...prev].slice(0, 100));
  };

  const handleUpdateList = (stage: CareStage, entries: MedicationEntry[]) => {
    setCasesState((prev) =>
      prev.map((c) => (c.id === activeCase.id ? { ...c, [stage]: entries } : c))
    );
    pushAudit(`Updated ${stage} list`, `List now contains ${entries.length} medications.`);
  };

  const handleResetCase = () => {
    const original = CLINICAL_CASES.find((c) => c.id === activeCase.id);
    if (!original) return;
    setCasesState((prev) => prev.map((c) => (c.id === activeCase.id ? original : c)));
    setAiError(null);
    pushAudit('Reset case', `Restored ${original.patient.caseId} to baseline synthetic lists.`);
  };

  const handleSaveReview = (
    disc: DiscrepancyItem,
    status: DiscrepancyItem['reviewStatus'],
    note: string
  ) => {
    const now = new Date().toISOString();
    setReviews((prev) => ({
      ...prev,
      [activeCase.id]: {
        ...(prev[activeCase.id] ?? {}),
        [disc.id]: { status, note: note.trim(), at: now },
      },
    }));
    pushAudit(
      'Disposition saved',
      `Status: ${status}${note.trim() ? ` — "${note.trim()}"` : ''}`,
      disc.drugName
    );
  };

  const handleRunAi = async () => {
    setActiveTab('reconcile');
    setAiLoading(true);
    setAiError(null);

    try {
      const res = await fetch('/api/ai/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientContext: activeCase.patient,
          admission: activeCase.admission,
          transfer: activeCase.transfer,
          discharge: activeCase.discharge,
          detectedDiscrepancies: reconciliationResult.discrepancies,
          interactions: reconciliationResult.interactions,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      setAiResponseByCase((prev) => ({
        ...prev,
        [activeCase.id]: json as AiReconciliationResponse,
      }));
      pushAudit('AI multi-agent review', `Completed via ${json.model}.`);
    } catch (err: any) {
      setAiError(err?.message || 'Unable to reach AI reconciliation endpoint.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleInspect3D = (drugName: string) => {
    setInspectDrug(drugName);
    setActiveTab('explorer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: { key: TabKey; label: string }[] = [
    { key: 'reconcile', label: 'Reconcile' },
    { key: 'explorer', label: '3D Explorer' },
    { key: 'pk', label: 'PK Simulation' },
    { key: 'workflow', label: 'Workflow' },
    { key: 'architecture', label: 'Architecture' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-[1380px] mx-auto flex items-center justify-between gap-8">
          <a
            href="#reconcile"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('reconcile');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            MedRecon AI
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`py-0.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  activeTab === item.key
                    ? 'text-slate-900 border-blue-700'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            disabled={aiLoading}
            onClick={handleRunAi}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {aiLoading ? 'Analyzing...' : 'Run AI Analysis'}
          </button>
        </div>

        {/* Mobile single-line scrollable nav */}
        <div className="md:hidden flex items-center gap-4 mt-2.5 pt-2 border-t border-slate-100 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 pb-1 border-b-2 ${
                activeTab === item.key
                  ? 'text-slate-900 border-blue-700'
                  : 'text-slate-500 border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-[1380px] w-full mx-auto px-6 py-7">
        {activeTab === 'reconcile' && (
          <ReconciliationWorkspace
            cases={casesState}
            activeCaseId={activeCaseId}
            onSelectCase={(id) => {
              setActiveCaseId(id);
              setAiError(null);
            }}
            activeCase={activeCase}
            onUpdateList={handleUpdateList}
            onResetCase={handleResetCase}
            result={reconciliationResult}
            reviews={reviews[activeCase.id] ?? {}}
            onSaveReview={handleSaveReview}
            auditLog={auditLog}
            aiResponse={aiResponseByCase[activeCase.id] ?? null}
            aiLoading={aiLoading}
            aiError={aiError}
            onRunAi={handleRunAi}
            onInspect3D={handleInspect3D}
          />
        )}

        {activeTab === 'explorer' && (
          <MoleculeExplorer3D initialDrugName={inspectDrug} availableDrugs={availableDrugs} />
        )}

        {activeTab === 'pk' && <PkSimulator patientEgfr={activeCase.patient.eGFR} />}

        {activeTab === 'workflow' && <WorkflowDesigner />}

        {activeTab === 'architecture' && <ArchitectureView />}
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 no-print">
        <div className="max-w-[1380px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            MedRecon AI · Educational pharmaceutical medication reconciliation workstation for B.Pharm research &amp; clinical training.
          </span>
          <span>
            All patient cases are synthetic. AI outputs and PK simulations require human pharmacist verification.
          </span>
        </div>
      </footer>
    </div>
  );
}
