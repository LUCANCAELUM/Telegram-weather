import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type {
  AirQualityData,
  AlertDelivery,
  AlertKind,
  BotCommandResponse,
  BotRuntimeStatus,
  DailyForecast,
  GeoLocation,
  HourlyPoint,
  Units,
  UserPrefs,
  WatchlistCity,
  WatchlistWeatherItem,
  WeatherBundle,
} from './src/types/weather.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const DEFAULT_CITY = process.env.DEFAULT_CITY || 'Kileleshwa, Nairobi, Kenya';
const DEFAULT_LAT = Number(process.env.DEFAULT_LAT ?? -1.2814);
const DEFAULT_LON = Number(process.env.DEFAULT_LON ?? 36.7833);
const DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE || 'Africa/Nairobi';
const DEFAULT_ALERT_TIME = process.env.DEFAULT_ALERT_TIME || '07:00';

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';

const DEFAULT_DIGEST_TEMPLATE = `{{emoji}} {{city}} — Daily Weather Brief
{{condition}}

Temp: {{temp}} (feels like {{feels_like}})
High / Low: {{high}} / {{low}}
Rain chance: {{rain_chance}} ({{precip}})
Wind: {{wind}} · Humidity: {{humidity}}
Peak UV: {{uv}} · Air Quality: {{aqi}}
Sunrise: {{sunrise}} · Sunset: {{sunset}}

{{alert_summary}}`;

const WMO_LABELS: Record<number, { desc: string; emoji: string }> = {
  0: { desc: 'Clear sky', emoji: '☀️' },
  1: { desc: 'Mainly clear', emoji: '🌤️' },
  2: { desc: 'Partly cloudy', emoji: '⛅' },
  3: { desc: 'Overcast', emoji: '☁️' },
  45: { desc: 'Fog', emoji: '🌫️' },
  48: { desc: 'Depositing rime fog', emoji: '🌫️' },
  51: { desc: 'Light drizzle', emoji: '🌦️' },
  53: { desc: 'Moderate drizzle', emoji: '🌦️' },
  55: { desc: 'Dense drizzle', emoji: '🌧️' },
  56: { desc: 'Light freezing drizzle', emoji: '🌧️' },
  57: { desc: 'Dense freezing drizzle', emoji: '🌧️' },
  61: { desc: 'Slight rain', emoji: '🌧️' },
  63: { desc: 'Moderate rain', emoji: '🌧️' },
  65: { desc: 'Heavy rain', emoji: '🌧️' },
  66: { desc: 'Light freezing rain', emoji: '🌨️' },
  67: { desc: 'Heavy freezing rain', emoji: '🌨️' },
  71: { desc: 'Slight snow fall', emoji: '🌨️' },
  73: { desc: 'Moderate snow fall', emoji: '❄️' },
  75: { desc: 'Heavy snow fall', emoji: '❄️' },
  77: { desc: 'Snow grains', emoji: '❄️' },
  80: { desc: 'Slight rain showers', emoji: '🌦️' },
  81: { desc: 'Moderate rain showers', emoji: '🌧️' },
  82: { desc: 'Violent rain showers', emoji: '⛈️' },
  85: { desc: 'Slight snow showers', emoji: '🌨️' },
  86: { desc: 'Heavy snow showers', emoji: '❄️' },
  95: { desc: 'Thunderstorm', emoji: '⛈️' },
  96: { desc: 'Thunderstorm with slight hail', emoji: '⛈️' },
  99: { desc: 'Thunderstorm with heavy hail', emoji: '⛈️' },
};

const STORM_CODES = new Set([82, 95, 96, 99]);

function describeWmo(code: number): { desc: string; emoji: string } {
  return WMO_LABELS[code] ?? { desc: 'Unknown conditions', emoji: '🌡️' };
}

function parseHhmm(value: string): { hour: number; minute: number } | null {
  const m = value.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  return { hour: Number(m[1]), minute: Number(m[2]) };
}

function padHhmm(value: string): string {
  const m = parseHhmm(value);
  if (!m) return '07:00';
  return `${String(m.hour).padStart(2, '0')}:${String(m.minute).padStart(2, '0')}`;
}

function normalizeUnits(value: unknown): Units {
  return value === 'imperial' ? 'imperial' : 'metric';
}

function isValidCoord(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

function formatLocationDisplay(name: string, admin1: string, country: string): string {
  const parts = [name];
  if (admin1 && admin1.toLowerCase() !== name.toLowerCase()) parts.push(admin1);
  if (country) parts.push(country);
  return parts.join(', ');
}

function getLocalHhmm(timezone: string, date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone,
    }).format(date);
  } catch {
    return '00:00';
  }
}

function isQuietHoursActive(prefs: UserPrefs, now = new Date()): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const hhmm = getLocalHhmm(prefs.timezone, now);
  const toMin = (s: string) => {
    const [h, m] = s.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const cur = toMin(hhmm);
  const start = toMin(prefs.quietStart);
  const end = toMin(prefs.quietEnd);
  if (start === end) return false;
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}

function evaluateServerAlerts(data: WeatherBundle, prefs: UserPrefs): string[] {
  const alerts: string[] = [];
  const tSym = data.units === 'imperial' ? '°F' : '°C';
  const peakRain = Math.max(data.today.precipProbabilityMax, ...data.hourly.slice(0, 24).map((h) => h.precipProbability));
  if (prefs.rainAlertEnabled && peakRain >= prefs.rainThresholdPct) {
    alerts.push(`Rain likelihood ${peakRain}% (≥${prefs.rainThresholdPct}%)`);
  }
  const hasStorm = STORM_CODES.has(data.current.weatherCode) || data.hourly.slice(0, 24).some((h) => STORM_CODES.has(h.weatherCode));
  if (prefs.stormAlertEnabled && hasStorm) {
    alerts.push('Storm risk detected in the next 24h');
  }
  const heatLimit = data.units === 'imperial' ? Math.round((prefs.heatThresholdC * 9) / 5 + 32) : prefs.heatThresholdC;
  const peakTemp = Math.max(data.current.temperature, data.today.tempMax);
  if (prefs.heatAlertEnabled && peakTemp >= heatLimit) {
    alerts.push(`Heat advisory ${Math.round(peakTemp)}${tSym} (≥${heatLimit}${tSym})`);
  }
  if (prefs.aqiAlertEnabled && data.airQuality && data.airQuality.usAqi >= prefs.aqiThreshold) {
    alerts.push(`Air quality US AQI ${data.airQuality.usAqi} (≥${prefs.aqiThreshold})`);
  }
  return alerts;
}

