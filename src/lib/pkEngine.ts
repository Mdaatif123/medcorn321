// Educational 1-Compartment Oral First-Order Absorption Pharmacokinetic Model (Bateman Superposition)
// All outputs are transparently labeled SIMULATED for B.Pharm instruction.

export interface PkDrugPreset {
  id: string;
  name: string;
  unitLabel: string; // e.g., "mg/L" or "µg/L"
  bioavailability: number; // F (0-1)
  ka: number; // absorption rate constant (1/h)
  halfLifeHours: number; // baseline t1/2 (h) at normal eGFR
  vdLiters: number; // apparent volume of distribution (L)
  renalFraction: number; // fe unchanged excreted by kidneys (0-1)
  mec: number; // minimum effective concentration
  mtc: number; // minimum toxic concentration
  baselineDoseMg: number;
  baselineIntervalHours: number;
  discrepantDoseMg: number;
  discrepantIntervalHours: number;
  notes: string;
}

export const PK_PRESETS: PkDrugPreset[] = [
  {
    id: 'furosemide',
    name: 'Furosemide',
    unitLabel: 'mg/L',
    bioavailability: 0.5,
    ka: 1.4,
    halfLifeHours: 1.5,
    vdLiters: 11,
    renalFraction: 0.65,
    mec: 0.8,
    mtc: 10.0,
    baselineDoseMg: 40,
    baselineIntervalHours: 24,
    discrepantDoseMg: 40,
    discrepantIntervalHours: 12,
    notes: 'Oral bioavailability ~50% (variable in gut edema). Frequency escalation doubles daily exposure.',
  },
  {
    id: 'warfarin',
    name: 'Warfarin',
    unitLabel: 'mg/L',
    bioavailability: 0.95,
    ka: 1.2,
    halfLifeHours: 40,
    vdLiters: 10,
    renalFraction: 0.02,
    mec: 0.6,
    mtc: 2.2,
    baselineDoseMg: 5,
    baselineIntervalHours: 24,
    discrepantDoseMg: 7.5,
    discrepantIntervalHours: 24,
    notes: 'Narrow therapeutic index; predominantly hepatic metabolism (CYP2C9). Steady-state takes ~5 half-lives (~8 days).',
  },
  {
    id: 'digoxin',
    name: 'Digoxin',
    unitLabel: 'µg/L',
    bioavailability: 0.7,
    ka: 1.5,
    halfLifeHours: 36,
    vdLiters: 420,
    renalFraction: 0.7,
    mec: 0.5,
    mtc: 2.0,
    baselineDoseMg: 0.125, // 125 mcg
    baselineIntervalHours: 48,
    discrepantDoseMg: 0.25, // 250 mcg
    discrepantIntervalHours: 24,
    notes: 'High renal elimination (fe ≈ 0.7). Renal decline dramatically prolongs t1/2 and causes toxicity.',
  },
  {
    id: 'metformin',
    name: 'Metformin',
    unitLabel: 'mg/L',
    bioavailability: 0.55,
    ka: 0.9,
    halfLifeHours: 5.0,
    vdLiters: 120,
    renalFraction: 0.95,
    mec: 0.5,
    mtc: 5.0,
    baselineDoseMg: 500,
    baselineIntervalHours: 12,
    discrepantDoseMg: 1000,
    discrepantIntervalHours: 12,
    notes: 'Eliminated almost entirely unchanged via kidneys. High plasma accumulation risk when eGFR falls below 30.',
  },
];

export interface PkSimulationPoint {
  timeHours: number;
  baselineConc: number;
  discrepantConc: number;
  mec: number;
  mtc: number;
}

export interface PkMetrics {
  halfLifeEffective: number;
  keEffective: number;
  cMaxBaseline: number;
  cMaxDiscrepant: number;
  cMinSteadyDiscrepant: number;
  auc24Baseline: number;
  auc24Discrepant: number;
  pctTimeAboveMtcDiscrepant: number;
  pctTimeBelowMecDiscrepant: number;
  pctTimeInWindowDiscrepant: number;
}

function singleOralDoseConc(
  tSinceDose: number,
  doseMg: number,
  F: number,
  ka: number,
  ke: number,
  vd: number,
  scaleToMicrogram: boolean
): number {
  if (tSinceDose <= 0) return 0;
  const effDose = scaleToMicrogram ? doseMg * 1000 : doseMg;
  const safeKa = Math.abs(ka - ke) < 0.01 ? ke + 0.02 : ka;
  const conc =
    ((F * effDose * safeKa) / (vd * (safeKa - ke))) *
    (Math.exp(-ke * tSinceDose) - Math.exp(-safeKa * tSinceDose));
  return Math.max(0, conc);
}

