import { useEffect, useRef, useState } from "react";
import { fetchRoadRoute, RoadRoute, routeKey } from "../services/roadRouting";

export type RoadRouteStatus = "idle" | "loading" | "ready" | "unavailable";

/**
 * Fetches a real road route for the given waypoints. Re-fetches only when the waypoints change
 * meaningfully (rounded to ~1 m) and waits `debounceMs` so moving volunteers don't spam the server.
 */
export function useRoadRoute(
  waypoints: ReadonlyArray<[number, number]> | null,
  debounceMs = 600
): { route: RoadRoute | null; status: RoadRouteStatus } {
  const [route, setRoute] = useState<RoadRoute | null>(null);
  const [status, setStatus] = useState<RoadRouteStatus>("idle");
  const latest = useRef(waypoints);
  latest.current = waypoints;

  // Round to ~100 m for volunteers (they move constantly) to avoid a request every GPS tick
  const key = waypoints && waypoints.length >= 2 ? routeKey(waypoints.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000])) : "";

  useEffect(() => {
    const pts = latest.current;
    if (!key || !pts || pts.length < 2) {
      setRoute(null);
      setStatus("idle");
      return;
    }
    const ctrl = new AbortController();
    setStatus("loading");
    const t = setTimeout(async () => {
      const r = await fetchRoadRoute(pts, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setRoute(r);
      setStatus(r ? "ready" : "unavailable");
    }, debounceMs);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [key, debounceMs]);

  return { route, status };
}
