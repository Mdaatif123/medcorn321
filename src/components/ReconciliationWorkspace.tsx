import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Printer,
  Download,
  Atom,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react';
import {
  AiReconciliationResponse,
  AuditLogEntry,
  CareStage,
  ClinicalCase,
  DiscrepancyItem,
  FrequencyCode,
  MedicationEntry,
  ReconciliationResult,
  RouteCode,
} from '../types/medrecon';

interface ReconciliationWorkspaceProps {
  cases: ClinicalCase[];
  activeCaseId: string;
  onSelectCase: (id: string) => void;
  activeCase: ClinicalCase;
  onUpdateList: (stage: CareStage, entries: MedicationEntry[]) => void;
  onResetCase: () => void;
  result: ReconciliationResult;
  reviews: Record<string, { status: DiscrepancyItem['reviewStatus']; note: string; at: string }>;
  onSaveReview: (disc: DiscrepancyItem, status: DiscrepancyItem['reviewStatus'], note: string) => void;
  auditLog: AuditLogEntry[];
  aiResponse: AiReconciliationResponse | null;
  aiLoading: boolean;
  aiError: string | null;
  onRunAi: () => void;
  onInspect3D: (drugName: string) => void;
}

const SEVERITY_LABEL: Record<string, { text: string; cls: string }> = {
  high: { text: '✖ High', cls: 'text-rose-700 font-semibold' },
  moderate: { text: '▲ Moderate', cls: 'text-amber-700 font-semibold' },
  low: { text: '● Low', cls: 'text-blue-700 font-medium' },
  none: { text: '● Match', cls: 'text-emerald-700 font-medium' },
};

const TYPE_LABEL: Record<string, string> = {
  match: 'Match',
  omission: 'Omission',
  addition: 'Addition',
  dose_change: 'Dose Change',
  frequency_change: 'Frequency Change',
  route_change: 'Route Change',
  duplication: 'Therapeutic Duplication',
};

