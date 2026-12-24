import {
  CareStage,
  DiscrepancyItem,
  DiscrepancyType,
  DrugInteractionFinding,
  FrequencyCode,
  MedicationEntry,
  PatientContext,
  ReconciliationResult,
  RenalAlert,
  SeverityLevel,
} from '../types/medrecon';

const FREQ_PER_DAY: Record<FrequencyCode, number> = {
  QD: 1,
  QHS: 1,
  BID: 2,
  TID: 3,
  QID: 4,
  Q48H: 0.5,
  QW: 1 / 7,
  PRN: 0,
};

const HIGH_ALERT_DRUGS = new Set([
  'warfarin',
  'digoxin',
  'insulin',
  'heparin',
  'enoxaparin',
  'lithium',
  'amiodarone',
  'methotrexate',
  'morphine',
  'hydromorphone',
  'fentanyl',
  'clopidogrel',
  'apixaban',
  'rivaroxaban',
]);

interface DdiRule {
  a: string;
  b: string;
  severity: 'moderate' | 'high';
  mechanism: string;
  clinicalRisk: string;
  monitoring: string;
  reference: string;
}

const DDI_RULES: DdiRule[] = [
  {
    a: 'warfarin',
    b: 'aspirin',
    severity: 'high',
    mechanism: 'Additive antithrombotic effect (platelet COX-1 inhibition + reduced vitamin K-dependent clotting factors) and GI mucosal injury.',
    clinicalRisk: 'Significantly increased risk of major gastrointestinal and intracranial bleeding.',
    monitoring: 'INR, hemoglobin/hematocrit, signs of bleeding; confirm cardiology indication for dual therapy.',
    reference: 'FDA Drug Label / Lexicomp DDI class concept (educational rule)',
  },
  {
    a: 'lisinopril',
    b: 'spironolactone',
    severity: 'moderate',
    mechanism: 'Dual RAAS blockade lowers aldosterone-mediated distal tubular potassium excretion.',
    clinicalRisk: 'Hyperkalemia and worsening renal function, especially when eGFR < 45 mL/min/1.73m².',
    monitoring: 'Serum potassium and serum creatinine/eGFR within 3–7 days of initiation or dose escalation.',
    reference: 'ACC/AHA HFrEF Guideline Monitoring Principle',
  },
  {
    a: 'clopidogrel',
    b: 'omeprazole',
    severity: 'high',
    mechanism: 'Omeprazole inhibits hepatic CYP2C19, reducing bioactivation of clopidogrel prodrug to its active thiol metabolite.',
    clinicalRisk: 'Reduced platelet inhibition and potential increase in cardiovascular/stent thrombosis events.',
    monitoring: 'Consider switching omeprazole to pantoprazole (weaker CYP2C19 inhibitor) per prescriber approval.',
    reference: 'FDA Clopidogrel Boxed Warning / Labeling',
  },
  {
    a: 'lisinopril',
    b: 'ibuprofen',
    severity: 'high',
    mechanism: 'NSAID inhibits vasodilatory renal prostaglandins (afferent constriction) while ACE inhibitor dilates efferent arteriole.',
    clinicalRisk: 'Acute kidney injury, blunted antihypertensive effect, and hyperkalemia.',
    monitoring: 'Serum creatinine, eGFR, blood pressure, and potassium; avoid chronic NSAID co-use.',
    reference: 'KDIGO / Clinical Nephrology Pharmacology',
  },
  {
    a: 'furosemide',
    b: 'digoxin',
    severity: 'moderate',
    mechanism: 'Loop diuretic-induced hypokalemia increases digoxin binding affinity to Na+/K+-ATPase myocardium sites.',
    clinicalRisk: 'Heightened risk of digoxin toxicity and ventricular arrhythmias even at normal serum digoxin concentrations.',
    monitoring: 'Serum potassium, magnesium, digoxin trough level, heart rate, and ECG.',
    reference: 'Standard Clinical Pharmacology Reference',
  },
];

