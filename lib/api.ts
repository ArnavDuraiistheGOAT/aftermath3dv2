import type { Neighborhood } from "@/data/neighborhoodPacks";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");

async function get<T>(path: string, timeoutMs = 20000): Promise<T | null> {
  if (!API_URL) return null; // backend not configured → caller uses the precomputed packs
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API_URL}${path}`, { signal: ctl.signal });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Real OSM footprints + elevations for any city. Returns null on any failure (frontend falls back to synthetic). */
export const fetchLiveNeighborhood = (city: string) =>
  get<Neighborhood & { source: string }>(`/api/neighborhood?city=${encodeURIComponent(city)}`);

export interface ElNinoStatus { season: string; year: number; anomalyC: number; phase: string; strength: string }
export const fetchElNinoStatus = () => get<ElNinoStatus>("/api/elnino/status", 8000);

export const fetchLiveAt = (lat: number, lon: number) =>
  get<Neighborhood & { source: string }>(`/api/neighborhood?lat=${lat}&lon=${lon}&radius=200`);
