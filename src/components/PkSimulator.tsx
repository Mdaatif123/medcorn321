import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  ReferenceLine,
  Legend,
} from 'recharts';
import { RotateCcw } from 'lucide-react';
import { PK_PRESETS, simulatePkComparison } from '../lib/pkEngine';

interface PkSimulatorProps {
  patientEgfr?: number;
}

export const PkSimulator: React.FC<PkSimulatorProps> = ({ patientEgfr = 42 }) => {
  const [presetId, setPresetId] = useState(PK_PRESETS[0].id);
  const preset = PK_PRESETS.find((p) => p.id === presetId) ?? PK_PRESETS[0];

  const [eGFR, setEgfr] = useState<number>(patientEgfr);
  const [baseDose, setBaseDose] = useState<number>(preset.baselineDoseMg);
  const [baseInterval, setBaseInterval] = useState<number>(preset.baselineIntervalHours);
  const [discDose, setDiscDose] = useState<number>(preset.discrepantDoseMg);
  const [discInterval, setDiscInterval] = useState<number>(preset.discrepantIntervalHours);
  const [durationHours, setDurationHours] = useState<number>(120);
  const [simulateOmission, setSimulateOmission] = useState<boolean>(false);

  const selectPreset = (id: string) => {
    const next = PK_PRESETS.find((p) => p.id === id);
    if (!next) return;
    setPresetId(id);
    setBaseDose(next.baselineDoseMg);
    setBaseInterval(next.baselineIntervalHours);
    setDiscDose(next.discrepantDoseMg);
    setDiscInterval(next.discrepantIntervalHours);
    setSimulateOmission(false);
    setDurationHours(next.halfLifeHours > 20 ? 192 : 96);
  };

  const resetDefaults = () => {
    setEgfr(patientEgfr);
    setBaseDose(preset.baselineDoseMg);
    setBaseInterval(preset.baselineIntervalHours);
    setDiscDose(preset.discrepantDoseMg);
    setDiscInterval(preset.discrepantIntervalHours);
    setSimulateOmission(false);
  };

  const sim = useMemo(
    () =>
      simulatePkComparison({
        preset,
        eGFR,
        baselineDoseMg: baseDose,
        baselineIntervalHours: baseInterval,
        discrepantDoseMg: discDose,
        discrepantIntervalHours: discInterval,
        durationHours,
        omittedAfterHours: simulateOmission ? Math.round(durationHours * 0.45) : null,
      }),
    [preset, eGFR, baseDose, baseInterval, discDose, discInterval, durationHours, simulateOmission]
  );

  const displayDose = (mg: number) =>
    preset.unitLabel === 'µg/L' ? `${Math.round(mg * 1000)} mcg` : `${mg} mg`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Pharmacokinetic Discrepancy Impact Simulator
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Compare plasma concentration–time profiles between Admission and Discrepant regimens using a transparent 1-compartment oral Bateman superposition model.
          </p>
        </div>
        <div className="text-xs font-mono text-amber-800 whitespace-nowrap">
          SIMULATED · Educational PK Model
        </div>
      </div>

      {/* Drug selector row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200">
          {PK_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPreset(p.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                p.id === presetId
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={resetDefaults}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Parameters
        </button>
      </div>

      {/* Asymmetric console: Left controls, Right chart + metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-md p-4 space-y-4">
          <div className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
            What-If Regimen Parameters
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label className="text-slate-600">Patient Renal Function (eGFR)</label>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {eGFR} mL/min/1.73m²
              </span>
            </div>
            <input
              type="range"
              min={12}
              max={110}
              step={1}
              value={eGFR}
              onChange={(e) => setEgfr(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-400">
              <span>12 (Severe CKD)</span>
              <span>45</span>
              <span>90 (Normal)</span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-slate-700">Admission (Baseline) Regimen</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Dose ({preset.unitLabel === 'µg/L' ? 'mg = ×1000 mcg' : 'mg'})
                </label>
                <input
                  type="number"
                  step={preset.unitLabel === 'µg/L' ? 0.0625 : 5}
                  min={0.05}
                  value={baseDose}
                  onChange={(e) => setBaseDose(Math.max(0.05, Number(e.target.value) || 0.05))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Interval τ (hours)</label>
                <select
                  value={baseInterval}
                  onChange={(e) => setBaseInterval(Number(e.target.value))}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                >
                  <option value={8}>q8h (TID)</option>
                  <option value={12}>q12h (BID)</option>
                  <option value={24}>q24h (QD)</option>
                  <option value={48}>q48h</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-blue-800">Discharge (Discrepant) Regimen</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Dose ({preset.unitLabel === 'µg/L' ? 'mg = ×1000 mcg' : 'mg'})
                </label>
                <input
                  type="number"
                  step={preset.unitLabel === 'µg/L' ? 0.0625 : 5}
                  min={0.05}
                  value={discDose}
                  onChange={(e) => setDiscDose(Math.max(0.05, Number(e.target.value) || 0.05))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-blue-300 rounded tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Interval τ (hours)</label>
                <select
                  value={discInterval}
                  onChange={(e) => setDiscInterval(Number(e.target.value))}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-blue-300 rounded bg-white"
                >
                  <option value={8}>q8h (TID)</option>
                  <option value={12}>q12h (BID)</option>
                  <option value={24}>q24h (QD)</option>
                  <option value={48}>q48h</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={simulateOmission}
                onChange={(e) => setSimulateOmission(e.target.checked)}
                className="accent-blue-700"
              />
              Simulate abrupt omission after {Math.round(durationHours * 0.45)} h
            </label>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <div className="flex justify-between text-xs mb-1">
              <label className="text-slate-600">Simulation Horizon</label>
              <span className="font-mono font-semibold tabular-nums">{durationHours} h</span>
            </div>
            <input
              type="range"
              min={48}
              max={240}
              step={24}
              value={durationHours}
              onChange={(e) => setDurationHours(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>

          <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 leading-relaxed">
            {preset.notes}
          </div>
        </div>

        <div className="lg:col-span-8 space-y-5">
          {/* Quantitative PK Metrics strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-md p-3">
              <div className="text-[11px] text-slate-500">Adjusted t₁/₂</div>
              <div className="text-xl font-semibold font-mono text-slate-900 tabular-nums mt-0.5">
                {sim.metrics.halfLifeEffective}
                <span className="text-xs font-normal text-slate-400 ml-1">h</span>
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                kₑ = {sim.metrics.keEffective} h⁻¹
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-3">
              <div className="text-[11px] text-slate-500">Peak Cₘₐₓ (Discharge)</div>
              <div
                className={`text-xl font-semibold font-mono tabular-nums mt-0.5 ${
                  sim.metrics.cMaxDiscrepant > preset.mtc ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {sim.metrics.cMaxDiscrepant}
                <span className="text-xs font-normal text-slate-400 ml-1">{preset.unitLabel}</span>
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                Base: {sim.metrics.cMaxBaseline} {preset.unitLabel}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-3">
              <div className="text-[11px] text-slate-500">Final 24h AUC</div>
              <div className="text-xl font-semibold font-mono text-slate-900 tabular-nums mt-0.5">
                {sim.metrics.auc24Discrepant}
                <span className="text-xs font-normal text-slate-400 ml-1">·h</span>
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                Base: {sim.metrics.auc24Baseline}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-3">
              <div className="text-[11px] text-slate-500">Time Above MTC</div>
              <div
                className={`text-xl font-semibold font-mono tabular-nums mt-0.5 ${
                  sim.metrics.pctTimeAboveMtcDiscrepant > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {sim.metrics.pctTimeAboveMtcDiscrepant}%
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                In window: {sim.metrics.pctTimeInWindowDiscrepant}%
              </div>
            </div>
          </div>

          {/* Plasma Concentration Curve */}
          <div className="bg-white border border-slate-200 rounded-md p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="text-sm font-semibold text-slate-900">
                Simulated Plasma Concentration ({preset.name}, {preset.unitLabel})
              </div>
              <div className="text-xs font-mono text-slate-500">
                Base: {displayDose(baseDose)} q{baseInterval}h · Discharge: {displayDose(discDose)} q
                {discInterval}h
              </div>
            </div>

            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sim.points} margin={{ top: 10, right: 20, left: 4, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="timeHours"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    label={{ value: 'Time (hours)', position: 'insideBottom', offset: -8, fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    label={{ value: preset.unitLabel, angle: -90, position: 'insideLeft', fontSize: 11, fill: '#475569' }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontFamily: 'IBM Plex Mono, monospace',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <ReferenceArea
                    y1={preset.mec}
                    y2={preset.mtc}
                    fill="#10b981"
                    fillOpacity={0.07}
                    ifOverflow="extendDomain"
                  />
                  <ReferenceLine
                    y={preset.mtc}
                    stroke="#be123c"
                    strokeDasharray="4 4"
                    label={{ value: `MTC (${preset.mtc})`, position: 'right', fontSize: 10, fill: '#be123c' }}
                  />
                  <ReferenceLine
                    y={preset.mec}
                    stroke="#047857"
                    strokeDasharray="4 4"
                    label={{ value: `MEC (${preset.mec})`, position: 'right', fontSize: 10, fill: '#047857' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="baselineConc"
                    name="Admission Regimen"
                    stroke="#64748b"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="discrepantConc"
                    name="Discharge / Discrepant Regimen"
                    stroke="#1d4ed8"
                    strokeWidth={2.4}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Transparent equations & limitations */}
          <div className="bg-slate-100 border border-slate-200 rounded-md p-4 text-xs text-slate-700 space-y-1.5">
            <div className="font-semibold text-slate-900">Mathematical Basis & Scientific Limitations</div>
            <p className="font-mono text-[11px] text-slate-800">
              C(t) = Σ [ (F · D · kₐ) / (V_d · (kₐ − kₑ)) ] · (e^(−kₑ·Δt) − e^(−kₐ·Δt)) &nbsp;|&nbsp; kₑ(eGFR) = kₑ₀ · [1 − fₑ · (1 − eGFR/90)]
            </p>
            <p>
              Model uses typical population literature PK constants (F = {preset.bioavailability}, kₐ = {preset.ka} h⁻¹, V_d = {preset.vdLiters} L, fₑ = {preset.renalFraction}).
              This is an educational simulation illustrating exposure shifts from dose, frequency, omission, or renal discrepancies—it must <strong>not</strong> replace clinical therapeutic drug monitoring (TDM) or individualized dosing.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
