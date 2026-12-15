// Aftermath3D — 12-zone disaster dataset + 3 El Niño zones + procedural geometry engine.
// Everything is deterministic (seeded) so demos load instantly and identically every time.

export type HazardType = "hurricane" | "wildfire" | "tornado" | "elnino";
export type Material = "wood" | "masonry" | "concrete" | "steel";
export type RoofType = "gable" | "hip";

export interface Damage {
  roofLoss: number; // 0..1 fraction of roof structure lost
  wallLoss: number; // 0..1 fraction of wall/framing compromised
  floodDepthM: number; // interior water depth (m)
  burn: number; // 0..1 fire char fraction
  debrisYd3: number; // debris volume (cubic yards)
  dzLossM: number; // LiDAR ΔZ: mean elevation lost over footprint (negative m)
}

export interface House {
  id: string;
  label: string;
  x: number; z: number; // metres, scene-local
  w: number; d: number; wallH: number; roofRise: number;
  rot: number; stories: number; roofType: RoofType; material: Material;
  yearBuilt: number; sqft: number; elevationM: number; valueUsd: number;
  damage: Damage;
}

export interface Road { x: number; z: number; w: number; d: number }
export interface Tree { x: number; z: number; r: number; h: number }
export interface HazardLayer { kind: "flood" | "ash" | "mud" | "none"; levelM: number; color: string; opacity: number }

export interface Neighborhood {
  id: string; name: string; eventId: string; hazard: HazardType;
  lat: number; lon: number; laborIndex: number; surgeM: number;
  blurb: string; size: number; // half-extent of ground plane
  houses: House[]; roads: Road[]; trees: Tree[]; layer: HazardLayer;
}

export interface DisasterEvent { id: string; name: string; year: number; hazard: HazardType; accent: string }

export const EVENTS: DisasterEvent[] = [
  { id: "ian", name: "Hurricane Ian", year: 2022, hazard: "hurricane", accent: "#06B6D4" },
  { id: "maui", name: "Maui Wildfires", year: 2023, hazard: "wildfire", accent: "#F59E0B" },
  { id: "mayfield", name: "Mayfield Tornado", year: 2021, hazard: "tornado", accent: "#EF4444" },
  { id: "helene", name: "Hurricane Helene", year: 2024, hazard: "hurricane", accent: "#22D3EE" },
  { id: "elnino", name: "El Niño 2026/27", year: 2026, hazard: "elnino", accent: "#A78BFA" },
];

// ---------- deterministic RNG ----------
export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

// ---------- zone specs ----------
type Style = "coastal" | "historic" | "suburban" | "industrial" | "mountain";
interface Spec {
  id: string; name: string; eventId: string; hazard: HazardType; lat: number; lon: number;
  cols: number; rows: number; severity: number; epi: [number, number]; heading?: number;
  style: Style; elevBase: number; surgeM: number; labor: number; value: number; blurb: string;
}

