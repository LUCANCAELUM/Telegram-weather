import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2, Pause, Play, RefreshCw } from 'lucide-react';
import type { UserPrefs, WatchlistWeatherItem } from '../types/weather';
import { unitSymbols } from '../utils/wmo';

interface RadarFrame {
  time: number;
  path: string;
  isNowcast: boolean;
}

interface RadarMapViewProps {
  prefs: UserPrefs;
  watchlist: WatchlistWeatherItem[];
  darkMode: boolean;
}

export function RadarMapView({ prefs, watchlist, darkMode }: RadarMapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.LayerGroup | null>(null);
  const radarLayerRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);

  const [host, setHost] = useState('https://tilecache.rainviewer.com');
  const [frames, setFrames] = useState<RadarFrame[]>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [opacity, setOpacity] = useState(0.68);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const sym = unitSymbols(prefs.units);

  const loadRadarFrames = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('https://api.rainviewer.com/public/weather-maps.json');
      if (!resp.ok) throw new Error('Radar feed unavailable');
      const data = (await resp.json()) as {
        host?: string;
        radar?: {
          past?: Array<{ time: number; path: string }>;
          nowcast?: Array<{ time: number; path: string }>;
        };
      };
      if (data.host) setHost(data.host);
      const past = (data.radar?.past ?? []).map((f) => ({ ...f, isNowcast: false }));
      const nowcast = (data.radar?.nowcast ?? []).map((f) => ({ ...f, isNowcast: true }));
      const combined = [...past, ...nowcast];
      if (combined.length === 0) throw new Error('No radar frames returned');
      setFrames(combined);
      setFrameIndex(Math.max(0, past.length - 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load RainViewer radar.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRadarFrames();
  }, []);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [prefs.latitude, prefs.longitude],
      zoom: 6,
      zoomControl: true,
    });
    mapRef.current = map;
    markersRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      radarLayerRef.current = null;
      markersRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync base tile layer with light / dark mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
    }
    const baseUrl = darkMode
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
      : 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
    const refUrl = darkMode
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}'
      : 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
    baseLayerRef.current = L.layerGroup([
      L.tileLayer(baseUrl, {
        attribution: 'Tiles &copy; Esri &copy; RainViewer',
        maxZoom: 16,
      }),
      L.tileLayer(refUrl, {
        maxZoom: 16,
        pane: 'overlayPane',
      }),
    ]).addTo(map);
  }, [darkMode]);

  // Recenter when active location changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([prefs.latitude, prefs.longitude], map.getZoom(), { animate: true });
  }, [prefs.latitude, prefs.longitude]);

  // Update city markers
  useEffect(() => {
    const group = markersRef.current;
    if (!group) return;
    group.clearLayers();

    const activeMarker = L.circleMarker([prefs.latitude, prefs.longitude], {
      radius: 8,
      fillColor: '#0284c7',
      color: '#ffffff',
      weight: 2,
      fillOpacity: 0.95,
    }).bindPopup(`<strong>${prefs.locationName}</strong><br/>Active location`);
    group.addLayer(activeMarker);

    for (const item of watchlist) {
      if (
        Math.abs(item.latitude - prefs.latitude) < 0.01 &&
        Math.abs(item.longitude - prefs.longitude) < 0.01
      ) {
        continue;
      }
      const tempText = item.weather ? `${Math.round(item.weather.temperature)}${sym.temp}` : '';
      const marker = L.circleMarker([item.latitude, item.longitude], {
        radius: 6,
        fillColor: '#0f766e',
        color: '#ffffff',
        weight: 1.5,
        fillOpacity: 0.9,
      }).bindPopup(
        `<strong>${item.name}</strong>${tempText ? ` — ${tempText}` : ''}<br/>${item.weather ? `Rain chance: ${item.weather.precipProbabilityMax}%` : ''}`,
      );
      group.addLayer(marker);
    }
  }, [prefs.latitude, prefs.longitude, prefs.locationName, sym.temp, watchlist]);

  // Render active radar frame overlay
  useEffect(() => {
    const map = mapRef.current;
    const frame = frames[frameIndex];
    if (!map || !frame) return;

    if (radarLayerRef.current) {
      map.removeLayer(radarLayerRef.current);
    }
    const url = `${host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
    radarLayerRef.current = L.tileLayer(url, {
      opacity,
      zIndex: 250,
    }).addTo(map);
  }, [frameIndex, frames, host, opacity]);

  // Animation playback
  useEffect(() => {
    if (!playing || frames.length <= 1) return;
    const timer = setInterval(() => {
      setFrameIndex((idx) => (idx + 1) % frames.length);
    }, 650);
    return () => clearInterval(timer);
  }, [frames.length, playing]);

  const activeFrame = frames[frameIndex];
  const frameTimeLabel = activeFrame
    ? new Date(activeFrame.time * 1000).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '--:--';

  const jumpTo = (lat: number, lon: number, zoom = 7) => {
    mapRef.current?.setView([lat, lon], zoom, { animate: true });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Live Precipitation Radar
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Animated RainViewer global radar overlay centered on {prefs.locationName}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRadarFrames()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors self-start whitespace-nowrap shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Refresh Radar
        </button>
      </div>

      {/* Quick Jump Strip */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => jumpTo(prefs.latitude, prefs.longitude, 7)}
          className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
        >
          {prefs.locationName.split(',')[0]} (Active)
        </button>
        {watchlist.map((city) => (
          <button
            key={city.id}
            type="button"
            onClick={() => jumpTo(city.latitude, city.longitude, 7)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {city.name}
          </button>
        ))}
      </div>

      {/* Map Card */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] overflow-hidden">
        <div className="relative h-[460px] sm:h-[520px] w-full">
          <div ref={containerRef} className="h-full w-full z-0" />
          {error && (
            <div className="absolute top-4 left-4 right-4 sm:left-auto sm:w-80 z-[400] rounded-lg border border-amber-200 dark:border-amber-800 bg-white/95 dark:bg-[#111A24]/95 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 shadow-md">
              {error} Showing base map and live city markers.
            </div>
          )}
        </div>

        {/* Radar Playback Controls */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={frames.length <= 1}
              onClick={() => setPlaying((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <div className="text-xs font-mono tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-slate-100">{frameTimeLabel}</span>
              <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                {activeFrame ? (activeFrame.isNowcast ? 'Forecast' : 'Observed') : 'Loading'}
              </span>
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, frames.length - 1)}
            value={frameIndex}
            disabled={frames.length === 0}
            onChange={(e) => {
              setPlaying(false);
              setFrameIndex(Number(e.target.value));
            }}
            aria-label="Radar timeline"
            className="flex-1 accent-sky-600"
          />

          <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <span>Opacity</span>
            <input
              type="range"
              min={0.2}
              max={0.95}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="w-24 accent-sky-600"
            />
          </label>
        </div>
      </section>
    </div>
  );
}
