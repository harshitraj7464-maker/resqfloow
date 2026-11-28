import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, ExternalLink, Eye, MapPin, X } from "lucide-react";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: "emergency" | "volunteer" | "simulated_volunteer" | "other_emergency" | "warehouse" | "route_stop";
  severity?: string;
  stopNumber?: number;
  onClick?: () => void;
}

export interface MapPolyline {
  id: string;
  points: Array<[number, number]>;
  color?: string;
  dashed?: boolean;
  weight?: number;
  opacity?: number;
}

interface EmergencyMapProps {
  centerLat?: number | null;
  centerLng?: number | null;
  markers: MapMarker[];
  polylines?: MapPolyline[];
  heightClass?: string;
  showGoogleMapsFallback?: boolean;
  destinationLat?: number | null;
  destinationLng?: number | null;
  autoFitOnce?: boolean;
}

interface TrackedMarkerEntry {
  marker: L.CircleMarker;
  halo?: L.CircleMarker;
  lat: number;
  lng: number;
  animRaf?: number;
  onClick?: () => void;
}

/* ------------------------------------------------------------------ */
/* Base map layers (no API key needed)                                 */
/* ------------------------------------------------------------------ */
const ATTR_OSM =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';
const ATTR_CARTO = `${ATTR_OSM} &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>`;
const ATTR_ESRI = "Tiles &copy; Esri &mdash; Maxar, Earthstar Geographics";

type LayerKey = "dark" | "streets" | "satellite";

const LAYER_LABELS: Record<LayerKey, string> = {
  dark: "Dark",
  streets: "Streets",
  satellite: "Satellite",
};

const TILE_COMMON: L.TileLayerOptions = {
  maxZoom: 19,
  // Smoothness: don't re-request tiles mid-zoom-animation, keep a bigger buffer around the view.
  updateWhenZooming: false,
  updateWhenIdle: true,
  keepBuffer: 4,
};

function buildBaseLayer(key: LayerKey): L.Layer {
  if (key === "satellite") {
    const imagery = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { ...TILE_COMMON, attribution: ATTR_ESRI }
    );
    const labels = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      { ...TILE_COMMON }
    );
    return L.layerGroup([imagery, labels]);
  }
  if (key === "streets") {
    return L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      ...TILE_COMMON,
      subdomains: "abcd",
      attribution: ATTR_CARTO,
    });
  }
  return L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    ...TILE_COMMON,
    subdomains: "abcd",
    attribution: ATTR_CARTO,
  });
}

function readSavedLayer(): LayerKey {
  try {
    const v = localStorage.getItem("rf_map_layer");
    if (v === "dark" || v === "streets" || v === "satellite") return v;
  } catch {
    /* ignore */
  }
  return "dark";
}

function streetViewEmbedUrl(lat: number, lng: number): string {
  return `https://maps.google.com/maps?q=&layer=c&cbll=${lat},${lng}&cbp=12,0,0,0,0&source=embed&output=svembed`;
}

function streetViewOpenUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;
}

function markerColor(m: MapMarker): string {
  switch (m.kind) {
    case "emergency":
      return "#ef4444";
    case "volunteer":
      return "#10b981";
    case "simulated_volunteer":
      return "#a78bfa";
    case "warehouse":
      return "#f59e0b";
    case "route_stop":
      return "#22d3ee";
    default:
      return m.severity === "CRITICAL" ? "#ef4444" : m.severity === "HIGH" ? "#fb923c" : "#60a5fa";
  }
}

