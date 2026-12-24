import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Search, RotateCcw, ChevronDown, ChevronUp, ExternalLink, AlertTriangle } from 'lucide-react';
import { MoleculeData, Atom3D } from '../types/medrecon';
import { FALLBACK_MOLECULES } from '../data/moleculesFallback';

type RenderStyle = 'ball_stick' | 'space_filling' | 'wireframe';

const ELEMENT_COLORS: Record<string, number> = {
  C: 0x334155,
  H: 0xf1f5f9,
  O: 0xdc2626,
  N: 0x2563eb,
  S: 0xeab308,
  Cl: 0x16a34a,
  F: 0x14b8a6,
  Br: 0x991b1b,
  P: 0xf97316,
  Na: 0x7c3aed,
  K: 0x6d28d9,
};

const ELEMENT_NAMES: Record<string, string> = {
  C: 'Carbon',
  H: 'Hydrogen',
  O: 'Oxygen',
  N: 'Nitrogen',
  S: 'Sulfur',
  Cl: 'Chlorine',
  F: 'Fluorine',
  Br: 'Bromine',
  P: 'Phosphorus',
  Na: 'Sodium',
  K: 'Potassium',
};

const ELEMENT_MASS: Record<string, number> = {
  C: 12.011,
  H: 1.008,
  O: 15.999,
  N: 14.007,
  S: 32.06,
  Cl: 35.45,
  F: 18.998,
  Br: 79.904,
  P: 30.974,
};

const VDW_RADIUS: Record<string, number> = {
  C: 0.92,
  H: 0.56,
  O: 0.85,
  N: 0.88,
  S: 1.02,
  Cl: 0.98,
  F: 0.78,
  Br: 1.05,
  P: 1.0,
};

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

interface SafetySummary {
  source: string;
  genericName: string;
  pharmacologicClass: string | null;
  boxedWarning: string | null;
  drugInteractions: string | null;
  warnings: string | null;
}

interface RxNormSummary {
  rxcui: string | null;
  normalizedName: string | null;
}

interface MoleculeExplorer3DProps {
  initialDrugName?: string;
  availableDrugs: string[];
}