const SPECS: Spec[] = [
  { id: "ian-fmb", name: "Fort Myers Beach", eventId: "ian", hazard: "hurricane", lat: 26.452, lon: -81.948, cols: 6, rows: 4, severity: 0.95, epi: [0.6, 0.8], style: "coastal", elevBase: 0.9, surgeM: 4.4, labor: 1.18, value: 420, blurb: "Barrier-island strip hit by ~13 ft surge; slab-on-grade homes destroyed." },
  { id: "ian-sanibel", name: "Sanibel Island", eventId: "ian", hazard: "hurricane", lat: 26.443, lon: -82.115, cols: 5, rows: 4, severity: 0.85, epi: [0.2, 0.9], style: "coastal", elevBase: 1.3, surgeM: 3.9, labor: 1.22, value: 560, blurb: "Causeway cut; Gulf-front homes lost roofs and ground floors." },
  { id: "ian-pine", name: "Pine Island", eventId: "ian", hazard: "hurricane", lat: 26.6, lon: -82.1, cols: 5, rows: 4, severity: 0.7, epi: [-0.5, 0.7], style: "suburban", elevBase: 1.6, surgeM: 3.2, labor: 1.12, value: 310, blurb: "Low-lying fishing community with mangrove-edge flooding." },
  { id: "maui-lahaina", name: "Lahaina Historic District", eventId: "maui", hazard: "wildfire", lat: 20.872, lon: -156.677, cols: 6, rows: 4, severity: 1.0, epi: [-0.2, 0.1], style: "historic", elevBase: 3, surgeM: 0, labor: 1.45, value: 780, blurb: "Wind-driven fire consumed dense wood-frame Front Street blocks." },
  { id: "maui-kula", name: "Kula Highlands", eventId: "maui", hazard: "wildfire", lat: 20.79, lon: -156.33, cols: 4, rows: 4, severity: 0.6, epi: [0.7, -0.4], style: "mountain", elevBase: 14, surgeM: 0, labor: 1.4, value: 900, blurb: "Upcountry ridge homes with patchy ember-cast ignitions." },
  { id: "maui-kihei", name: "Kihei North", eventId: "maui", hazard: "wildfire", lat: 20.79, lon: -156.46, cols: 5, rows: 4, severity: 0.5, epi: [-0.8, -0.5], style: "suburban", elevBase: 5, surgeM: 0, labor: 1.38, value: 650, blurb: "Brush-fire edge exposure on the northern subdivision flank." },
  { id: "may-downtown", name: "Downtown Mayfield", eventId: "mayfield", hazard: "tornado", lat: 36.741, lon: -88.637, cols: 6, rows: 4, severity: 1.0, epi: [0, 0], heading: 0.35, style: "historic", elevBase: 120, surgeM: 0, labor: 0.96, value: 190, blurb: "EF4 path cut diagonally through the courthouse square." },
  { id: "may-east", name: "Eastside Residential", eventId: "mayfield", hazard: "tornado", lat: 36.74, lon: -88.62, cols: 5, rows: 4, severity: 0.8, epi: [0.3, 0.2], heading: 0.2, style: "suburban", elevBase: 118, surgeM: 0, labor: 0.94, value: 175, blurb: "Single-story ranch homes with lost roof decks and gable ends." },
  { id: "may-industrial", name: "Industrial Corridor", eventId: "mayfield", hazard: "tornado", lat: 36.73, lon: -88.65, cols: 4, rows: 4, severity: 0.9, epi: [-0.2, -0.1], heading: -0.3, style: "industrial", elevBase: 121, surgeM: 0, labor: 0.98, value: 260, blurb: "Light-steel warehouses with collapsed cladding and roof trusses." },
  { id: "hel-asheville", name: "Asheville River Arts District", eventId: "helene", hazard: "hurricane", lat: 35.585, lon: -82.567, cols: 5, rows: 4, severity: 0.9, epi: [0, 0.9], style: "historic", elevBase: 0.6, surgeM: 3.6, labor: 1.05, value: 410, blurb: "French Broad River flood scoured riverside studios and lofts." },
  { id: "hel-chimney", name: "Chimney Rock", eventId: "helene", hazard: "hurricane", lat: 35.43, lon: -82.25, cols: 4, rows: 4, severity: 1.0, epi: [-0.3, 0.8], style: "mountain", elevBase: 0.5, surgeM: 4.2, labor: 1.15, value: 330, blurb: "Rocky Broad River gorge flash flood stripped village foundations." },
  { id: "hel-cedar", name: "Cedar Key", eventId: "helene", hazard: "hurricane", lat: 29.138, lon: -83.035, cols: 5, rows: 4, severity: 0.75, epi: [0.4, 0.9], style: "coastal", elevBase: 1.1, surgeM: 3.4, labor: 1.1, value: 360, blurb: "Gulf-front island with 6–10 ft surge inundating the downtown." },
  // --- El Niño 2026/27 live-prediction zones (undamaged baseline; surge/rain applied by simulator) ---
  { id: "en-brickell", name: "Miami Brickell", eventId: "elnino", hazard: "elnino", lat: 25.76, lon: -80.192, cols: 5, rows: 4, severity: 0, epi: [0, 1], style: "coastal", elevBase: 0.7, surgeM: 0, labor: 1.28, value: 720, blurb: "Low-elevation bayfront; king-tide and surge exposure." },
  { id: "en-charleston", name: "Charleston Historic District", eventId: "elnino", hazard: "elnino", lat: 32.776, lon: -79.931, cols: 6, rows: 4, severity: 0, epi: [0, 1], style: "historic", elevBase: 1.0, surgeM: 0, labor: 1.12, value: 640, blurb: "Tidal-flood-prone peninsula with antebellum masonry." },
  { id: "en-pacifica", name: "Pacifica Coast", eventId: "elnino", hazard: "elnino", lat: 37.61, lon: -122.5, cols: 4, rows: 4, severity: 0, epi: [-1, 0], style: "mountain", elevBase: 3.2, surgeM: 0, labor: 1.5, value: 950, blurb: "Bluff-top homes exposed to wave run-up and cliff erosion." },
];