function renderTemplateServer(template: string, cityLabel: string, data: WeatherBundle, prefs: UserPrefs): string {
  const { desc, emoji } = describeWmo(data.current.weatherCode);
  const tSym = data.units === 'imperial' ? '°F' : '°C';
  const wSym = data.units === 'imperial' ? 'mph' : 'km/h';
  const pSym = data.units === 'imperial' ? 'in' : 'mm';
  const sr = data.today.sunrise.split('T')[1]?.slice(0, 5) ?? '--:--';
  const ss = data.today.sunset.split('T')[1]?.slice(0, 5) ?? '--:--';
  const aqiText = data.airQuality ? `US AQI ${data.airQuality.usAqi}` : 'Unavailable';
  const activeAlerts = evaluateServerAlerts(data, prefs);
  const alertSummary = activeAlerts.length > 0 ? activeAlerts.map((a) => `Alert: ${a}`).join('\n') : 'No active weather alerts.';

  const map: Record<string, string> = {
    '{{city}}': cityLabel,
    '{{emoji}}': emoji,
    '{{condition}}': desc,
    '{{temp}}': `${data.current.temperature}${tSym}`,
    '{{feels_like}}': `${data.current.feelsLike}${tSym}`,
    '{{high}}': `${data.today.tempMax}${tSym}`,
    '{{low}}': `${data.today.tempMin}${tSym}`,
    '{{rain_chance}}': `${data.today.precipProbabilityMax}%`,
    '{{precip}}': `${data.current.precipitation} ${pSym}`,
    '{{wind}}': `${data.current.windSpeed} ${wSym}`,
    '{{humidity}}': `${data.current.humidity}%`,
    '{{uv}}': data.today.uvIndexMax.toFixed(1),
    '{{aqi}}': aqiText,
    '{{sunrise}}': sr,
    '{{sunset}}': ss,
    '{{alert_summary}}': alertSummary,
    '{{tips}}': data.today.precipProbabilityMax >= 50 ? 'Carry rain protection today.' : 'Comfortable conditions for outdoor plans.',
  };

  let out = template || DEFAULT_DIGEST_TEMPLATE;
  for (const [k, v] of Object.entries(map)) out = out.split(k).join(v);
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

// ---------------------------------------------------------------------------
// In-memory store (fallback / live Telegram bot polling mirror)
// ---------------------------------------------------------------------------
const userStore = new Map<string, UserPrefs>();
const watchlistStore = new Map<string, WatchlistCity>();
const alertHistory: AlertDelivery[] = [];
const sentDigestKeys = new Set<string>();

function seedDefaults() {
  const initialCities: WatchlistCity[] = [
    {
      id: 'kileleshwa-nairobi',
      name: 'Kileleshwa',
      displayName: DEFAULT_CITY,
      latitude: DEFAULT_LAT,
      longitude: DEFAULT_LON,
      timezone: DEFAULT_TIMEZONE,
      alertEnabled: true,
      morningTime: DEFAULT_ALERT_TIME,
      eveningTime: '19:00',
      rainThresholdPct: 60,
      aqiThreshold: 100,
    },
    {
      id: 'london-uk',
      name: 'London',
      displayName: 'London, England, United Kingdom',
      latitude: 51.5085,
      longitude: -0.1257,
      timezone: 'Europe/London',
      alertEnabled: true,
      morningTime: '07:30',
      eveningTime: '19:30',
      rainThresholdPct: 50,
      aqiThreshold: 100,
    },
    {
      id: 'tokyo-jp',
      name: 'Tokyo',
      displayName: 'Tokyo, Japan',
      latitude: 35.6895,
      longitude: 139.6917,
      timezone: 'Asia/Tokyo',
      alertEnabled: false,
      morningTime: '07:00',
      eveningTime: '19:00',
      rainThresholdPct: 60,
      aqiThreshold: 100,
    },
    {
      id: 'new-york-us',
      name: 'New York',
      displayName: 'New York, New York, United States',
      latitude: 40.7143,
      longitude: -74.006,
      timezone: 'America/New_York',
      alertEnabled: false,
      morningTime: '07:00',
      eveningTime: '19:00',
      rainThresholdPct: 65,
      aqiThreshold: 100,
    },
  ];
  for (const city of initialCities) watchlistStore.set(city.id, city);
}

seedDefaults();

function ensureUser(chatId = 'web-default'): UserPrefs {
  const existing = userStore.get(chatId);
  if (existing) return existing;
  const created: UserPrefs = {
    chatId,
    locationName: DEFAULT_CITY,
    latitude: DEFAULT_LAT,
    longitude: DEFAULT_LON,
    timezone: DEFAULT_TIMEZONE,
    units: 'metric',
    alertEnabled: true,
    alertTime: DEFAULT_ALERT_TIME,
    morningEnabled: true,
    morningTime: DEFAULT_ALERT_TIME,
    eveningEnabled: false,
    eveningTime: '19:00',
    quietHoursEnabled: true,
    quietStart: '22:00',
    quietEnd: '06:30',
    rainAlertEnabled: true,
    rainThresholdPct: 60,
    stormAlertEnabled: true,
    heatAlertEnabled: true,
    heatThresholdC: 32,
    aqiAlertEnabled: true,
    aqiThreshold: 100,
    digestTemplate: DEFAULT_DIGEST_TEMPLATE,
  };
  userStore.set(chatId, created);
  return created;
}

function updateUserLocation(
  chatId: string,
  locationName: string,
  latitude: number,
  longitude: number,
  timezone: string,
): UserPrefs {
  const current = ensureUser(chatId);
  const updated: UserPrefs = {
    ...current,
    locationName,
    latitude,
    longitude,
    timezone: timezone || DEFAULT_TIMEZONE,
  };
  userStore.set(chatId, updated);
  return updated;
}

// ---------------------------------------------------------------------------
// Open-Meteo API Clients
// ---------------------------------------------------------------------------
async function geocodeCities(query: string, count = 6): Promise<GeoLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const url = new URL(GEOCODING_URL);
  url.searchParams.set('name', trimmed);
  url.searchParams.set('count', String(Math.max(1, Math.min(count, 10))));
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!resp.ok) throw new Error(`Geocoding failed (${resp.status})`);
  const data = (await resp.json()) as {
    results?: Array<{
      name?: string;
      country?: string;
      admin1?: string;
      latitude: number;
      longitude: number;
      timezone?: string;
    }>;
  };

  return (data.results ?? []).map((r) => {
    const name = r.name || trimmed;
    const admin1 = r.admin1 || '';
    const country = r.country || '';
    return {
      name,
      country,
      admin1,
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      timezone: r.timezone || 'auto',
      displayName: formatLocationDisplay(name, admin1, country),
    };
  });
}

