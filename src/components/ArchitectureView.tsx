import React from 'react';

export const ArchitectureView: React.FC = () => {
  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200">
        <h2 className="text-xl font-semibold text-slate-900">
          Pharmaceutical Analysis, System Architecture & Hackathon Script
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Transparent documentation separating real implemented integrations, educational simulations, and planned production capabilities.
        </p>
      </div>

      {/* Problem Analysis & Scientific Foundations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">01. Pharmaceutical Problem Statement</h3>
          <p className="text-xs text-slate-700 leading-relaxed">
            Care transitions (hospital admission, ICU-to-ward transfer, and discharge) are among the highest-risk moments for unintended medication discrepancies—omissions, therapeutic duplications, incorrect dose/frequency conversions, unadjusted renal clearance, and drug–drug interactions.
          </p>
          <p className="text-xs text-slate-700 leading-relaxed">
            MedRecon AI combines deterministic Total Daily Dose (TDD) comparison, real biomedical APIs (PubChem, OpenFDA, NIH RxNorm), interactive 3D structure inspection, educational pharmacokinetic modeling, and multi-agent clinical triage—always retaining human pharmacist sign-off.
          </p>
          <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
            <strong className="text-slate-900">Core Scientific Foundations:</strong> Clinical Pharmacology · Pharmacokinetics (Bateman superposition, renal clearance fₑ) · Medicinal Chemistry (Lipinski Ro5, TPSA, XLogP) · CYP450 &amp; Pharmacodynamic DDIs · ISMP High-Alert Safety.
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-5">
          <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
            02. Stakeholders & Governance
          </h3>
          <table className="w-full text-xs mt-2">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100">
                <th className="py-1.5 font-medium">Role</th>
                <th className="py-1.5 font-medium">Responsibility</th>
                <th className="py-1.5 font-medium">Approval</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              <tr>
                <td className="py-1.5 font-medium text-slate-900">Clinical Pharmacist</td>
                <td className="py-1.5">BPMH verification, triage, SBAR handover</td>
                <td className="py-1.5">Primary reviewer</td>
              </tr>
              <tr>
                <td className="py-1.5 font-medium text-slate-900">B.Pharm Student</td>
                <td className="py-1.5">Case analysis, 3D/PK lab exploration</td>
                <td className="py-1.5">Supervised only</td>
              </tr>
              <tr>
                <td className="py-1.5 font-medium text-slate-900">Prescribing Physician</td>
                <td className="py-1.5">Confirm intentional vs unintentional changes</td>
                <td className="py-1.5">Order authority</td>
              </tr>
              <tr>
                <td className="py-1.5 font-medium text-slate-900">Pharmacy QA / Faculty</td>
                <td className="py-1.5">Rule library audit &amp; teaching debrief</td>
                <td className="py-1.5">Governance lead</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* System Architecture Flow */}
      <div className="bg-white border border-slate-200 rounded-md p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-4">03. Full-Stack System Architecture</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div className="border border-slate-200 bg-slate-50 rounded p-3">
            <div className="font-semibold text-slate-900">Frontend Workstation</div>
            <p className="text-slate-600 mt-1">
              React 19 + TypeScript + Tailwind CSS + Three.js WebGL 3D Viewer + Recharts PK Graphs + localStorage audit ledger.
            </p>
          </div>
          <div className="border border-slate-200 bg-slate-50 rounded p-3">
            <div className="font-semibold text-slate-900">Express API Gateway</div>
            <p className="text-slate-600 mt-1">
              Server-side proxy routes (`/api/chem/*`, `/api/drug/*`, `/api/ai/*`) with input validation, timeouts, and secret isolation.
            </p>
          </div>
          <div className="border border-slate-200 bg-slate-50 rounded p-3">
            <div className="font-semibold text-slate-900">Scientific APIs (Live)</div>
            <p className="text-slate-600 mt-1">
              PubChem PUG REST (3D SDF &amp; descriptors), OpenFDA Drug Label API (warnings/DDIs), NIH RxNav (RxCUI).
            </p>
          </div>
          <div className="border border-slate-200 bg-slate-50 rounded p-3">
            <div className="font-semibold text-slate-900">AI Reasoning Layer</div>
            <p className="text-slate-600 mt-1">
              Gemini Interactions API (`gemini-helium`) executing structured 4-agent JSON triage. Human sign-off always mandatory.
            </p>
          </div>
        </div>
      </div>

      {/* Real / Simulated / Planned Transparency Matrix */}
      <div className="bg-white border border-slate-200 rounded-md p-5">
        <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
          04. Transparency Matrix: Real, Simulated & Planned
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-4 text-xs">
          <div>
            <div className="font-semibold text-emerald-800 mb-2">● REAL (Implemented Live)</div>
            <ul className="space-y-1.5 text-slate-700 list-disc pl-4">
              <li>Deterministic Admission/Transfer/Discharge TDD diff engine</li>
              <li>Class duplication, ISMP High-Alert, eGFR &amp; DDI rule detection</li>
              <li>Live PubChem 3D conformer SDF parsing &amp; Lipinski descriptors</li>
              <li>Live OpenFDA label excerpts &amp; NIH RxNav RxCUI normalization</li>
              <li>Interactive Three.js WebGL molecular explorer with atom raycasting</li>
              <li>Server-side Gemini Interactions API 4-agent structured analysis</li>
              <li>Local browser persistence of pharmacist dispositions &amp; audit trail</li>
            </ul>
          </div>
          <div>
            <div className="font-semibold text-amber-800 mb-2">▲ SIMULATED (Educational)</div>
            <ul className="space-y-1.5 text-slate-700 list-disc pl-4">
              <li>3 synthetic patient transition cases (no real PHI)</li>
              <li>1-compartment oral Bateman PK concentration–time simulations</li>
              <li>Bundled offline conformer fallback (when PubChem is unreachable)</li>
              <li>Generalized hospital AS-IS manual workflow diagram</li>
            </ul>
          </div>
          <div>
            <div className="font-semibold text-slate-700 mb-2">○ PLANNED (Future Roadmap)</div>
            <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
              <li>HL7 FHIR R4 / EHR MedicationRequest bi-directional sync</li>
              <li>Enterprise PostgreSQL + role-based SSO authentication</li>
              <li>Population PBPK/non-linear mixed-effects dosing models</li>
              <li>Clinical validation study comparing pharmacist turnaround time</li>
            </ul>
          </div>
        </div>
      </div>

      {/* 3-Minute Hackathon Demo Script */}
      <div className="bg-white border border-slate-200 rounded-md p-5">
        <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
          05. Three-Minute Hackathon Demonstration Script
        </h3>
        <div className="divide-y divide-slate-100 text-xs mt-2">
          <div className="py-2.5 grid grid-cols-1 md:grid-cols-12 gap-2">
            <div className="md:col-span-2 font-mono font-semibold text-blue-800">0:00 – 0:40</div>
            <div className="md:col-span-10 text-slate-700">
              <strong>The Clinical Problem:</strong> Open Case 01 (CHF &amp; T2DM transition). Highlight how Atorvastatin was omitted, Warfarin jumped +50% (5 mg → 7.5 mg), and Aspirin + Warfarin appeared together without documented intent.
            </div>
          </div>
          <div className="py-2.5 grid grid-cols-1 md:grid-cols-12 gap-2">
            <div className="md:col-span-2 font-mono font-semibold text-blue-800">0:40 – 1:25</div>
            <div className="md:col-span-10 text-slate-700">
              <strong>Intelligent Reconciliation &amp; AI Triage:</strong> Click <em>Run AI Analysis</em>. Show the four structured agent outputs (Reconciliation, Pharmacology/PK, Safety, Handover), SBAR summary, and verify how every high-alert item requires pharmacist disposition in the audit ledger.
            </div>
          </div>
          <div className="py-2.5 grid grid-cols-1 md:grid-cols-12 gap-2">
            <div className="md:col-span-2 font-mono font-semibold text-blue-800">1:25 – 2:10</div>
            <div className="md:col-span-10 text-slate-700">
              <strong>Live 3D Science &amp; API Grounding:</strong> Switch to <em>3D Explorer</em>. Load Warfarin directly from PubChem 3D SDF, toggle Ball-and-Stick / Space-Filling, click an oxygen/carbonyl atom, inspect live RxNorm RxCUI and OpenFDA boxed warning excerpts.
            </div>
          </div>
          <div className="py-2.5 grid grid-cols-1 md:grid-cols-12 gap-2">
            <div className="md:col-span-2 font-mono font-semibold text-blue-800">2:10 – 3:00</div>
            <div className="md:col-span-10 text-slate-700">
              <strong>What-If PK Impact &amp; Workflow Governance:</strong> Open <em>PK Simulation</em>, select Digoxin or Metformin, lower eGFR from 90 to 27 to show renal accumulation exceeding MTC. Briefly show <em>Workflow</em> (editable Mermaid + Sense→Improve loop) and close with the Real/Simulated transparency matrix.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
