import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Bell, BellOff, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { GeoLocation, Units, UserPrefs, WatchlistCity, WatchlistWeatherItem } from '../types/weather';
import { describeWmo, unitSymbols } from '../utils/wmo';
import { CitySearch } from './CitySearch';
import { WeatherIcon } from './WeatherIcon';

interface WatchlistViewProps {
  items: WatchlistWeatherItem[];
  loading: boolean;
  units: Units;
  prefs: UserPrefs;
  onAddCity: (city: GeoLocation) => void;
  onRemoveCity: (id: string) => void;
  onUpdateCitySchedule: (city: WatchlistCity) => Promise<void>;
  onSetActive: (city: WatchlistWeatherItem) => void;
}

type CompareMetric = 'temp_rain' | 'wind_humidity';

export function WatchlistView({
  items,
  loading,
  units,
  prefs,
  onAddCity,
  onRemoveCity,
  onUpdateCitySchedule,
  onSetActive,
}: WatchlistViewProps) {
  const sym = unitSymbols(units);
  const [compareMetric, setCompareMetric] = useState<CompareMetric>('temp_rain');
  const [editingCityId, setEditingCityId] = useState<string | null>(null);
  const [draftSchedule, setDraftSchedule] = useState<Partial<WatchlistCity>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const chartData = items
    .filter((i) => i.weather)
    .map((i) => ({
      name: i.name,
      temperature: Math.round(i.weather!.temperature),
      rainChance: i.weather!.precipProbabilityMax,
      wind: i.weather!.windSpeed,
      humidity: i.weather!.humidity,
    }));

  const openEditor = (item: WatchlistWeatherItem) => {
    if (editingCityId === item.id) {
      setEditingCityId(null);
      return;
    }
    setEditingCityId(item.id);
    setDraftSchedule({
      alertEnabled: item.alertEnabled,
      morningTime: item.morningTime || '07:00',
      eveningTime: item.eveningTime || '19:00',
      rainThresholdPct: item.rainThresholdPct ?? 60,
      aqiThreshold: item.aqiThreshold ?? 100,
    });
  };

  const handleSaveSchedule = async (item: WatchlistWeatherItem) => {
    setSavingId(item.id);
    try {
      await onUpdateCitySchedule({
        id: item.id,
        name: item.name,
        displayName: item.displayName,
        latitude: item.latitude,
        longitude: item.longitude,
        timezone: item.timezone,
        alertEnabled: Boolean(draftSchedule.alertEnabled),
        morningTime: draftSchedule.morningTime || '07:00',
        eveningTime: draftSchedule.eveningTime || '19:00',
        rainThresholdPct: Number(draftSchedule.rainThresholdPct ?? 60),
        aqiThreshold: Number(draftSchedule.aqiThreshold ?? 100),
      });
      setEditingCityId(null);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Global Watchlist
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Compare live conditions across saved cities and configure per-city custom alert schedules.
          </p>
        </div>
        <CitySearch
          onSelect={onAddCity}
          placeholder="Add city to watchlist..."
          className="w-full sm:w-80"
        />
      </div>

      {/* Multi-City Comparison Chart */}
      {chartData.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                City Comparison
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Side-by-side live readings across {chartData.length} saved cities
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 self-start">
              <button
                type="button"
                onClick={() => setCompareMetric('temp_rain')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  compareMetric === 'temp_rain'
                    ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Temp &amp; Rain %
              </button>
              <button
                type="button"
                onClick={() => setCompareMetric('wind_humidity')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  compareMetric === 'wind_humidity'
                    ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Wind &amp; Humidity
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    backgroundColor: '#0f172a',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {compareMetric === 'temp_rain' && (
                  <Bar
                    key="temp"
                    dataKey="temperature"
                    name={`Temp (${sym.temp})`}
                    fill="#0284c7"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                )}
                {compareMetric === 'temp_rain' && (
                  <Bar
                    key="rain"
                    dataKey="rainChance"
                    name="Rain Chance (%)"
                    fill="#38bdf8"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                )}
                {compareMetric === 'wind_humidity' && (
                  <Bar
                    key="wind"
                    dataKey="wind"
                    name={`Wind (${sym.wind})`}
                    fill="#0f766e"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                )}
                {compareMetric === 'wind_humidity' && (
                  <Bar
                    key="humidity"
                    dataKey="humidity"
                    name="Humidity (%)"
                    fill="#64748b"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-48 rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-10 text-center">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No cities saved yet
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Search for a city above to start tracking multiple regions side by side.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((item) => {
            const isActive =
              Math.abs(item.latitude - prefs.latitude) < 0.01 &&
              Math.abs(item.longitude - prefs.longitude) < 0.01;
            const w = item.weather;
            const info = w ? describeWmo(w.weatherCode) : null;
            const isEditing = editingCityId === item.id;

            return (
              <article
                key={item.id}
                className={`rounded-xl border bg-white dark:bg-[#111A24] p-5 flex flex-col justify-between transition-colors ${
                  isActive
                    ? 'border-sky-300 dark:border-sky-700'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {w ? `${w.localTime} ${w.timezoneAbbreviation}` : item.timezone}
                        {isActive ? ' · Active' : ''}
                      </p>
                      <h2 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.displayName}
                      </p>
                    </div>
                    {w && (
                      <div className="flex items-center gap-2 shrink-0">
                        <WeatherIcon
                          code={w.weatherCode}
                          isDay={w.isDay}
                          className="w-5 h-5 text-sky-600 dark:text-sky-400"
                        />
                        <span className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {Math.round(w.temperature)}°
                        </span>
                      </div>
                    )}
                  </div>

                  {w && info ? (
                    <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-slate-400 block">Condition</span>
                        <span className="font-medium text-slate-700 dark:text-slate-200 truncate block mt-0.5">
                          {info.label}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Rain</span>
                        <span className="font-mono font-medium text-slate-700 dark:text-slate-200 tabular-nums block mt-0.5">
                          {w.precipProbabilityMax}%
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Wind</span>
                        <span className="font-mono font-medium text-slate-700 dark:text-slate-200 tabular-nums block mt-0.5">
                          {w.windSpeed} {sym.wind}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-4 text-xs text-slate-400">Weather data temporarily unavailable.</p>
                  )}

                  {/* Per-city schedule summary */}
                  <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      {item.alertEnabled ? (
                        <Bell className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      ) : (
                        <BellOff className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      {item.alertEnabled
                        ? `${item.morningTime} / ${item.eveningTime} · Rain ≥${item.rainThresholdPct}%`
                        : 'City alerts off'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditor(item)}
                      className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline font-medium"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      {isEditing ? 'Close' : 'Schedule'}
                    </button>
                  </div>

                  {/* Expandable per-city alert schedule editor */}
                  {isEditing && (
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
                      <label className="flex items-center justify-between">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          Enable alerts for {item.name}
                        </span>
                        <input
                          type="checkbox"
                          checked={Boolean(draftSchedule.alertEnabled)}
                          onChange={(e) =>
                            setDraftSchedule((d) => ({ ...d, alertEnabled: e.target.checked }))
                          }
                          className="accent-sky-600 h-4 w-4"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-slate-500 dark:text-slate-400">Morning</span>
                          <input
                            type="time"
                            value={draftSchedule.morningTime || '07:00'}
                            onChange={(e) =>
                              setDraftSchedule((d) => ({ ...d, morningTime: e.target.value }))
                            }
                            className="w-full h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono tabular-nums"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-slate-500 dark:text-slate-400">Evening</span>
                          <input
                            type="time"
                            value={draftSchedule.eveningTime || '19:00'}
                            onChange={(e) =>
                              setDraftSchedule((d) => ({ ...d, eveningTime: e.target.value }))
                            }
                            className="w-full h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono tabular-nums"
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-slate-500 dark:text-slate-400">Rain Alert (%)</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={draftSchedule.rainThresholdPct ?? 60}
                            onChange={(e) =>
                              setDraftSchedule((d) => ({ ...d, rainThresholdPct: Number(e.target.value) }))
                            }
                            className="w-full h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono tabular-nums"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-slate-500 dark:text-slate-400">AQI Limit</span>
                          <input
                            type="number"
                            min={0}
                            max={500}
                            value={draftSchedule.aqiThreshold ?? 100}
                            onChange={(e) =>
                              setDraftSchedule((d) => ({ ...d, aqiThreshold: Number(e.target.value) }))
                            }
                            className="w-full h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono tabular-nums"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        disabled={savingId === item.id}
                        onClick={() => void handleSaveSchedule(item)}
                        className="w-full py-1.5 rounded-lg bg-sky-600 text-white font-medium hover:bg-sky-700 disabled:opacity-50 transition-colors"
                      >
                        {savingId === item.id ? 'Saving...' : 'Save City Schedule'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSetActive(item)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {isActive ? 'Viewing' : 'View Forecast'}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveCity(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
