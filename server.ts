import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '2mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeDrugQuery(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9\s\-+.,()\/=#@\[\]]/g, '').slice(0, 180);
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 9000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 9000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'chemical/x-mdl-sdfile, text/plain' },
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

interface ParsedAtom {
  index: number;
  element: string;
  x: number;
  y: number;
  z: number;
}

interface ParsedBond {
  from: number;
  to: number;
  order: number;
}

function parseSdf3D(sdf: string): { atoms: ParsedAtom[]; bonds: ParsedBond[] } {
  const lines = sdf.split(/\r?\n/);
  if (lines.length < 5) {
    throw new Error('Malformed SDF payload');
  }
  const countsLine = lines[3] ?? '';
  const atomCount = parseInt(countsLine.slice(0, 3).trim(), 10);
  const bondCount = parseInt(countsLine.slice(3, 6).trim(), 10);

  if (!Number.isFinite(atomCount) || atomCount <= 0 || atomCount > 250) {
    throw new Error('Unsupported atom count in SDF');
  }
  if (!Number.isFinite(bondCount) || bondCount < 0 || bondCount > 400) {
    throw new Error('Unsupported bond count in SDF');
  }

  const atoms: ParsedAtom[] = [];
  for (let i = 0; i < atomCount; i++) {
    const line = lines[4 + i] ?? '';
    const x = parseFloat(line.slice(0, 10).trim());
    const y = parseFloat(line.slice(10, 20).trim());
    const z = parseFloat(line.slice(20, 30).trim());
    const element = line.slice(31, 34).trim() || 'C';
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    atoms.push({ index: i, element, x, y, z });
  }

  const bonds: ParsedBond[] = [];
  for (let j = 0; j < bondCount; j++) {
    const line = lines[4 + atomCount + j] ?? '';
    const from = parseInt(line.slice(0, 3).trim(), 10) - 1;
    const to = parseInt(line.slice(3, 6).trim(), 10) - 1;
    const order = Math.max(1, Math.min(3, parseInt(line.slice(6, 9).trim(), 10) || 1));
    if (from >= 0 && to >= 0 && from < atoms.length && to < atoms.length) {
      bonds.push({ from, to, order });
    }
  }

  return { atoms, bonds };
}

// 1. PubChem Compound Physicochemical Properties
app.get('/api/chem/compound', async (req: Request, res: Response) => {
  const name = sanitizeDrugQuery(req.query.name);
  const smiles = sanitizeDrugQuery(req.query.smiles);
  if (!name && !smiles) {
    return res.status(400).json({ error: 'Provide a drug name or SMILES string.' });
  }

  try {
    const props =
      'MolecularFormula,MolecularWeight,XLogP,TPSA,HBondDonorCount,HBondAcceptorCount,RotatableBondCount,CanonicalSMILES,IUPACName';
    const url = smiles
      ? `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/${encodeURIComponent(smiles)}/property/${props}/JSON`
      : `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(name)}/property/${props}/JSON`;

    const data = await fetchJsonWithTimeout(url);
    const prop = data?.PropertyTable?.Properties?.[0];
    if (!prop) {
      return res.status(404).json({ error: 'Compound not found in PubChem.' });
    }

    return res.json({
      source: 'PubChem PUG REST API',
      status: 'REAL',
      cid: prop.CID,
      molecularFormula: prop.MolecularFormula,
      molecularWeight: Number(prop.MolecularWeight),
      xLogP: prop.XLogP ?? null,
      tpsa: prop.TPSA ?? null,
      hBondDonors: prop.HBondDonorCount ?? null,
      hBondAcceptors: prop.HBondAcceptorCount ?? null,
      rotatableBonds: prop.RotatableBondCount ?? null,
      canonicalSmiles: prop.CanonicalSMILES ?? prop.SMILES ?? null,
      iupacName: prop.IUPACName ?? null,
      pubchemUrl: `https://pubchem.ncbi.nlm.nih.gov/compound/${prop.CID}`,
    });
  } catch (err: any) {
    return res.status(502).json({
      error: `PubChem lookup unavailable: ${err?.message ?? 'network error'}`,
      source: 'PubChem PUG REST API',
    });
  }
});

