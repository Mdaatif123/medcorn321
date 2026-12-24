import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';

interface WorkflowStageSpec {
  id: string;
  phase: string;
  title: string;
  actor: string;
  trigger: string;
  inputSchema: string;
  activity: string;
  aiOrAutomation: string;
  decisionRule: string;
  outputSchema: string;
  validation: string;
  exceptionPath: string;
  auditRecord: string;
}

const TO_BE_STAGES: WorkflowStageSpec[] = [
  {
    id: 'WF-01',
    phase: 'Sense',
    title: 'Multi-Source List Capture',
    actor: 'Clinical Pharmacist / Ward Nurse',
    trigger: 'Patient admission, ICU-to-ward transfer, or discharge order entry',
    inputSchema: '{ patientId, eGFR, allergies[], admission[], transfer[], discharge[] }',
    activity: 'Ingest structured Best Possible Medication History (BPMH), transfer MAR, and discharge prescription lists.',
    aiOrAutomation: 'RxNorm (NIH RxNav) name normalization & unit standardization (mcg/mg/g/units).',
    decisionRule: 'Reject missing dose, unit, or frequency fields; require manual completion before reconciliation.',
    outputSchema: 'NormalizedMedicationRecord[] with RxCUI identifiers where matched.',
    validation: 'Verify unit syntax, positive dose values, and allergy cross-reference presence.',
    exceptionPath: 'Fallback to raw generic string if RxNav API is unreachable; flag normalization source.',
    auditRecord: 'Timestamp, actor role, case snapshot hash, and API source status.',
  },
  {
    id: 'WF-02',
    phase: 'Understand',
    title: 'Deterministic Reconciliation Engine',
    actor: 'Automated Rule Service',
    trigger: 'Normalized lists committed across ≥ 2 care stages',
    inputSchema: 'NormalizedMedicationRecord[] for admission, transfer, discharge.',
    activity: 'Align active ingredients, compute Total Daily Dose (TDD) and % delta, detect omissions, commissions, frequency/route shifts, and class duplications.',
    aiOrAutomation: 'Deterministic matching + mechanism-based DDI check + eGFR renal threshold check.',
    decisionRule: 'Severity = High if ISMP High-Alert drug altered, |ΔTDD| ≥ 50%, duplication present, or major DDI.',
    outputSchema: 'DiscrepancyItem[], DrugInteractionFinding[], RenalAlert[].',
    validation: 'Zero silent suppression of omissions or high-alert drugs; unit parity enforced.',
    exceptionPath: 'Unclear combination products routed for manual generic decomposition.',
    auditRecord: 'Rule engine version, discrepancy count breakdown, and trigger conditions.',
  },
  {
    id: 'WF-03',
    phase: 'Predict',
    title: 'PK Exposure & Molecular Risk Enrichment',
    actor: 'Pharmaceutical Scientist / Student',
    trigger: 'High or moderate severity discrepancy identified',
    inputSchema: 'DiscrepancyItem + patient eGFR + PubChem compound query.',
    activity: 'Retrieve real physicochemical descriptors, 3D conformers, OpenFDA warnings, and run educational 1-compartment PK simulation comparing admission vs discharge exposure.',
    aiOrAutomation: 'Live PubChem PUG REST + OpenFDA Label API + Bateman superposition PK model.',
    decisionRule: 'Flag predicted Cmax > MTC or trough < MEC in educational simulation panel.',
    outputSchema: 'MoleculeData, OpenFDA safety excerpt, simulated C(t) curves & AUC delta.',
    validation: 'Tag live API outputs as REAL and PK curves as SIMULATED educational output.',
    exceptionPath: 'Use bundled reference conformers with clear offline label when PubChem times out.',
    auditRecord: 'API provenance, PubChem CID, timestamp, and PK input assumptions.',
  },
  {
    id: 'WF-04',
    phase: 'Decide',
    title: 'Multi-Agent Clinical Triage',
    actor: 'Gemini Multi-Agent Service + Pharmacist',
    trigger: 'User triggers "Run AI Analysis"',
    inputSchema: 'Patient context + deterministic findings + DDI rules.',
    activity: 'Synthesize four specialized perspectives: Clinical Reconciliation, Pharmacology/PK, Safety/High-Alert, and Documentation/Handover.',
    aiOrAutomation: 'Server-side Gemini Interactions API (gemini-helium) with strict JSON schema.',
    decisionRule: 'AI output is strictly advisory; humanVerificationRequired is always true.',
    outputSchema: 'AiReconciliationResponse (agent outputs, SBAR draft, prescriber questions).',
    validation: 'Schema enforcement prevents free-form ungrounded lab values.',
    exceptionPath: 'On API error, propagate explicit message; deterministic findings remain fully usable.',
    auditRecord: 'Model ID, generation timestamp, structured prompt/response summary.',
  },
  {
    id: 'WF-05',
    phase: 'Act',
    title: 'Pharmacist Intervention & SBAR Drafting',
    actor: 'Clinical Pharmacist',
    trigger: 'Review of discrepancy triage & AI advisory summary',
    inputSchema: 'DiscrepancyItem + SBAR draft + prescriber questions.',
    activity: 'Document disposition (Intentional / Unintentional / Escalate to Prescriber) and enter clinical rationale for each discrepancy.',
    aiOrAutomation: 'One-click printable/exportable Medication Reconciliation Handover Report.',
    decisionRule: 'High-severity discrepancies cannot be cleared without explicit rationale text.',
    outputSchema: 'VerifiedDiscrepancyAction[], Printable SBAR + Patient Counseling sheet.',
    validation: 'Ensure every high-alert alteration has a reviewer timestamp and status.',
    exceptionPath: 'Escalate unresolved disagreements to attending physician / stewardship lead.',
    auditRecord: 'Actor identity, prior vs new status, rationale, UTC timestamp.',
  },
  {
    id: 'WF-06',
    phase: 'Verify',
    title: 'Human Sign-Off & Audit Closure',
    actor: 'Senior Pharmacist / Preceptor',
    trigger: 'All high-severity discrepancies dispositioned',
    inputSchema: 'Completed reconciliation actions + audit trail.',
    activity: 'Cross-check finalized discharge prescription list against verified dispositions and counseling points.',
    aiOrAutomation: 'Persistent audit ledger stored locally for review & export.',
    decisionRule: 'Case status = Complete only when 0 high-severity items remain pending.',
    outputSchema: 'Signed Reconciliation Summary (JSON / Print PDF).',
    validation: 'Check allergy status, renal dosing notes, and patient counseling confirmation.',
    exceptionPath: 'Re-open case to WF-02 if prescriber modifies discharge orders post-review.',
    auditRecord: 'Immutable append-only log entry per verification step.',
  },
  {
    id: 'WF-07',
    phase: 'Improve',
    title: 'Continuous Learning & Feedback Loop',
    actor: 'Pharmacy QA & Academic Faculty',
    trigger: 'Periodic case review / B.Pharm teaching debrief',
    inputSchema: 'Aggregated discrepancy types, override rates, and audit logs.',
    activity: 'Identify recurring transition error patterns (e.g., PPI duplication, held metformin restart omissions) and refine rule libraries and training cases.',
    aiOrAutomation: 'Summary statistics across reviewed cases (omissions, duplications, DDIs).',
    decisionRule: 'Require faculty/clinical committee approval before updating clinical DDI rules.',
    outputSchema: 'Updated rule thresholds, improved teaching vignettes.',
    validation: 'Version-control rule changes against authoritative references (FDA/KDIGO/ACC).',
    exceptionPath: 'Retain legacy rule audit metadata for historical case reproducibility.',
    auditRecord: 'QA review note and rule changelog.',
  },
];

