/**
 * Real road routing via the public OSRM demo server (free, no API key).
 * Falls back gracefully: callers keep using the Haversine estimate when this fails/offline.
 * For production traffic, host your own OSRM or switch to OpenRouteService / Mapbox.
 */
export interface RoadRoute {
  /** Polyline following real roads, as [lat, lng] pairs */
  points: Array<[number, number]>;
  distanceKm: number;
  durationMin: number;
  /** Per-leg road distance / time (same order as the input waypoints) */
  legs: Array<{ distanceKm: number; durationMin: number }>;
}

const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";
const cache = new Map<string, RoadRoute>();

export function routeKey(pts: ReadonlyArray<[number, number]>): string {
  return pts.map(([la, ln]) => `${la.toFixed(5)},${ln.toFixed(5)}`).join(";");
}

export async function fetchRoadRoute(
  waypoints: ReadonlyArray<[number, number]>,
  signal?: AbortSignal
): Promise<RoadRoute | null> {
  if (waypoints.length < 2 || waypoints.length > 60) return null;
  const key = routeKey(waypoints);
  const hit = cache.get(key);
  if (hit) return hit;

  const coords = waypoints.map(([la, ln]) => `${ln.toFixed(6)},${la.toFixed(6)}`).join(";");
  const url = `${OSRM_BASE}/${coords}?overview=full&geometries=geojson&steps=false`;

  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 9000);
  const onAbort = () => timeout.abort();
  signal?.addEventListener("abort", onAbort);

  try {
    const res = await fetch(url, { signal: timeout.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const r = data?.routes?.[0];
    if (data?.code !== "Ok" || !r?.geometry?.coordinates) return null;

    const route: RoadRoute = {
      points: (r.geometry.coordinates as Array<[number, number]>).map(([ln, la]) => [la, ln]),
      distanceKm: Number((r.distance / 1000).toFixed(2)),
      durationMin: Math.max(1, Math.round(r.duration / 60)),
      legs: ((r.legs ?? []) as Array<{ distance: number; duration: number }>).map((l) => ({
        distanceKm: Number((l.distance / 1000).toFixed(2)),
        durationMin: Math.max(1, Math.round(l.duration / 60)),
      })),
    };
    if (cache.size > 80) cache.clear();
    cache.set(key, route);
    return route;
  } catch {
    return null; // offline / blocked / timeout -> caller falls back to the estimate
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