export function normalizeDrugKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function computeDailyDoseMg(entry: MedicationEntry): number | null {
  const perDay = FREQ_PER_DAY[entry.frequency];
  if (perDay === 0) return null;
  let mg = entry.dose;
  if (entry.unit === 'g') mg = entry.dose * 1000;
  else if (entry.unit === 'mcg') mg = entry.dose / 1000;
  else if (entry.unit === 'units') return entry.dose * perDay;
  return mg * perDay;
}

export function formatTDD(entry?: MedicationEntry): string {
  if (!entry) return '—';
  const perDay = FREQ_PER_DAY[entry.frequency];
  if (perDay === 0) return `${entry.dose} ${entry.unit} PRN`;
  const total = entry.dose * perDay;
  const formatted = Number.isInteger(total) ? String(total) : total.toFixed(1);
  return `${formatted} ${entry.unit}/day`;
}

function isHighAlertDrug(entry: MedicationEntry): boolean {
  return Boolean(entry.isHighAlert) || HIGH_ALERT_DRUGS.has(normalizeDrugKey(entry.genericName || entry.name));
}

function detectInteractionsForList(entries: MedicationEntry[], stage: CareStage): DrugInteractionFinding[] {
  const findings: DrugInteractionFinding[] = [];
  const presentKeys = new Map<string, MedicationEntry>();
  for (const e of entries) {
    presentKeys.set(normalizeDrugKey(e.genericName || e.name), e);
  }

  for (const rule of DDI_RULES) {
    const eA = presentKeys.get(rule.a);
    const eB = presentKeys.get(rule.b);
    if (eA && eB) {
      findings.push({
        id: `ddi-${stage}-${rule.a}-${rule.b}`,
        drugA: eA.name,
        drugB: eB.name,
        severity: rule.severity,
        mechanism: rule.mechanism,
        clinicalRisk: rule.clinicalRisk,
        monitoring: rule.monitoring,
        stage,
        reference: rule.reference,
      });
    }
  }
  return findings;
}

function detectRenalAlerts(discharge: MedicationEntry[], patient: PatientContext): RenalAlert[] {
  const alerts: RenalAlert[] = [];
  for (const entry of discharge) {
    const key = normalizeDrugKey(entry.genericName || entry.name);
    if (key === 'metformin' && patient.eGFR < 30) {
      alerts.push({
        id: `renal-metformin-${patient.caseId}`,
        drugName: entry.name,
        eGFR: patient.eGFR,
        threshold: 30,
        severity: 'high',
        recommendation:
          'Metformin is contraindicated when eGFR < 30 mL/min/1.73m² due to metformin-associated lactic acidosis (MALA) risk. Verify discontinuation with prescriber.',
      });
    } else if (key === 'metformin' && patient.eGFR >= 30 && patient.eGFR < 45) {
      alerts.push({
        id: `renal-metformin-mod-${patient.caseId}`,
        drugName: entry.name,
        eGFR: patient.eGFR,
        threshold: 45,
        severity: 'moderate',
        recommendation:
          'eGFR 30–44 mL/min/1.73m²: FDA advises assessing benefit/risk of continuing metformin, avoiding initiation, and limiting dose (typically ≤ 1000 mg/day) with closer renal monitoring.',
      });
    }
    if (key === 'digoxin' && patient.eGFR < 40) {
      alerts.push({
        id: `renal-digoxin-${patient.caseId}`,
        drugName: entry.name,
        eGFR: patient.eGFR,
        threshold: 40,
        severity: 'high',
        recommendation:
          'Digoxin is primarily eliminated unchanged renally. At eGFR < 40 mL/min/1.73m², lower dose (e.g., 62.5–125 mcg daily or Q48H) and serum trough monitoring are indicated.',
      });
    }
    if ((key === 'ibuprofen' || key === 'naproxen' || key === 'diclofenac') && patient.eGFR < 60) {
      alerts.push({
        id: `renal-nsaid-${patient.caseId}`,
        drugName: entry.name,
        eGFR: patient.eGFR,
        threshold: 60,
        severity: 'high',
        recommendation: 'Avoid systemic NSAIDs in CKD / AKI due to prostaglandin-mediated afferent arteriolar vasoconstriction.',
      });
    }
  }
  return alerts;
}

