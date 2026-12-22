import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  Compass,
  Droplets,
  Gauge,
  LocateFixed,
  Radar,
  ShieldCheck,
  Sun,
  Sunrise,
  Sunset,
  Umbrella,
  Wind,
} from 'lucide-react';
import type { GeoLocation, UserPrefs, WeatherBundle } from '../types/weather';
import {
  classifyAqi,
  classifyUv,
  describeWmo,
  formatClock,
  formatDayName,
  getLocalTimeInZone,
  unitSymbols,
  windCompass,
} from '../utils/wmo';
import { evaluateThresholdAlerts, generateComfortTips, isWithinQuietHours } from '../utils/alerts';
import { WeatherIcon } from './WeatherIcon';
import { CitySearch } from './CitySearch';

const HERO_IMAGE = '/src/assets/images/weather_hero_sky_1797972187317.jpg';

interface OverviewViewProps {
  prefs: UserPrefs;
  weather: WeatherBundle | null;
  loading: boolean;
  error: string | null;
  isBookmarked: boolean;
  onSelectCity: (city: GeoLocation) => void;
  onUseGps: () => void;
  onToggleBookmark: () => void;
  onOpenRadar: () => void;
  onRetry: () => void;
}

type ChartMode = 'temp' | 'rain' | 'wind';