// 2. PubChem 3D Conformer SDF -> JSON coordinates
app.get('/api/chem/conformer3d', async (req: Request, res: Response) => {
  const name = sanitizeDrugQuery(req.query.name);
  if (!name) {
    return res.status(400).json({ error: 'Provide a drug name.' });
  }

  try {
    const propsUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(name)}/property/MolecularFormula,MolecularWeight,XLogP,TPSA,HBondDonorCount,HBondAcceptorCount,RotatableBondCount,CanonicalSMILES,IUPACName/JSON`;
    const sdfUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(name)}/SDF?record_type=3d`;

    const [propsData, sdfText] = await Promise.all([
      fetchJsonWithTimeout(propsUrl),
      fetchTextWithTimeout(sdfUrl),
    ]);

    const prop = propsData?.PropertyTable?.Properties?.[0];
    const { atoms, bonds } = parseSdf3D(sdfText);

    return res.json({
      source: 'PubChem 3D Conformer SDF',
      status: 'REAL',
      name,
      cid: prop?.CID ?? null,
      properties: prop
        ? {
            molecularFormula: prop.MolecularFormula,
            molecularWeight: Number(prop.MolecularWeight),
            xLogP: prop.XLogP ?? null,
            tpsa: prop.TPSA ?? null,
            hBondDonors: prop.HBondDonorCount ?? null,
            hBondAcceptors: prop.HBondAcceptorCount ?? null,
            rotatableBonds: prop.RotatableBondCount ?? null,
            canonicalSmiles: prop.CanonicalSMILES ?? prop.SMILES ?? null,
            iupacName: prop.IUPACName ?? null,
          }
        : null,
      atoms,
      bonds,
      atomCount: atoms.length,
      bondCount: bonds.length,
    });
  } catch (err: any) {
    return res.status(502).json({
      error: `PubChem 3D conformer unavailable: ${err?.message ?? 'upstream error'}`,
      source: 'PubChem 3D Conformer SDF',
    });
  }
});

// 3. OpenFDA Drug Label Safety Information
app.get('/api/drug/safety', async (req: Request, res: Response) => {
  const name = sanitizeDrugQuery(req.query.name);
  if (!name) {
    return res.status(400).json({ error: 'Provide a drug name.' });
  }

  try {
    const query = `openfda.generic_name:"${name.toLowerCase()}"+openfda.brand_name:"${name.toLowerCase()}"`;
    const url = `https://api.fda.gov/drug/label.json?search=${encodeURIComponent(query)}&limit=1`;
    const data = await fetchJsonWithTimeout(url);
    const label = data?.results?.[0];
    if (!label) {
      return res.status(404).json({ error: 'No matching OpenFDA label found.' });
    }

    const trimField = (arr?: string[]) =>
      Array.isArray(arr) && arr[0] ? arr[0].slice(0, 900) : null;

    return res.json({
      source: 'OpenFDA Drug Label API',
      status: 'REAL',
      genericName: label.openfda?.generic_name?.[0] ?? name,
      brandName: label.openfda?.brand_name?.[0] ?? null,
      pharmacologicClass: label.openfda?.pharm_class_epc?.[0] ?? null,
      boxedWarning: trimField(label.boxed_warning),
      drugInteractions: trimField(label.drug_interactions),
      warnings: trimField(label.warnings_and_cautions ?? label.warnings),
      dosageAndAdministration: trimField(label.dosage_and_administration),
      effectiveTime: label.effective_time ?? null,
    });
  } catch (err: any) {
    return res.status(502).json({
      error: `OpenFDA lookup unavailable: ${err?.message ?? 'upstream error'}`,
      source: 'OpenFDA Drug Label API',
    });
  }
});

// 4. NIH RxNorm / RxNav Normalization
app.get('/api/drug/rxnorm', async (req: Request, res: Response) => {
  const name = sanitizeDrugQuery(req.query.name);
  if (!name) {
    return res.status(400).json({ error: 'Provide a drug name.' });
  }

  try {
    const url = `https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(name)}&search=2`;
    const data = await fetchJsonWithTimeout(url);
    const rxnormId = data?.idGroup?.rxnormId?.[0] ?? null;

    let normalizedName: string | null = null;
    if (rxnormId) {
      const propData = await fetchJsonWithTimeout(
        `https://rxnav.nlm.nih.gov/REST/rxcui/${rxnormId}/properties.json`
      );
      normalizedName = propData?.properties?.name ?? null;
    }

    return res.json({
      source: 'NIH RxNav (RxNorm) API',
      status: 'REAL',
      query: name,
      rxcui: rxnormId,
      normalizedName,
    });
  } catch (err: any) {
    return res.status(502).json({
      error: `RxNorm lookup unavailable: ${err?.message ?? 'upstream error'}`,
      source: 'NIH RxNav (RxNorm) API',
    });
  }
});

