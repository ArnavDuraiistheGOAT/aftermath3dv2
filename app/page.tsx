"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { Play, Box, Square, Radio, Globe2, BookOpen } from "lucide-react";
import HeroBackgroundVideo from "@/components/HeroBackgroundVideo";
import HeroHouseDemo from "@/components/HeroHouseDemo";
import { getModel } from "@/lib/mlCostModel";

// Built in Phase 3. Contract: <ExplorerWorkspace initialMode="disaster" | "elnino" tourStep?: number />
const ExplorerWorkspace = dynamic(() => import("@/components/ExplorerWorkspace"), {
  ssr: false,
  loading: () => <div className="grid h-[70vh] place-items-center text-cyan">Loading 3D command center…</div>,
});

type Mode = "disaster" | "elnino";

const TICKER = "● LIVE EL NIÑO 2026/27 MONITOR: +1.8°C Pacific SST Anomaly • 14 Coastal Zones Flagged — Click to Simulate";

// ~30 s automated judge walkthrough
const TOUR = [
  { at: 0, secs: 7, caption: "Drag the wipe: the roof collapses, LiDAR ΔZ lights up, and the repair quote updates live." },
  { at: 7, secs: 7, caption: "Open the 3D Explorer: 12 real disaster zones, house by house, ranked by CV urgency." },
  { at: 14, secs: 8, caption: "Switch to LiDAR X-Ray to see where the scan shows height loss." },
  { at: 22, secs: 8, caption: "Live El Niño mode: raise storm surge and watch the Top 5 Fix-First homes change." },
] as const;