export const ReconciliationWorkspace: React.FC<ReconciliationWorkspaceProps> = ({
  cases,
  activeCaseId,
  onSelectCase,
  activeCase,
  onUpdateList,
  onResetCase,
  result,
  reviews,
  onSaveReview,
  auditLog,
  aiResponse,
  aiLoading,
  aiError,
  onRunAi,
  onInspect3D,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'discrepancies' | 'high'>('all');
  const [editingList, setEditingList] = useState<CareStage | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftDose, setDraftDose] = useState('10');
  const [draftUnit, setDraftUnit] = useState<'mg' | 'mcg' | 'g' | 'units'>('mg');
  const [draftFreq, setDraftFreq] = useState<FrequencyCode>('QD');
  const [draftRoute, setDraftRoute] = useState<RouteCode>('PO');
  const [draftClass, setDraftClass] = useState('General');
  const [draftIndication, setDraftIndication] = useState('');
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [draftStatuses, setDraftStatuses] = useState<Record<string, DiscrepancyItem['reviewStatus']>>({});

  const visibleDiscrepancies = result.discrepancies.filter((d) => {
    if (filterType === 'discrepancies') return d.type !== 'match';
    if (filterType === 'high') return d.severity === 'high' || d.isHighAlert;
    return true;
  });

  const openAddForm = (stage: CareStage) => {
    setEditingList(stage);
    setDraftName('');
    setDraftDose('10');
    setDraftUnit('mg');
    setDraftFreq('QD');
    setDraftRoute('PO');
    setDraftClass('');
    setDraftIndication('');
  };

  const submitNewMed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingList || !draftName.trim()) return;
    const doseNum = Number(draftDose);
    if (!Number.isFinite(doseNum) || doseNum <= 0) return;

    const newEntry: MedicationEntry = {
      id: `custom-${Date.now()}`,
      name: draftName.trim(),
      genericName: draftName.trim().toLowerCase(),
      dose: doseNum,
      unit: draftUnit,
      frequency: draftFreq,
      route: draftRoute,
      drugClass: draftClass.trim() || 'Unspecified',
      indication: draftIndication.trim() || 'Entered during reconciliation',
    };
    onUpdateList(editingList, [...activeCase[editingList], newEntry]);
    setEditingList(null);
  };

  const removeMed = (stage: CareStage, id: string) => {
    onUpdateList(
      stage,
      activeCase[stage].filter((m) => m.id !== id)
    );
  };

  const exportReportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      patient: activeCase.patient,
      reconciliationSummary: result.summary,
      discrepancies: result.discrepancies.map((d) => ({
        ...d,
        review: reviews[d.id] ?? { status: 'pending', note: '' },
      })),
      interactions: result.interactions,
      renalAlerts: result.renalAlerts,
      aiReview: aiResponse?.data ?? null,
      auditLog: auditLog.filter((a) => a.caseId === activeCase.id),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medrecon-${activeCase.patient.caseId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const nonMatchCount = result.discrepancies.filter((d) => d.type !== 'match').length;
  const highPendingCount = result.discrepancies.filter(
    (d) => d.severity === 'high' && (reviews[d.id]?.status ?? 'pending') === 'pending'
  ).length;

  return (
    <div className="space-y-7">
      {/* Case selector + Export toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Medication Reconciliation Workstation
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>Case {activeCase.patient.caseId}</span>
            <span aria-hidden="true">·</span>
            <span>
              {activeCase.patient.age}
              {activeCase.patient.sex}, {activeCase.patient.weightKg} kg
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              eGFR {activeCase.patient.eGFR} mL/min/1.73m² (SCr {activeCase.patient.serumCreatinine} mg/dL)
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-700 font-medium">
              Allergies: {activeCase.patient.allergies.join(', ')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-amber-800">SIMULATED CASE</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            aria-label="Select clinical case"
            value={activeCaseId}
            onChange={(e) => onSelectCase(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-900 cursor-pointer max-w-[280px] truncate"
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onResetCase}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Case
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={exportReportJson}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
        </div>
      </div>

      {/* Patient diagnosis context line */}
      <div className="text-xs text-slate-600 -mt-3">
        <strong className="text-slate-900">{activeCase.patient.primaryDiagnosis}:</strong>{' '}
        {activeCase.patient.transitionNote}
      </div>

      {/* Quantitative Summary Row (4 columns, single-level crisp hairline cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs text-slate-500">Total Discrepancies</div>
          <div className="text-2xl font-semibold font-mono text-slate-900 tabular-nums mt-1">
            {nonMatchCount}
            <span className="text-xs font-normal text-slate-400 ml-1.5">
              / {result.summary.totalUniqueDrugs} drugs
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {result.summary.matches} exact matches across lists
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs text-slate-500">Omissions / Duplications</div>
          <div className="text-2xl font-semibold font-mono text-rose-700 tabular-nums mt-1">
            {result.summary.omissions + result.summary.duplications}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {result.summary.omissions} omissions · {result.summary.duplications} class duplicates
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs text-slate-500">High-Alert Drugs Altered</div>
          <div className="text-2xl font-semibold font-mono text-amber-700 tabular-nums mt-1">
            {result.summary.highAlertCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {highPendingCount} high-severity pending review
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs text-slate-500">DDI & Renal Safety Flags</div>
          <div className="text-2xl font-semibold font-mono text-slate-900 tabular-nums mt-1">
            {result.interactions.length + result.renalAlerts.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {result.interactions.length} DDIs · {result.renalAlerts.length} renal alerts
          </div>
        </div>
      </div>

      {/* 3-Column Medication Lists (Admission, Transfer, Discharge) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Transition Medication Lists (Editable)
          </h2>
          <span className="text-xs text-slate-500">
            Add or remove entries in any column to re-run deterministic comparison immediately.
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
          {(
            [
              ['admission', 'Admission List (BPMH)', 'Pre-hospital home medications'],
              ['transfer', 'Transfer List (Inpatient MAR)', 'ICU / ward transition orders'],
              ['discharge', 'Discharge List (Rx)', 'Final outpatient prescriptions'],
            ] as [CareStage, string, string][]
          ).map(([stage, heading, sub]) => (
            <div key={stage} className="bg-white border border-slate-200 rounded-md flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{heading}</h3>
                  <div className="text-[11px] text-slate-500">
                    {sub} · {activeCase[stage].length} items
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openAddForm(stage)}
                  className="px-2.5 py-1 text-xs font-medium bg-slate-100 border border-slate-300 rounded text-slate-800 hover:bg-slate-200 flex items-center gap-1 cursor-pointer no-print whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  Add
                </button>
              </div>

              <div className="divide-y divide-slate-100 flex-1">
                {activeCase[stage].length === 0 ? (
                  <div className="p-4 text-xs text-slate-400">No medications recorded in this list.</div>
                ) : (
                  activeCase[stage].map((med) => (
                    <div key={med.id} className="px-4 py-2.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>{med.name}</span>
                          <span className="font-mono font-medium text-blue-800 tabular-nums">
                            {med.dose} {med.unit} {med.route} {med.frequency}
                          </span>
                          {med.isHighAlert && (
                            <span className="text-[10px] font-mono text-rose-700">
                              [High-Alert]
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {med.drugClass} · {med.indication}
                        </div>
                        {med.documentedChangeNote && (
                          <div className="text-[11px] text-slate-600 mt-0.5 italic">
                            Note: {med.documentedChangeNote}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${med.name} from ${stage}`}
                        onClick={() => removeMed(stage, med.id)}
                        className="text-slate-400 hover:text-rose-700 p-1 shrink-0 cursor-pointer no-print"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Inline Add Medication Form */}
        {editingList && (
          <form
            onSubmit={submitNewMed}
            className="bg-slate-100 border border-slate-300 rounded-md p-4 grid grid-cols-2 md:grid-cols-6 gap-3 items-end no-print"
          >
            <div className="col-span-2 md:col-span-2">
              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                Drug Name (adding to {editingList})
              </label>
              <input
                type="text"
                required
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="e.g., Omeprazole"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">Dose & Unit</label>
              <div className="flex gap-1">
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  value={draftDose}
                  onChange={(e) => setDraftDose(e.target.value)}
                  className="w-16 px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded tabular-nums"
                />
                <select
                  value={draftUnit}
                  onChange={(e) => setDraftUnit(e.target.value as any)}
                  className="px-1.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                >
                  <option value="mg">mg</option>
                  <option value="mcg">mcg</option>
                  <option value="g">g</option>
                  <option value="units">units</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">Route / Freq</label>
              <div className="flex gap-1">
                <select
                  value={draftRoute}
                  onChange={(e) => setDraftRoute(e.target.value as RouteCode)}
                  className="px-1.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                >
                  {['PO', 'IV', 'SC', 'SL', 'INH'].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <select
                  value={draftFreq}
                  onChange={(e) => setDraftFreq(e.target.value as FrequencyCode)}
                  className="px-1.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                >
                  {['QD', 'BID', 'TID', 'QID', 'QHS', 'Q48H', 'PRN', 'QW'].map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">Drug Class</label>
              <input
                type="text"
                value={draftClass}
                onChange={(e) => setDraftClass(e.target.value)}
                placeholder="e.g., PPI"
                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium bg-blue-700 text-white rounded hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingList(null)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Deterministic Discrepancy Matrix + Human Pharmacist Verification */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Detected Discrepancies & Pharmacist Disposition
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Deterministic Total Daily Dose (TDD) reconciliation across admission, transfer, and discharge · REAL rule engine
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 no-print">
            {(
              [
                ['all', 'All Items'],
                ['discrepancies', 'Discrepancies Only'],
                ['high', 'High Priority'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilterType(val)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  filterType === val
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Medication</th>
                <th className="py-2.5 px-3 font-medium">Severity</th>
                <th className="py-2.5 px-3 font-medium">Finding</th>
                <th className="py-2.5 px-3 font-medium">Admission TDD</th>
                <th className="py-2.5 px-3 font-medium">Transfer TDD</th>
                <th className="py-2.5 px-3 font-medium">Discharge TDD</th>
                <th className="py-2.5 px-3 font-medium">Pharmacist Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleDiscrepancies.map((disc) => {
                const sev = SEVERITY_LABEL[disc.severity];
                const saved = reviews[disc.id];
                const currentStatus = draftStatuses[disc.id] ?? saved?.status ?? 'pending';
                const currentNote = draftNotes[disc.id] ?? saved?.note ?? '';
                const inspectName = disc.drugName.split('+')[0].trim().split(' ')[0];

                return (
                  <tr key={disc.id} className="align-top hover:bg-slate-50/70">
                    <td className="py-3 px-4 max-w-[240px]">
                      <div className="font-semibold text-slate-900">{disc.drugName}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{disc.drugClass}</div>
                      <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
                        {disc.rationale}
                      </p>
                      {disc.type !== 'duplication' && (
                        <button
                          type="button"
                          onClick={() => onInspect3D(inspectName)}
                          className="mt-1.5 text-[11px] font-medium text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer no-print"
                        >
                          <Atom className="w-3 h-3" />
                          Inspect 3D &amp; OpenFDA
                        </button>
                      )}
                    </td>
                    <td className={`py-3 px-3 whitespace-nowrap ${sev.cls}`}>
                      {sev.text}
                      {disc.isHighAlert && (
                        <div className="text-[10px] font-mono text-rose-700 mt-0.5">High-Alert</div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{TYPE_LABEL[disc.type]}</div>
                      {disc.doseDeltaPercent != null && (
                        <div className="font-mono text-[11px] text-slate-600 tabular-nums">
                          Δ {disc.doseDeltaPercent > 0 ? '+' : ''}
                          {disc.doseDeltaPercent}%
                        </div>
                      )}
                      <div className="text-[10px] text-slate-500 mt-0.5">{disc.transition}</div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {disc.admissionTDD ?? '—'}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {disc.transferTDD ?? '—'}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-900 font-medium whitespace-nowrap">
                      {disc.dischargeTDD ?? '—'}
                    </td>
                    <td className="py-3 px-3 min-w-[230px] no-print">
                      {disc.type === 'match' ? (
                        <span className="text-emerald-700 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verified Match
                        </span>
                      ) : (
                        <div className="space-y-1.5">
                          <select
                            value={currentStatus}
                            onChange={(e) =>
                              setDraftStatuses((prev) => ({
                                ...prev,
                                [disc.id]: e.target.value as DiscrepancyItem['reviewStatus'],
                              }))
                            }
                            className="w-full px-2 py-1 text-[11px] bg-white border border-slate-300 rounded"
                          >
                            <option value="pending">Pending Review</option>
                            <option value="intentional">Intentional — Confirmed</option>
                            <option value="unintentional">Unintentional — Hold / Clarify</option>
                            <option value="escalated">Escalate to Prescriber</option>
                          </select>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={currentNote}
                              onChange={(e) =>
                                setDraftNotes((prev) => ({ ...prev, [disc.id]: e.target.value }))
                              }
                              placeholder="Pharmacist rationale..."
                              className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-white border border-slate-300 rounded"
                            />
                            <button
                              type="button"
                              onClick={() => onSaveReview(disc, currentStatus, currentNote)}
                              className="px-2.5 py-1 text-[11px] font-medium bg-slate-900 text-white rounded hover:bg-slate-800 cursor-pointer shrink-0"
                            >
                              Save
                            </button>
                          </div>
                          {saved?.at && (
                            <div className="text-[10px] font-mono text-slate-500">
                              Saved {new Date(saved.at).toLocaleTimeString()} · {saved.status}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Drug-Drug Interactions & Renal Safety Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Discharge Drug–Drug Interactions
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {result.interactions.length} found
            </span>
          </div>
          {result.interactions.length === 0 ? (
            <p className="text-xs text-slate-500 mt-3">
              ● No rule-based interactions triggered on the current discharge list.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 mt-2">
              {result.interactions.map((ddi) => (
                <div key={ddi.id} className="py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {ddi.drugA} + {ddi.drugB}
                    </span>
                    <span
                      className={
                        ddi.severity === 'high'
                          ? 'text-rose-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {ddi.severity === 'high' ? '✖ High' : '▲ Moderate'}
                    </span>
                  </div>
                  <p className="text-slate-600">{ddi.mechanism}</p>
                  <p className="text-slate-800">
                    <strong>Risk:</strong> {ddi.clinicalRisk}
                  </p>
                  <p className="text-slate-600">
                    <strong>Monitoring:</strong> {ddi.monitoring}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Renal Clearance Alerts (eGFR {activeCase.patient.eGFR})
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {result.renalAlerts.length} flags
            </span>
          </div>
          {result.renalAlerts.length === 0 ? (
            <p className="text-xs text-slate-500 mt-3">
              ● No renal threshold alerts triggered for eGFR {activeCase.patient.eGFR} mL/min/1.73m².
            </p>
          ) : (
            <div className="divide-y divide-slate-100 mt-2">
              {result.renalAlerts.map((alert) => (
                <div key={alert.id} className="py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {alert.drugName} (threshold eGFR &lt; {alert.threshold})
                    </span>
                    <span
                      className={
                        alert.severity === 'high'
                          ? 'text-rose-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {alert.severity === 'high' ? '✖ High' : '▲ Moderate'}
                    </span>
                  </div>
                  <p className="text-slate-700">{alert.recommendation}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Multi-Agent Gemini AI Analysis Output */}
      <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Multi-Agent Clinical Reasoning (Gemini Advisory Layer)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Coordinates Clinical Reconciliation, Pharmacology/PK, Safety/High-Alert, and Documentation agents · Advisory only; pharmacist verification mandatory.
            </p>
          </div>
          <button
            type="button"
            disabled={aiLoading}
            onClick={onRunAi}
            className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 transition-colors disabled:opacity-60 cursor-pointer no-print whitespace-nowrap"
          >
            {aiLoading ? 'Running 4-Agent Review...' : aiResponse ? 'Re-Run AI Analysis' : 'Run AI Analysis'}
          </button>
        </div>

        {aiError && (
          <div className="flex items-start gap-2.5 p-3 bg-rose-50 border border-rose-200 rounded text-xs text-rose-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>AI Service Error:</strong> {aiError}
            </div>
          </div>
        )}

        {!aiResponse && !aiLoading && !aiError && (
          <p className="text-xs text-slate-500 py-4">
            Click <strong>Run AI Analysis</strong> in the header or above to invoke the server-side Gemini multi-agent reconciliation review on this case. Deterministic reconciliation rules remain active without AI.
          </p>
        )}

        {aiLoading && (
          <div className="py-6 text-xs text-slate-600 font-mono">
            Executing structured 4-agent pharmaceutical review via server-side Gemini Interactions API...
          </div>
        )}

        {aiResponse && (
          <div className="space-y-5">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 leading-relaxed">
              <div className="font-semibold text-slate-900 mb-1">
                Overall Clinical Synthesis
                <span className="font-mono font-normal text-[11px] text-slate-500 ml-2">
                  ({aiResponse.model} · {new Date(aiResponse.generatedAt).toLocaleTimeString()})
                </span>
              </div>
              {aiResponse.data.overallClinicalSummary}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {aiResponse.data.agentOutputs.map((agent) => (
                <div key={agent.agentName} className="border border-slate-200 rounded-md p-3.5 text-xs space-y-2">
                  <div className="pb-1.5 border-b border-slate-100">
                    <div className="font-semibold text-slate-900">{agent.agentName}</div>
                    <div className="text-[11px] text-slate-500">{agent.role}</div>
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {agent.keyFindings.map((f, idx) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ul>
                  <div className="pt-1.5 border-t border-slate-100 text-slate-800">
                    <strong>Action:</strong> {agent.recommendedAction}
                  </div>
                </div>
              ))}
            </div>

            {/* SBAR Handover */}
            <div className="border border-slate-200 rounded-md p-4">
              <h3 className="text-xs font-semibold text-slate-900 mb-2">
                Draft Pharmacist SBAR Handover
              </h3>
              <dl className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="font-semibold text-slate-700">Situation</dt>
                  <dd className="text-slate-600 mt-0.5">{aiResponse.data.sbarSummary.situation}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-700">Background</dt>
                  <dd className="text-slate-600 mt-0.5">{aiResponse.data.sbarSummary.background}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-700">Assessment</dt>
                  <dd className="text-slate-600 mt-0.5">{aiResponse.data.sbarSummary.assessment}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-700">Recommendation</dt>
                  <dd className="text-slate-600 mt-0.5">{aiResponse.data.sbarSummary.recommendation}</dd>
                </div>
              </dl>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="border border-slate-200 rounded-md p-3.5">
                <div className="font-semibold text-slate-900 mb-1.5">Patient Counseling Points</div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {aiResponse.data.patientCounselingPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
              <div className="border border-amber-200 bg-amber-50 rounded-md p-3.5 text-amber-950">
                <div className="font-semibold mb-1.5">AI Limitations & Verification Notice</div>
                <p className="leading-relaxed">{aiResponse.data.limitations}</p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Audit Trail */}
      <section className="bg-white border border-slate-200 rounded-md p-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">Persistent Audit Trail</h3>
          <span className="text-[11px] font-mono text-slate-500">
            Stored in local browser storage · {auditLog.length} records
          </span>
        </div>
        {auditLog.length === 0 ? (
          <p className="text-xs text-slate-500 mt-3">
            Save a pharmacist disposition or edit a medication list to record an audit event.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto mt-1">
            {auditLog.slice(0, 12).map((entry) => (
              <div key={entry.id} className="py-2 text-xs flex flex-wrap justify-between gap-2">
                <div className="text-slate-700">
                  <span className="font-medium text-slate-900">{entry.action}</span>
                  {entry.drugName ? ` · ${entry.drugName}` : ''} — {entry.detail}
                </div>
                <div className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                  {new Date(entry.timestamp).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