const DEFAULT_MERMAID = `flowchart LR
  A[Admission BPMH] --> N[WF-01 Sense: Normalize via RxNorm]
  B[Transfer MAR] --> N
  C[Discharge Rx] --> N
  N --> D[WF-02 Understand: Deterministic Diff + DDI + eGFR]
  D --> E{Discrepancy Found?}
  E -- No --> V[WF-06 Verify: Pharmacist Sign-Off]
  E -- Yes --> F[WF-03 Predict: PubChem 3D + OpenFDA + PK Sim]
  F --> G[WF-04 Decide: 4-Agent Gemini Triage]
  G --> H[WF-05 Act: Disposition & SBAR Report]
  H --> V
  V --> I[WF-07 Improve: Audit & QA Feedback]
  I -. Rule Updates .-> D`;

const AS_IS_STEPS = [
  { title: '1. Paper / EHR Silos', desc: 'Home medications gathered manually by interview, faxed pharmacy records, and fragmented inpatient notes.', bottleneck: 'Incomplete BPMH in urgent admissions' },
  { title: '2. Manual Line-by-Line Reading', desc: 'Clinician visually compares admission, ICU transfer, and discharge sheets using brand/generic recall.', bottleneck: 'High cognitive load; missed omissions & duplications' },
  { title: '3. Ad-Hoc Reference Lookup', desc: 'Separate manual lookups across drug monographs for renal adjustments and CYP450 interactions.', bottleneck: 'Time delay (15–30 min/case); inconsistent depth' },
  { title: '4. Unstandardized Handover', desc: 'Free-text notes or phone calls without structured TDD delta, SBAR summary, or audit trail.', bottleneck: 'Ambiguous intentional vs unintentional changes' },
];

