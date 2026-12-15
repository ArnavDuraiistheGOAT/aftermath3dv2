import type { Neighborhood } from "@/data/neighborhoodPacks";
import { HouseAnalysis, usd } from "@/lib/mlCostModel";

/** Client-side Insurance & FEMA evidence packet (jsPDF, no server round-trip). */
export async function exportEvidencePdf(n: Neighborhood, a: HouseAnalysis, scenario: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const h = a.house, d = h.damage;
  let y = 54;
  const line = (t: string, size = 11, bold = false, gap = 16) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size);
    doc.splitTextToSize(t, 500).forEach((s: string) => { doc.text(s, 56, y); y += gap; });
  };
  doc.setFillColor(6, 9, 19); doc.rect(0, 0, 612, 80, "F");
  doc.setTextColor(34, 211, 238); doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.text("AFTERMATH3D", 56, 48);
  doc.setTextColor(200, 210, 225); doc.setFontSize(10); doc.text("Insurance & FEMA Damage Evidence Packet", 56, 66);
  y = 112; doc.setTextColor(20, 24, 33);
  line(`${h.label} — ${n.name}`, 15, true, 22);
  line(`Scenario: ${scenario}   |   Generated: ${new Date().toLocaleString("en-US")}`, 9, false, 14);
  line(`Coordinates (zone centroid): ${n.lat.toFixed(4)}, ${n.lon.toFixed(4)}   |   Parcel ID: ${h.id}`, 9, false, 22);
  line("Property", 12, true);
  line(`${h.sqft.toLocaleString()} sq ft, ${h.stories} story, ${h.material} frame, built ${h.yearBuilt}, ground elevation ${h.elevationM} m, assessed value ${usd(h.valueUsd)}`, 10);
  y += 6; line("Computer-vision & LiDAR findings", 12, true);
  line(`Triage: ${a.tier} (urgency ${a.urgency}/100, fix-first rank #${a.rank} of this zone)`, 10);
  line(`Roof structure lost ${(d.roofLoss * 100).toFixed(0)}% | Wall/framing compromised ${(d.wallLoss * 100).toFixed(0)}% | Burn ${(d.burn * 100).toFixed(0)}%`, 10);
  line(`Interior flood depth ${d.floodDepthM.toFixed(2)} m | LiDAR ΔZ ${d.dzLossM.toFixed(2)} m | Debris ${d.debrisYd3} cubic yards`, 10);
  y += 6; line("Itemized ML repair estimate", 12, true);
  a.cost.lines.forEach((l) => line(`${l.label.padEnd(34, " ")}${usd(l.amount)}`, 10));
  y += 4; line(`Total predicted repair cost: ${usd(a.cost.total)}`, 13, true, 22);
  line(`Model: gradient-boosted regression, holdout accuracy ≈ ${(a.cost.confidence * 100).toFixed(0)}%. Regional labor index ${n.laborIndex.toFixed(2)}.`, 9);
  y += 10;
  line("This packet is a model-generated damage estimate to support triage and claim documentation. It is not a licensed adjuster's appraisal or a FEMA determination; verify on site before filing.", 8, false, 12);
  doc.save(`Aftermath3D-${h.id}.pdf`);
}