export function reconcileMedications(
  patient: PatientContext,
  admission: MedicationEntry[],
  transfer: MedicationEntry[],
  discharge: MedicationEntry[]
): ReconciliationResult {
  const admMap = new Map<string, MedicationEntry>();
  const trMap = new Map<string, MedicationEntry>();
  const disMap = new Map<string, MedicationEntry>();

  admission.forEach((m) => admMap.set(normalizeDrugKey(m.genericName || m.name), m));
  transfer.forEach((m) => trMap.set(normalizeDrugKey(m.genericName || m.name), m));
  discharge.forEach((m) => disMap.set(normalizeDrugKey(m.genericName || m.name), m));

  const allKeys = Array.from(new Set([...admMap.keys(), ...trMap.keys(), ...disMap.keys()]));
  const discrepancies: DiscrepancyItem[] = [];

  for (const key of allKeys) {
    const adm = admMap.get(key);
    const tr = trMap.get(key);
    const dis = disMap.get(key);
    const sample = dis ?? tr ?? adm!;
    const highAlert = isHighAlertDrug(sample);
    const documented = Boolean(dis?.documentedChangeNote || tr?.documentedChangeNote);

    let type: DiscrepancyType = 'match';
    let severity: SeverityLevel = 'none';
    let transition: DiscrepancyItem['transition'] = 'Admission → Discharge';
    let doseDeltaPercent: number | null = null;
    let rationale = 'Consistent agent, dose, frequency, and route across admission and discharge.';

    if (adm && !dis) {
      type = 'omission';
      severity = highAlert ? 'high' : tr ? 'moderate' : 'moderate';
      transition = tr ? 'Transfer → Discharge' : 'Admission → Discharge';
      rationale = tr
        ? `${sample.name} was active on admission and transfer but is missing from the discharge list. Verify intentional discontinuation vs. unintentional omission.`
        : `${sample.name} was listed on admission but absent from both transfer and discharge lists without documented hold/stop confirmation.`;
    } else if (!adm && dis) {
      type = 'addition';
      severity = highAlert ? 'high' : documented ? 'low' : 'moderate';
      transition = tr ? 'Admission → Transfer' : 'Admission → Discharge';
      rationale = documented
        ? `${sample.name} was newly added with note: "${dis?.documentedChangeNote || tr?.documentedChangeNote}". Confirm discharge duration and follow-up.`
        : `${sample.name} is newly added at discharge with no matching admission record. Confirm indication and prescriber intent.`;
    } else if (adm && dis) {
      const admTdd = computeDailyDoseMg(adm);
      const disTdd = computeDailyDoseMg(dis);
      if (admTdd !== null && disTdd !== null && Math.abs(admTdd - disTdd) > 0.001) {
        type = 'dose_change';
        doseDeltaPercent = Number((((disTdd - admTdd) / admTdd) * 100).toFixed(1));
        const absPct = Math.abs(doseDeltaPercent);
        severity = highAlert || absPct >= 50 ? 'high' : 'moderate';
        transition = 'Admission → Discharge';
        rationale = `Total daily dose changed from ${formatTDD(adm)} to ${formatTDD(dis)} (${doseDeltaPercent > 0 ? '+' : ''}${doseDeltaPercent}%). ${
          documented ? `Note: "${dis.documentedChangeNote || tr?.documentedChangeNote}".` : 'No written rationale captured in list.'
        }`;
      } else if (adm.frequency !== dis.frequency) {
        type = 'frequency_change';
        severity = highAlert ? 'high' : 'moderate';
        rationale = `Frequency shifted from ${adm.frequency} to ${dis.frequency} while keeping single dose (${dis.dose} ${dis.unit}).`;
      } else if (adm.route !== dis.route) {
        type = 'route_change';
        severity = highAlert ? 'high' : 'low';
        rationale = `Administration route changed from ${adm.route} to ${dis.route}. Confirm bioavailability equivalence.`;
      } else if (tr && (tr.route !== dis.route || tr.frequency !== dis.frequency || tr.dose !== dis.dose)) {
        type = 'route_change';
        severity = 'low';
        transition = 'Transfer → Discharge';
        rationale = `Inpatient transfer order (${tr.dose} ${tr.unit} ${tr.route} ${tr.frequency}) stepped back to discharge regimen (${dis.dose} ${dis.unit} ${dis.route} ${dis.frequency}). Verify transition timing to avoid double dosing.`;
      }
    }

    discrepancies.push({
      id: `disc-${key}`,
      drugKey: key,
      drugName: sample.name,
      drugClass: sample.drugClass,
      isHighAlert: highAlert,
      type,
      severity,
      transition,
      admissionEntry: adm,
      transferEntry: tr,
      dischargeEntry: dis,
      admissionTDD: formatTDD(adm),
      transferTDD: formatTDD(tr),
      dischargeTDD: formatTDD(dis),
      doseDeltaPercent,
      rationale,
      documentedIntent: documented,
      reviewStatus: 'pending',
    });
  }

  // Therapeutic duplication check on discharge list (same drugClass, different generic)
  const byClass = new Map<string, MedicationEntry[]>();
  for (const m of discharge) {
    const cls = m.drugClass.trim().toLowerCase();
    const list = byClass.get(cls) ?? [];
    list.push(m);
    byClass.set(cls, list);
  }

  for (const [cls, list] of byClass.entries()) {
    if (list.length > 1) {
      const names = list.map((x) => `${x.name} ${x.dose}${x.unit}`).join(' + ');
      discrepancies.push({
        id: `dup-${cls}`,
        drugKey: `dup-${cls}`,
        drugName: names,
        drugClass: list[0].drugClass,
        isHighAlert: list.some((x) => isHighAlertDrug(x)),
        type: 'duplication',
        severity: 'high',
        transition: 'Across Lists',
        dischargeEntry: list[0],
        rationale: `Therapeutic duplication detected on discharge: ${list.length} agents from the ${list[0].drugClass} class (${names}) are concurrently prescribed.`,
        documentedIntent: false,
        reviewStatus: 'pending',
      });
    }
  }

  // Sort by severity then type
  const sevRank: Record<SeverityLevel, number> = { high: 0, moderate: 1, low: 2, none: 3 };
  discrepancies.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  const interactions = detectInteractionsForList(discharge, 'discharge');
  const renalAlerts = detectRenalAlerts(discharge, patient);

  return {
    discrepancies,
    interactions,
    renalAlerts,
    summary: {
      totalUniqueDrugs: allKeys.length,
      matches: discrepancies.filter((d) => d.type === 'match').length,
      omissions: discrepancies.filter((d) => d.type === 'omission').length,
      additions: discrepancies.filter((d) => d.type === 'addition').length,
      doseChanges: discrepancies.filter((d) => d.type === 'dose_change').length,
      freqOrRouteChanges: discrepancies.filter(
        (d) => d.type === 'frequency_change' || d.type === 'route_change'
      ).length,
      duplications: discrepancies.filter((d) => d.type === 'duplication').length,
      highAlertCount: discrepancies.filter((d) => d.isHighAlert && d.type !== 'match').length,
      highSeverityCount: discrepancies.filter((d) => d.severity === 'high').length,
      interactionCount: interactions.length,
    },
  };
}