const STYLE: Record<Style, { w: [number, number]; d: [number, number]; mats: Material[]; roof: RoofType[]; sqft: [number, number]; yr: [number, number]; stories: number[] }> = {
  coastal: { w: [9, 13], d: [9, 12], mats: ["wood", "masonry"], roof: ["hip", "gable"], sqft: [1400, 2600], yr: [1965, 2015], stories: [1, 2] },
  historic: { w: [8, 12], d: [10, 14], mats: ["wood", "masonry"], roof: ["gable"], sqft: [1500, 3000], yr: [1890, 1950], stories: [2, 2, 1] },
  suburban: { w: [10, 14], d: [9, 12], mats: ["wood", "masonry"], roof: ["gable", "hip"], sqft: [1300, 2400], yr: [1975, 2018], stories: [1, 1, 2] },
  industrial: { w: [13, 17], d: [11, 15], mats: ["steel", "concrete"], roof: ["gable"], sqft: [3500, 7000], yr: [1970, 2005], stories: [1] },
  mountain: { w: [9, 13], d: [9, 12], mats: ["wood", "wood", "masonry"], roof: ["gable", "hip"], sqft: [1600, 3200], yr: [1980, 2020], stories: [1, 2] },
};

const LAYER: Record<HazardType, HazardLayer> = {
  hurricane: { kind: "flood", levelM: 0, color: "#0E7490", opacity: 0.55 },
  wildfire: { kind: "ash", levelM: 0.05, color: "#3F3F46", opacity: 0.7 },
  tornado: { kind: "mud", levelM: 0.03, color: "#57534E", opacity: 0.45 },
  elnino: { kind: "flood", levelM: 0, color: "#0891B2", opacity: 0.5 },
};

// ---------- damage model (ground-truth physics used to synthesise the "scan") ----------
export function emptyDamage(): Damage {
  return { roofLoss: 0, wallLoss: 0, floodDepthM: 0, burn: 0, debrisYd3: 0, dzLossM: 0 };
}

export function finalizeDamage(h: Pick<House, "sqft" | "stories" | "wallH" | "roofRise">, d: Omit<Damage, "debrisYd3" | "dzLossM">): Damage {
  const debrisYd3 = h.sqft * (0.004 * d.roofLoss + 0.012 * d.wallLoss + 0.006 * d.burn) + h.sqft * 0.0012 * Math.min(d.floodDepthM, 3);
  const dzLossM = -(d.roofLoss * h.roofRise + d.wallLoss * h.wallH * 0.45 + d.burn * 0.35);
  return { ...d, debrisYd3: +debrisYd3.toFixed(1), dzLossM: +dzLossM.toFixed(2) };
}

function localIntensity(s: Spec, x: number, z: number, size: number, rng: () => number): number {
  const nx = x / size, nz = z / size;
  if (s.hazard === "tornado") {
    const hd = s.heading ?? 0;
    const dx = nx - s.epi[0], dz = nz - s.epi[1];
    const perp = Math.abs(-Math.sin(hd + Math.PI / 4) * dx + Math.cos(hd + Math.PI / 4) * dz);
    return clamp(s.severity * Math.exp(-Math.pow(perp / 0.38, 2)) + (rng() - 0.5) * 0.18);
  }
  const dist = Math.hypot(nx - s.epi[0], nz - s.epi[1]);
  return clamp(s.severity * (1.15 - dist * 0.6) + (rng() - 0.5) * 0.25);
}