export const WorkflowDesigner: React.FC = () => {
  const [mode, setMode] = useState<'to_be' | 'as_is'>('to_be');
  const [selectedId, setSelectedId] = useState<string>('WF-02');
  const [mermaidCode, setMermaidCode] = useState(DEFAULT_MERMAID);
  const [copied, setCopied] = useState(false);

  const selectedStage = TO_BE_STAGES.find((s) => s.id === selectedId) ?? TO_BE_STAGES[0];

  const handleCopy = () => {
    navigator.clipboard?.writeText(mermaidCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Intelligent Pharmaceutical Workflow Engineering
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Compare the conventional manual process (AS-IS) against the redesigned MedRecon AI architecture (TO-BE).
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setMode('to_be')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'to_be' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            TO-BE Intelligent Workflow
          </button>
          <button
            type="button"
            onClick={() => setMode('as_is')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'as_is' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            AS-IS Manual Workflow
          </button>
        </div>
      </div>

      {mode === 'as_is' ? (
        <div className="bg-white border border-slate-200 rounded-md p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">
            Conventional Manual Medication Reconciliation (AS-IS Assumptions)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {AS_IS_STEPS.map((step) => (
              <div key={step.title} className="border border-slate-200 bg-slate-50 rounded-md p-4 flex flex-col justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{step.title}</div>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">{step.desc}</p>
                </div>
                <div className="mt-4 pt-2 border-t border-slate-200 text-xs text-amber-800">
                  ▲ Bottleneck: {step.bottleneck}
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-4">
            Note: AS-IS workflow represents a generalized hospital transition assumption for educational modeling; exact institutional EHR procedures vary.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Interactive stage diagram */}
          <div className="bg-white border border-slate-200 rounded-md p-5 overflow-x-auto">
            <div className="text-xs text-slate-500 mb-4">
              Select any stage below to inspect its schema, decision rules, validation, and exception handling.
            </div>
            <div className="min-w-[820px] grid grid-cols-7 gap-2 items-stretch">
              {TO_BE_STAGES.map((stage, idx) => {
                const active = stage.id === selectedId;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => setSelectedId(stage.id)}
                    className={`text-left p-3 rounded-md border transition-colors cursor-pointer flex flex-col justify-between ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-slate-900'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                        <span>{stage.id}</span>
                        <span>{idx < 6 ? '→' : '↺'}</span>
                      </div>
                      <div className="text-xs font-semibold text-blue-800 mt-1">{stage.phase}</div>
                      <div className="text-xs font-medium text-slate-900 mt-1 leading-snug">
                        {stage.title}
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-3 pt-2 border-t border-slate-200/80">
                      {stage.actor}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Detailed specification of selected stage */}
          <div className="bg-white border border-slate-200 rounded-md p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {selectedStage.id} · {selectedStage.phase}: {selectedStage.title}
              </h3>
              <span className="text-xs font-mono text-slate-500">Owner: {selectedStage.actor}</span>
            </div>

            <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 mt-4 text-xs">
              <div>
                <dt className="font-semibold text-slate-700">Trigger</dt>
                <dd className="text-slate-600 mt-0.5">{selectedStage.trigger}</dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">Processing Activity</dt>
                <dd className="text-slate-600 mt-0.5">{selectedStage.activity}</dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">Input Schema</dt>
                <dd className="font-mono text-[11px] bg-slate-50 border border-slate-200 rounded p-2 mt-1 text-slate-800">
                  {selectedStage.inputSchema}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">Output Schema</dt>
                <dd className="font-mono text-[11px] bg-slate-50 border border-slate-200 rounded p-2 mt-1 text-slate-800">
                  {selectedStage.outputSchema}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">AI / Automation Function</dt>
                <dd className="text-slate-600 mt-0.5">{selectedStage.aiOrAutomation}</dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">Decision Rule</dt>
                <dd className="text-slate-600 mt-0.5">{selectedStage.decisionRule}</dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">Validation & Audit</dt>
                <dd className="text-slate-600 mt-0.5">
                  {selectedStage.validation} — <em>Audit:</em> {selectedStage.auditRecord}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">Exception & Fallback Path</dt>
                <dd className="text-slate-600 mt-0.5">{selectedStage.exceptionPath}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Editable Mermaid source */}
      <div className="bg-white border border-slate-200 rounded-md p-5">
        <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">Editable Mermaid Workflow Source</h3>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1 text-xs font-medium bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy Mermaid'}
          </button>
        </div>
        <textarea
          value={mermaidCode}
          onChange={(e) => setMermaidCode(e.target.value)}
          rows={11}
          spellCheck={false}
          className="w-full mt-3 p-3 font-mono text-xs bg-slate-900 text-slate-100 rounded-md border border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>
    </div>
  );
};