export default function Home() {
  const [wipe, setWipe] = useState(0);
  const [explorer, setExplorer] = useState<{ open: boolean; mode: Mode }>({ open: false, mode: "disaster" });
  const [tour, setTour] = useState<number | null>(null);
  const [tourClock, setTourClock] = useState(0);
  const explorerRef = useRef<HTMLElement>(null);
  const raf = useRef(0);

  const launch = useCallback((mode: Mode) => {
    setExplorer({ open: true, mode });
    setTimeout(() => explorerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }, []);

  const stopTour = useCallback(() => { cancelAnimationFrame(raf.current); setTour(null); setTourClock(0); }, []);

  const startTour = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setExplorer({ open: false, mode: "disaster" });
    setWipe(0);
    const t0 = performance.now();
    let step = -1;
    const frame = (now: number) => {
      const s = (now - t0) / 1000;
      setTourClock(s);
      const idx = TOUR.findIndex((x, i) => s >= x.at && (i === TOUR.length - 1 || s < TOUR[i + 1].at));
      if (s < 7) setWipe(Math.round(Math.min(100, s * 16)));
      if (idx !== step) {
        step = idx; setTour(idx);
        if (idx === 1) launch("disaster");
        if (idx === 3) launch("elnino");
      }
      if (s >= 30) return stopTour();
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  }, [launch, stopTour]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // pre-train the in-browser cost model while the hero is idle so the Explorer opens instantly
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const id = w.requestIdleCallback ? w.requestIdleCallback(() => getModel()) : window.setTimeout(() => getModel(), 1200);
    return () => { if (!w.requestIdleCallback) clearTimeout(id); };
  }, []);

  return (
    <main className="relative min-h-screen">
      <HeroBackgroundVideo />

      {/* live telemetry ticker */}
      <button
        onClick={() => launch("elnino")}
        className={`group relative block w-full overflow-hidden border-b border-amber/30 bg-[#0B0F19]/90 py-2 text-left text-sm backdrop-blur ${tour === 3 ? "ring-1 ring-amber" : ""}`}
        aria-label="Launch live El Niño simulation"
      >
        <div className="flex w-max animate-ticker whitespace-nowrap hover:[animation-play-state:paused]">
          {[0, 1].map((k) => (
            <span key={k} className="px-12 text-amber">
              <Radio className="mr-2 inline h-4 w-4 animate-pulseDot text-crimson" />
              {TICKER}
            </span>
          ))}
          {[2, 3].map((k) => (
            <span key={k} className="px-12 text-amber">{TICKER}</span>
          ))}
        </div>
      </button>

      {/* hero */}
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-14 lg:grid-cols-[1.05fr_1fr] lg:py-20">
        <div>
          <span className="inline-block rounded-full border border-cyan/50 bg-[#0B0F19]/90 px-3 py-1 text-xs font-medium tracking-wider text-cyan">
            AFTERMATH3D • LIDAR + ML DISASTER INTELLIGENCE
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
            See the Damage. Predict the Risk. Price the Recovery.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-300">
            Aftermath3D turns airborne LiDAR point clouds and 3D meshes into house-by-house disaster triage, real-time El Niño risk maps, and instant ML repair cost estimates.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              onClick={() => launch("disaster")}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan px-5 py-3 font-semibold text-[#041016] shadow-cyanGlow transition hover:bg-cyan-glow"
            >
              <Box className="h-5 w-5" /> Launch 3D Explorer
            </button>
            <button
              onClick={tour === null ? startTour : stopTour}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan/50 bg-[#0B0F19]/90 px-5 py-3 font-semibold text-cyan transition hover:border-cyan hover:shadow-cyanGlow"
            >
              {tour === null ? <><Play className="h-5 w-5" /> ▶ Watch 30-Sec Judge Guided Tour</> : <><Square className="h-5 w-5" /> Stop tour</>}
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            <Link href="/explore" className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#0B0F19]/90 px-4 py-2 text-slate-200 hover:border-cyan"><Globe2 className="h-4 w-4 text-cyan" /> Explore the globe</Link>
            <Link href="/how-it-works" className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#0B0F19]/90 px-4 py-2 text-slate-200 hover:border-cyan"><BookOpen className="h-4 w-4 text-cyan" /> How it works</Link>
          </div>
          <dl className="mt-10 grid max-w-lg grid-cols-3 gap-3 text-sm">
            {[["12", "disaster zones"], ["4", "major events"], ["3", "El Niño hot spots"]].map(([n, l]) => (
              <div key={l} className="rounded-lg border border-white/10 bg-[#0B0F19]/90 px-3 py-2">
                <dt className="text-2xl font-bold text-white">{n}</dt><dd className="text-slate-400">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
        <HeroHouseDemo value={wipe} onChange={setWipe} />
      </section>

      {/* explorer */}
      <section ref={explorerRef} id="explorer" className="mx-auto max-w-[1600px] px-3 pb-24">
        {explorer.open ? (
          <div className="overflow-hidden rounded-2xl border border-cyan/40 bg-[#0B0F19]/90 shadow-cyanGlow backdrop-blur-xl">
            <ExplorerWorkspace key={explorer.mode} initialMode={explorer.mode} tourStep={tour ?? undefined} />
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#0B0F19]/80 p-8 text-center backdrop-blur">
            <p className="text-slate-300">The full 3D command center loads on demand.</p>
            <button onClick={() => launch("disaster")} className="mt-3 text-cyan underline-offset-4 hover:underline">Launch 3D Explorer</button>
          </div>
        )}
      </section>

      {/* guided tour caption */}
      <AnimatePresence>
        {tour !== null && (
          <motion.div
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            className="fixed inset-x-0 bottom-5 z-50 mx-auto w-[min(640px,92vw)] rounded-xl border border-cyan/60 bg-[#0B0F19]/95 p-4 shadow-cyanGlow backdrop-blur-xl"
            role="status" aria-live="polite"
          >
            <p className="text-sm text-cyan">Judge tour · step {tour + 1} of {TOUR.length}</p>
            <p className="mt-1 text-slate-100">{TOUR[tour].caption}</p>
            <div className="mt-3 h-1 overflow-hidden rounded bg-white/10">
              <div className="h-full bg-cyan transition-[width] duration-150" style={{ width: `${Math.min(100, (tourClock / 30) * 100)}%` }} />
            </div>
            <button onClick={stopTour} className="mt-2 text-xs text-slate-400 hover:text-white">Stop tour</button>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