async function fetchWeatherBundle(
  lat: number,
  lon: number,
  units: Units = 'metric',
  days = 7,
): Promise<WeatherBundle> {
  const safeDays = Math.max(1, Math.min(Math.round(days), 16));
  const tempUnit = units === 'imperial' ? 'fahrenheit' : 'celsius';
  const windUnit = units === 'imperial' ? 'mph' : 'kmh';
  const precipUnit = units === 'imperial' ? 'inch' : 'mm';

  const forecastUrl = new URL(FORECAST_URL);
  forecastUrl.searchParams.set('latitude', String(lat));
  forecastUrl.searchParams.set('longitude', String(lon));
  forecastUrl.searchParams.set(
    'current',
    [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'precipitation',
      'weather_code',
      'cloud_cover',
      'surface_pressure',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
      'is_day',
    ].join(','),
  );
  forecastUrl.searchParams.set(
    'hourly',
    [
      'temperature_2m',
      'precipitation_probability',
      'precipitation',
      'weather_code',
      'wind_speed_10m',
      'relative_humidity_2m',
    ].join(','),
  );
  forecastUrl.searchParams.set(
    'daily',
    [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'precipitation_probability_max',
      'wind_speed_10m_max',
      'uv_index_max',
      'sunrise',
      'sunset',
    ].join(','),
  );
  forecastUrl.searchParams.set('temperature_unit', tempUnit);
  forecastUrl.searchParams.set('wind_speed_unit', windUnit);
  forecastUrl.searchParams.set('precipitation_unit', precipUnit);
  forecastUrl.searchParams.set('timezone', 'auto');
  forecastUrl.searchParams.set('forecast_days', String(safeDays));

  const aqiUrl = new URL(AIR_QUALITY_URL);
  aqiUrl.searchParams.set('latitude', String(lat));
  aqiUrl.searchParams.set('longitude', String(lon));
  aqiUrl.searchParams.set('current', 'us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide');
  aqiUrl.searchParams.set('timezone', 'auto');

  const [forecastRes, aqiRes] = await Promise.allSettled([
    fetch(forecastUrl, { signal: AbortSignal.timeout(15000) }),
    fetch(aqiUrl, { signal: AbortSignal.timeout(10000) }),
  ]);

  if (forecastRes.status !== 'fulfilled' || !forecastRes.value.ok) {
    const status = forecastRes.status === 'fulfilled' ? forecastRes.value.status : 'timeout';
    throw new Error(`Open-Meteo forecast error (${status})`);
  }

  const raw = (await forecastRes.value.json()) as {
    latitude: number;
    longitude: number;
    timezone: string;
    timezone_abbreviation: string;
    current: Record<string, number | string>;
    hourly: {
      time: string[];
      temperature_2m: number[];
      precipitation_probability: number[];
      precipitation: number[];
      weather_code: number[];
      wind_speed_10m: number[];
      relative_humidity_2m: number[];
    };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_sum: number[];
      precipitation_probability_max: number[];
      wind_speed_10m_max: number[];
      uv_index_max: number[];
      sunrise: string[];
      sunset: string[];
    };
  };

  let airQuality: AirQualityData | null = null;
  if (aqiRes.status === 'fulfilled' && aqiRes.value.ok) {
    try {
      const aqiRaw = (await aqiRes.value.json()) as { current?: Record<string, number | null> };
      if (aqiRaw.current && aqiRaw.current.us_aqi != null) {
        airQuality = {
          usAqi: Math.round(Number(aqiRaw.current.us_aqi ?? 0)),
          pm25: Number((aqiRaw.current.pm2_5 ?? 0).toFixed(1)),
          pm10: Number((aqiRaw.current.pm10 ?? 0).toFixed(1)),
          ozone: Math.round(Number(aqiRaw.current.ozone ?? 0)),
          nitrogenDioxide: Number((aqiRaw.current.nitrogen_dioxide ?? 0).toFixed(1)),
        };
      }
    } catch {
      airQuality = null;
    }
  }

  const curTimeStr = String(raw.current.time ?? '');
  const curHourPrefix = curTimeStr.slice(0, 13);
  const startIdx = Math.max(
    0,
    raw.hourly.time.findIndex((t) => t.slice(0, 13) >= curHourPrefix),
  );

  const buildPoint = (idx: number, labelOverride?: string): HourlyPoint => {
    const t = raw.hourly.time[idx];
    const hhmm = t.split('T')[1]?.slice(0, 5) ?? t;
    return {
      time: t,
      label: labelOverride ?? hhmm,
      temperature: Number(raw.hourly.temperature_2m[idx] ?? 0),
      precipProbability: Number(raw.hourly.precipitation_probability[idx] ?? 0),
      precipitation: Number(raw.hourly.precipitation[idx] ?? 0),
      weatherCode: Number(raw.hourly.weather_code[idx] ?? 0),
      windSpeed: Number(raw.hourly.wind_speed_10m[idx] ?? 0),
      humidity: Number(raw.hourly.relative_humidity_2m[idx] ?? 0),
    };
  };

  const hourly: HourlyPoint[] = raw.hourly.time
    .slice(startIdx, startIdx + 24)
    .map((_, i) => buildPoint(startIdx + i, i === 0 ? 'Now' : undefined));

  const hourlyByDate: Record<string, HourlyPoint[]> = {};
  for (let i = 0; i < raw.hourly.time.length; i++) {
    const dateKey = raw.hourly.time[i].slice(0, 10);
    if (!hourlyByDate[dateKey]) hourlyByDate[dateKey] = [];
    hourlyByDate[dateKey].push(buildPoint(i));
  }

  const daily: DailyForecast[] = raw.daily.time.map((date, i) => ({
    date,
    weatherCode: Number(raw.daily.weather_code[i] ?? 0),
    tempMax: Number(raw.daily.temperature_2m_max[i] ?? 0),
    tempMin: Number(raw.daily.temperature_2m_min[i] ?? 0),
    precipitationSum: Number(raw.daily.precipitation_sum[i] ?? 0),
    precipProbabilityMax: Number(raw.daily.precipitation_probability_max[i] ?? 0),
    windSpeedMax: Number(raw.daily.wind_speed_10m_max[i] ?? 0),
    uvIndexMax: Number(raw.daily.uv_index_max?.[i] ?? 0),
    sunrise: raw.daily.sunrise?.[i] ?? '',
    sunset: raw.daily.sunset?.[i] ?? '',
  }));

  return {
    latitude: raw.latitude,
    longitude: raw.longitude,
    timezone: raw.timezone,
    timezoneAbbreviation: raw.timezone_abbreviation || '',
    units,
    current: {
      time: curTimeStr,
      temperature: Number(raw.current.temperature_2m ?? 0),
      feelsLike: Number(raw.current.apparent_temperature ?? 0),
      humidity: Number(raw.current.relative_humidity_2m ?? 0),
      precipitation: Number(raw.current.precipitation ?? 0),
      weatherCode: Number(raw.current.weather_code ?? 0),
      cloudCover: Number(raw.current.cloud_cover ?? 0),
      surfacePressure: Number(raw.current.surface_pressure ?? 0),
      windSpeed: Number(raw.current.wind_speed_10m ?? 0),
      windDirection: Number(raw.current.wind_direction_10m ?? 0),
      windGusts: Number(raw.current.wind_gusts_10m ?? 0),
      isDay: Number(raw.current.is_day ?? 1),
    },
    today: {
      tempMax: daily[0]?.tempMax ?? Number(raw.current.temperature_2m ?? 0),
      tempMin: daily[0]?.tempMin ?? Number(raw.current.temperature_2m ?? 0),
      precipProbabilityMax: daily[0]?.precipProbabilityMax ?? 0,
      sunrise: daily[0]?.sunrise ?? '',
      sunset: daily[0]?.sunset ?? '',
      uvIndexMax: daily[0]?.uvIndexMax ?? 0,
    },
    hourly,
    hourlyByDate,
    daily,
    airQuality,
  };
}

