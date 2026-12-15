// Aftermath3D — client-side gradient-boosted repair-cost model + CV triage + El Niño simulator.
// Mirrors backend/main.py (scikit-learn GradientBoostingRegressor) so the demo works with zero network.

import { House, Neighborhood, Damage, finalizeDamage, hashSeed, mulberry32 } from "@/data/neighborhoodPacks";

// ============ 1. Ground-truth cost physics (used to synthesise training data) ============
export interface CostLines {
  roof: number; framing: number; interior: number; debris: number; labor: number;
}

function physicsLines(h: House, laborIndex: number): CostLines {
  const d = h.damage;
  const roofArea = (h.sqft / h.stories) * 1.25;
  const masonry = h.material === "masonry" || h.material === "concrete" ? 1.15 : 1;
  const roof = roofArea * d.roofLoss * 16;
  const framing = h.sqft * d.wallLoss * 58 * masonry + h.sqft * d.burn * 40;
  const interior = d.floodDepthM > 0.05 ? h.sqft * Math.min(1, 0.25 + d.floodDepthM * 0.35) * 45 : 0;
  const debris = d.debrisYd3 * 68;
  const subtotal = roof + framing + interior + debris;
  return { roof, framing, interior, debris, labor: subtotal * (laborIndex - 1) };
}
const sumLines = (l: CostLines) => l.roof + l.framing + l.interior + l.debris + l.labor;

// ============ 2. Gradient boosting (depth-2 regression trees, squared loss) ============
export const FEATURE_NAMES = ["sqft", "stories", "roofLoss", "wallLoss", "floodDepthM", "burn", "debrisYd3", "laborIndex", "masonry"] as const;

export function featuresOf(h: House, laborIndex: number): number[] {
  const d = h.damage;
  return [h.sqft, h.stories, d.roofLoss, d.wallLoss, d.floodDepthM, d.burn, d.debrisYd3, laborIndex, h.material === "wood" || h.material === "steel" ? 0 : 1];
}

type Node = { f: number; t: number; l: Node; r: Node } | { v: number };

function fitTree(X: number[][], y: number[], idx: number[], depth: number): Node {
  const mean = idx.reduce((s, i) => s + y[i], 0) / idx.length;
  if (depth === 0 || idx.length < 12) return { v: mean };
  let best = { gain: 0, f: -1, t: 0, L: [] as number[], R: [] as number[] };
  const total = idx.reduce((s, i) => s + y[i], 0);
  for (let f = 0; f < X[0].length; f++) {
    const sorted = [...idx].sort((a, b) => X[a][f] - X[b][f]);
    let ls = 0;
    for (let k = 0; k < sorted.length - 1; k++) {
      ls += y[sorted[k]];
      if (X[sorted[k]][f] === X[sorted[k + 1]][f] || k < 5 || sorted.length - k < 6) continue;
      if (k % 6 !== 0) continue; // coarse threshold grid keeps training <150 ms
      const nl = k + 1, nr = sorted.length - nl, rs = total - ls;
      const gain = (ls * ls) / nl + (rs * rs) / nr - (total * total) / sorted.length;
      if (gain > best.gain) best = { gain, f, t: (X[sorted[k]][f] + X[sorted[k + 1]][f]) / 2, L: sorted.slice(0, nl), R: sorted.slice(nl) };
    }
  }
  if (best.f < 0) return { v: mean };
  return { f: best.f, t: best.t, l: fitTree(X, y, best.L, depth - 1), r: fitTree(X, y, best.R, depth - 1) };
}
const evalTree = (n: Node, x: number[]): number => ("v" in n ? n.v : evalTree(x[n.f] <= n.t ? n.l : n.r, x));

interface GBModel { base: number; lr: number; trees: Node[]; mape: number; trainN: number }
let MODEL: GBModel | null = null;