export const MoleculeExplorer3D: React.FC<MoleculeExplorer3DProps> = ({
  initialDrugName = 'Warfarin',
  availableDrugs,
}) => {
  const [query, setQuery] = useState(initialDrugName);
  const [compareQuery, setCompareQuery] = useState('Aspirin');
  const [molecule, setMolecule] = useState<MoleculeData | null>(null);
  const [compareMol, setCompareMol] = useState<MoleculeData | null>(null);
  const [safety, setSafety] = useState<SafetySummary | null>(null);
  const [rxnorm, setRxnorm] = useState<RxNormSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [styleMode, setStyleMode] = useState<RenderStyle>('ball_stick');
  const [showHydrogen, setShowHydrogen] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [selectedAtom, setSelectedAtom] = useState<{
    atom: Atom3D;
    neighbors: string[];
  } | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const molGroupRef = useRef<THREE.Group | null>(null);
  const atomMeshesRef = useRef<THREE.Mesh[]>([]);
  const moleculeRef = useRef<MoleculeData | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const resetCamRef = useRef<() => void>(() => {});

  const fetchDrugBundle = useCallback(async (drugName: string) => {
    const clean = drugName.trim();
    if (!clean) return;
    setLoading(true);
    setErrorMsg(null);
    setSelectedAtom(null);

    try {
      const [confRes, safetyRes, rxRes] = await Promise.allSettled([
        fetch(`/api/chem/conformer3d?name=${encodeURIComponent(clean)}`),
        fetch(`/api/drug/safety?name=${encodeURIComponent(clean)}`),
        fetch(`/api/drug/rxnorm?name=${encodeURIComponent(clean)}`),
      ]);

      if (confRes.status === 'fulfilled' && confRes.value.ok) {
        const data = await confRes.value.json();
        setMolecule({
          name: clean,
          source: data.source,
          status: 'REAL',
          cid: data.cid,
          properties: data.properties,
          atoms: data.atoms,
          bonds: data.bonds,
        });
      } else {
        const key = clean.toLowerCase();
        if (FALLBACK_MOLECULES[key]) {
          setMolecule(FALLBACK_MOLECULES[key]);
          setErrorMsg('Live PubChem 3D conformer unavailable; showing bundled reference conformer.');
        } else {
          setErrorMsg(
            `Could not retrieve 3D conformer for "${clean}" from PubChem. Try a standard generic name (e.g., Aspirin, Metformin, Warfarin, Lisinopril, Furosemide).`
          );
        }
      }

      if (safetyRes.status === 'fulfilled' && safetyRes.value.ok) {
        const s = await safetyRes.value.json();
        setSafety(s);
      } else {
        setSafety(null);
      }

      if (rxRes.status === 'fulfilled' && rxRes.value.ok) {
        const r = await rxRes.value.json();
        setRxnorm({ rxcui: r.rxcui, normalizedName: r.normalizedName });
      } else {
        setRxnorm(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchCompareCompound = useCallback(async (drugName: string) => {
    const clean = drugName.trim();
    if (!clean) return;
    try {
      const res = await fetch(`/api/chem/compound?name=${encodeURIComponent(clean)}`);
      if (res.ok) {
        const d = await res.json();
        setCompareMol({
          name: clean,
          source: d.source,
          status: 'REAL',
          cid: d.cid,
          properties: {
            molecularFormula: d.molecularFormula,
            molecularWeight: d.molecularWeight,
            xLogP: d.xLogP,
            tpsa: d.tpsa,
            hBondDonors: d.hBondDonors,
            hBondAcceptors: d.hBondAcceptors,
            rotatableBonds: d.rotatableBonds,
            canonicalSmiles: d.canonicalSmiles,
            iupacName: d.iupacName,
          },
          atoms: [],
          bonds: [],
        });
      } else {
        const fb = FALLBACK_MOLECULES[clean.toLowerCase()];
        if (fb) setCompareMol(fb);
      }
    } catch {
      const fb = FALLBACK_MOLECULES[clean.toLowerCase()];
      if (fb) setCompareMol(fb);
    }
  }, []);

  useEffect(() => {
    fetchDrugBundle(initialDrugName);
    fetchCompareCompound('Aspirin');
  }, [initialDrugName, fetchDrugBundle, fetchCompareCompound]);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 460;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f5f9);
    scene.fog = new THREE.Fog(0xf1f5f9, 28, 65);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 120);
    camera.position.set(0, 3.5, 14);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;

    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm key + cool hemisphere + subtle rim light
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0xe2e8f0, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.0);
    keyLight.position.set(10, 14, 12);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -10;
      keyLight.shadow.camera.right = 10;
      keyLight.shadow.camera.top = 10;
      keyLight.shadow.camera.bottom = -10;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.75);
    rimLight.position.set(-10, -4, -10);
    scene.add(rimLight);

    // Subtle scientific grid reference plane below molecule
    const grid = new THREE.GridHelper(24, 24, 0xcbd5e1, 0xe2e8f0);
    grid.position.y = -4.8;
    scene.add(grid);

    const molGroup = new THREE.Group();
    scene.add(molGroup);
    molGroupRef.current = molGroup;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4;
    controls.maxDistance = 36;
    controlsRef.current = controls;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    requestRenderRef.current = requestRender;
    resetCamRef.current = () => {
      camera.position.set(0, 3.5, 14);
      controls.target.set(0, 0, 0);
      controls.update();
      requestRender();
    };

    controls.addEventListener('change', requestRender);

    // Raycasting atom selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(atomMeshesRef.current, false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object as THREE.Mesh;
        const idx = hitMesh.userData.atomIndex as number;
        const mol = moleculeRef.current;
        if (mol) {
          const atom = mol.atoms[idx];
          if (atom) {
            const neighbors = mol.bonds
              .filter((b) => b.from === idx || b.to === idx)
              .map((b) => {
                const nIdx = b.from === idx ? b.to : b.from;
                const na = mol.atoms[nIdx];
                return na ? `${na.element}${na.index + 1} (order ${b.order})` : '';
              })
              .filter(Boolean);
            setSelectedAtom({ atom, neighbors });
          }
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const handleResize = () => {
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 460;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild 3D geometry when molecule or representation changes
  useEffect(() => {
    const group = molGroupRef.current;
    if (!group || !molecule) return;
    moleculeRef.current = molecule;

    // Dispose old children
    while (group.children.length > 0) {
      const child = group.children[0] as THREE.Mesh;
      group.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const mat = child.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    }
    atomMeshesRef.current = [];

    if (molecule.atoms.length === 0) return;

    // Center atoms
    let cx = 0;
    let cy = 0;
    let cz = 0;
    molecule.atoms.forEach((a) => {
      cx += a.x;
      cy += a.y;
      cz += a.z;
    });
    cx /= molecule.atoms.length;
    cy /= molecule.atoms.length;
    cz /= molecule.atoms.length;

    const centered = molecule.atoms.map((a) => ({
      ...a,
      cx: a.x - cx,
      cy: a.y - cy,
      cz: a.z - cz,
    }));

    const sphereGeo = new THREE.SphereGeometry(1, 20, 16);
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 10);

    // Atoms
    centered.forEach((a) => {
      if (!showHydrogen && a.element === 'H') return;
      const color = ELEMENT_COLORS[a.element] ?? 0x64748b;
      const radius =
        styleMode === 'space_filling'
          ? VDW_RADIUS[a.element] ?? 0.9
          : styleMode === 'wireframe'
          ? 0.14
          : a.element === 'H'
          ? 0.24
          : 0.36;

      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: a.element === 'H' ? 0.45 : 0.28,
        metalness: a.element === 'C' ? 0.18 : 0.08,
      });

      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.position.set(a.cx, a.cy, a.cz);
      mesh.scale.setScalar(radius);
      mesh.userData = { atomIndex: a.index };
      group.add(mesh);
      atomMeshesRef.current.push(mesh);
    });

    // Bonds (skip in space-filling)
    if (styleMode !== 'space_filling') {
      const bondRadius = styleMode === 'wireframe' ? 0.045 : 0.095;
      molecule.bonds.forEach((b) => {
        const a1 = centered[b.from];
        const a2 = centered[b.to];
        if (!a1 || !a2) return;
        if (!showHydrogen && (a1.element === 'H' || a2.element === 'H')) return;

        _vecA.set(a1.cx, a1.cy, a1.cz);
        _vecB.set(a2.cx, a2.cy, a2.cz);
        _dir.subVectors(_vecB, _vecA);
        const len = _dir.length();
        if (len < 0.05) return;

        _mid.addVectors(_vecA, _vecB).multiplyScalar(0.5);
        _quat.setFromUnitVectors(_up, _dir.clone().normalize());

        const mat = new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          roughness: 0.4,
          metalness: 0.25,
        });

        const offsets = b.order === 2 ? [-0.09, 0.09] : b.order === 3 ? [-0.13, 0, 0.13] : [0];
        offsets.forEach((off) => {
          const bond = new THREE.Mesh(cylGeo, mat);
          bond.quaternion.copy(_quat);
          bond.position.copy(_mid);
          if (off !== 0) {
            const perp = new THREE.Vector3(0, 0, 1).applyQuaternion(_quat);
            bond.position.addScaledVector(perp, off);
          }
          bond.scale.set(
            b.order > 1 ? bondRadius * 0.65 : bondRadius,
            len,
            b.order > 1 ? bondRadius * 0.65 : bondRadius
          );
          group.add(bond);
        });
      });
    }

    // Fit camera distance gently to molecule radius
    let maxDist = 2;
    centered.forEach((a) => {
      maxDist = Math.max(maxDist, Math.hypot(a.cx, a.cy, a.cz));
    });
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(0, maxDist * 0.45, Math.max(9, maxDist * 2.5));
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }

    requestRenderRef.current();
  }, [molecule, styleMode, showHydrogen]);

  const props = molecule?.properties;
  const lipinskiViolations = props
    ? [
        props.molecularWeight > 500,
        (props.xLogP ?? 0) > 5,
        (props.hBondDonors ?? 0) > 5,
        (props.hBondAcceptors ?? 0) > 10,
      ].filter(Boolean).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Top query toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            3D Molecular Structure Explorer
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Interactive conformer viewport powered by live PubChem 3D SDF coordinates, NIH RxNorm IDs, and OpenFDA labeling.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchDrugBundle(query);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search drug (e.g. Warfarin)"
              className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 w-56"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? 'Loading...' : 'Load 3D'}
          </button>
        </form>
      </div>

      {/* Quick drug selector from active case */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-slate-500 mr-2">Active case drugs:</span>
        {availableDrugs.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => {
              setQuery(d);
              fetchDrugBundle(d);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              molecule?.name.toLowerCase() === d.toLowerCase()
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {d}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 px-4 py-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main split: 3D viewport + Properties inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 relative bg-slate-100 border border-slate-200 rounded-md overflow-hidden min-h-[480px]">
          {/* Unobstructed dedicated Three.js canvas mount */}
          <div ref={mountRef} className="w-full h-[480px] cursor-grab active:cursor-grabbing" />

          {/* Minimal top-left metadata */}
          <div className="absolute top-3 left-3 pointer-events-none">
            <div className="text-sm font-semibold text-slate-900">{molecule?.name ?? '—'}</div>
            <div className="text-[11px] font-mono text-slate-600">
              {molecule?.status === 'REAL' ? 'REAL · PubChem 3D' : 'CACHED · Reference'}
              {molecule?.cid ? ` · CID ${molecule.cid}` : ''}
              {molecule ? ` · ${molecule.atoms.length} atoms / ${molecule.bonds.length} bonds` : ''}
            </div>
          </div>

          {/* Selected atom readout (bottom-left above dock only when clicked) */}
          {selectedAtom && (
            <div className="absolute top-3 right-3 bg-white/95 border border-slate-200 rounded-md px-3 py-2 text-xs max-w-[230px]">
              <div className="font-semibold text-slate-900 flex items-center justify-between gap-2">
                <span>
                  {ELEMENT_NAMES[selectedAtom.atom.element] ?? selectedAtom.atom.element} (
                  {selectedAtom.atom.element}
                  {selectedAtom.atom.index + 1})
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedAtom(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  ×
                </button>
              </div>
              <div className="font-mono text-[11px] text-slate-600 mt-1 tabular-nums">
                Mass: {ELEMENT_MASS[selectedAtom.atom.element] ?? '—'} Da
                <br />
                XYZ: {selectedAtom.atom.x.toFixed(2)}, {selectedAtom.atom.y.toFixed(2)},{' '}
                {selectedAtom.atom.z.toFixed(2)} Å
              </div>
              <div className="text-[11px] text-slate-600 mt-1">
                Bonds: {selectedAtom.neighbors.join(', ') || 'None'}
              </div>
            </div>
          )}

          {/* Collapsible Bottom Control Dock (no backdrop-blur over WebGL) */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center max-w-[94%]">
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="px-3 py-1 text-[11px] font-medium bg-white border border-slate-300 border-b-0 rounded-t-md text-slate-700 hover:text-slate-900 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              {dockOpen ? 'Hide Controls' : 'Show Controls'}
            </button>
            {dockOpen && (
              <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-md">
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded">
                  {(
                    [
                      ['ball_stick', 'Ball & Stick'],
                      ['space_filling', 'Space-Filling'],
                      ['wireframe', 'Wireframe'],
                    ] as [RenderStyle, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setStyleMode(val)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        styleMode === val
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowHydrogen((v) => !v)}
                  className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showHydrogen
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Hydrogens: {showHydrogen ? 'On' : 'Off'}
                </button>

                <button
                  type="button"
                  onClick={() => resetCamRef.current()}
                  className="px-2.5 py-1 text-xs font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset View
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right inspector panel: Descriptors, Lipinski, OpenFDA, RxNorm */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-slate-200 rounded-md p-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Physicochemical Descriptors</h3>
              {molecule?.cid && (
                <a
                  href={`https://pubchem.ncbi.nlm.nih.gov/compound/${molecule.cid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-blue-700 hover:underline flex items-center gap-1 whitespace-nowrap"
                >
                  PubChem <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {props ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 mt-3 text-xs">
                <div>
                  <dt className="text-slate-500">Formula</dt>
                  <dd className="font-mono font-semibold text-slate-900">{props.molecularFormula}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Molecular Weight</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                    {props.molecularWeight.toFixed(2)} g/mol
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">XLogP3</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                    {props.xLogP ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">TPSA</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                    {props.tpsa != null ? `${props.tpsa} Å²` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">H-Bond Donors / Acceptors</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                    {props.hBondDonors ?? '—'} / {props.hBondAcceptors ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Lipinski Rule of 5</dt>
                  <dd
                    className={`font-medium ${
                      lipinskiViolations === 0 ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {lipinskiViolations === 0
                      ? '● Compliant (0 violations)'
                      : `▲ ${lipinskiViolations} violation(s)`}
                  </dd>
                </div>
                {rxnorm?.rxcui && (
                  <div className="col-span-2 pt-2 border-t border-slate-100">
                    <dt className="text-slate-500">NIH RxNorm (REAL)</dt>
                    <dd className="font-mono text-slate-900">
                      RxCUI {rxnorm.rxcui} · {rxnorm.normalizedName ?? molecule?.name}
                    </dd>
                  </div>
                )}
                {props.canonicalSmiles && (
                  <div className="col-span-2 pt-2 border-t border-slate-100">
                    <dt className="text-slate-500">Canonical SMILES</dt>
                    <dd className="font-mono text-[11px] text-slate-700 break-all mt-0.5">
                      {props.canonicalSmiles}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-xs text-slate-500 mt-3">Select a drug to inspect properties.</p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-md p-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">OpenFDA Label Snapshot</h3>
              <span className="text-[11px] font-mono text-slate-500">REAL · API</span>
            </div>
            {safety ? (
              <div className="space-y-2.5 mt-3 text-xs text-slate-700">
                {safety.pharmacologicClass && (
                  <div>
                    <span className="text-slate-500">Class: </span>
                    <span className="font-medium text-slate-900">{safety.pharmacologicClass}</span>
                  </div>
                )}
                {safety.boxedWarning && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded text-rose-900">
                    <div className="font-semibold">✖ Boxed Warning (Excerpt)</div>
                    <p className="mt-1 line-clamp-5">{safety.boxedWarning}</p>
                  </div>
                )}
                {safety.drugInteractions && (
                  <div>
                    <div className="font-medium text-slate-900">Drug Interactions (Excerpt)</div>
                    <p className="mt-0.5 text-slate-600 line-clamp-5">{safety.drugInteractions}</p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-3">
                No matching OpenFDA label returned for this query (try generic names like warfarin, lisinopril, metformin, aspirin).
              </p>
            )}
          </div>
        </div>
      </div>

      {/* CPK legend + Side-by-side descriptor comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-4">
          <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
            CPK Element Color Key
          </h3>
          <div className="grid grid-cols-3 gap-2 mt-3 text-xs text-slate-700">
            {[
              ['C · Carbon', '#334155'],
              ['O · Oxygen', '#dc2626'],
              ['N · Nitrogen', '#2563eb'],
              ['H · Hydrogen', '#cbd5e1'],
              ['S · Sulfur', '#eab308'],
              ['Cl · Chlorine', '#16a34a'],
              ['F · Fluorine', '#14b8a6'],
              ['P · Phosphorus', '#f97316'],
              ['Br · Bromine', '#991b1b'],
            ].map(([label, hex]) => (
              <div key={label} className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-sm shrink-0 border border-slate-300"
                  style={{ backgroundColor: hex }}
                />
                <span>{label}</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 mt-3">
            Click any atom in the 3D viewport to inspect its element, atomic mass, Cartesian coordinates (Å), and bond orders.
          </p>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">Molecular Property Comparison</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchCompareCompound(compareQuery);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={compareQuery}
                onChange={(e) => setCompareQuery(e.target.value)}
                placeholder="Compare against..."
                className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white w-36"
              />
              <button
                type="submit"
                className="px-3 py-1 text-xs font-medium bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 cursor-pointer whitespace-nowrap"
              >
                Compare
              </button>
            </form>
          </div>

          <div className="overflow-x-auto mt-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-1.5 font-medium">Property</th>
                  <th className="py-1.5 font-medium text-slate-900">{molecule?.name ?? 'Primary'}</th>
                  <th className="py-1.5 font-medium text-slate-900">{compareMol?.name ?? 'Comparator'}</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums divide-y divide-slate-100">
                <tr>
                  <td className="py-1.5 font-sans text-slate-600">Formula</td>
                  <td className="py-1.5">{props?.molecularFormula ?? '—'}</td>
                  <td className="py-1.5">{compareMol?.properties?.molecularFormula ?? '—'}</td>
                </tr>
                <tr>
                  <td className="py-1.5 font-sans text-slate-600">Molecular Weight (g/mol)</td>
                  <td className="py-1.5">{props?.molecularWeight?.toFixed(2) ?? '—'}</td>
                  <td className="py-1.5">{compareMol?.properties?.molecularWeight?.toFixed(2) ?? '—'}</td>
                </tr>
                <tr>
                  <td className="py-1.5 font-sans text-slate-600">XLogP3 (Lipophilicity)</td>
                  <td className="py-1.5">{props?.xLogP ?? '—'}</td>
                  <td className="py-1.5">{compareMol?.properties?.xLogP ?? '—'}</td>
                </tr>
                <tr>
                  <td className="py-1.5 font-sans text-slate-600">TPSA (Å²)</td>
                  <td className="py-1.5">{props?.tpsa ?? '—'}</td>
                  <td className="py-1.5">{compareMol?.properties?.tpsa ?? '—'}</td>
                </tr>
                <tr>
                  <td className="py-1.5 font-sans text-slate-600">H-Bond Donors / Acceptors</td>
                  <td className="py-1.5">
                    {props ? `${props.hBondDonors ?? '—'} / ${props.hBondAcceptors ?? '—'}` : '—'}
                  </td>
                  <td className="py-1.5">
                    {compareMol?.properties
                      ? `${compareMol.properties.hBondDonors ?? '—'} / ${compareMol.properties.hBondAcceptors ?? '—'}`
                      : '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
