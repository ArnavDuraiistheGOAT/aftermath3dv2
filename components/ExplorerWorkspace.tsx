"use client";

import { useEffect, useMemo, useState } from "react";
import { Waves, Flame, Layers, ScanLine, Thermometer, Search } from "lucide-react";
import NeighborhoodScene3D, { ViewMode } from "@/components/NeighborhoodScene3D";
import TriageSidebar from "@/components/TriageSidebar";
import {
  DISASTER_ZONES, EL_NINO_ZONES, EVENTS, Neighborhood, customCityNeighborhood, getNeighborhood,
} from "@/data/neighborhoodPacks";
import { analyzeNeighborhood, fixFirst, summarize } from "@/lib/mlCostModel";
import { fetchLiveNeighborhood } from "@/lib/api";

type Mode = "disaster" | "elnino";

const VIEWS: { id: ViewMode; label: string; icon: typeof Layers }[] = [
  { id: "mesh", label: "Photorealistic 3D Mesh", icon: Layers },
  { id: "heatmap", label: "CV Damage Heatmap", icon: Thermometer },
  { id: "xray", label: "LiDAR Point-Cloud X-Ray", icon: ScanLine },
];

export default function ExplorerWorkspace({ initialMode = "disaster", tourStep, initialZoneId, override }: { initialMode?: Mode; tourStep?: number; initialZoneId?: string; override?: Neighborhood }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [eventId, setEventId] = useState(getNeighborhood(initialZoneId ?? "")?.eventId ?? "ian");
  const [zoneId, setZoneId] = useState(initialZoneId && getNeighborhood(initialZoneId)?.hazard !== "elnino" ? initialZoneId : "ian-fmb");
  const [elZoneId, setElZoneId] = useState(initialZoneId && getNeighborhood(initialZoneId)?.hazard === "elnino" ? initialZoneId : "en-brickell");
  const [custom, setCustom] = useState<Neighborhood | null>(null);
  const [cityInput, setCityInput] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("mesh");
  const [wipe, setWipe] = useState(100);
  const [surge, setSurge] = useState(1.5);
  const [rain, setRain] = useState(250);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cityStatus, setCityStatus] = useState("");

  // judge tour hooks: step 2 flips to X-Ray, step 3 is the live El Niño mode
  useEffect(() => {
    if (tourStep === 2) { setMode("disaster"); setViewMode("xray"); }
    if (tourStep === 3) { setMode("elnino"); setViewMode("heatmap"); setSurge(2.4); }
  }, [tourStep]);

  const nbhd: Neighborhood = (mode === "disaster" && override ? override : mode === "elnino" ? custom ?? getNeighborhood(elZoneId) : getNeighborhood(zoneId))!;
  const sim = useMemo(() => (mode === "elnino" ? fixFirst(nbhd, surge, rain) : null), [mode, nbhd, surge, rain]);
  const houses = sim?.houses ?? nbhd.houses;
  const analysis = useMemo(() => sim?.analysis ?? analyzeNeighborhood(nbhd), [sim, nbhd]);
  const kpis = useMemo(() => sim?.kpis ?? summarize(analysis), [sim, analysis]);
  const analysisMap = useMemo(() => new Map(analysis.map((a) => [a.house.id, a])), [analysis]);
  const topIds = sim ? sim.top.map((a) => a.house.id) : [];
  const t = mode === "elnino" ? 1 : wipe / 100;
  const waterLevel = mode === "elnino" ? surge * 0.45 + rain / 1500 : nbhd.layer.levelM;
  const event = EVENTS.find((e) => e.id === (mode === "elnino" ? "elnino" : eventId))!;
  const scenario = mode === "elnino" ? `El Niño 2026/27 simulation: +${surge.toFixed(1)} m surge, ${rain} mm rainfall` : `${event.name} (${event.year}) aftermath scan`;

  const pickZone = (id: string) => { setZoneId(id); setSelectedId(null); };
  const pickMode = (m: Mode) => { setMode(m); setSelectedId(null); setWipe(100); };

  return (
    <div className="flex flex-col">
      {/* control bar */}
      <div className="space-y-3 border-b border-white/10 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" className="flex rounded-lg border border-white/10 p-0.5">
            <button role="tab" aria-selected={mode === "disaster"} onClick={() => pickMode("disaster")} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm ${mode === "disaster" ? "bg-cyan text-[#041016] font-semibold" : "text-slate-300"}`}><Flame className="h-4 w-4" />Disaster replay</button>
            <button role="tab" aria-selected={mode === "elnino"} onClick={() => pickMode("elnino")} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm ${mode === "elnino" ? "bg-amber text-[#1a1203] font-semibold" : "text-slate-300"}`}><Waves className="h-4 w-4" />Live El Niño 2026/27</button>
          </div>
          <div className="ml-auto flex flex-wrap gap-1">
            {VIEWS.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setViewMode(id)} aria-pressed={viewMode === id}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs ${viewMode === id ? "border-cyan bg-cyan/15 text-cyan" : "border-white/10 text-slate-300 hover:border-white/30"}`}>
                <Icon className="h-3.5 w-3.5" />{label}
              </button>
            ))}
          </div>
        </div>

        {mode === "disaster" ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {EVENTS.filter((e) => e.hazard !== "elnino").map((e) => (
                <button key={e.id} onClick={() => { setEventId(e.id); pickZone(DISASTER_ZONES.find((z) => z.eventId === e.id)!.id); }}
                  className={`rounded-full border px-3 py-1 text-sm ${eventId === e.id ? "text-white" : "border-white/10 text-slate-400"}`}
                  style={eventId === e.id ? { borderColor: e.accent, background: e.accent + "22" } : undefined}>
                  {e.name} ({e.year})
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DISASTER_ZONES.filter((z) => z.eventId === eventId).map((z) => (
                <button key={z.id} onClick={() => pickZone(z.id)} className={`rounded-md px-3 py-1 text-sm ${zoneId === z.id ? "bg-white/15 text-white" : "bg-white/5 text-slate-400 hover:bg-white/10"}`}>{z.name}</button>
              ))}
            </div>
            <label className="flex items-center gap-3 text-sm">
              <span className="w-28 text-slate-400">Before Storm</span>
              <input type="range" min={0} max={100} value={wipe} onChange={(e) => setWipe(+e.target.value)} className="flex-1" aria-label="Before and after wipe" />
              <span className="w-28 text-right text-slate-300">After Impact · {wipe}%</span>
            </label>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {EL_NINO_ZONES.map((z) => (
                <button key={z.id} onClick={() => { setCustom(null); setElZoneId(z.id); setSelectedId(null); }}
                  className={`rounded-md px-3 py-1 text-sm ${!custom && elZoneId === z.id ? "bg-amber/20 text-amber" : "bg-white/5 text-slate-400 hover:bg-white/10"}`}>{z.name}</button>
              ))}
              <form className="ml-auto flex items-center gap-1" onSubmit={async (e) => {
                e.preventDefault();
                const name = cityInput.trim();
                if (!name) return;
                setCityStatus("Fetching live OpenStreetMap footprints…");
                const live = await fetchLiveNeighborhood(name);
                setCustom(live ?? customCityNeighborhood(name));
                setCityStatus(live ? `Live data: ${live.houses.length} real buildings (OpenStreetMap + elevation)` : "Backend unavailable: using synthetic grid");
                setSelectedId(null);
              }}>
                <div className="relative"><Search className="absolute left-2 top-2 h-4 w-4 text-slate-500" />
                  <input value={cityInput} onChange={(e) => setCityInput(e.target.value)} placeholder="Custom coastal city" aria-label="Custom city" className="w-48 rounded-md border border-white/10 bg-black/30 py-1.5 pl-8 pr-2 text-sm outline-none focus:border-amber" /></div>
                <button className="rounded-md bg-amber px-3 py-1.5 text-sm font-semibold text-[#1a1203]">Simulate</button>
              </form>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-3 text-sm"><span className="w-28 text-slate-400">Storm surge</span>
                <input type="range" min={0.5} max={3} step={0.1} value={surge} onChange={(e) => setSurge(+e.target.value)} className="flex-1" /><span className="w-14 text-right tabular-nums text-amber">+{surge.toFixed(1)} m</span></label>
              <label className="flex items-center gap-3 text-sm"><span className="w-28 text-slate-400">Rainfall</span>
                <input type="range" min={0} max={600} step={10} value={rain} onChange={(e) => setRain(+e.target.value)} className="flex-1" /><span className="w-14 text-right tabular-nums text-cyan">{rain} mm</span></label>
            </div>
            {cityStatus && <p className="text-xs text-cyan">{cityStatus}</p>}
            <p className="text-xs text-slate-500">Seaward rows take more surge. The Top 5 Fix-First homes recalculate as you drag.</p>
          </div>
        )}
        <p className="text-xs text-slate-400"><span className="font-medium text-slate-200">{nbhd.name}</span> — {nbhd.blurb}</p>
      </div>

      {/* 3D + sidebar */}
      <div className="grid h-[78vh] min-h-[560px] lg:grid-cols-[1fr_400px]">
        <div className="relative min-h-[320px]">
          <NeighborhoodScene3D key={nbhd.id} nbhd={nbhd} houses={houses} analysis={analysisMap} viewMode={viewMode} t={t}
            waterLevel={waterLevel} selectedId={selectedId} onSelect={setSelectedId} topIds={topIds} />
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-white/10 bg-black/50 px-2 py-1 text-xs text-slate-300">
            Drag to rotate · scroll to zoom · click a house
          </div>
        </div>
        <div className="min-h-0 border-t border-white/10 lg:border-l lg:border-t-0">
          <TriageSidebar nbhd={nbhd} analysis={analysis} kpis={kpis} selectedId={selectedId} onSelect={setSelectedId} scenario={scenario} topIds={topIds} />
        </div>
      </div>
    </div>
  );
}