function syntheticHouse(rng: () => number): { h: House; labor: number } {
  const stories = rng() < 0.4 ? 2 : 1;
  const sqft = Math.round(1100 + rng() * 3400);
  const kind = rng();
  const damage: Damage = finalizeDamage(
    { sqft, stories, wallH: 2.8 * stories, roofRise: 2 },
    {
      roofLoss: rng() < 0.15 ? 0 : rng(), wallLoss: rng() < 0.3 ? 0 : rng() * 0.9,
      floodDepthM: kind < 0.45 ? rng() * 3.5 : 0, burn: kind > 0.8 ? rng() : 0,
    },
  );
  const h = { sqft, stories, material: rng() < 0.5 ? "masonry" : "wood", damage } as House;
  return { h, labor: 0.9 + rng() * 0.65 };
}

/** Train once (lazy). Deterministic: same model every load. */
export function getModel(): GBModel {
  if (MODEL) return MODEL;
  const rng = mulberry32(hashSeed("aftermath3d-gbr"));
  const mk = (n: number) => {
    const X: number[][] = [], y: number[] = [];
    for (let i = 0; i < n; i++) {
      const { h, labor } = syntheticHouse(rng);
      X.push(featuresOf(h, labor));
      y.push(sumLines(physicsLines(h, labor)) * (1 + (rng() - 0.5) * 0.12)); // ±6% market noise
    }
    return { X, y };
  };
  const tr = mk(1400), te = mk(300);
  const base = tr.y.reduce((a, b) => a + b, 0) / tr.y.length;
  const lr = 0.12, trees: Node[] = [];
  const pred = new Array(tr.y.length).fill(base);
  const all = tr.y.map((_, i) => i);
  for (let m = 0; m < 110; m++) {
    const resid = tr.y.map((v, i) => v - pred[i]);
    const tree = fitTree(tr.X, resid, all, 3);
    trees.push(tree);
    for (let i = 0; i < pred.length; i++) pred[i] += lr * evalTree(tree, tr.X[i]);
  }
  let ape = 0, cnt = 0;
  te.X.forEach((x, i) => {
    if (te.y[i] < 2000) return;
    const p = base + lr * trees.reduce((s, t) => s + evalTree(t, x), 0);
    ape += Math.abs(p - te.y[i]) / te.y[i]; cnt++;
  });
  MODEL = { base, lr, trees, mape: cnt ? ape / cnt : 0, trainN: tr.y.length };
  return MODEL;
}

export function modelDiagnostics() {
  const m = getModel();
  return { estimators: m.trees.length, trainSamples: m.trainN, holdoutMAPE: +(m.mape * 100).toFixed(1), features: FEATURE_NAMES };
}

// ============ 3. Itemised prediction ============
export interface CostBreakdown {
  total: number;
  lines: { key: keyof CostLines; label: string; amount: number }[];
  confidence: number; // 0..1
}

export function predictCost(h: House, laborIndex: number): CostBreakdown {
  const m = getModel();
  const x = featuresOf(h, laborIndex);
  const raw = Math.max(0, m.base + m.lr * m.trees.reduce((s, t) => s + evalTree(t, x), 0));
  const phys = physicsLines(h, laborIndex);
  const truth = sumLines(phys);
  const total = truth < 1 ? 0 : Math.round(raw / 50) * 50;
  const k = truth < 1 ? 0 : total / truth; // allocate ML total across physical line items
  const labels: Record<keyof CostLines, string> = {
    roof: "Roof Reconstruction", framing: "Structural Framing", interior: "Flood/Interior Remediation",
    debris: "Debris Removal", labor: "Regional Labor Index",
  };
  const lines = (Object.keys(labels) as (keyof CostLines)[]).map((key) => ({ key, label: labels[key], amount: Math.round(phys[key] * k) }));
  return { total, lines, confidence: +(1 - m.mape).toFixed(3) };
}

// ============ 4. Computer-vision triage (urgency 0–100) ============
export type Tier = "CRITICAL" | "SEVERE" | "MODERATE" | "MINOR" | "INTACT";
export const TIER_COLOR: Record<Tier, string> = { CRITICAL: "#EF4444", SEVERE: "#F59E0B", MODERATE: "#FACC15", MINOR: "#22D3EE", INTACT: "#34D399" };

