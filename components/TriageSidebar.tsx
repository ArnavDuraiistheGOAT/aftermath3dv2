"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileDown, Home, Siren, Trash2, DollarSign } from "lucide-react";
import type { Neighborhood } from "@/data/neighborhoodPacks";
import { HouseAnalysis, NeighborhoodKPIs, TIER_COLOR, compactUsd, usd } from "@/lib/mlCostModel";
import { exportEvidencePdf } from "@/lib/exportPdf";

type SortKey = "urgency" | "cost" | "debris";

export default function TriageSidebar({ nbhd, analysis, kpis, selectedId, onSelect, scenario, topIds }: {
  nbhd: Neighborhood; analysis: HouseAnalysis[]; kpis: NeighborhoodKPIs; selectedId: string | null;
  onSelect: (id: string) => void; scenario: string; topIds: string[];
}) {
  const [sort, setSort] = useState<SortKey>("urgency");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  const sorted = useMemo(() => {
    const key = { urgency: (a: HouseAnalysis) => a.urgency, cost: (a: HouseAnalysis) => a.cost.total, debris: (a: HouseAnalysis) => a.house.damage.debrisYd3 }[sort];
    return [...analysis].sort((a, b) => key(b) - key(a));
  }, [analysis, sort]);
  const sel = analysis.find((a) => a.house.id === selectedId);

  useEffect(() => {
    listRef.current?.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  const kpi = [
    { icon: DollarSign, label: "Total predicted repair", value: compactUsd(kpis.totalCost), tone: "text-cyan" },
    { icon: Siren, label: "Critical homes", value: `${kpis.criticalCount} / ${kpis.homes}`, tone: "text-crimson" },
    { icon: Trash2, label: "Debris volume", value: `${kpis.debrisYd3.toLocaleString()} yd³`, tone: "text-amber" },
  ];

  return (
    <aside className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-3">
      <div className="grid grid-cols-3 gap-2">
        {kpi.map(({ icon: Icon, label, value, tone }) => (
          <div key={label} className="rounded-lg border border-white/10 bg-black/30 p-2">
            <Icon className={`h-4 w-4 ${tone}`} />
            <div className={`mt-1 text-lg font-bold leading-tight tabular-nums ${tone}`}>{value}</div>
            <div className="text-[11px] leading-tight text-slate-400">{label}</div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Fix-first triage list</span>
        <div role="group" aria-label="Sort" className="flex gap-1">
          {(["urgency", "cost", "debris"] as SortKey[]).map((k) => (
            <button key={k} onClick={() => setSort(k)} className={`rounded px-2 py-1 ${sort === k ? "bg-cyan text-[#041016]" : "bg-white/5 hover:bg-white/10"}`}>
              {k === "urgency" ? "Urgency" : k === "cost" ? "Cost" : "Debris"}
            </button>
          ))}
        </div>
      </div>

      <ul ref={listRef} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
        {sorted.map((a) => (
          <li key={a.house.id} data-id={a.house.id}>
            <button
              onClick={() => onSelect(a.house.id)}
              className={`w-full rounded-lg border p-2 text-left transition ${a.house.id === selectedId ? "border-cyan bg-cyan/10 shadow-cyanGlow" : "border-white/10 bg-black/25 hover:border-white/30"}`}
            >
              <div className="flex items-center gap-2">
                <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${topIds.includes(a.house.id) ? "bg-crimson text-white" : "bg-white/10 text-slate-300"}`}>{a.rank}</span>
                <span className="flex-1 truncate text-sm font-medium">{a.house.label}</span>
                <span className="text-sm font-semibold tabular-nums">{compactUsd(a.cost.total)}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded bg-white/10">
                  <div className="h-full" style={{ width: `${a.urgency}%`, background: TIER_COLOR[a.tier] }} />
                </div>
                <span className="w-24 text-right text-[11px]" style={{ color: TIER_COLOR[a.tier] }}>{a.tier} · {a.urgency}</span>
              </div>
            </button>
          </li>
        ))}
      </ul>

      {sel ? (
        <section className="rounded-xl border border-cyan/40 bg-black/40 p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 font-semibold"><Home className="h-4 w-4 text-cyan" />{sel.house.label}</h3>
              <p className="text-xs text-slate-400">{sel.house.sqft.toLocaleString()} sq ft · {sel.house.material} · built {sel.house.yearBuilt} · ΔZ {sel.house.damage.dzLossM.toFixed(1)} m</p>
            </div>
            <span className="rounded px-2 py-0.5 text-xs font-bold" style={{ background: TIER_COLOR[sel.tier] + "33", color: TIER_COLOR[sel.tier] }}>{sel.tier}</span>
          </div>
          <ul className="mt-2 space-y-1 text-sm">
            {sel.cost.lines.map((l) => (
              <li key={l.key} className="flex items-center gap-2">
                <span className="w-44 truncate text-slate-300">{l.label}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded bg-white/10"><div className="h-full bg-cyan" style={{ width: `${sel.cost.total ? (Math.max(0, l.amount) / sel.cost.total) * 100 : 0}%` }} /></div>
                <span className="w-20 text-right tabular-nums">{usd(l.amount)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
            <span className="text-slate-400">ML repair quote</span>
            <span className="text-xl font-bold text-cyan tabular-nums">{usd(sel.cost.total)}</span>
          </div>
          <button
            disabled={busy}
            onClick={async () => { setBusy(true); try { await exportEvidencePdf(nbhd, sel, scenario); } finally { setBusy(false); } }}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-amber px-3 py-2 text-sm font-semibold text-[#1a1203] hover:brightness-110 disabled:opacity-60"
          >
            <FileDown className="h-4 w-4" /> {busy ? "Building PDF…" : "Export Insurance & FEMA Evidence PDF"}
          </button>
        </section>
      ) : (
        <p className="rounded-lg border border-dashed border-white/15 p-3 text-center text-sm text-slate-400">Select a house in the list or the 3D view to see its itemized cost.</p>
      )}
    </aside>
  );
}
