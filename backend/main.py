"""Aftermath3D backend — LiDAR ΔZ differencing, CV triage, OSM/NOAA ingestion, scikit-learn repair costs.
Run: uvicorn main:app --reload --port 8000
"""
from __future__ import annotations

import math, os, time
from typing import Any

import httpx
import numpy as np
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sklearn.ensemble import GradientBoostingRegressor

app = FastAPI(title="Aftermath3D API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "*").split(","), allow_methods=["*"], allow_headers=["*"])

UA = {"User-Agent": "Aftermath3D/1.0 (hackathon demo)"}
OVERPASS = os.getenv("OVERPASS_URL", "https://overpass-api.de/api/interpreter")
clip = lambda v, lo=0.0, hi=1.0: float(min(hi, max(lo, v)))

# ───────────────────────── schemas (mirror the frontend House type) ─────────────────────────
class Damage(BaseModel):
    roofLoss: float = 0; wallLoss: float = 0; floodDepthM: float = 0
    burn: float = 0; debrisYd3: float = 0; dzLossM: float = 0

class HouseIn(BaseModel):
    id: str; label: str = ""; x: float = 0; z: float = 0; w: float = 10; d: float = 10
    wallH: float = 3; roofRise: float = 2; rot: float = 0; stories: int = 1; roofType: str = "gable"
    material: str = "wood"; yearBuilt: int = 1990; sqft: float = 1800; elevationM: float = 1.5
    valueUsd: float = 400000; damage: Damage = Damage()

def finalize(h: HouseIn, roof: float, wall: float, flood: float, burn: float) -> Damage:
    debris = h.sqft * (0.004 * roof + 0.012 * wall + 0.006 * burn) + h.sqft * 0.0012 * min(flood, 3)
    dz = -(roof * h.roofRise + wall * h.wallH * 0.45 + burn * 0.35)
    return Damage(roofLoss=roof, wallLoss=wall, floodDepthM=round(flood, 2), burn=burn, debrisYd3=round(debris, 1), dzLossM=round(dz, 2))

# ───────────────────────── 1. LiDAR ΔZ point-cloud differencing ─────────────────────────
def rasterize_dsm(pts: np.ndarray, cell: float, origin: tuple[float, float], shape: tuple[int, int]) -> np.ndarray:
    """Max-Z digital surface model from an (N,3) array of x,y(elevation),z points."""
    grid = np.full(shape, -np.inf)
    ix = np.floor((pts[:, 0] - origin[0]) / cell).astype(int)
    iz = np.floor((pts[:, 2] - origin[1]) / cell).astype(int)
    ok = (ix >= 0) & (ix < shape[1]) & (iz >= 0) & (iz < shape[0])
    np.maximum.at(grid, (iz[ok], ix[ok]), pts[ok, 1])
    grid[np.isinf(grid)] = np.nan
    return grid

class Footprint(BaseModel):
    id: str; x: float; z: float; w: float; d: float; roofRise: float = 2.0

class LidarDiffIn(BaseModel):
    before: list[list[float]] = Field(..., description="[[x, elevation, z], ...] pre-event")
    after: list[list[float]] = Field(..., description="[[x, elevation, z], ...] post-event")
    footprints: list[Footprint]
    cell: float = 0.75

def lidar_diff(before: np.ndarray, after: np.ndarray, fps: list[Footprint], cell: float) -> dict[str, Any]:
    allp = np.vstack([before, after])
    origin = (float(allp[:, 0].min()), float(allp[:, 2].min()))
    shape = (int((allp[:, 2].max() - origin[1]) / cell) + 1, int((allp[:, 0].max() - origin[0]) / cell) + 1)
    dz = rasterize_dsm(after, cell, origin, shape) - rasterize_dsm(before, cell, origin, shape)
    xs = origin[0] + (np.arange(shape[1]) + 0.5) * cell
    zs = origin[1] + (np.arange(shape[0]) + 0.5) * cell
    out = []
    for f in fps:
        m = (np.abs(zs[:, None] - f.z) <= f.d / 2) & (np.abs(xs[None, :] - f.x) <= f.w / 2)
        vals = dz[m]; vals = vals[~np.isnan(vals)]
        if vals.size == 0:
            out.append({"id": f.id, "cells": 0, "dzLossM": 0, "roofLoss": 0, "volumeLossM3": 0}); continue
        lost = vals < -0.3
        depth = float((-vals[lost]).mean()) if lost.any() else 0.0
        out.append({
            "id": f.id, "cells": int(vals.size), "dzLossM": round(float(vals.mean()), 2),
            "p05DzM": round(float(np.percentile(vals, 5)), 2),
            "roofLoss": round(clip(float(lost.mean()) * min(1.0, depth / max(f.roofRise, 0.5))), 3),
            "volumeLossM3": round(float(np.minimum(vals, 0).sum() * cell * cell), 1),
        })
    return {"cell": cell, "gridShape": list(shape), "footprints": out}

def synthetic_scan(fp: Footprint, collapse: float, seed: int = 7) -> tuple[np.ndarray, np.ndarray]:
    """Gable-roof point cloud before/after; back half sags by `collapse`·rise."""
    rng = np.random.default_rng(seed)
    n = 6000
    x = rng.uniform(fp.x - fp.w / 2 - 3, fp.x + fp.w / 2 + 3, n); z = rng.uniform(fp.z - fp.d / 2 - 3, fp.z + fp.d / 2 + 3, n)
    inside = (np.abs(x - fp.x) <= fp.w / 2) & (np.abs(z - fp.z) <= fp.d / 2)
    roof = 3.0 + fp.roofRise * (1 - np.abs(x - fp.x) / (fp.w / 2))
    before = np.where(inside, roof, 0.0) + rng.normal(0, 0.03, n)
    after = before - np.where(inside & (z > fp.z), fp.roofRise * collapse * 0.9, 0.0)
    return np.c_[x, before, z], np.c_[x, after, z]

@app.post("/api/lidar/diff")
def api_lidar_diff(body: LidarDiffIn):
    if len(body.before) < 10 or len(body.after) < 10:
        raise HTTPException(422, "Need at least 10 points per cloud")
    return lidar_diff(np.array(body.before, float), np.array(body.after, float), body.footprints, body.cell)

@app.get("/api/lidar/demo")
def api_lidar_demo(collapse: float = Query(0.6, ge=0, le=1)):
    fp = Footprint(id="demo", x=0, z=0, w=11, d=9, roofRise=2.6)
    b, a = synthetic_scan(fp, collapse)
    return lidar_diff(b, a, [fp], 0.75)

# ───────────────────────── 2. ML repair cost (scikit-learn GBR) ─────────────────────────
FEATURES = ["sqft", "stories", "roofLoss", "wallLoss", "floodDepthM", "burn", "debrisYd3", "laborIndex", "masonry"]

def features(h: HouseIn, labor: float) -> list[float]:
    d = h.damage
    return [h.sqft, h.stories, d.roofLoss, d.wallLoss, d.floodDepthM, d.burn, d.debrisYd3, labor, 1.0 if h.material in ("masonry", "concrete") else 0.0]

def physics_lines(h: HouseIn, labor: float) -> dict[str, float]:
    d = h.damage
    roof_area = h.sqft / h.stories * 1.25
    mas = 1.15 if h.material in ("masonry", "concrete") else 1.0
    roof = roof_area * d.roofLoss * 16
    framing = h.sqft * d.wallLoss * 58 * mas + h.sqft * d.burn * 40
    interior = h.sqft * min(1, 0.25 + d.floodDepthM * 0.35) * 45 if d.floodDepthM > 0.05 else 0.0
    debris = d.debrisYd3 * 68
    return {"roof": roof, "framing": framing, "interior": interior, "debris": debris, "labor": (roof + framing + interior + debris) * (labor - 1)}

class CostModel:
    def __init__(self):
        rng = np.random.default_rng(42)
        def sample(n):
            X, y = [], []
            for _ in range(n):
                stories = 2 if rng.random() < 0.4 else 1
                sqft = float(rng.integers(1100, 4500)); kind = rng.random()
                h = HouseIn(id="s", sqft=sqft, stories=stories, wallH=2.8 * stories, material="masonry" if rng.random() < 0.5 else "wood")
                roof = 0 if rng.random() < 0.15 else rng.random(); wall = 0 if rng.random() < 0.3 else rng.random() * 0.9
                flood = rng.random() * 3.5 if kind < 0.45 else 0.0; burn = rng.random() if kind > 0.8 else 0.0
                h.damage = finalize(h, roof, wall, flood, burn); labor = 0.9 + rng.random() * 0.65
                X.append(features(h, labor)); y.append(sum(physics_lines(h, labor).values()) * (1 + (rng.random() - 0.5) * 0.12))
            return np.array(X), np.array(y)
        Xtr, ytr = sample(1400); Xte, yte = sample(300)
        self.model = GradientBoostingRegressor(n_estimators=150, max_depth=3, learning_rate=0.1, random_state=42).fit(Xtr, ytr)
        keep = yte > 2000
        self.mape = float(np.mean(np.abs(self.model.predict(Xte[keep]) - yte[keep]) / yte[keep]))

    def predict(self, h: HouseIn, labor: float) -> dict[str, Any]:
        phys = physics_lines(h, labor); truth = sum(phys.values())
        raw = max(0.0, float(self.model.predict([features(h, labor)])[0]))
        total = 0 if truth < 1 else round(raw / 50) * 50
        k = 0 if truth < 1 else total / truth
        names = {"roof": "Roof Reconstruction", "framing": "Structural Framing", "interior": "Flood/Interior Remediation", "debris": "Debris Removal", "labor": "Regional Labor Index"}
        return {"total": total, "confidence": round(1 - self.mape, 3), "lines": [{"key": key, "label": names[key], "amount": round(v * k)} for key, v in phys.items()]}

COST = CostModel()

# ───────────────────────── 3. CV triage + El Niño simulation ─────────────────────────
def urgency(h: HouseIn) -> int:
    d = h.damage
    s = d.roofLoss * 0.3 + d.wallLoss * 0.28 + min(1, d.floodDepthM / 2.5) * 0.16 + d.burn * 0.14 + min(1, abs(d.dzLossM) / 3.5) * 0.12
    s += (0.04 if d.roofLoss > 0.45 else 0) + (0.03 if h.stories > 1 and d.wallLoss > 0.4 else 0) + (0.02 if h.yearBuilt < 1980 else 0)
    return round(min(1, s) * 100)

def tier(u: int) -> str:
    return "CRITICAL" if u >= 75 else "SEVERE" if u >= 55 else "MODERATE" if u >= 30 else "MINOR" if u >= 8 else "INTACT"

def triage(houses: list[HouseIn], labor: float) -> list[dict[str, Any]]:
    rows = [{"id": h.id, "urgency": (u := urgency(h)), "tier": tier(u), "cost": COST.predict(h, labor), "house": h.model_dump()} for h in houses]
    rows.sort(key=lambda r: (-r["urgency"], -r["cost"]["total"]))
    for i, r in enumerate(rows): r["rank"] = i + 1
    return rows

class TriageIn(BaseModel):
    houses: list[HouseIn]; laborIndex: float = 1.1

@app.post("/api/triage")
def api_triage(body: TriageIn):
    rows = triage(body.houses, body.laborIndex)
    return {"analysis": rows, "kpis": {"totalCost": sum(r["cost"]["total"] for r in rows), "criticalCount": sum(r["tier"] == "CRITICAL" for r in rows),
            "debrisYd3": round(sum(r["house"]["damage"]["debrisYd3"] for r in rows))}}

class ElNinoIn(BaseModel):
    houses: list[HouseIn]; size: float = 60; laborIndex: float = 1.2
    surgeM: float = Field(1.5, ge=0, le=6); rainfallMm: float = Field(250, ge=0, le=1500); windKts: float = 55; top: int = 5

@app.post("/api/elnino/simulate")
def api_elnino_simulate(b: ElNinoIn):
    sim = []
    for h in b.houses:
        expo = 0.55 + 0.45 * ((h.z / b.size) * 0.5 + 0.5)
        rain_depth = b.rainfallMm / 1000 * 0.9 * (1.2 if h.elevationM < 2 else 0.6)
        flood = max(0.0, b.surgeM * expo + rain_depth - h.elevationM)
        old = 1.15 if h.yearBuilt < 1980 else 1.0; wind = max(0.0, (b.windKts - 40) / 80)
        h2 = h.model_copy(); h2.damage = finalize(h, clip(wind * 0.9 * old), clip(flood * 0.1 * old + wind * 0.25 - 0.03), flood, 0.0)
        sim.append(h2)
    rows = triage(sim, b.laborIndex)
    return {"top": rows[: b.top], "analysis": rows, "totalCost": sum(r["cost"]["total"] for r in rows)}

# ───────────────────────── 4. OpenStreetMap Overpass + elevation + geocoding ─────────────────────────
_cache: dict[str, tuple[float, Any]] = {}
def cached(key: str, ttl: int = 3600):
    hit = _cache.get(key)
    return hit[1] if hit and time.time() - hit[0] < ttl else None

async def geocode(city: str) -> tuple[float, float, str]:
    async with httpx.AsyncClient(timeout=10, headers=UA) as c:
        r = await c.get("https://geocoding-api.open-meteo.com/v1/search", params={"name": city, "count": 1})
    res = (r.json().get("results") or [None])[0]
    if not res: raise HTTPException(404, f"Could not find '{city}'")
    return res["latitude"], res["longitude"], f'{res["name"]}, {res.get("admin1", res.get("country", ""))}'

async def fetch_buildings(lat: float, lon: float, radius: int) -> list[dict]:
    q = f'[out:json][timeout:20];way["building"](around:{radius},{lat},{lon});out tags geom 120;'
    async with httpx.AsyncClient(timeout=25, headers=UA) as c:
        r = await c.post(OVERPASS, data={"data": q})
    if r.status_code != 200: raise HTTPException(502, f"Overpass returned {r.status_code}")
    return r.json().get("elements", [])

def to_house(el: dict, lat0: float, lon0: float, i: int) -> HouseIn | None:
    g = el.get("geometry") or []
    if len(g) < 4: return None
    kx, kz = 111320 * math.cos(math.radians(lat0)), 110574
    pts = np.array([[(p["lon"] - lon0) * kx, -(p["lat"] - lat0) * kz] for p in g[:-1]])
    edges = np.roll(pts, -1, axis=0) - pts
    lens = np.hypot(edges[:, 0], edges[:, 1]); a = float(math.atan2(edges[lens.argmax(), 1], edges[lens.argmax(), 0]))
    c, s = math.cos(-a), math.sin(-a)
    loc = pts @ np.array([[c, -s], [s, c]]).T
    w, d = (loc.max(0) - loc.min(0)); w, d = float(np.clip(w, 5, 40)), float(np.clip(d, 5, 40))
    cx, cz = pts.mean(0); tags = el.get("tags", {})
    rng = np.random.default_rng(el["id"] % (2**32))
    stories = int(tags["building:levels"]) if str(tags.get("building:levels", "")).isdigit() else int(rng.choice([1, 1, 2]))
    stories = max(1, min(stories, 4)); mat = tags.get("building:material", "wood")
    mat = mat if mat in ("wood", "masonry", "concrete", "steel") else ("masonry" if mat in ("brick", "stone") else "wood")
    year = int(str(tags.get("start_date", ""))[:4]) if str(tags.get("start_date", ""))[:4].isdigit() else int(rng.integers(1960, 2012))
    addr = f'{tags.get("addr:housenumber", int(rng.integers(100, 980)))} {tags.get("addr:street", "Unnamed St")}'
    sqft = round(w * d * 10.764 * stories / 10) * 10
    return HouseIn(id=f"osm-{el['id']}", label=addr, x=float(cx), z=float(cz), w=w, d=d, wallH=2.8 * stories, roofRise=round(1.5 + float(rng.random()), 1),
                   rot=-a, stories=stories, roofType="gable" if rng.random() < 0.6 else "hip", material=mat, yearBuilt=year, sqft=float(sqft), elevationM=1.5, valueUsd=float(sqft * 380))

async def elevations(lat: float, lon: float, houses: list[HouseIn]) -> None:
    kx, kz = 111320 * math.cos(math.radians(lat)), 110574
    lats = [lat - h.z / kz for h in houses]; lons = [lon + h.x / kx for h in houses]
    async with httpx.AsyncClient(timeout=10, headers=UA) as c:
        r = await c.get("https://api.open-meteo.com/v1/elevation", params={"latitude": ",".join(f"{v:.5f}" for v in lats), "longitude": ",".join(f"{v:.5f}" for v in lons)})
    if r.status_code == 200:
        el = r.json().get("elevation", []); base = min(el) if el else 0
        for h, e in zip(houses, el): h.elevationM = round(max(0.2, float(e) - base + 0.6), 2)  # relative to local low point

@app.get("/api/neighborhood")
async def api_neighborhood(city: str | None = None, lat: float | None = None, lon: float | None = None, radius: int = 180):
    """Real OSM footprints → frontend `Neighborhood` JSON (zero-damage baseline for the El Niño simulator)."""
    name = city or f"{lat},{lon}"
    if city: lat, lon, name = await geocode(city)
    if lat is None or lon is None: raise HTTPException(422, "Provide city or lat+lon")
    key = f"nb:{lat:.3f}:{lon:.3f}:{radius}"
    if (hit := cached(key)): return hit
    els = await fetch_buildings(lat, lon, radius)
    houses = [h for i, el in enumerate(els) if (h := to_house(el, lat, lon, i))]
    houses.sort(key=lambda h: h.x ** 2 + h.z ** 2); houses = houses[:24]
    if len(houses) < 6: raise HTTPException(404, "Too few mapped buildings here; try a denser area")
    await elevations(lat, lon, houses)
    for h in houses: h.damage = Damage()
    size = max(max(abs(h.x) + h.w for h in houses), max(abs(h.z) + h.d for h in houses)) + 14
    out = {"id": f"live-{name.lower().replace(' ', '-').replace(',', '')}", "name": name, "eventId": "elnino", "hazard": "elnino", "lat": lat, "lon": lon,
           "laborIndex": 1.15, "surgeM": 0, "blurb": f"{len(houses)} real OpenStreetMap footprints with open-meteo elevations.", "size": size,
           "houses": [h.model_dump() for h in houses], "roads": [], "trees": [], "layer": {"kind": "flood", "levelM": 0, "color": "#0891B2", "opacity": 0.5}, "source": "openstreetmap"}
    _cache[key] = (time.time(), out)
    return out

# ───────────────────────── 5. NOAA El Niño + NWS weather ─────────────────────────
@app.get("/api/elnino/status")
async def api_elnino_status():
    if (hit := cached("oni", 21600)): return hit
    async with httpx.AsyncClient(timeout=15, headers=UA) as c:
        r = await c.get("https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt")
    if r.status_code != 200: raise HTTPException(502, "NOAA CPC unavailable")
    rows = [l.split() for l in r.text.strip().splitlines()[1:] if len(l.split()) >= 4]
    seas, yr, _, anom = rows[-1][:4]; a = float(anom)
    phase = "El Niño" if a >= 0.5 else "La Niña" if a <= -0.5 else "Neutral"
    out = {"index": "Oceanic Niño Index (Niño 3.4, 3-month)", "season": seas, "year": int(yr), "anomalyC": a, "phase": phase,
           "strength": "strong" if abs(a) >= 1.5 else "moderate" if abs(a) >= 1.0 else "weak" if abs(a) >= 0.5 else "none", "source": "NOAA CPC"}
    _cache["oni"] = (time.time(), out)
    return out

@app.get("/api/weather")
async def api_weather(lat: float, lon: float):
    async with httpx.AsyncClient(timeout=12, headers=UA) as c:
        r = await c.get("https://api.weather.gov/alerts/active", params={"point": f"{lat},{lon}"})
    if r.status_code != 200: raise HTTPException(502, "NWS unavailable (US locations only)")
    alerts = [{"event": f["properties"]["event"], "severity": f["properties"]["severity"], "headline": f["properties"]["headline"]} for f in r.json().get("features", [])]
    return {"alerts": alerts, "source": "NWS"}

@app.get("/api/health")
def health():
    return {"status": "ok", "model": {"estimators": 150, "holdoutMAPEPercent": round(COST.mape * 100, 1), "features": FEATURES}}