// 5. Server-side Multi-Agent Medication Reconciliation Analysis (Gemini Interactions API)
app.post('/api/ai/reconcile', async (req: Request, res: Response) => {
  try {
    const { patientContext, admission, transfer, discharge, detectedDiscrepancies, interactions } =
      req.body ?? {};

    if (!Array.isArray(detectedDiscrepancies)) {
      return res.status(400).json({ error: 'Invalid reconciliation payload.' });
    }

    const ai = getGeminiClient();

    const prompt = JSON.stringify(
      {
        patientContext,
        admissionList: admission,
        transferList: transfer,
        dischargeList: discharge,
        deterministicFindings: detectedDiscrepancies,
        ruleBasedInteractions: interactions,
      },
      null,
      2
    );

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are MedRecon AI, a multi-agent pharmaceutical medication reconciliation reasoning engine assisting clinical pharmacists and B.Pharm students. ' +
        'Execute four explicit agent perspectives strictly grounded in the provided medication lists and deterministic findings: ' +
        '(1) Clinical Reconciliation Agent (classify probable intentional vs unintentional discrepancies), ' +
        '(2) Pharmacology & PK Agent (CYP450, renal clearance, half-life, steady-state impact), ' +
        '(3) Safety & High-Alert Agent (ISMP high-alert drugs, monitoring labs, toxicity/withdrawal risk), ' +
        '(4) Documentation & Handover Agent (SBAR recommendation + concise patient counselling points). ' +
        'Never invent laboratory results or patient measurements not present in the input. Always note that human pharmacist verification is required.',
      input:
        'Analyze this hospital admission, transfer, and discharge medication reconciliation case and return structured JSON:\n\n' +
        prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            overallClinicalSummary: { type: 'string' },
            humanVerificationRequired: { type: 'boolean' },
            agentOutputs: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  agentName: { type: 'string' },
                  role: { type: 'string' },
                  keyFindings: { type: 'array', items: { type: 'string' } },
                  recommendedAction: { type: 'string' },
                  confidenceNote: { type: 'string' },
                },
                required: ['agentName', 'role', 'keyFindings', 'recommendedAction', 'confidenceNote'],
              },
            },
            discrepancyTriage: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  drugName: { type: 'string' },
                  likelyClassification: { type: 'string' },
                  severity: { type: 'string' },
                  pharmacologicRationale: { type: 'string' },
                  monitoringParameters: { type: 'string' },
                  prescriberQuestion: { type: 'string' },
                },
                required: [
                  'drugName',
                  'likelyClassification',
                  'severity',
                  'pharmacologicRationale',
                  'monitoringParameters',
                  'prescriberQuestion',
                ],
              },
            },
            sbarSummary: {
              type: 'object',
              properties: {
                situation: { type: 'string' },
                background: { type: 'string' },
                assessment: { type: 'string' },
                recommendation: { type: 'string' },
              },
              required: ['situation', 'background', 'assessment', 'recommendation'],
            },
            patientCounselingPoints: { type: 'array', items: { type: 'string' } },
            limitations: { type: 'string' },
          },
          required: [
            'overallClinicalSummary',
            'humanVerificationRequired',
            'agentOutputs',
            'discrepancyTriage',
            'sbarSummary',
            'patientCounselingPoints',
            'limitations',
          ],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      return res.status(502).json({ error: 'Empty response from AI model.' });
    }

    const parsed = JSON.parse(text);
    return res.json({
      source: 'Gemini Multi-Agent Clinical Review',
      model: 'gemini-helium',
      generatedAt: new Date().toISOString(),
      data: parsed,
    });
  } catch (err: any) {
    const status = Number(err?.status) || 500;
    const message = err?.message || 'AI reconciliation analysis failed.';
    return res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
});

// 6. Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'medrecon-ai-server' });
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedRecon AI server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