function damageFor(s: Spec, I: number, h: Pick<House, "material" | "yearBuilt" | "elevationM" | "sqft" | "stories" | "wallH" | "roofRise">, rng: () => number): Damage {
  const n = () => (rng() - 0.5) * 0.12;
  const old = h.yearBuilt < 1980 ? 1.15 : 1;
  if (s.hazard === "elnino" || I <= 0.02) return finalizeDamage(h, { roofLoss: 0, wallLoss: 0, floodDepthM: 0, burn: 0 });
  if (s.hazard === "wildfire") {
    const mat = h.material === "wood" ? 1.12 : h.material === "masonry" ? 0.75 : 0.6;
    const burn = clamp(I * 1.15 * mat + n());
    return finalizeDamage(h, { roofLoss: clamp(burn * 0.95), wallLoss: clamp(burn * 0.9), floodDepthM: 0, burn });
  }
  if (s.hazard === "tornado") {
    const mat = h.material === "steel" ? 1.1 : h.material === "wood" ? 1.0 : 0.85;
    return finalizeDamage(h, { roofLoss: clamp(I * 1.1 * mat + n()), wallLoss: clamp(I * 0.95 * mat - 0.08 + n()), floodDepthM: 0, burn: 0 });
  }
  // hurricane
  const flood = Math.max(0, s.surgeM * (0.55 + 0.45 * I) - h.elevationM);
  return finalizeDamage(h, {
    roofLoss: clamp(I * 0.95 * old + n()),
    wallLoss: clamp(I * 0.7 * old + flood * 0.06 - 0.08 + n()),
    floodDepthM: +flood.toFixed(2),
    burn: 0,
  });
}

// Real street names near each site (block-level labels; exact parcel addresses come from OpenStreetMap via the backend).
const STREETS: Record<string, string[]> = {
  "ian-fmb": ["Estero Blvd"], "ian-sanibel": ["Periwinkle Way", "Tarpon Bay Rd"], "ian-pine": ["Stringfellow Rd"],
  "maui-lahaina": ["Front St", "Lahainaluna Rd"], "maui-kula": ["Kula Hwy"], "maui-kihei": ["S Kihei Rd"],
  "may-downtown": ["W Broadway"], "may-east": ["E Broadway"], "may-industrial": ["Industrial Rd"],
  "hel-asheville": ["Riverside Dr", "Depot St", "Clingman Ave"], "hel-chimney": ["Main St"], "hel-cedar": ["2nd St", "Dock St"],
  "en-brickell": ["Brickell Ave", "SE 8th St"], "en-charleston": ["Meeting St", "King St"], "en-pacifica": ["Palmetto Ave", "Beach Blvd"],
};

// ---------- procedural neighbourhood generator ----------
export interface GenSpec {
  id: string; name: string; eventId: string; hazard: HazardType; lat: number; lon: number;
  cols: number; rows: number; severity: number; epi: [number, number]; heading?: number;
  style: Style; elevBase: number; surgeM: number; labor: number; value: number; blurb: string;
}