export function simulatePkComparison(params: {
  preset: PkDrugPreset;
  eGFR: number; // mL/min/1.73m2
  baselineDoseMg: number;
  baselineIntervalHours: number;
  discrepantDoseMg: number;
  discrepantIntervalHours: number;
  durationHours: number;
  omittedAfterHours?: number | null;
}): { points: PkSimulationPoint[]; metrics: PkMetrics } {
  const {
    preset,
    eGFR,
    baselineDoseMg,
    baselineIntervalHours,
    discrepantDoseMg,
    discrepantIntervalHours,
    durationHours,
    omittedAfterHours = null,
  } = params;

  // Giusti-Hayton renal adjustment factor (normalized to eGFR = 90)
  const renalRatio = Math.max(0.1, Math.min(1.2, eGFR / 90));
  const clearanceFactor = 1 - preset.renalFraction * (1 - renalRatio);
  const keBaseline = Math.LN2 / preset.halfLifeHours;
  const keEffective = keBaseline * Math.max(0.18, clearanceFactor);
  const halfLifeEffective = Math.LN2 / keEffective;
  const scaleToMicro = preset.unitLabel === 'µg/L';

  const stepHours = durationHours <= 48 ? 0.5 : 1.0;
  const points: PkSimulationPoint[] = [];

  let cMaxBase = 0;
  let cMaxDisc = 0;
  let lastWindowStart = Math.max(0, durationHours - 24);
  let aucBase = 0;
  let aucDisc = 0;
  let aboveMtc = 0;
  let belowMec = 0;
  let inWindow = 0;
  let windowSteps = 0;
  let cMinSteadyDisc = Infinity;

  const baseDoseTimes: number[] = [];
  for (let d = 0; d < durationHours; d += Math.max(4, baselineIntervalHours)) {
    baseDoseTimes.push(d);
  }
  const discDoseTimes: number[] = [];
  for (let d = 0; d < durationHours; d += Math.max(4, discrepantIntervalHours)) {
    if (omittedAfterHours !== null && d >= omittedAfterHours) continue;
    discDoseTimes.push(d);
  }

  for (let t = 0; t <= durationHours; t += stepHours) {
    let cb = 0;
    for (const dt of baseDoseTimes) {
      if (t >= dt) {
        cb += singleOralDoseConc(
          t - dt,
          baselineDoseMg,
          preset.bioavailability,
          preset.ka,
          keEffective,
          preset.vdLiters,
          scaleToMicro
        );
      }
    }

    let cd = 0;
    for (const dt of discDoseTimes) {
      if (t >= dt) {
        cd += singleOralDoseConc(
          t - dt,
          discrepantDoseMg,
          preset.bioavailability,
          preset.ka,
          keEffective,
          preset.vdLiters,
          scaleToMicro
        );
      }
    }

    cMaxBase = Math.max(cMaxBase, cb);
    cMaxDisc = Math.max(cMaxDisc, cd);

    if (t >= lastWindowStart) {
      aucBase += cb * stepHours;
      aucDisc += cd * stepHours;
      windowSteps++;
      if (cd > preset.mtc) aboveMtc++;
      else if (cd < preset.mec) belowMec++;
      else inWindow++;
      cMinSteadyDisc = Math.min(cMinSteadyDisc, cd);
    }

    points.push({
      timeHours: Number(t.toFixed(1)),
      baselineConc: Number(cb.toFixed(3)),
      discrepantConc: Number(cd.toFixed(3)),
      mec: preset.mec,
      mtc: preset.mtc,
    });
  }

  const denom = Math.max(1, windowSteps);
  return {
    points,
    metrics: {
      halfLifeEffective: Number(halfLifeEffective.toFixed(1)),
      keEffective: Number(keEffective.toFixed(4)),
      cMaxBaseline: Number(cMaxBase.toFixed(2)),
      cMaxDiscrepant: Number(cMaxDisc.toFixed(2)),
      cMinSteadyDiscrepant: Number((cMinSteadyDisc === Infinity ? 0 : cMinSteadyDisc).toFixed(2)),
      auc24Baseline: Number(aucBase.toFixed(1)),
      auc24Discrepant: Number(aucDisc.toFixed(1)),
      pctTimeAboveMtcDiscrepant: Math.round((aboveMtc / denom) * 100),
      pctTimeBelowMecDiscrepant: Math.round((belowMec / denom) * 100),
      pctTimeInWindowDiscrepant: Math.round((inWindow / denom) * 100),
    },
  };
}