export function urgencyScore(h: House): number {
  const d = h.damage;
  const structural = d.roofLoss * 0.3 + d.wallLoss * 0.28;
  const flood = Math.min(1, d.floodDepthM / 2.5) * 0.16;
  const fire = d.burn * 0.14;
  const dz = Math.min(1, Math.abs(d.dzLossM) / 3.5) * 0.12; // LiDAR ΔZ evidence
  const exposure = (d.roofLoss > 0.45 ? 0.04 : 0) + (h.stories > 1 && d.wallLoss > 0.4 ? 0.03 : 0) + (h.yearBuilt < 1980 ? 0.02 : 0);
  return Math.round(Math.min(1, structural + flood + fire + dz + exposure) * 100);
}
export const tierOf = (s: number): Tier => (s >= 75 ? "CRITICAL" : s >= 55 ? "SEVERE" : s >= 30 ? "MODERATE" : s >= 8 ? "MINOR" : "INTACT");

export interface HouseAnalysis {
  house: House; urgency: number; tier: Tier; cost: CostBreakdown; rank: number;
}

export function analyzeNeighborhood(n: Neighborhood, houses: House[] = n.houses): HouseAnalysis[] {
  return houses
    .map((house) => { const urgency = urgencyScore(house); return { house, urgency, tier: tierOf(urgency), cost: predictCost(house, n.laborIndex), rank: 0 }; })
    .sort((a, b) => b.urgency - a.urgency || b.cost.total - a.cost.total)
    .map((a, i) => ({ ...a, rank: i + 1 }));
}

export interface NeighborhoodKPIs { totalCost: number; criticalCount: number; debrisYd3: number; avgUrgency: number; homes: number }
export function summarize(a: HouseAnalysis[]): NeighborhoodKPIs {
  return {
    totalCost: a.reduce((s, x) => s + x.cost.total, 0),
    criticalCount: a.filter((x) => x.tier === "CRITICAL").length,
    debrisYd3: Math.round(a.reduce((s, x) => s + x.house.damage.debrisYd3, 0)),
    avgUrgency: a.length ? Math.round(a.reduce((s, x) => s + x.urgency, 0) / a.length) : 0,
    homes: a.length,
  };
}

// ============ 5. Live El Niño 2026/27 simulator ============
/** Applies a storm-surge + rainfall scenario to a baseline neighbourhood; returns new houses with damage. */
export function simulateElNino(n: Neighborhood, surgeM: number, rainfallMm: number, windKts = 55): House[] {
  const rng = mulberry32(hashSeed(n.id + "sim"));
  const bluff = n.id.includes("pacifica"); // wave run-up/erosion instead of surge pooling
  return n.houses.map((h) => {
    const exposure = 0.55 + 0.45 * ((h.z / n.size) * 0.5 + 0.5); // seaward (+z) rows take more
    const rainDepth = (rainfallMm / 1000) * 0.9 * (h.elevationM < 2 ? 1.2 : 0.6);
    const surge = bluff ? surgeM * 0.35 : surgeM * exposure;
    const flood = Math.max(0, surge + rainDepth - h.elevationM);
    const old = h.yearBuilt < 1980 ? 1.15 : 1;
    const wind = Math.max(0, (windKts - 40) / 80);
    const jitter = (rng() - 0.5) * 0.08;
    const roofLoss = Math.min(1, Math.max(0, wind * 0.9 * old + (bluff ? surgeM * 0.08 : 0) + jitter));
    const wallLoss = Math.min(1, Math.max(0, flood * 0.1 * old + wind * 0.25 + jitter - 0.03));
    const damage = finalizeDamage(h, { roofLoss, wallLoss, floodDepthM: +flood.toFixed(2), burn: 0 });
    return { ...h, damage };
  });
}

/** Top-N "Fix-First" vulnerable homes under a scenario. */
export function fixFirst(n: Neighborhood, surgeM: number, rainfallMm: number, top = 5) {
  const houses = simulateElNino(n, surgeM, rainfallMm);
  const analysis = analyzeNeighborhood(n, houses);
  return { houses, analysis, top: analysis.slice(0, top), kpis: summarize(analysis) };
}

// ============ 6. Formatting helpers ============
export const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const compactUsd = (v: number) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v}`);
