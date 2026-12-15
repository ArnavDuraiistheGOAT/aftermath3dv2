import * as THREE from "three";
import type { MeshData } from "@/data/neighborhoodPacks";

// Procedural PBR-style textures (no downloads): siding, shingles, stucco, grass, asphalt.
function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rep: [number, number], color = false) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const noise = (g: CanvasRenderingContext2D, w: number, h: number, amt: number, n = 5000) => {
  for (let i = 0; i < n; i++) { const v = 128 + (Math.random() - 0.5) * amt; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
};

export interface SceneTextures { siding: THREE.Texture; sidingBump: THREE.Texture; shingle: THREE.Texture; shingleBump: THREE.Texture; stucco: THREE.Texture; grass: THREE.Texture; asphalt: THREE.Texture }
let cache: SceneTextures | null = null;

export function sceneTextures(): SceneTextures {
  if (cache) return cache;
  const siding = (bump: boolean) => (g: CanvasRenderingContext2D) => {
    for (let y = 0; y < 256; y += 16) { const v = bump ? 170 : 215 + Math.random() * 30; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, 256, 16); g.fillStyle = bump ? "#000" : "rgba(0,0,0,.28)"; g.fillRect(0, y + 14, 256, 2); }
    noise(g, 256, 256, 60);
  };
  const shingle = (bump: boolean) => (g: CanvasRenderingContext2D) => {
    for (let r = 0; r < 16; r++) for (let c = -1; c < 9; c++) {
      const v = bump ? 150 + Math.random() * 60 : 150 + Math.random() * 70;
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(c * 32 + (r % 2) * 16, r * 16, 30, 14);
    }
  };
  cache = {
    siding: tex(256, 256, siding(false), [3, 2], true), sidingBump: tex(256, 256, siding(true), [3, 2]),
    shingle: tex(256, 256, shingle(false), [3, 3], true), shingleBump: tex(256, 256, shingle(true), [3, 3]),
    stucco: tex(256, 256, (g) => { g.fillStyle = "#e8e8e8"; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 90, 9000); }, [3, 2], true),
    grass: tex(512, 512, (g) => { g.fillStyle = "#cfcfcf"; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 16000; i++) { const v = 150 + Math.random() * 90; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(Math.random() * 512, Math.random() * 512, 1, 3); } }, [40, 40], true),
    asphalt: tex(256, 256, (g) => { g.fillStyle = "#bdbdbd"; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 120, 12000); }, [20, 2], true),
  };
  return cache;
}

/** MeshData → BufferGeometry with planar UVs so roof shingles texture correctly. */
export function geometryFromMesh(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const p = m.positions, uv = new Float32Array((p.length / 3) * 2);
  for (let i = 0; i < p.length / 3; i++) { uv[i * 2] = p[i * 3] * 0.4; uv[i * 2 + 1] = (p[i * 3 + 2] + p[i * 3 + 1] * 1.6) * 0.4; }
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(m.indices, 1));
  g.computeVertexNormals();
  return g;
}