// ---------------------------------------------------------------------------
// Bot Message Formatters & Command Engine
// ---------------------------------------------------------------------------
function formatCurrentText(label: string, data: WeatherBundle): string {
  const { desc, emoji } = describeWmo(data.current.weatherCode);
  const tSym = data.units === 'imperial' ? '°F' : '°C';
  const wSym = data.units === 'imperial' ? 'mph' : 'km/h';
  const pSym = data.units === 'imperial' ? 'in' : 'mm';
  const sr = data.today.sunrise.split('T')[1]?.slice(0, 5) ?? '--:--';
  const ss = data.today.sunset.split('T')[1]?.slice(0, 5) ?? '--:--';
  const aqiLine = data.airQuality ? `\nAir Quality: US AQI ${data.airQuality.usAqi} (PM2.5: ${data.airQuality.pm25} µg/m³)` : '';

  return [
    `${emoji} Weather in ${label}`,
    `${desc}`,
    '',
    `Temperature: ${data.current.temperature}${tSym} (feels like ${data.current.feelsLike}${tSym})`,
    `High / Low: ${data.today.tempMax}${tSym} / ${data.today.tempMin}${tSym}`,
    `Rain chance today: ${data.today.precipProbabilityMax}%`,
    `Humidity: ${data.current.humidity}%`,
    `Wind: ${data.current.windSpeed} ${wSym} (${data.current.windDirection}°) · gusts ${data.current.windGusts} ${wSym}`,
    `Precipitation: ${data.current.precipitation} ${pSym}`,
    `Cloud cover: ${data.current.cloudCover}% · Pressure: ${data.current.surfacePressure} hPa`,
    `Peak UV: ${data.today.uvIndexMax.toFixed(1)} · Sunrise: ${sr} · Sunset: ${ss} (${data.timezoneAbbreviation})${aqiLine}`,
    `Updated: ${data.current.time.replace('T', ' ')} ${data.timezoneAbbreviation}`,
  ].join('\n');
}

function formatForecastText(label: string, data: WeatherBundle, days = 5): string {
  const tSym = data.units === 'imperial' ? '°F' : '°C';
  const wSym = data.units === 'imperial' ? 'mph' : 'km/h';
  const pSym = data.units === 'imperial' ? 'in' : 'mm';
  const subset = data.daily.slice(0, days);

  const lines = [`📅 ${subset.length}-Day Forecast — ${label}`, ''];
  for (const d of subset) {
    const { desc, emoji } = describeWmo(d.weatherCode);
    lines.push(
      `${d.date} — ${emoji} ${desc}\n  ${d.tempMin}${tSym} → ${d.tempMax}${tSym}  |  Rain ${d.precipProbabilityMax}% (${d.precipitationSum} ${pSym})  |  Wind ${d.windSpeedMax} ${wSym}`,
    );
  }
  return lines.join('\n');
}

function formatHourlyText(label: string, data: WeatherBundle): string {
  const tSym = data.units === 'imperial' ? '°F' : '°C';
  const lines = [`⏱️ Next 12 Hours — ${label}`, ''];
  for (const h of data.hourly.slice(0, 12)) {
    const { emoji } = describeWmo(h.weatherCode);
    lines.push(`${h.label.padEnd(5, ' ')}  ${emoji}  ${h.temperature}${tSym}  |  Rain ${h.precipProbability}%`);
  }
  return lines.join('\n');
}

function formatAqiText(label: string, data: WeatherBundle): string {
  if (!data.airQuality) return `Air quality data is currently unavailable for ${label}.`;
  const aq = data.airQuality;
  const level = aq.usAqi <= 50 ? 'Good' : aq.usAqi <= 100 ? 'Moderate' : aq.usAqi <= 150 ? 'Sensitive' : 'Unhealthy';
  return [
    `🌬️ Air Quality — ${label}`,
    '',
    `US AQI: ${aq.usAqi} (${level})`,
    `PM2.5: ${aq.pm25} µg/m³`,
    `PM10: ${aq.pm10} µg/m³`,
    `Ozone (O₃): ${aq.ozone} µg/m³`,
    `Nitrogen Dioxide (NO₂): ${aq.nitrogenDioxide} µg/m³`,
  ].join('\n');
}

function formatHelpText(): string {
  return [
    'Weather Tracker Bot — Commands',
    '',
    '/weather [city] — Current weather',
    '/forecast [city] — 5-day forecast',
    '/hourly [city] — Next 12-hour outlook',
    '/aqi [city] — Air quality index & pollutants',
    '/digest — Preview your custom digest template',
    '/alerts — Check active rain, storm, heat & AQI rules',
    '/setlocation <city> — Update default location',
    '/alert on [HH:MM] | off — Manage morning digest',
    '/units — Toggle Metric (°C) / Imperial (°F)',
    '/status — View saved preferences',
  ].join('\n');
}

