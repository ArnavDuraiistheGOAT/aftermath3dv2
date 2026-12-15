"use client";

import { Canvas, useFrame, useThree, ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { NEIGHBORHOODS, EVENTS, Neighborhood } from "@/data/neighborhoodPacks";

const R = 1;
const TEX = "https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg";

export const latLonToVec3 = (lat: number, lon: number, r = R) => {
  const phi = ((lon + 180) * Math.PI) / 180, la = (lat * Math.PI) / 180;
  return new THREE.Vector3(-r * Math.cos(phi) * Math.cos(la), r * Math.sin(la), r * Math.sin(phi) * Math.cos(la));
};
export const vec3ToLatLon = (v: THREE.Vector3) => {
  const n = v.clone().normalize();
  const lat = (Math.asin(n.y) * 180) / Math.PI;
  const lon = ((((Math.atan2(n.z, -n.x) * 180) / Math.PI) + 540) % 360) - 180;
  return { lat, lon };
};
export const kmBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const d = Math.PI / 180, dl = (b.lat - a.lat) * d, dn = (b.lon - a.lon) * d;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin(dn / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
export const nearestSite = (lat: number, lon: number) =>
  NEIGHBORHOODS.map((n) => ({ n, km: kmBetween({ lat, lon }, n)})).sort((a, b) => a.km - b.km)[0];

function Marker({ n, selected, onPick }: { n: Neighborhood; selected: boolean; onPick: () => void }) {
  const ref = useRef<THREE.Mesh>(null);
  const color = EVENTS.find((e) => e.id === n.eventId)?.accent ?? "#fff";
  const pos = useMemo(() => latLonToVec3(n.lat, n.lon, R * 1.012), [n]);
  useFrame(({ clock }) => { if (ref.current) ref.current.scale.setScalar(1 + 0.45 * Math.sin(clock.elapsedTime * 3 + n.lat)); });
  return (
    <group position={pos}>
      <mesh onClick={(e) => { e.stopPropagation(); onPick(); }}><sphereGeometry args={[selected ? 0.022 : 0.016, 12, 12]} /><meshBasicMaterial color={color} /></mesh>
      <mesh ref={ref}><sphereGeometry args={[0.03, 12, 12]} /><meshBasicMaterial color={color} transparent opacity={0.28} depthWrite={false} /></mesh>
    </group>
  );
}

function Globe({ onClickEarth }: { onClickEarth: (lat: number, lon: number) => void }) {
  const [map, setMap] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    new THREE.TextureLoader().setCrossOrigin("anonymous").load(TEX, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; setMap(t); }, undefined, () => setMap(null));
  }, []);
  const handle = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); const { lat, lon } = vec3ToLatLon(e.point); onClickEarth(lat, lon); };
  return (
    <>
      <mesh onClick={handle}>
        <sphereGeometry args={[R, 96, 96]} />
        <meshStandardMaterial map={map ?? undefined} color={map ? "#ffffff" : "#123a63"} roughness={0.85} metalness={0.05} emissive={map ? "#000" : "#06223d"} />
      </mesh>
      <mesh scale={1.05}><sphereGeometry args={[R, 64, 64]} /><meshBasicMaterial color="#38bdf8" transparent opacity={0.1} side={THREE.BackSide} depthWrite={false} blending={THREE.AdditiveBlending} /></mesh>
    </>
  );
}

function Rig({ focus }: { focus: { lat: number; lon: number } | null }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { update: () => void } | null;
  const goal = useRef<THREE.Vector3 | null>(null);
  useEffect(() => { goal.current = focus ? latLonToVec3(focus.lat, focus.lon, 2.1) : null; }, [focus]);
  useFrame(() => {
    if (!goal.current || !controls) return;
    camera.position.lerp(goal.current, 0.06); controls.update();
    if (camera.position.distanceTo(goal.current) < 0.02) goal.current = null;
  });
  return null;
}

export default function EarthGlobe({ selectedId, focus, onPickSite, onClickEarth }: {
  selectedId: string | null; focus: { lat: number; lon: number } | null;
  onPickSite: (n: Neighborhood) => void; onClickEarth: (lat: number, lon: number) => void;
}) {
  return (
    <Canvas camera={{ position: [0, 0.6, 3.2], fov: 45 }} dpr={[1, 2]}>
      <color attach="background" args={["#02050c"]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[5, 2, 4]} intensity={2.2} />
      <Stars radius={60} depth={30} count={3000} factor={3} fade />
      <Globe onClickEarth={onClickEarth} />
      {NEIGHBORHOODS.map((n) => <Marker key={n.id} n={n} selected={n.id === selectedId} onPick={() => onPickSite(n)} />)}
      <OrbitControls makeDefault enablePan={false} minDistance={1.4} maxDistance={5} autoRotate={!selectedId} autoRotateSpeed={0.4} rotateSpeed={0.6} />
      <Rig focus={focus} />
    </Canvas>
  );
}
