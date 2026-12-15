"use client";

import { Canvas } from "@react-three/fiber";
import { OrbitControls, ContactShadows } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { geometryFromMesh, sceneTextures } from "@/lib/materials";
import { debrisField, finalizeDamage, lidarPoints, roofMesh, House } from "@/data/neighborhoodPacks";

// Scripted showcase scenario (tuned to the headline numbers on the landing page).
const BASE = { id: "hero-house", sqft: 2100, stories: 1, wallH: 3, roofRise: 2.6 };
const HERO: House = {
  ...BASE, label: "214 Palm Ave", x: 0, z: 0, w: 11, d: 9, rot: 0, roofType: "gable", material: "wood",
  yearBuilt: 1984, elevationM: 1.1, valueUsd: 480000,
  damage: finalizeDamage(BASE, { roofLoss: 0.54, wallLoss: 0.31, floodDepthM: 0.8, burn: 0 }),
};
const FINAL = { integrity: 62, dz: -1.4, quote: 48250 };

export function heroStats(t: number) {
  return {
    integrity: Math.round(100 - (100 - FINAL.integrity) * t),
    dz: +(FINAL.dz * t).toFixed(1),
    priority: t > 0.55 ? "#1 CRITICAL" : t > 0.15 ? "#1 ELEVATED" : "INTACT",
    quote: Math.round((FINAL.quote * t) / 50) * 50,
  };
}

function Roof({ t }: { t: number }) {
  const geo = useMemo(() => geometryFromMesh(roofMesh(HERO.w, HERO.d, HERO.roofRise, "gable", t, 0.5)), [t]);
  return (
    <mesh geometry={geo} position={[0, HERO.wallH, 0]} castShadow>
      <meshStandardMaterial color={t > 0.4 ? "#5b4a45" : "#6b3f35"} map={sceneTextures().shingle} bumpMap={sceneTextures().shingleBump} bumpScale={2} side={THREE.DoubleSide} roughness={0.9} />
    </mesh>
  );
}

