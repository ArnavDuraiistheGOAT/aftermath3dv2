import Link from "next/link";

const STEPS = [
  ["1", "Scan", "Airborne LiDAR returns a 3D point cloud of a neighborhood before and after an event. Aftermath3D rasterizes each cloud into a surface model on a 0.75 m grid."],
  ["2", "Difference", "Subtracting the two surfaces gives ΔZ, the height each cell lost. Inside each building footprint we measure mean ΔZ, how much of the roof dropped, and volume lost."],
  ["3", "Triage", "A computer-vision style score from 0 to 100 blends roof loss, wall damage, flood depth, burn and ΔZ evidence, then ranks every house from CRITICAL to INTACT."],
  ["4", "Price", "A gradient-boosted regression model predicts the repair cost from square footage, damage fractions, debris and the regional labor index, split into five line items."],
  ["5", "Simulate", "In Live El Niño mode, raise storm surge and rainfall. Flood depth is recalculated per house from its elevation, and the Top 5 Fix-First homes update instantly."],
];
const SOURCES = [
  ["OpenStreetMap (Overpass)", "Real building footprints and any mapped house numbers and streets."],
  ["Open-Meteo", "Geocoding and ground elevation for flood depth."],
  ["NOAA Climate Prediction Center", "The Oceanic Niño Index for the El Niño status."],
  ["National Weather Service", "Active weather alerts for US locations."],
];

export default function HowItWorks() {
  return (
    <main className="mx-auto max-w-4xl px-5 py-12 text-slate-200">
      <Link href="/" className="text-sm text-cyan hover:underline">← Back to Aftermath3D</Link>
      <h1 className="mt-4 text-4xl font-bold tracking-tight">How Aftermath3D works</h1>
      <p className="mt-3 text-lg text-slate-300">From a LiDAR scan to a house-by-house repair quote in five steps.</p>

      <ol className="mt-8 space-y-3">
        {STEPS.map(([n, t, d]) => (
          <li key={n} className="flex gap-4 rounded-xl border border-cyan/30 bg-[#0B0F19]/90 p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cyan font-bold text-[#041016]">{n}</span>
            <div><h2 className="font-semibold">{t}</h2><p className="mt-1 text-slate-300">{d}</p></div>
          </li>
        ))}
      </ol>

      <h2 className="mt-12 text-2xl font-semibold">Using the globe</h2>
      <p className="mt-2 text-slate-300">Open <Link href="/explore" className="text-cyan hover:underline">Explore the globe</Link>, click a glowing marker or anywhere on Earth, and the nearest archived disaster opens with its story. Enter the neighborhood to see houses, flooding or ash, and the LiDAR X-Ray view.</p>

      <h2 className="mt-12 text-2xl font-semibold">Live data sources</h2>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {SOURCES.map(([n, d]) => <li key={n} className="rounded-lg border border-white/10 bg-black/30 p-3"><p className="font-medium">{n}</p><p className="text-sm text-slate-400">{d}</p></li>)}
      </ul>

      <section className="mt-12 rounded-xl border border-amber/50 bg-amber/10 p-5">
        <h2 className="text-xl font-semibold text-amber">What is real and what is modeled</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-200">
          <li>Disaster events, years and locations are real. House-level damage is simulated from hazard physics. No actual LiDAR scan or inspection is used.</li>
          <li>Real footprints and mapped addresses appear only when the backend reaches OpenStreetMap. Otherwise labels are real street names at block level.</li>
          <li>The cost model trains on synthetic data from our own formulas, with about 10% holdout error against those formulas. It is not calibrated to real claims.</li>
          <li>Treat every dollar figure and the exported PDF as a triage aid, not an adjuster appraisal or a FEMA determination.</li>
        </ul>
      </section>
    </main>
  );
}
