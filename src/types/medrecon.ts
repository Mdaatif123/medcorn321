export type CareStage = 'admission' | 'transfer' | 'discharge';

export type FrequencyCode = 'QD' | 'BID' | 'TID' | 'QID' | 'QHS' | 'Q48H' | 'PRN' | 'QW';

export type RouteCode = 'PO' | 'IV' | 'SC' | 'SL' | 'INH';

export interface MedicationEntry {
  id: string;
  name: string;
  genericName: string;
  brandExample?: string;
  dose: number;
  unit: 'mg' | 'mcg' | 'g' | 'units';
  frequency: FrequencyCode;
  route: RouteCode;
  indication: string;
  documentedChangeNote?: string;
  drugClass: string;
  isHighAlert?: boolean;
  rxcui?: string;
}

export interface PatientContext {
  caseId: string;
  label: string;
  age: number;
  sex: 'M' | 'F';
  weightKg: number;
  eGFR: number; // mL/min/1.73m2
  serumCreatinine: number; // mg/dL
  allergies: string[];
  primaryDiagnosis: string;
  transitionNote: string;
  provenance: 'SIMULATED';
}

export interface ClinicalCase {
  id: string;
  title: string;
  subtitle: string;
  patient: PatientContext;
  admission: MedicationEntry[];
  transfer: MedicationEntry[];
  discharge: MedicationEntry[];
}

export type DiscrepancyType =
  | 'match'
  | 'omission'
  | 'addition'
  | 'dose_change'
  | 'frequency_change'
  | 'route_change'
  | 'duplication';

export type SeverityLevel = 'none' | 'low' | 'moderate' | 'high';

export interface DiscrepancyItem {
  id: string;
  drugKey: string;
  drugName: string;
  drugClass: string;
  isHighAlert: boolean;
  type: DiscrepancyType;
  severity: SeverityLevel;
  transition: 'Admission → Transfer' | 'Transfer → Discharge' | 'Admission → Discharge' | 'Across Lists';
  admissionEntry?: MedicationEntry;
  transferEntry?: MedicationEntry;
  dischargeEntry?: MedicationEntry;
  admissionTDD?: string;
  transferTDD?: string;
  dischargeTDD?: string;
  doseDeltaPercent?: number | null;
  rationale: string;
  documentedIntent: boolean;
  reviewStatus?: 'pending' | 'intentional' | 'unintentional' | 'escalated';
  pharmacistNote?: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface DrugInteractionFinding {
  id: string;
  drugA: string;
  drugB: string;
  severity: 'moderate' | 'high';
  mechanism: string;
  clinicalRisk: string;
  monitoring: string;
  stage: CareStage;
  reference: string;
}

export interface RenalAlert {
  id: string;
  drugName: string;
  eGFR: number;
  threshold: number;
  recommendation: string;
  severity: 'moderate' | 'high';
}

export interface ReconciliationResult {
  discrepancies: DiscrepancyItem[];
  interactions: DrugInteractionFinding[];
  renalAlerts: RenalAlert[];
  summary: {
    totalUniqueDrugs: number;
    matches: number;
    omissions: number;
    additions: number;
    doseChanges: number;
    freqOrRouteChanges: number;
    duplications: number;
    highAlertCount: number;
    highSeverityCount: number;
    interactionCount: number;
  };
}

export interface AiAgentOutput {
  agentName: string;
  role: string;
  keyFindings: string[];
  recommendedAction: string;
  confidenceNote: string;
}

export interface AiReconciliationResponse {
  source: string;
  model: string;
  generatedAt: string;
  data: {
    overallClinicalSummary: string;
    humanVerificationRequired: boolean;
    agentOutputs: AiAgentOutput[];
    discrepancyTriage: Array<{
      drugName: string;
      likelyClassification: string;
      severity: string;
      pharmacologicRationale: string;
      monitoringParameters: string;
      prescriberQuestion: string;
    }>;
    sbarSummary: {
      situation: string;
      background: string;
      assessment: string;
      recommendation: string;
    };
    patientCounselingPoints: string[];
    limitations: string;
  };
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  caseId: string;
  actor: string;
  action: string;
  drugName?: string;
  detail: string;
}

export interface Atom3D {
  index: number;
  element: string;
  x: number;
  y: number;
  z: number;
}

export interface Bond3D {
  from: number;
  to: number;
  order: number;
}

export interface MoleculeData {
  name: string;
  source: string;
  status: 'REAL' | 'CACHED_REAL';
  cid: number | null;
  properties: {
    molecularFormula: string;
    molecularWeight: number;
    xLogP: number | null;
    tpsa: number | null;
    hBondDonors: number | null;
    hBondAcceptors: number | null;
    rotatableBonds: number | null;
    canonicalSmiles: string | null;
    iupacName: string | null;
  } | null;
  atoms: Atom3D[];
  bonds: Bond3D[];
}