async function executeBotCommand(
  chatId: string,
  rawInput: string,
  locationPin?: { latitude: number; longitude: number },
): Promise<BotCommandResponse> {
  let prefs = ensureUser(chatId);

  if (locationPin && isValidCoord(locationPin.latitude, locationPin.longitude)) {
    const label = `GPS (${locationPin.latitude.toFixed(4)}, ${locationPin.longitude.toFixed(4)})`;
    const data = await fetchWeatherBundle(locationPin.latitude, locationPin.longitude, prefs.units, 7);
    prefs = updateUserLocation(chatId, label, locationPin.latitude, locationPin.longitude, data.timezone || DEFAULT_TIMEZONE);
    return {
      text: `📍 Saved your exact location: ${label}\nTimezone: ${prefs.timezone}\n\n${formatCurrentText(label, data)}`,
      prefs,
      weatherCard: { label, data, kind: 'current' },
    };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) return { text: formatHelpText(), prefs };

  const lower = trimmed.toLowerCase();
  let cmdText = trimmed;
  if (lower === 'my weather' || lower === '🌤️ my weather') cmdText = '/weather';
  else if (lower === '5-day forecast' || lower === '📅 5-day forecast') cmdText = '/forecast';
  else if (lower === 'air quality' || lower === '🌬️ air quality') cmdText = '/aqi';
  else if (lower === 'status' || lower === '⚙️ status') cmdText = '/status';

  const parts = cmdText.split(/\s+/);
  const command = parts[0].toLowerCase().replace(/@\w+$/, '');
  const args = parts.slice(1);
  const argString = args.join(' ').trim();

  if (command === '/start') {
    return {
      text: `👋 Welcome to Global Weather Tracker Bot!\n\nSaved location: ${prefs.locationName}.\n\n${formatHelpText()}`,
      prefs,
    };
  }

  if (command === '/help') return { text: formatHelpText(), prefs };

  if (command === '/digest') {
    const data = await fetchWeatherBundle(prefs.latitude, prefs.longitude, prefs.units, 7);
    return {
      text: renderTemplateServer(prefs.digestTemplate, prefs.locationName, data, prefs),
      prefs,
      weatherCard: { label: prefs.locationName, data, kind: 'current' },
    };
  }

  if (command === '/alerts') {
    const data = await fetchWeatherBundle(prefs.latitude, prefs.longitude, prefs.units, 7);
    const active = evaluateServerAlerts(data, prefs);
    const quiet = isQuietHoursActive(prefs) ? `\nQuiet hours active right now (${prefs.quietStart}–${prefs.quietEnd}).` : '';
    const msg =
      active.length > 0
        ? `Active Threshold Alerts — ${prefs.locationName}\n\n${active.map((a) => `• ${a}`).join('\n')}${quiet}`
        : `No threshold alerts triggered for ${prefs.locationName}.${quiet}`;
    return { text: msg, prefs };
  }

  if (command === '/weather') {
    let label = prefs.locationName;
    let lat = prefs.latitude;
    let lon = prefs.longitude;
    if (argString) {
      const results = await geocodeCities(argString, 1);
      if (results.length === 0) return { text: `Could not find "${argString}". Try adding a country name.`, prefs };
      label = results[0].displayName;
      lat = results[0].latitude;
      lon = results[0].longitude;
    }
    const data = await fetchWeatherBundle(lat, lon, prefs.units, 7);
    return { text: formatCurrentText(label, data), prefs, weatherCard: { label, data, kind: 'current' } };
  }

  if (command === '/forecast') {
    let label = prefs.locationName;
    let lat = prefs.latitude;
    let lon = prefs.longitude;
    if (argString) {
      const results = await geocodeCities(argString, 1);
      if (results.length === 0) return { text: `Could not find "${argString}".`, prefs };
      label = results[0].displayName;
      lat = results[0].latitude;
      lon = results[0].longitude;
    }
    const data = await fetchWeatherBundle(lat, lon, prefs.units, 7);
    return { text: formatForecastText(label, data, 5), prefs, weatherCard: { label, data, kind: 'forecast' } };
  }

  if (command === '/hourly') {
    let label = prefs.locationName;
    let lat = prefs.latitude;
    let lon = prefs.longitude;
    if (argString) {
      const results = await geocodeCities(argString, 1);
      if (results.length === 0) return { text: `Could not find "${argString}".`, prefs };
      label = results[0].displayName;
      lat = results[0].latitude;
      lon = results[0].longitude;
    }
    const data = await fetchWeatherBundle(lat, lon, prefs.units, 7);
    return { text: formatHourlyText(label, data), prefs, weatherCard: { label, data, kind: 'hourly' } };
  }

  if (command === '/aqi') {
    let label = prefs.locationName;
    let lat = prefs.latitude;
    let lon = prefs.longitude;
    if (argString) {
      const results = await geocodeCities(argString, 1);
      if (results.length === 0) return { text: `Could not find "${argString}".`, prefs };
      label = results[0].displayName;
      lat = results[0].latitude;
      lon = results[0].longitude;
    }
    const data = await fetchWeatherBundle(lat, lon, prefs.units, 7);
    return { text: formatAqiText(label, data), prefs, weatherCard: { label, data, kind: 'aqi' } };
  }

  if (command === '/setlocation') {
    if (!argString) return { text: 'Usage: /setlocation Nairobi or share a GPS pin.', prefs };
    const results = await geocodeCities(argString, 1);
    if (results.length === 0) return { text: `Could not find "${argString}".`, prefs };
    const r = results[0];
    prefs = updateUserLocation(chatId, r.displayName, r.latitude, r.longitude, r.timezone);
    return {
      text: `Default location updated to ${prefs.locationName}\nCoordinates: ${prefs.latitude.toFixed(4)}, ${prefs.longitude.toFixed(4)} (${prefs.timezone})`,
      prefs,
    };
  }

  if (command === '/alert') {
    if (!args[0]) {
      return {
        text: `Morning Digest: ${prefs.morningEnabled ? `ON (${prefs.morningTime})` : 'OFF'}\nEvening Digest: ${prefs.eveningEnabled ? `ON (${prefs.eveningTime})` : 'OFF'}\nQuiet Hours: ${prefs.quietHoursEnabled ? `${prefs.quietStart}–${prefs.quietEnd}` : 'OFF'}\n\nUse /alert on 07:30 or /alert off.`,
        prefs,
      };
    }
    const action = args[0].toLowerCase();
    if (action === 'on') {
      const nextTime = args[1] || prefs.morningTime || DEFAULT_ALERT_TIME;
      if (!parseHhmm(nextTime)) return { text: 'Invalid time format. Use 24h HH:MM, e.g. /alert on 07:30.', prefs };
      const padded = padHhmm(nextTime);
      prefs = { ...prefs, alertEnabled: true, alertTime: padded, morningEnabled: true, morningTime: padded };
      userStore.set(chatId, prefs);
      return { text: `Morning digest enabled for ${padded} (${prefs.timezone}) — ${prefs.locationName}.`, prefs };
    }
    if (action === 'off') {
      prefs = { ...prefs, alertEnabled: false, morningEnabled: false };
      userStore.set(chatId, prefs);
      return { text: 'Morning digest disabled.', prefs };
    }
    return { text: 'Usage: /alert on [HH:MM] or /alert off', prefs };
  }

  if (command === '/units') {
    const nextUnits: Units = prefs.units === 'metric' ? 'imperial' : 'metric';
    prefs = { ...prefs, units: nextUnits };
    userStore.set(chatId, prefs);
    return { text: `Units switched to ${nextUnits === 'imperial' ? 'Imperial (°F, mph, in)' : 'Metric (°C, km/h, mm)'}.`, prefs };
  }

  if (command === '/status') {
    return {
      text: [
        'Your Weather Bot Settings',
        '',
        `Location: ${prefs.locationName}`,
        `Coordinates: ${prefs.latitude.toFixed(4)}, ${prefs.longitude.toFixed(4)} (${prefs.timezone})`,
        `Units: ${prefs.units === 'imperial' ? 'Imperial (°F, mph, in)' : 'Metric (°C, km/h, mm)'}`,
        `Morning Digest: ${prefs.morningEnabled ? `ON at ${prefs.morningTime}` : 'OFF'}`,
        `Evening Digest: ${prefs.eveningEnabled ? `ON at ${prefs.eveningTime}` : 'OFF'}`,
        `Quiet Hours: ${prefs.quietHoursEnabled ? `${prefs.quietStart}–${prefs.quietEnd}` : 'OFF'}`,
        `Thresholds: Rain ≥${prefs.rainThresholdPct}% · Heat ≥${prefs.heatThresholdC}°C · AQI ≥${prefs.aqiThreshold}`,
      ].join('\n'),
      prefs,
    };
  }

  if (!command.startsWith('/')) {
    const results = await geocodeCities(trimmed, 1);
    if (results.length > 0) {
      const data = await fetchWeatherBundle(results[0].latitude, results[0].longitude, prefs.units, 7);
      return { text: formatCurrentText(results[0].displayName, data), prefs, weatherCard: { label: results[0].displayName, data, kind: 'current' } };
    }
  }

  return { text: `Unknown command "${command}". Send /help to see available commands.`, prefs };
}