export default function EmergencyMap({
  centerLat,
  centerLng,
  markers,
  polylines = [],
  heightClass = "h-64 sm:h-72",
  showGoogleMapsFallback = true,
  destinationLat,
  destinationLng,
  autoFitOnce = false,
}: EmergencyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.Layer | null>(null);
  const lineLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const svLayerRef = useRef<L.LayerGroup | null>(null);
  const trackedRef = useRef<Map<string, TrackedMarkerEntry>>(new Map());
  const didInitialFitRef = useRef(false);
  const userMovedRef = useRef(false);
  const lastIdsRef = useRef("");

  const [layer, setLayer] = useState<LayerKey>(readSavedLayer);
  const [svOpen, setSvOpen] = useState(false);
  const [svPoint, setSvPoint] = useState<{ lat: number; lng: number } | null>(null);

  // Latest props kept in refs so Leaflet effects only re-run when the *content* really changes
  // (parents pass brand-new arrays on every render, which previously reset zoom/pan constantly).
  const markersRef = useRef<MapMarker[]>(markers);
  markersRef.current = markers;
  const polylinesRef = useRef<MapPolyline[]>(polylines);
  polylinesRef.current = polylines;
  const svOpenRef = useRef(false);
  svOpenRef.current = svOpen;
  const layerInitRef = useRef<LayerKey>(layer);
  const appliedLayerRef = useRef<LayerKey>(layer);

  const validMarkers = markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
  const markerSig = validMarkers
    .map((m) => `${m.id}|${m.lat}|${m.lng}|${m.label}|${m.kind}|${m.severity ?? ""}|${m.stopNumber ?? ""}`)
    .join(";");
  const lineSig = polylines
    .map(
      (p) =>
        `${p.id}|${p.color ?? ""}|${p.dashed ? 1 : 0}|${p.weight ?? ""}|${p.opacity ?? ""}|${p.points
          .map((pt) => `${pt[0]},${pt[1]}`)
          .join(">")}`
    )
    .join(";");

  /* ---------------------------- map init ---------------------------- */
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const first = markersRef.current.find((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
    const initialLat = centerLat ?? first?.lat ?? 28.6139;
    const initialLng = centerLng ?? first?.lng ?? 77.209;

    const map = L.map(el, {
      zoomControl: false,
      attributionControl: true,
      preferCanvas: true,
      zoomSnap: 0.5,
      zoomDelta: 1,
      wheelPxPerZoomLevel: 120,
      wheelDebounceTime: 40,
      maxZoom: 19,
      minZoom: 3,
      inertia: true,
      zoomAnimation: true,
      markerZoomAnimation: true,
      fadeAnimation: true,
    }).setView([initialLat, initialLng], 13);

    L.control.zoom({ position: "bottomleft" }).addTo(map);

    const base = buildBaseLayer(layerInitRef.current);
    base.addTo(map);
    baseLayerRef.current = base;

    lineLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    svLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    // Once the person pans/zooms themselves, stop auto-fitting so the map never "fights" them.
    const markUserMoved = () => {
      userMovedRef.current = true;
    };
    map.on("dragstart", markUserMoved);
    map.on("dblclick", markUserMoved);
    el.addEventListener("wheel", markUserMoved, { passive: true });
    el.addEventListener("touchstart", markUserMoved, { passive: true });
    const onZoomBtn = (e: Event) => {
      if ((e.target as HTMLElement | null)?.closest?.(".leaflet-control-zoom")) markUserMoved();
    };
    el.addEventListener("click", onZoomBtn);

    // Street View: click anywhere on the map to drop the viewpoint
    map.on("click", (e: L.LeafletMouseEvent) => {
      if (svOpenRef.current) setSvPoint({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    // Resize handling without re-running on every render
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => map.invalidateSize({ animate: false }));
    });
    ro.observe(el);

    const tracked = trackedRef.current;
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      el.removeEventListener("wheel", markUserMoved);
      el.removeEventListener("touchstart", markUserMoved);
      el.removeEventListener("click", onZoomBtn);
      tracked.forEach((entry) => {
        if (entry.animRaf) cancelAnimationFrame(entry.animRaf);
      });
      tracked.clear();
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      lineLayerRef.current = null;
      markerLayerRef.current = null;
      svLayerRef.current = null;
      didInitialFitRef.current = false;
      userMovedRef.current = false;
      lastIdsRef.current = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------- base layer switch ------------------------ */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || appliedLayerRef.current === layer) return;
    appliedLayerRef.current = layer;
    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);
    const next = buildBaseLayer(layer);
    next.addTo(map);
    // keep base underneath markers/lines
    if (next instanceof L.TileLayer) next.bringToBack();
    baseLayerRef.current = next;
    try {
      localStorage.setItem("rf_map_layer", layer);
    } catch {
      /* ignore */
    }
  }, [layer]);

  /* ----------------------------- polylines ---------------------------- */
  useEffect(() => {
    const lineGroup = lineLayerRef.current;
    if (!lineGroup) return;
    lineGroup.clearLayers();
    for (const pl of polylinesRef.current) {
      if (pl.points.length < 2) continue;
      L.polyline(pl.points, {
        color: pl.color ?? "#3b82f6",
        weight: pl.weight ?? 4,
        opacity: pl.opacity ?? 0.9,
        dashArray: pl.dashed ? "8 8" : undefined,
        lineJoin: "round",
        lineCap: "round",
        interactive: false,
      }).addTo(lineGroup);
    }
  }, [lineSig]);

  /* ------------------------------ markers ----------------------------- */
  useEffect(() => {
    const map = mapRef.current;
    const group = markerLayerRef.current;
    if (!map || !group) return;

    const current = markersRef.current.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
    const activeIds = new Set(current.map((m) => m.id));

    trackedRef.current.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        if (entry.animRaf) cancelAnimationFrame(entry.animRaf);
        group.removeLayer(entry.marker);
        if (entry.halo) group.removeLayer(entry.halo);
        trackedRef.current.delete(id);
      }
    });

    for (const m of current) {
      const color = markerColor(m);
      const radius = m.kind === "emergency" ? 10 : m.kind === "volunteer" || m.kind === "simulated_volunteer" ? 9 : 7;
      const labelText = m.stopNumber != null ? `#${m.stopNumber} · ${m.label}` : m.label;

      const existing = trackedRef.current.get(m.id);
      if (existing) {
        existing.onClick = m.onClick;
        existing.marker.setTooltipContent(labelText);
        existing.marker.setStyle({ fillColor: color });

        if (existing.lat !== m.lat || existing.lng !== m.lng) {
          if (existing.animRaf) cancelAnimationFrame(existing.animRaf);
          const startLat = existing.lat;
          const startLng = existing.lng;
          const endLat = m.lat;
          const endLng = m.lng;
          const startTime = performance.now();
          const duration = 850;

          const animate = (now: number) => {
            const t = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            const curLat = startLat + (endLat - startLat) * eased;
            const curLng = startLng + (endLng - startLng) * eased;
            existing.marker.setLatLng([curLat, curLng]);
            existing.halo?.setLatLng([curLat, curLng]);
            existing.lat = curLat;
            existing.lng = curLng;
            existing.animRaf = t < 1 ? requestAnimationFrame(animate) : undefined;
          };
          existing.animRaf = requestAnimationFrame(animate);
        }
        continue;
      }

      const marker = L.circleMarker([m.lat, m.lng], {
        radius,
        color: m.kind === "simulated_volunteer" ? "#ede9fe" : "#ffffff",
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.95,
        bubblingMouseEvents: false,
      });

      marker.bindTooltip(labelText, {
        permanent:
          m.kind === "emergency" ||
          m.kind === "volunteer" ||
          m.kind === "simulated_volunteer" ||
          m.kind === "route_stop",
        direction: "top",
        offset: [0, -8],
        className: "rf-map-tooltip",
      });

      const id = m.id;
      marker.on("click", () => {
        const entry = trackedRef.current.get(id);
        if (svOpenRef.current && entry) setSvPoint({ lat: entry.lat, lng: entry.lng });
        entry?.onClick?.();
      });

      marker.addTo(group);

      let halo: L.CircleMarker | undefined;
      if (m.kind === "emergency") {
        halo = L.circleMarker([m.lat, m.lng], {
          radius: 20,
          color: "#ef4444",
          weight: 1.5,
          fillColor: "#ef4444",
          fillOpacity: 0.18,
          interactive: false,
        }).addTo(group);
        marker.bringToFront();
      } else if (m.kind === "simulated_volunteer") {
        halo = L.circleMarker([m.lat, m.lng], {
          radius: 15,
          color: "#a78bfa",
          weight: 1.5,
          dashArray: "4 3",
          fillColor: "#a78bfa",
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(group);
        marker.bringToFront();
      }

      trackedRef.current.set(m.id, { marker, halo, lat: m.lat, lng: m.lng, onClick: m.onClick });
    }

    // Auto-fit rules: first draw, or when the SET of markers changes — and never after the person
    // has moved the map themselves. Moving volunteers alone never re-fit the view.
    const idsKey = [...activeIds].sort().join(",");
    const idsChanged = idsKey !== lastIdsRef.current;
    lastIdsRef.current = idsKey;
    const shouldFit = !didInitialFitRef.current || (!autoFitOnce && idsChanged && !userMovedRef.current);

    if (shouldFit) {
      if (current.length >= 2) {
        const bounds = L.latLngBounds(current.map((m) => [m.lat, m.lng] as [number, number]));
        map.fitBounds(bounds.pad(0.28), { maxZoom: 15, animate: didInitialFitRef.current });
        didInitialFitRef.current = true;
      } else if (current.length === 1) {
        map.setView([current[0].lat, current[0].lng], 14, { animate: didInitialFitRef.current });
        didInitialFitRef.current = true;
      }
    }
  }, [markerSig, autoFitOnce]);

  /* ---------------------- street-view viewpoint pin ------------------- */
  useEffect(() => {
    const g = svLayerRef.current;
    if (!g) return;
    g.clearLayers();
    if (!svOpen || !svPoint) return;
    const icon = L.divIcon({
      className: "rf-sv-pin",
      html: '<div class="rf-sv-pin-dot"></div><div class="rf-sv-pin-ring"></div>',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    L.marker([svPoint.lat, svPoint.lng], { icon, interactive: false, keyboard: false }).addTo(g);
  }, [svOpen, svPoint]);

  /* ------------------------------ actions ----------------------------- */
  const recenter = () => {
    const map = mapRef.current;
    if (!map) return;
    userMovedRef.current = false;
    const pts = markersRef.current.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts.map((m) => [m.lat, m.lng] as [number, number])).pad(0.28), {
        maxZoom: 15,
      });
    } else if (pts.length === 1) {
      map.flyTo([pts[0].lat, pts[0].lng], 15, { duration: 0.8 });
    }
  };

  const toggleStreetView = () => {
    if (svOpen) {
      setSvOpen(false);
      return;
    }
    if (!svPoint) {
      const sos = markersRef.current.find(
        (m) => m.kind === "emergency" && Number.isFinite(m.lat) && Number.isFinite(m.lng)
      );
      const any = markersRef.current.find((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
      const c = mapRef.current?.getCenter();
      const start = sos ?? any ?? (c ? { lat: c.lat, lng: c.lng } : { lat: 28.6139, lng: 77.209 });
      setSvPoint({ lat: start.lat, lng: start.lng });
    }
    setSvOpen(true);
  };

  const navLat = destinationLat ?? validMarkers.find((m) => m.kind === "emergency")?.lat ?? null;
  const navLng = destinationLng ?? validMarkers.find((m) => m.kind === "emergency")?.lng ?? null;

  const hasSimulated = validMarkers.some((m) => m.kind === "simulated_volunteer");
  const hasWarehouse = validMarkers.some((m) => m.kind === "warehouse");

  const pill = (active: boolean) =>
    "px-2.5 py-1 text-[11px] font-semibold transition " +
    (active ? "bg-blue-600 text-white shadow-inner" : "text-slate-300 hover:bg-white/10 hover:text-white");

  return (
    <div className="overflow-hidden rounded-xl border border-[#1b2a4f] bg-[#070e20] shadow-[0_8px_30px_-12px_rgba(21,112,239,.35)]">
      <div className={`relative ${heightClass}`}>
        <div ref={containerRef} className={`absolute inset-0 z-0 ${svOpen ? "rf-sv-mode" : ""}`} />

        {/* Controls */}
        <div className="pointer-events-none absolute right-2 top-2 z-10 flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex overflow-hidden rounded-lg border border-white/10 bg-[#0a1124]/85 backdrop-blur">
            {(Object.keys(LAYER_LABELS) as LayerKey[]).map((k) => (
              <button key={k} type="button" onClick={() => setLayer(k)} className={pill(layer === k)}>
                {LAYER_LABELS[k]}
              </button>
            ))}
          </div>
          <div className="pointer-events-auto flex gap-2">
            <button
              type="button"
              onClick={toggleStreetView}
              className={
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold backdrop-blur transition " +
                (svOpen
                  ? "border-cyan-300/60 bg-cyan-500/30 text-cyan-50"
                  : "border-white/10 bg-[#0a1124]/85 text-slate-200 hover:bg-white/10")
              }
              aria-pressed={svOpen}
            >
              <Eye className="h-3.5 w-3.5" /> Street View
            </button>
            <button
              type="button"
              onClick={recenter}
              title="Fit all markers"
              aria-label="Fit all markers"
              className="inline-flex items-center rounded-lg border border-white/10 bg-[#0a1124]/85 px-2 py-1 text-slate-200 backdrop-blur transition hover:bg-white/10"
            >
              <Crosshair className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {svOpen && (
          <div className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full border border-cyan-300/40 bg-[#0a1124]/90 px-3 py-1 text-[11px] text-cyan-100 backdrop-blur">
            Tap anywhere on the map to look around at street level
          </div>
        )}

        {validMarkers.length === 0 && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#070e20]/85 p-6 text-center text-xs text-slate-400 backdrop-blur-sm">
            <MapPin className="h-6 w-6 text-amber-400" />
            <p className="font-medium text-slate-300">GPS coordinates unavailable for map pin</p>
            <p className="max-w-xs text-slate-500">
              Emergency dispatch remains active using manual location text until live GPS coordinates are captured.
            </p>
          </div>
        )}
      </div>

      {svOpen && svPoint && (
        <div className="border-t border-[#1b2a4f] bg-[#0a1124]">
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-200">
              <Eye className="h-3.5 w-3.5" /> Street View · {svPoint.lat.toFixed(5)}, {svPoint.lng.toFixed(5)}
            </span>
            <span className="flex items-center gap-3">
              <a
                href={streetViewOpenUrl(svPoint.lat, svPoint.lng)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300 hover:underline"
              >
                Open full screen <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() => setSvOpen(false)}
                aria-label="Close Street View"
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          </div>
          <iframe
            key={`${svPoint.lat.toFixed(5)},${svPoint.lng.toFixed(5)}`}
            title="Street View"
            src={streetViewEmbedUrl(svPoint.lat, svPoint.lng)}
            className="h-64 w-full border-0 bg-black sm:h-80"
            loading="lazy"
            allowFullScreen
            referrerPolicy="no-referrer-when-downgrade"
          />
          <p className="px-3 py-1.5 text-[10px] text-slate-500">
            Grey screen? There is no street-level photo at that exact spot — click a nearby main road.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1b2a4f] bg-[#0a1124] px-3 py-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> SOS Location
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Live Responder
          </span>
          {hasSimulated && (
            <span className="inline-flex items-center gap-1 text-violet-300">
              <span className="h-2.5 w-2.5 rounded-full border border-violet-200 bg-violet-400" /> DEMO / Simulated Responder
            </span>
          )}
          {hasWarehouse && (
            <span className="inline-flex items-center gap-1 text-amber-300">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Demo Hub
            </span>
          )}
        </div>

        {showGoogleMapsFallback && navLat != null && navLng != null && (
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${navLat},${navLng}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300 hover:underline"
          >
            Open in Google Maps
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}