export function generateNeighborhood(s: GenSpec): Neighborhood {
  const rng = mulberry32(hashSeed(s.id));
  const st = STYLE[s.style];
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length)];
  const range = ([a, b]: [number, number]) => a + rng() * (b - a);
  const sx = 19, sz = 27;
  const size = Math.max(s.cols * sx, s.rows * sz) / 2 + 14;
  const houses: House[] = [];
  const roads: Road[] = [];

  for (let r = 0; r < s.rows; r++) {
    for (let c = 0; c < s.cols; c++) {
      const x = (c - (s.cols - 1) / 2) * sx + (rng() - 0.5) * 2.4;
      const z = (r - (s.rows - 1) / 2) * sz + (rng() - 0.5) * 2.4;
      const stories = pick(st.stories);
      const w = +range(st.w).toFixed(1), d = +range(st.d).toFixed(1);
      const wallH = +(2.8 * stories).toFixed(1);
      const material = pick(st.mats);
      const yearBuilt = Math.round(range(st.yr));
      const sqft = Math.round(range(st.sqft) / 10) * 10;
      const elevationM = +Math.max(0.2, s.elevBase + (z / size) * (s.hazard === "elnino" || s.hazard === "hurricane" ? -1.1 : 0.6) + (rng() - 0.5) * 0.9).toFixed(2);
      const base = { sqft, stories, wallH, roofRise: +(1.5 + rng() * 1.1).toFixed(1), material, yearBuilt, elevationM };
      const I = localIntensity(s, x, z, size, rng);
      houses.push({
        id: `${s.id}-${r}${c}`, label: STREETS[s.id] ? `${(1 + Math.floor(rng() * 9)) * 100} block of ${pick(STREETS[s.id])}` : `${100 + Math.floor(rng() * 880)} ${pick(["Gulf", "Palm", "Oak", "Bay", "Main", "Cedar"])} ${pick(["St", "Ave", "Ln"])}`,
        x, z, w, d, wallH, roofRise: base.roofRise, rot: r % 2 === 0 ? 0 : Math.PI, stories,
        roofType: pick(st.roof), material, yearBuilt, sqft, elevationM,
        valueUsd: Math.round((sqft * s.value * (0.75 + rng() * 0.5)) / 1000) * 1000,
        damage: damageFor(s, I, base, rng),
      });
    }
  }
  for (let r = 0; r < s.rows - 1; r++) roads.push({ x: 0, z: (r - (s.rows - 1) / 2 + 0.5) * sz, w: size * 2, d: 6.5 });
  roads.push({ x: 0, z: 0, w: 5.5, d: size * 2 });

  const trees: Tree[] = [];
  for (let t = 0, tries = 0; t < 34 && tries < 400; tries++) {
    const x = (rng() - 0.5) * size * 1.8, z = (rng() - 0.5) * size * 1.8;
    const blocked = houses.some((h) => Math.abs(x - h.x) < h.w / 2 + 2.2 && Math.abs(z - h.z) < h.d / 2 + 2.2) ||
      roads.some((rd) => Math.abs(x - rd.x) < rd.w / 2 + 1 && Math.abs(z - rd.z) < rd.d / 2 + 1);
    if (!blocked) { trees.push({ x, z, r: 1 + rng() * 1.3, h: 3 + rng() * 3 }); t++; }
  }

  const layer = { ...LAYER[s.hazard] };
  if (s.hazard === "hurricane") layer.levelM = +Math.max(0.3, s.surgeM * 0.35).toFixed(2);

  return {
    id: s.id, name: s.name, eventId: s.eventId, hazard: s.hazard, lat: s.lat, lon: s.lon,
    laborIndex: s.labor, surgeM: s.surgeM, blurb: s.blurb, size, houses, roads, trees, layer,
  };
}

export const NEIGHBORHOODS: Neighborhood[] = SPECS.map(generateNeighborhood);
export const DISASTER_ZONES = NEIGHBORHOODS.filter((n) => n.hazard !== "elnino");
export const EL_NINO_ZONES = NEIGHBORHOODS.filter((n) => n.hazard === "elnino");
export const getNeighborhood = (id: string) => NEIGHBORHOODS.find((n) => n.id === id);

/** Custom-city fallback for Live El Niño mode when the backend/Overpass is unreachable. */
export function customCityNeighborhood(name: string, lat = 0, lon = 0): Neighborhood {
  const id = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return generateNeighborhood({
    id, name, eventId: "elnino", hazard: "elnino", lat, lon, cols: 5, rows: 4, severity: 0, epi: [0, 1],
    style: "coastal", elevBase: 1.2, surgeM: 0, labor: 1.15, value: 500,
    blurb: `Custom coastal grid synthesised for ${name}. Live OSM footprints load when the backend is online.`,
  });
}

// ---------- procedural geometry engine (pure data → drop straight into <bufferGeometry>) ----------
export interface MeshData { positions: Float32Array; indices: Uint16Array }

/** Pitched roof prism (gable: ridge spans full depth; hip: shortened ridge). `collapse` 0..1 sags the back-left slope. */
export function roofMesh(w: number, d: number, rise: number, type: RoofType, collapse = 0, overhang = 0.5): MeshData {
  const hw = w / 2 + overhang, hd = d / 2 + overhang;
  const ridge = type === "gable" ? d + overhang * 2 : Math.max(d * 0.35, d - w * 0.9);
  const rz = ridge / 2;
  const drop = rise * collapse;
  const v = [
    -hw, 0, -hd,                      // 0 front-left eave
    -hw, -drop * 0.55, hd,            // 1 back-left eave (sags)
    hw, 0, hd,                        // 2 back-right eave
    hw, 0, -hd,                       // 3 front-right eave
    0, rise - drop * 0.35, -rz,       // 4 ridge front
    0, rise - drop * 0.85, rz,        // 5 ridge back (collapses most)
  ];
  const i = [0, 1, 5, 0, 5, 4, 3, 4, 5, 3, 5, 2, 0, 4, 3, 1, 2, 5];
  return { positions: new Float32Array(v), indices: new Uint16Array(i) };
}