// ---------------------------------------------------------------------------
// Optional Live Telegram Bot Polling
// ---------------------------------------------------------------------------
let liveBotUsername: string | null = null;
let telegramOffset = 0;
let pollingActive = false;

async function telegramApiCall(method: string, payload?: Record<string, unknown>) {
  if (!BOT_TOKEN) return null;
  const resp = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(35000),
  });
  if (!resp.ok) throw new Error(`Telegram API ${method} failed (${resp.status})`);
  return (await resp.json()) as { ok: boolean; result: unknown };
}

async function sendTelegramMessage(chatId: string | number, text: string) {
  if (!BOT_TOKEN) return;
  await telegramApiCall('sendMessage', {
    chat_id: chatId,
    text,
    reply_markup: {
      keyboard: [
        [{ text: '🌤️ My Weather' }, { text: '📅 5-Day Forecast' }],
        [{ text: '📍 Share Location', request_location: true }, { text: '⚙️ Status' }],
      ],
      resize_keyboard: true,
    },
  });
}

async function startTelegramPolling() {
  if (!BOT_TOKEN || pollingActive) return;
  pollingActive = true;
  try {
    const me = await telegramApiCall('getMe');
    if (me?.ok && me.result && typeof me.result === 'object') {
      liveBotUsername = (me.result as { username?: string }).username ?? null;
      console.log(`Telegram bot connected as @${liveBotUsername ?? 'unknown'}`);
    }
  } catch (err) {
    console.warn('Could not verify TELEGRAM_BOT_TOKEN; running web simulator mode.', err);
    pollingActive = false;
    return;
  }

  const loop = async () => {
    while (pollingActive) {
      try {
        const res = await telegramApiCall('getUpdates', {
          offset: telegramOffset,
          timeout: 25,
          allowed_updates: ['message'],
        });
        const updates = Array.isArray(res?.result) ? res.result : [];
        for (const u of updates as Array<{
          update_id: number;
          message?: {
            chat?: { id: number };
            text?: string;
            location?: { latitude: number; longitude: number };
          };
        }>) {
          telegramOffset = u.update_id + 1;
          const msg = u.message;
          if (!msg?.chat?.id) continue;
          const chatId = String(msg.chat.id);
          try {
            const out = await executeBotCommand(chatId, msg.text ?? '', msg.location);
            await sendTelegramMessage(chatId, out.text);
          } catch (cmdErr) {
            console.error('Error handling Telegram command:', cmdErr);
            await sendTelegramMessage(chatId, 'Could not fetch weather right now. Please try again.').catch(() => {});
          }
        }
      } catch (pollErr) {
        console.warn('Telegram polling interrupted; retrying in 5s...', pollErr);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  };
  void loop();
}

// ---------------------------------------------------------------------------
// Digest & Threshold Scheduler
// ---------------------------------------------------------------------------
async function recordAndDispatchDigest(
  prefs: UserPrefs,
  channel: 'telegram' | 'simulator' | 'web',
  kind: AlertKind,
  triggeredRule: string,
): Promise<AlertDelivery> {
  const data = await fetchWeatherBundle(prefs.latitude, prefs.longitude, prefs.units, 7);
  const { desc } = describeWmo(data.current.weatherCode);
  const tSym = prefs.units === 'imperial' ? '°F' : '°C';
  const summary = `${desc}, ${data.current.temperature}${tSym} (H ${data.today.tempMax}${tSym} / L ${data.today.tempMin}${tSym}), ${data.today.precipProbabilityMax}% rain`;
  const messagePreview = renderTemplateServer(prefs.digestTemplate, prefs.locationName, data, prefs);

  if (channel === 'telegram' && BOT_TOKEN && !prefs.chatId.startsWith('web-')) {
    await sendTelegramMessage(prefs.chatId, messagePreview);
  }

  const delivery: AlertDelivery = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    chatId: prefs.chatId,
    locationName: prefs.locationName,
    kind,
    sentAt: new Date().toISOString(),
    channel,
    summary,
    messagePreview,
    triggeredRule,
    temperature: data.current.temperature,
    units: prefs.units,
    weatherCode: data.current.weatherCode,
  };
  alertHistory.unshift(delivery);
  if (alertHistory.length > 50) alertHistory.length = 50;
  return delivery;
}

setInterval(() => {
  const now = new Date();
  for (const prefs of userStore.values()) {
    if (isQuietHoursActive(prefs, now)) continue;
    try {
      const hhmm = getLocalHhmm(prefs.timezone, now);
      const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: prefs.timezone }).format(now);
      const channel = BOT_TOKEN && !prefs.chatId.startsWith('web-') ? 'telegram' : 'simulator';

      if (prefs.morningEnabled && hhmm === prefs.morningTime) {
        const key = `${prefs.chatId}:${dateKey}:morning:${prefs.morningTime}`;
        if (!sentDigestKeys.has(key)) {
          sentDigestKeys.add(key);
          void recordAndDispatchDigest(prefs, channel, 'morning', `Morning digest (${prefs.morningTime})`).catch(() => {});
        }
      }

      if (prefs.eveningEnabled && hhmm === prefs.eveningTime) {
        const key = `${prefs.chatId}:${dateKey}:evening:${prefs.eveningTime}`;
        if (!sentDigestKeys.has(key)) {
          sentDigestKeys.add(key);
          void recordAndDispatchDigest(prefs, channel, 'evening', `Evening digest (${prefs.eveningTime})`).catch(() => {});
        }
      }
    } catch {
      // ignore invalid tz
    }
  }
}, 60_000);

