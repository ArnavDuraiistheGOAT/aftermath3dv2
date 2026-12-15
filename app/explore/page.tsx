"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowLeft, MapPin, Loader2 } from "lucide-react";
import { EVENTS, NEIGHBORHOODS, Neighborhood, applyHazard } from "@/data/neighborhoodPacks";
import { fetchLiveAt } from "@/lib/api";
import { nearestSite } from "@/components/EarthGlobe";

const EarthGlobe = dynamic(() => import("@/components/EarthGlobe"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-cyan">Loading Earth…</div> });
const ExplorerWorkspace = dynamic(() => import("@/components/ExplorerWorkspace"), { ssr: false });

export default function ExplorePage() {
  const [site, setSite] = useState<Neighborhood | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lon: number } | null>(null);
  const [miss, setMiss] = useState("");
  const [loading, setLoading] = useState(false);
  const [entered, setEntered] = useState<{ key: number; zoneId: string; override?: Neighborhood; live: boolean } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const pick = (n: Neighborhood) => { setSite(n); setFocus({ lat: n.lat, lon: n.lon }); setMiss(""); setEntered(null); };
  const onEarth = (lat: number, lon: number) => {
    const { n, km } = nearestSite(lat, lon);
    if (km < 600) return pick(n);
    setSite(null); setEntered(null); setMiss(`No archived disaster within 600 km of ${lat.toFixed(1)}°, ${lon.toFixed(1)}°. Closest: ${n.name} (${Math.round(km).toLocaleString()} km). Click a glowing marker.`);
  };
  const enter = async () => {
    if (!site) return;
    setLoading(true);
    const live = site.hazard === "elnino" ? null : await fetchLiveAt(site.lat, site.lon);
    setEntered({ key: Date.now(), zoneId: site.id, override: live ? applyHazard(live, site.id) : undefined, live: !!live });
    setLoading(false);
    setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth" }), 80);
  };
  const ev = site && EVENTS.find((e) => e.id === site.eventId);

  return (
    <main className="min-h-screen bg-void">
      <header className="flex items-center gap-4 border-b border-white/10 bg-[#0B0F19]/90 px-4 py-3">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-300 hover:text-white"><ArrowLeft className="h-4 w-4" /> Home</Link>
        <h1 className="font-semibold">Aftermath3D · Earth</h1>
        <Link href="/how-it-works" className="ml-auto text-sm text-cyan hover:underline">How it works</Link>
      </header>

      <div className="grid h-[72vh] min-h-[520px] lg:grid-cols-[1fr_380px]">
        <div className="relative"><EarthGlobe selectedId={site?.id ?? null} focus={focus} onPickSite={pick} onClickEarth={onEarth} />
          <p className="pointer-events-none absolute bottom-3 left-3 rounded bg-black/50 px-2 py-1 text-xs text-slate-300">Drag to spin · scroll to zoom · click anywhere or a glowing marker</p></div>
        <aside className="overflow-y-auto border-t border-white/10 bg-[#0B0F19]/95 p-4 lg:border-l lg:border-t-0">
          {site && ev ? (
            <div className="space-y-3">
              <span className="rounded-full border px-2 py-0.5 text-xs" style={{ borderColor: ev.accent, color: ev.accent }}>{ev.name} · {ev.year}</span>
              <h2 className="text-2xl font-bold leading-tight">{site.name}</h2>
              <p className="flex items-center gap-1 text-xs text-slate-400"><MapPin className="h-3 w-3" />{site.lat.toFixed(3)}°, {site.lon.toFixed(3)}°</p>
              <p className="text-slate-300">{site.blurb}</p>
              <button onClick={enter} disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan px-4 py-2.5 font-semibold text-[#041016] hover:bg-cyan-glow disabled:opacity-60">
                {loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Loading real addresses…</> : "Enter the neighborhood in 3D"}
              </button>
              <div>
                <p className="mb-1 text-xs text-slate-400">Other areas affected by {ev.name}</p>
                <div className="flex flex-wrap gap-1.5">{NEIGHBORHOODS.filter((n) => n.eventId === site.eventId && n.id !== site.id).map((n) => (
                  <button key={n.id} onClick={() => pick(n)} className="rounded-md bg-white/5 px-2.5 py-1 text-sm text-slate-300 hover:bg-white/10">{n.name}</button>))}</div>
              </div>
              <p className="rounded-lg border border-amber/40 bg-amber/10 p-2 text-xs text-amber">Damage levels and repair costs are modeled estimates, not inspections of any property. Addresses shown are real only when live OpenStreetMap data loads; otherwise they are block-level labels.</p>
            </div>
          ) : (
            <div className="space-y-3 text-slate-300">
              <h2 className="text-xl font-semibold">Pick a place on Earth</h2>
              <p>Click a glowing marker, or anywhere on the globe, to see the disaster that struck that community and walk its streets in 3D.</p>
              {miss && <p className="rounded-lg border border-white/15 p-2 text-sm text-slate-400">{miss}</p>}
              <ul className="space-y-1 text-sm">{EVENTS.map((e) => <li key={e.id} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: e.accent }} />{e.name} ({e.year})</li>)}</ul>
            </div>
          )}
        </aside>
      </div>

      <div ref={ref} className="mx-auto max-w-[1600px] px-3 pb-20 pt-6">
        {entered && (
          <div className="overflow-hidden rounded-2xl border border-cyan/40 bg-[#0B0F19]/90 shadow-cyanGlow">
            <p className={`px-4 py-2 text-sm ${entered.live ? "text-cyan" : "text-slate-400"}`}>{entered.live ? "Live OpenStreetMap footprints and mapped addresses loaded." : "Using the built-in block-level neighborhood model (connect the backend for real mapped addresses)."}</p>
            <ExplorerWorkspace key={entered.key} initialMode={site?.hazard === "elnino" ? "elnino" : "disaster"} initialZoneId={entered.zoneId} override={entered.override} />
          </div>
        )}
      </div>
    </main>
  );
}