export interface DebrisPiece { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; rz: number }

/** Scattered debris boxes around a house, count/spread scale with damage. Returns [] for intact homes. */
export function debrisField(h: House, amount = 1): DebrisPiece[] {
  const sev = Math.max(h.damage.roofLoss, h.damage.wallLoss, h.damage.burn) * amount;
  const n = Math.round(sev * 16);
  const rng = mulberry32(hashSeed(h.id + "debris"));
  return Array.from({ length: n }, () => {
    const a = rng() * Math.PI * 2, r = Math.max(h.w, h.d) * (0.45 + rng() * 0.7);
    const sy = 0.12 + rng() * 0.3;
    return { x: h.x + Math.cos(a) * r, y: sy / 2, z: h.z + Math.sin(a) * r, sx: 0.4 + rng() * 1.3, sy, sz: 0.3 + rng() * 1.0, ry: rng() * Math.PI, rz: (rng() - 0.5) * 0.5 };
  });
}

/**
 * Synthetic airborne-LiDAR returns for a house. Packed xyz + 1 float of ΔZ intensity (0..1).
 * Points concentrate on damaged roof/wall zones so the X-Ray overlay glows where repairs are needed.
 * Layout: [x, y, z, intensity] × N
 */
export function lidarPoints(h: House, density = 1): Float32Array {
  const dmg = Math.max(h.damage.roofLoss, h.damage.wallLoss, h.damage.burn, Math.min(1, h.damage.floodDepthM / 2));
  const n = Math.round((24 + dmg * 140) * density);
  const rng = mulberry32(hashSeed(h.id + "lidar"));
  const out = new Float32Array(n * 4);
  const cos = Math.cos(h.rot), sin = Math.sin(h.rot);
  for (let k = 0; k < n; k++) {
    const lx = (rng() - 0.5) * h.w * 1.1, lz = (rng() - 0.5) * h.d * 1.1;
    const onRoof = rng() < 0.65;
    const nearDamage = lz > 0 || rng() < 0.3; // damage skews to the back half, matching the roof sag
    const y = onRoof ? h.wallH + h.roofRise * (1 - Math.abs(lx) / (h.w / 2 + 0.5)) - (nearDamage ? h.damage.roofLoss * h.roofRise * 0.6 : 0) : rng() * h.wallH;
    out[k * 4] = h.x + lx * cos - lz * sin;
    out[k * 4 + 1] = Math.max(0.05, y + (rng() - 0.5) * 0.15);
    out[k * 4 + 2] = h.z + lx * sin + lz * cos;
    out[k * 4 + 3] = clamp(dmg * (nearDamage ? 1 : 0.5) + rng() * 0.2);
  }
  return out;
}

/** Re-hazards a live OpenStreetMap neighbourhood (real footprints/addresses) with a preset disaster's physics. Damage stays modeled. */
export function applyHazard(live: Neighborhood, specId: string): Neighborhood {
  const s = SPECS.find((x) => x.id === specId);
  if (!s) return live;
  const rng = mulberry32(hashSeed(live.id + specId));
  const houses = live.houses.map((h) => ({ ...h, damage: damageFor(s, localIntensity(s, h.x, h.z, live.size, rng), h, rng) }));
  const layer = { ...LAYER[s.hazard] };
  if (s.hazard === "hurricane") layer.levelM = +Math.max(0.3, s.surgeM * 0.35).toFixed(2);
  return { ...live, id: `${live.id}-${s.id}`, name: s.name, eventId: s.eventId, hazard: s.hazard, surgeM: s.surgeM, laborIndex: s.labor, houses, layer,
    blurb: `${s.blurb} Real OpenStreetMap footprints and mapped addresses; damage levels are modeled, not inspected.` };
}