export function OverviewView({
  prefs,
  weather,
  loading,
  error,
  isBookmarked,
  onSelectCity,
  onUseGps,
  onToggleBookmark,
  onOpenRadar,
  onRetry,
}: OverviewViewProps) {
  const [chartMode, setChartMode] = useState<ChartMode>('temp');
  const [weeklyPrecipMode, setWeeklyPrecipMode] = useState<'chance' | 'volume'>('chance');
  const [hiddenSeries, setHiddenSeries] = useState<{ high: boolean; low: boolean; precip: boolean }>({
    high: false,
    low: false,
    precip: false,
  });
  const [forecastDays, setForecastDays] = useState<5 | 7>(7);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const sym = unitSymbols(prefs.units);

  const weekRange = useMemo(() => {
    if (!weather || weather.daily.length === 0) return { min: 0, max: 30 };
    const subset = weather.daily.slice(0, forecastDays);
    const min = Math.min(...subset.map((d) => d.tempMin));
    const max = Math.max(...subset.map((d) => d.tempMax));
    return { min, max: max === min ? min + 1 : max };
  }, [weather, forecastDays]);

  const weeklyChartData = useMemo(() => {
    if (!weather) return [];
    return weather.daily.map((day, idx) => ({
      date: day.date,
      label: formatDayName(day.date, idx),
      shortLabel:
        idx === 0
          ? 'Today'
          : idx === 1
            ? 'Tmrw'
            : new Date(
                Date.UTC(
                  Number(day.date.split('-')[0]),
                  (Number(day.date.split('-')[1]) || 1) - 1,
                  Number(day.date.split('-')[2]) || 1,
                ),
              ).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      high: Number(day.tempMax.toFixed(1)),
      low: Number(day.tempMin.toFixed(1)),
      precipChance: day.precipProbabilityMax,
      precipSum: Number(day.precipitationSum.toFixed(2)),
      windMax: day.windSpeedMax,
      condition: describeWmo(day.weatherCode).label,
    }));
  }, [weather]);

  if (loading && !weather) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-60 rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
          ))}
        </div>
        <div className="h-72 rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
      </div>
    );
  }

  if (error && !weather) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-8 text-center">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Unable to load weather data
        </h2>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-medium hover:bg-sky-700 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!weather) return null;

  const wmo = describeWmo(weather.current.weatherCode);
  const uv = classifyUv(weather.today.uvIndexMax);
  const aqiInfo = weather.airQuality ? classifyAqi(weather.airQuality.usAqi) : null;
  const visibleDaily = weather.daily.slice(0, forecastDays);
  const localClock = getLocalTimeInZone(weather.timezone || prefs.timezone);
  const activeAlerts = evaluateThresholdAlerts(weather, prefs);
  const comfortTips = generateComfortTips(weather);
  const quietActive = isWithinQuietHours(prefs);

  const tipIcon = (category: string) => {
    if (category === 'rain') return <Umbrella className="w-4 h-4 shrink-0" />;
    if (category === 'uv') return <Sun className="w-4 h-4 shrink-0" />;
    if (category === 'wind') return <Wind className="w-4 h-4 shrink-0" />;
    return <ShieldCheck className="w-4 h-4 shrink-0" />;
  };

  return (
    <div className="space-y-6">
      {/* Toolbar: City Search + Quick Location Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <CitySearch onSelect={onSelectCity} className="w-full sm:max-w-md" />
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenRadar}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0"
          >
            <Radar className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Radar Map
          </button>
          <button
            type="button"
            onClick={onUseGps}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0"
          >
            <LocateFixed className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Use GPS
          </button>
          <button
            type="button"
            onClick={onToggleBookmark}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              isBookmarked
                ? 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
            }`}
          >
            {isBookmarked ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            {isBookmarked ? 'Saved' : 'Save City'}
          </button>
        </div>
      </div>

      {/* Triggered Threshold Alerts Banner */}
      {activeAlerts.length > 0 && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 font-semibold text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{activeAlerts.length} active weather {activeAlerts.length === 1 ? 'alert' : 'alerts'}</span>
            </div>
            {quietActive && (
              <span className="text-xs font-mono text-amber-800 dark:text-amber-300/90">
                Quiet hours active ({prefs.quietStart}–{prefs.quietEnd})
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {activeAlerts.map((alert) => (
              <div
                key={alert.id}
                className="flex items-start justify-between gap-3 text-xs text-amber-950 dark:text-amber-100/90"
              >
                <div>
                  <span className="font-semibold">{alert.title}:</span> {alert.detail}
                </div>
                <span className="font-mono font-semibold whitespace-nowrap shrink-0">
                  {alert.valueLabel}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Hero Weather Banner */}
      <section className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[248px] flex flex-col justify-between">
        {!heroImgFailed ? (
          <img
            src={HERO_IMAGE}
            alt="High-altitude landscape and open sky"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-sky-900 to-slate-900" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/60 to-slate-950/35"
          aria-hidden="true"
        />

        <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-200/90 font-mono tabular-nums">
              <span>{localClock} {weather.timezoneAbbreviation}</span>
              <span aria-hidden="true">·</span>
              <span>
                {weather.latitude.toFixed(4)}, {weather.longitude.toFixed(4)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{weather.timezone}</span>
            </div>

            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
              {prefs.locationName}
            </h1>

            <div className="mt-3 flex items-center gap-3 text-slate-100">
              <WeatherIcon
                code={weather.current.weatherCode}
                isDay={weather.current.isDay}
                className="w-6 h-6 text-sky-300"
              />
              <span className="text-base font-medium">{wmo.label}</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="text-sm text-slate-200 tabular-nums">
                H {Math.round(weather.today.tempMax)}{sym.temp} / L {Math.round(weather.today.tempMin)}{sym.temp}
              </span>
            </div>
          </div>

          <div className="flex items-end gap-6">
            <div className="text-left lg:text-right">
              <div className="font-mono text-5xl sm:text-6xl font-semibold tracking-tight text-white tabular-nums leading-none">
                {Math.round(weather.current.temperature)}
                <span className="text-3xl sm:text-4xl text-sky-200 align-top ml-0.5">{sym.temp}</span>
              </div>
              <p className="mt-2 text-sm text-slate-200 tabular-nums">
                Feels like {Math.round(weather.current.feelsLike)}{sym.temp}
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 px-6 sm:px-8 py-3.5 border-t border-white/10 bg-slate-950/35 backdrop-blur-xs flex flex-wrap items-center justify-between gap-4 text-xs text-slate-200 tabular-nums">
          <div className="flex items-center gap-5">
            <span className="inline-flex items-center gap-1.5">
              <Sunrise className="w-4 h-4 text-amber-300" />
              Sunrise {formatClock(weather.today.sunrise)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sunset className="w-4 h-4 text-orange-300" />
              Sunset {formatClock(weather.today.sunset)}
            </span>
          </div>
          <span>Updated {weather.current.time.replace('T', ' ')} {weather.timezoneAbbreviation}</span>
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Precipitation</span>
            <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {weather.today.precipProbabilityMax}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Rain chance today · {weather.current.precipitation} {sym.precip} now
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Wind</span>
            <Wind className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {weather.current.windSpeed} <span className="text-sm font-normal text-slate-500">{sym.wind}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums inline-flex items-center gap-1">
            <Compass className="w-3.5 h-3.5" />
            {windCompass(weather.current.windDirection)} ({weather.current.windDirection}°) · Gusts {weather.current.windGusts} {sym.wind}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Humidity &amp; Clouds</span>
            <Droplets className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {weather.current.humidity}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Cloud cover {weather.current.cloudCover}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Pressure &amp; Peak UV</span>
            <Gauge className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {Math.round(weather.current.surfacePressure)} <span className="text-sm font-normal text-slate-500">hPa</span>
          </p>
          <p className={`mt-1 text-xs font-medium tabular-nums ${uv.color}`}>
            UV {weather.today.uvIndexMax.toFixed(1)} · {uv.label}
          </p>
        </div>
      </section>

      {/* Actionable Comfort Tips */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {comfortTips.map((tip) => {
          const accent =
            tip.level === 'alert'
              ? 'text-red-600 dark:text-red-400'
              : tip.level === 'caution'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400';
          return (
            <div
              key={tip.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-4"
            >
              <div className={`flex items-center gap-2 text-xs font-semibold ${accent}`}>
                {tipIcon(tip.category)}
                <span>{tip.title}</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {tip.advice}
              </p>
            </div>
          );
        })}
      </section>

      {/* 24-Hour Trend Chart */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Next 24 Hours
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Hourly Open-Meteo projection in {weather.timezone}
            </p>
          </div>
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 self-start">
            {(
              [
                { id: 'temp', label: 'Temperature' },
                { id: 'rain', label: 'Rain Chance' },
                { id: 'wind', label: 'Wind' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setChartMode(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  chartMode === tab.id
                    ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chartMode === 'rain' ? (
              <BarChart data={weather.hourly} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  interval={2}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  unit="%"
                />
                <Tooltip
                  cursor={{ fill: 'rgba(2,132,199,0.08)' }}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    backgroundColor: '#0f172a',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  formatter={(value: number) => [`${value}%`, 'Rain chance']}
                />
                <Bar dataKey="precipProbability" fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            ) : (
              <AreaChart data={weather.hourly} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="weatherAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartMode === 'temp' ? '#0284c7' : '#0f766e'} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={chartMode === 'temp' ? '#0284c7' : '#0f766e'} stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  interval={2}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  unit={chartMode === 'temp' ? '°' : ''}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    backgroundColor: '#0f172a',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  formatter={(value: number) => [
                    chartMode === 'temp' ? `${value}${sym.temp}` : `${value} ${sym.wind}`,
                    chartMode === 'temp' ? 'Temperature' : 'Wind speed',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey={chartMode === 'temp' ? 'temperature' : 'windSpeed'}
                  stroke={chartMode === 'temp' ? '#0284c7' : '#0f766e'}
                  strokeWidth={2}
                  fill="url(#weatherAreaFill)"
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </section>

      {/* Weekly Temperature & Precipitation Trend (ComposedChart) */}
      {weeklyChartData.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                7-Day Temperature &amp; Precipitation Trend
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                High/low temperature range paired with daily precipitation — click legend items to toggle or any day to inspect hours.
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 self-start shrink-0">
              <button
                type="button"
                onClick={() => setWeeklyPrecipMode('chance')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  weeklyPrecipMode === 'chance'
                    ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Rain Chance (%)
              </button>
              <button
                type="button"
                onClick={() => setWeeklyPrecipMode('volume')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  weeklyPrecipMode === 'volume'
                    ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Rainfall ({sym.precip})
              </button>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={weeklyChartData}
                margin={{ top: 8, right: 4, left: -16, bottom: 0 }}
                onClick={(state) => {
                  const date = state?.activePayload?.[0]?.payload?.date as string | undefined;
                  if (date) {
                    setExpandedDate((cur) => (cur === date ? null : date));
                  }
                }}
              >
                <defs>
                  <linearGradient id="weeklyHighFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0284c7" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#0284c7" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  yAxisId="temp"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  unit="°"
                  domain={['dataMin - 2', 'dataMax + 2']}
                />
                <YAxis
                  yAxisId="precip"
                  orientation="right"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  domain={weeklyPrecipMode === 'chance' ? [0, 100] : [0, 'auto']}
                  unit={weeklyPrecipMode === 'chance' ? '%' : ''}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as (typeof weeklyChartData)[number];
                    return (
                      <div className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs text-slate-100 shadow-lg space-y-1.5">
                        <div className="font-semibold text-white">
                          {row.label} <span className="font-normal text-slate-400">· {row.condition}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono tabular-nums">
                          <span className="text-sky-300">High</span>
                          <span className="text-right">{row.high}{sym.temp}</span>
                          <span className="text-slate-300">Low</span>
                          <span className="text-right">{row.low}{sym.temp}</span>
                          <span className="text-cyan-300">Rain chance</span>
                          <span className="text-right">{row.precipChance}%</span>
                          <span className="text-cyan-300">Rainfall</span>
                          <span className="text-right">{row.precipSum} {sym.precip}</span>
                          <span className="text-slate-400">Peak wind</span>
                          <span className="text-right">{row.windMax} {sym.wind}</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', paddingTop: '8px', cursor: 'pointer' }}
                  onClick={(entry) => {
                    const key = entry?.dataKey;
                    if (key === 'high') setHiddenSeries((s) => ({ ...s, high: !s.high }));
                    else if (key === 'low') setHiddenSeries((s) => ({ ...s, low: !s.low }));
                    else if (key === 'precipChance' || key === 'precipSum') {
                      setHiddenSeries((s) => ({ ...s, precip: !s.precip }));
                    }
                  }}
                />
                <Bar
                  yAxisId="precip"
                  dataKey={weeklyPrecipMode === 'chance' ? 'precipChance' : 'precipSum'}
                  name={weeklyPrecipMode === 'chance' ? 'Rain Chance (%)' : `Rainfall (${sym.precip})`}
                  fill="#38bdf8"
                  fillOpacity={0.42}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  hide={hiddenSeries.precip}
                />
                <Area
                  yAxisId="temp"
                  type="monotone"
                  dataKey="high"
                  name={`High (${sym.temp})`}
                  stroke="#0284c7"
                  strokeWidth={2.25}
                  fill="url(#weeklyHighFill)"
                  dot={{ r: 3.5, fill: '#0284c7', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                  hide={hiddenSeries.high}
                />
                <Line
                  yAxisId="temp"
                  type="monotone"
                  dataKey="low"
                  name={`Low (${sym.temp})`}
                  stroke="#64748b"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={{ r: 3, fill: '#64748b', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                  hide={hiddenSeries.low}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Split Row: Expandable Daily Forecast + Air Quality */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {forecastDays}-Day Forecast
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any day to inspect its hourly temperature, rain, and wind breakdown.
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 shrink-0">
              {([5, 7] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setForecastDays(d)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    forecastDays === d
                      ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {d} Days
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleDaily.map((day, idx) => {
              const info = describeWmo(day.weatherCode);
              const leftPct = ((day.tempMin - weekRange.min) / (weekRange.max - weekRange.min)) * 100;
              const widthPct = Math.max(
                8,
                ((day.tempMax - day.tempMin) / (weekRange.max - weekRange.min)) * 100,
              );
              const isExpanded = expandedDate === day.date;
              const dayHours = weather.hourlyByDate?.[day.date] ?? [];

              return (
                <div key={day.date}>
                  <button
                    type="button"
                    onClick={() => setExpandedDate(isExpanded ? null : day.date)}
                    className="w-full py-3 grid grid-cols-[108px_1fr_auto_20px] sm:grid-cols-[136px_132px_1fr_104px_20px] items-center gap-3 text-sm text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/35 rounded px-1 -mx-1 transition-colors"
                  >
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {formatDayName(day.date, idx)}
                    </span>

                    <div className="hidden sm:flex items-center gap-2 text-slate-600 dark:text-slate-300 min-w-0">
                      <WeatherIcon code={day.weatherCode} className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span className="truncate text-xs">{info.label}</span>
                    </div>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums w-9 text-right">
                        {Math.round(day.tempMin)}°
                      </span>
                      <div className="relative h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="absolute top-0 bottom-0 rounded-full bg-gradient-to-r from-sky-400 to-sky-600"
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums w-9">
                        {Math.round(day.tempMax)}°
                      </span>
                    </div>

                    <div className="text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {day.precipProbabilityMax}% · {day.windSpeedMax} {sym.wind}
                    </div>

                    <span className="text-slate-400 flex justify-end">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </button>

                  {isExpanded && dayHours.length > 0 && (
                    <div className="pb-4 pt-2 px-1 space-y-3">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span>Sunrise {formatClock(day.sunrise)}</span>
                        <span>Sunset {formatClock(day.sunset)}</span>
                        <span>Peak UV {day.uvIndexMax.toFixed(1)}</span>
                        <span>Rainfall {day.precipitationSum} {sym.precip}</span>
                      </div>

                      <div className="overflow-x-auto pb-1">
                        <div className="inline-flex gap-2 min-w-full">
                          {dayHours.filter((_, i) => i % 2 === 0).map((h) => (
                            <div
                              key={h.time}
                              className="w-[74px] shrink-0 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0D141C] px-2.5 py-2 text-center space-y-1"
                            >
                              <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {h.label}
                              </span>
                              <div className="flex justify-center">
                                <WeatherIcon code={h.weatherCode} className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                              </div>
                              <span className="block font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                                {Math.round(h.temperature)}°
                              </span>
                              <span className="block font-mono text-[10px] text-sky-700 dark:text-sky-400 tabular-nums">
                                {h.precipProbability}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Air Quality Card */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Air Quality
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              US AQI standard &amp; particulates
            </p>

            {weather.airQuality && aqiInfo ? (
              <div className="mt-5">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-4xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {weather.airQuality.usAqi}
                  </span>
                  <span className={`text-sm font-semibold ${aqiInfo.color}`}>{aqiInfo.label}</span>
                </div>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {aqiInfo.advice}
                </p>

                <div className="mt-4 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${aqiInfo.bg}`}
                    style={{ width: `${Math.min(100, Math.max(4, (weather.airQuality.usAqi / 200) * 100))}%` }}
                  />
                </div>

                <dl className="mt-6 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  <div className="py-2.5 flex items-center justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">PM2.5</dt>
                    <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {weather.airQuality.pm25} µg/m³
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">PM10</dt>
                    <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {weather.airQuality.pm10} µg/m³
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Ozone (O₃)</dt>
                    <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {weather.airQuality.ozone} µg/m³
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">NO₂</dt>
                    <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {weather.airQuality.nitrogenDioxide} µg/m³
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
                Air quality readings are currently unavailable for this coordinate.
              </p>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 tabular-nums space-y-1">
            <div>
              Morning Digest:{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {prefs.morningEnabled ? prefs.morningTime : 'Off'}
              </span>
            </div>
            <div>
              Evening Digest:{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {prefs.eveningEnabled ? prefs.eveningTime : 'Off'}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