function LidarCloud({ t }: { t: number }) {
  const geo = useMemo(() => {
    const raw = lidarPoints(HERO, 1.6);
    const n = raw.length / 4;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const amber = new THREE.Color("#F59E0B"), red = new THREE.Color("#EF4444");
    for (let i = 0; i < n; i++) {
      pos.set([raw[i * 4], raw[i * 4 + 1], raw[i * 4 + 2]], i * 3);
      const c = amber.clone().lerp(red, raw[i * 4 + 3]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);
  return (
    <points geometry={geo}>
      <pointsMaterial size={0.17} vertexColors transparent opacity={Math.min(1, t * 1.6)} depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
}

function Scene({ t }: { t: number }) {
  const debris = useMemo(() => debrisField(HERO, 1), []);
  const windows = [[-3.2, 0], [3.2, 0]] as const;
  return (
    <>
      <hemisphereLight args={["#bcd4ff", "#1a1f2b", 0.7]} />
      <directionalLight position={[8, 12, 6]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} />
      {/* yard + driveway */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow><circleGeometry args={[14, 48]} /><meshStandardMaterial color={t > 0.5 ? "#3a4030" : "#2f5d3a"} roughness={1} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[4.5, 0.02, -9]}><planeGeometry args={[3, 9]} /><meshStandardMaterial color="#4b5563" /></mesh>
      {/* walls */}
      <mesh position={[0, HERO.wallH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[HERO.w, HERO.wallH, HERO.d]} />
        <meshStandardMaterial color={t > 0.5 ? "#a99c8a" : "#d8cdb8"} roughness={0.9} />
      </mesh>
      {windows.map(([x], i) => (
        <mesh key={i} position={[x, 1.7, -HERO.d / 2 - 0.02]}><boxGeometry args={[1.6, 1.2, 0.08]} /><meshStandardMaterial color="#8fc1d9" emissive="#06B6D4" emissiveIntensity={0.15} /></mesh>
      ))}
      <mesh position={[0, 1.1, -HERO.d / 2 - 0.03]}><boxGeometry args={[1.1, 2.2, 0.1]} /><meshStandardMaterial color="#5a3b2a" /></mesh>
      <mesh position={[-3, HERO.wallH + HERO.roofRise * 0.7, -1.5]} castShadow><boxGeometry args={[0.9, 2, 0.9]} /><meshStandardMaterial color="#7c4a3a" /></mesh>
      <Roof t={t} />
      {/* debris appears with impact */}
      {t > 0.12 && debris.map((p, i) => (
        <mesh key={i} position={[p.x, p.y, p.z]} rotation={[0, p.ry, p.rz]} scale={[p.sx * t, p.sy, p.sz * t]} castShadow>
          <boxGeometry /><meshStandardMaterial color={i % 3 === 0 ? "#6b3f35" : "#8a7a64"} roughness={1} />
        </mesh>
      ))}
      {/* floodwater rising with impact */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.05 + t * 0.55, 0]}>
        <circleGeometry args={[13, 48]} />
        <meshStandardMaterial color="#0E7490" transparent opacity={t * 0.5} roughness={0.2} metalness={0.2} />
      </mesh>
      <LidarCloud t={t} />
      <ContactShadows position={[0, 0.01, 0]} opacity={0.5} scale={30} blur={2.4} far={8} />
    </>
  );
}

export default function HeroHouseDemo({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const t = value / 100;
  const s = heroStats(t);
  const critical = t > 0.55;
  return (
    <div className={`relative overflow-hidden rounded-2xl border bg-[#0B0F19]/90 backdrop-blur-xl transition-colors ${critical ? "border-crimson/60 shadow-crimsonGlow" : "border-cyan/60 shadow-cyanGlow"}`}>
      <div className="h-[420px] w-full sm:h-[480px]">
        <Canvas shadows camera={{ position: [15, 9, 16], fov: 40 }} dpr={[1, 2]}>
          <color attach="background" args={["#0a1020"]} />
          <fog attach="fog" args={["#0a1020", 30, 60]} />
          <Scene t={t} />
          <OrbitControls enablePan={false} enableZoom={false} autoRotate autoRotateSpeed={0.6} minPolarAngle={0.6} maxPolarAngle={1.45} />
        </Canvas>
      </div>

      {/* live HUD */}
      <div className="pointer-events-none absolute left-3 top-3 grid gap-1.5 text-sm">
        <Badge label="Roof Integrity" value={`100% → ${s.integrity}%`} hot={critical} />
        <Badge label="ΔZ Loss" value={`${s.dz.toFixed(1)} m`} hot={critical} />
        <Badge label="CV Priority" value={s.priority} hot={critical} />
        <Badge label="ML Repair Quote" value={`$${s.quote.toLocaleString("en-US")}`} hot={critical} />
      </div>
      <div className="pointer-events-none absolute right-3 top-3 rounded-md border border-white/10 bg-black/40 px-2 py-1 text-xs text-slate-300">
        {t < 0.5 ? "Before storm · drag to wipe" : "After impact · LiDAR ΔZ live"}
      </div>

      <div className="border-t border-white/10 px-4 pb-4 pt-3">
        <div className="mb-1 flex justify-between text-xs text-slate-400">
          <span>Before Storm</span><span className="font-medium text-slate-200">{value}%</span><span>After Impact</span>
        </div>
        <input
          type="range" min={0} max={100} value={value} onChange={(e) => onChange(+e.target.value)}
          aria-label="Before storm to after impact" className="h-2 w-full cursor-ew-resize"
        />
      </div>
    </div>
  );
}

function Badge({ label, value, hot }: { label: string; value: string; hot: boolean }) {
  return (
    <div className={`rounded-md border px-2.5 py-1 backdrop-blur ${hot ? "border-crimson/50 bg-crimson/15" : "border-cyan/40 bg-black/45"}`}>
      <span className="text-slate-400">{label}: </span>
      <span className="font-semibold tabular-nums text-white">{value}</span>
    </div>
  );
}