// ---------------------------------------------------------------------------
// Express App & API Routes
// ---------------------------------------------------------------------------
async function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/api/geocode', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const count = Number(req.query.count ?? 6);
      if (q.length < 2) return res.json({ results: [] });
      const results = await geocodeCities(q, Number.isFinite(count) ? count : 6);
      res.json({ results });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Geocoding error' });
    }
  });

  app.get('/api/weather', async (req: Request, res: Response) => {
    try {
      const lat = Number(req.query.lat ?? DEFAULT_LAT);
      const lon = Number(req.query.lon ?? DEFAULT_LON);
      if (!isValidCoord(lat, lon)) return res.status(400).json({ error: 'Invalid latitude or longitude' });
      const units = normalizeUnits(req.query.units);
      const days = Number(req.query.days ?? 7);
      const bundle = await fetchWeatherBundle(lat, lon, units, Number.isFinite(days) ? days : 7);
      res.json(bundle);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Weather fetch failed' });
    }
  });

  app.get('/api/preferences', (_req: Request, res: Response) => {
    res.json(ensureUser('web-default'));
  });

  app.patch('/api/preferences', (req: Request, res: Response) => {
    const current = ensureUser('web-default');
    const body = req.body as Partial<UserPrefs>;

    const nextLat =
      typeof body.latitude === 'number' && isValidCoord(body.latitude, body.longitude ?? current.longitude)
        ? body.latitude
        : current.latitude;
    const nextLon =
      typeof body.longitude === 'number' && isValidCoord(nextLat, body.longitude)
        ? body.longitude
        : current.longitude;

    const nextMorningTime = typeof body.morningTime === 'string' && parseHhmm(body.morningTime)
      ? padHhmm(body.morningTime)
      : typeof body.alertTime === 'string' && parseHhmm(body.alertTime)
        ? padHhmm(body.alertTime)
        : current.morningTime;

    const nextMorningEnabled =
      typeof body.morningEnabled === 'boolean'
        ? body.morningEnabled
        : typeof body.alertEnabled === 'boolean'
          ? body.alertEnabled
          : current.morningEnabled;

    const nextEveningTime = typeof body.eveningTime === 'string' && parseHhmm(body.eveningTime)
      ? padHhmm(body.eveningTime)
      : current.eveningTime;

    const nextQuietStart = typeof body.quietStart === 'string' && parseHhmm(body.quietStart)
      ? padHhmm(body.quietStart)
      : current.quietStart;

    const nextQuietEnd = typeof body.quietEnd === 'string' && parseHhmm(body.quietEnd)
      ? padHhmm(body.quietEnd)
      : current.quietEnd;

    const updated: UserPrefs = {
      ...current,
      locationName: typeof body.locationName === 'string' && body.locationName.trim() ? body.locationName.trim().slice(0, 160) : current.locationName,
      latitude: nextLat,
      longitude: nextLon,
      timezone: typeof body.timezone === 'string' && body.timezone.trim() ? body.timezone.trim().slice(0, 80) : current.timezone,
      units: body.units ? normalizeUnits(body.units) : current.units,
      alertEnabled: nextMorningEnabled,
      alertTime: nextMorningTime,
      morningEnabled: nextMorningEnabled,
      morningTime: nextMorningTime,
      eveningEnabled: typeof body.eveningEnabled === 'boolean' ? body.eveningEnabled : current.eveningEnabled,
      eveningTime: nextEveningTime,
      quietHoursEnabled: typeof body.quietHoursEnabled === 'boolean' ? body.quietHoursEnabled : current.quietHoursEnabled,
      quietStart: nextQuietStart,
      quietEnd: nextQuietEnd,
      rainAlertEnabled: typeof body.rainAlertEnabled === 'boolean' ? body.rainAlertEnabled : current.rainAlertEnabled,
      rainThresholdPct: typeof body.rainThresholdPct === 'number' ? Math.max(0, Math.min(100, body.rainThresholdPct)) : current.rainThresholdPct,
      stormAlertEnabled: typeof body.stormAlertEnabled === 'boolean' ? body.stormAlertEnabled : current.stormAlertEnabled,
      heatAlertEnabled: typeof body.heatAlertEnabled === 'boolean' ? body.heatAlertEnabled : current.heatAlertEnabled,
      heatThresholdC: typeof body.heatThresholdC === 'number' ? Math.max(0, Math.min(60, body.heatThresholdC)) : current.heatThresholdC,
      aqiAlertEnabled: typeof body.aqiAlertEnabled === 'boolean' ? body.aqiAlertEnabled : current.aqiAlertEnabled,
      aqiThreshold: typeof body.aqiThreshold === 'number' ? Math.max(0, Math.min(500, body.aqiThreshold)) : current.aqiThreshold,
      digestTemplate: typeof body.digestTemplate === 'string' ? body.digestTemplate.slice(0, 1500) : current.digestTemplate,
    };
    userStore.set('web-default', updated);
    res.json(updated);
  });

  app.get('/api/watchlist', async (req: Request, res: Response) => {
    const units = normalizeUnits(req.query.units ?? ensureUser('web-default').units);
    const cities = Array.from(watchlistStore.values());
    const settled = await Promise.allSettled(
      cities.map(async (city): Promise<WatchlistWeatherItem> => {
        try {
          const data = await fetchWeatherBundle(city.latitude, city.longitude, units, 1);
          const localTime = getLocalHhmm(city.timezone || data.timezone || 'UTC');
          return {
            ...city,
            weather: {
              temperature: data.current.temperature,
              feelsLike: data.current.feelsLike,
              weatherCode: data.current.weatherCode,
              precipProbabilityMax: data.today.precipProbabilityMax,
              windSpeed: data.current.windSpeed,
              humidity: data.current.humidity,
              timezoneAbbreviation: data.timezoneAbbreviation,
              isDay: data.current.isDay,
              localTime,
            },
          };
        } catch {
          return { ...city, weather: null };
        }
      }),
    );

    const items = settled
      .filter((s): s is PromiseFulfilledResult<WatchlistWeatherItem> => s.status === 'fulfilled')
      .map((s) => s.value);

    res.json({ items });
  });

  // Live weather batch fetch for any arbitrary list of cities (used by Firestore-synced watchlists)
  app.post('/api/watchlist/weather', async (req: Request, res: Response) => {
    const body = req.body as { cities?: WatchlistCity[]; units?: Units };
    const units = normalizeUnits(body.units ?? ensureUser('web-default').units);
    const cities = Array.isArray(body.cities) ? body.cities.slice(0, 20) : [];
    const settled = await Promise.allSettled(
      cities.map(async (city): Promise<WatchlistWeatherItem> => {
        try {
          const data = await fetchWeatherBundle(city.latitude, city.longitude, units, 1);
          const localTime = getLocalHhmm(city.timezone || data.timezone || 'UTC');
          return {
            ...city,
            weather: {
              temperature: data.current.temperature,
              feelsLike: data.current.feelsLike,
              weatherCode: data.current.weatherCode,
              precipProbabilityMax: data.today.precipProbabilityMax,
              windSpeed: data.current.windSpeed,
              humidity: data.current.humidity,
              timezoneAbbreviation: data.timezoneAbbreviation,
              isDay: data.current.isDay,
              localTime,
            },
          };
        } catch {
          return { ...city, weather: null };
        }
      }),
    );

    res.json({
      items: settled
        .filter((s): s is PromiseFulfilledResult<WatchlistWeatherItem> => s.status === 'fulfilled')
        .map((s) => s.value),
    });
  });

  app.post('/api/watchlist', (req: Request, res: Response) => {
    const body = req.body as Partial<WatchlistCity>;
    const lat = Number(body.latitude);
    const lon = Number(body.longitude);
    const name = String(body.name ?? '').trim().slice(0, 80);
    const displayName = String(body.displayName ?? name).trim().slice(0, 160);
    const timezone = String(body.timezone ?? DEFAULT_TIMEZONE).trim().slice(0, 80);

    if (!name || !isValidCoord(lat, lon)) {
      return res.status(400).json({ error: 'Valid city name and coordinates are required.' });
    }

    const id = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${lat.toFixed(2)}-${lon.toFixed(2)}`.replace(/[^a-z0-9_-]/g, '-');
    const city: WatchlistCity = {
      id,
      name,
      displayName,
      latitude: lat,
      longitude: lon,
      timezone,
      alertEnabled: Boolean(body.alertEnabled ?? false),
      morningTime: typeof body.morningTime === 'string' && parseHhmm(body.morningTime) ? padHhmm(body.morningTime) : '07:00',
      eveningTime: typeof body.eveningTime === 'string' && parseHhmm(body.eveningTime) ? padHhmm(body.eveningTime) : '19:00',
      rainThresholdPct: typeof body.rainThresholdPct === 'number' ? Math.max(0, Math.min(100, body.rainThresholdPct)) : 60,
      aqiThreshold: typeof body.aqiThreshold === 'number' ? Math.max(0, Math.min(500, body.aqiThreshold)) : 100,
    };
    watchlistStore.set(id, city);
    res.status(201).json(city);
  });

  app.patch('/api/watchlist/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const existing = watchlistStore.get(id);
    if (!existing) return res.status(404).json({ error: 'City not found' });
    const body = req.body as Partial<WatchlistCity>;
    const updated: WatchlistCity = {
      ...existing,
      alertEnabled: typeof body.alertEnabled === 'boolean' ? body.alertEnabled : existing.alertEnabled,
      morningTime: typeof body.morningTime === 'string' && parseHhmm(body.morningTime) ? padHhmm(body.morningTime) : existing.morningTime,
      eveningTime: typeof body.eveningTime === 'string' && parseHhmm(body.eveningTime) ? padHhmm(body.eveningTime) : existing.eveningTime,
      rainThresholdPct: typeof body.rainThresholdPct === 'number' ? Math.max(0, Math.min(100, body.rainThresholdPct)) : existing.rainThresholdPct,
      aqiThreshold: typeof body.aqiThreshold === 'number' ? Math.max(0, Math.min(500, body.aqiThreshold)) : existing.aqiThreshold,
    };
    watchlistStore.set(id, updated);
    res.json(updated);
  });

  app.delete('/api/watchlist/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!watchlistStore.has(id)) return res.status(404).json({ error: 'City not found in watchlist' });
    watchlistStore.delete(id);
    res.json({ deleted: id });
  });

  app.post('/api/bot/command', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        command?: string;
        location?: { latitude: number; longitude: number };
      };
      const out = await executeBotCommand('web-default', String(body.command ?? ''), body.location);
      res.json(out);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to execute bot command' });
    }
  });

  app.get('/api/bot/status', (_req: Request, res: Response) => {
    const activeAlerts = Array.from(userStore.values()).filter((u) => u.morningEnabled || u.eveningEnabled).length;
    const status: BotRuntimeStatus = {
      mode: pollingActive ? 'live' : 'simulator',
      tokenConfigured: Boolean(BOT_TOKEN),
      defaultCity: DEFAULT_CITY,
      defaultTimezone: DEFAULT_TIMEZONE,
      activeAlerts,
      botUsername: liveBotUsername,
    };
    res.json(status);
  });

  app.get('/api/alerts/history', (_req: Request, res: Response) => {
    res.json({ history: alertHistory });
  });

  app.post('/api/alerts/test', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { kind?: AlertKind; triggeredRule?: string; overridePrefs?: Partial<UserPrefs> };
      const base = ensureUser('web-default');
      const prefs: UserPrefs = body.overridePrefs ? { ...base, ...body.overridePrefs } : base;
      const delivery = await recordAndDispatchDigest(
        prefs,
        'simulator',
        body.kind ?? 'test',
        body.triggeredRule ?? 'Manual test digest',
      );
      res.status(201).json(delivery);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to generate test digest' });
    }
  });

  ensureUser('web-default');

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, host: HOST, port: PORT },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`Weather Tracker server running on http://${HOST}:${PORT}`);
    if (BOT_TOKEN) void startTelegramPolling();
    else console.log('TELEGRAM_BOT_TOKEN not set — Telegram Bot Simulator active via web console.');
  });
}

void createApp();
