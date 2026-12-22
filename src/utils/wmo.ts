export interface WmoInfo {
  label: string;
  category: 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';
  emoji: string;
}

export const WMO_CODES: Record<number, WmoInfo> = {
  0: { label: 'Clear sky', category: 'clear', emoji: '☀️' },
  1: { label: 'Mainly clear', category: 'clear', emoji: '🌤️' },
  2: { label: 'Partly cloudy', category: 'partly', emoji: '⛅' },
  3: { label: 'Overcast', category: 'cloudy', emoji: '☁️' },
  45: { label: 'Fog', category: 'fog', emoji: '🌫️' },
  48: { label: 'Depositing rime fog', category: 'fog', emoji: '🌫️' },
  51: { label: 'Light drizzle', category: 'drizzle', emoji: '🌦️' },
  53: { label: 'Moderate drizzle', category: 'drizzle', emoji: '🌦️' },
  55: { label: 'Dense drizzle', category: 'rain', emoji: '🌧️' },
  56: { label: 'Light freezing drizzle', category: 'rain', emoji: '🌧️' },
  57: { label: 'Dense freezing drizzle', category: 'rain', emoji: '🌧️' },
  61: { label: 'Slight rain', category: 'rain', emoji: '🌧️' },
  63: { label: 'Moderate rain', category: 'rain', emoji: '🌧️' },
  65: { label: 'Heavy rain', category: 'rain', emoji: '🌧️' },
  66: { label: 'Light freezing rain', category: 'snow', emoji: '🌨️' },
  67: { label: 'Heavy freezing rain', category: 'snow', emoji: '🌨️' },
  71: { label: 'Slight snow fall', category: 'snow', emoji: '🌨️' },
  73: { label: 'Moderate snow fall', category: 'snow', emoji: '❄️' },
  75: { label: 'Heavy snow fall', category: 'snow', emoji: '❄️' },
  77: { label: 'Snow grains', category: 'snow', emoji: '❄️' },
  80: { label: 'Slight rain showers', category: 'drizzle', emoji: '🌦️' },
  81: { label: 'Moderate rain showers', category: 'rain', emoji: '🌧️' },
  82: { label: 'Violent rain showers', category: 'storm', emoji: '⛈️' },
  85: { label: 'Slight snow showers', category: 'snow', emoji: '🌨️' },
  86: { label: 'Heavy snow showers', category: 'snow', emoji: '❄️' },
  95: { label: 'Thunderstorm', category: 'storm', emoji: '⛈️' },
  96: { label: 'Thunderstorm with slight hail', category: 'storm', emoji: '⛈️' },
  99: { label: 'Thunderstorm with heavy hail', category: 'storm', emoji: '⛈️' },
};

export function describeWmo(code: number): WmoInfo {
  return WMO_CODES[code] ?? { label: 'Unknown conditions', category: 'partly', emoji: '🌡️' };
}

export function windCompass(degrees: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((degrees % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

export function classifyAqi(aqi: number): { label: string; color: string; bg: string; advice: string } {
  if (aqi <= 50) {
    return {
      label: 'Good',
      color: 'text-emerald-700 dark:text-emerald-400',
      bg: 'bg-emerald-500',
      advice: 'Air quality is satisfactory with little or no risk.',
    };
  }
  if (aqi <= 100) {
    return {
      label: 'Moderate',
      color: 'text-amber-700 dark:text-amber-400',
      bg: 'bg-amber-500',
      advice: 'Acceptable air quality; sensitive individuals should monitor symptoms.',
    };
  }
  if (aqi <= 150) {
    return {
      label: 'Sensitive',
      color: 'text-orange-700 dark:text-orange-400',
      bg: 'bg-orange-500',
      advice: 'Members of sensitive groups may experience health effects.',
    };
  }
  return {
    label: 'Unhealthy',
    color: 'text-red-700 dark:text-red-400',
    bg: 'bg-red-500',
    advice: 'Reduce prolonged or heavy outdoor exertion.',
  };
}

export function classifyUv(uv: number): { label: string; color: string } {
  if (uv < 3) return { label: 'Low', color: 'text-emerald-700 dark:text-emerald-400' };
  if (uv < 6) return { label: 'Moderate', color: 'text-amber-700 dark:text-amber-400' };
  if (uv < 8) return { label: 'High', color: 'text-orange-700 dark:text-orange-400' };
  return { label: 'Very High', color: 'text-red-700 dark:text-red-400' };
}

export function unitSymbols(units: 'metric' | 'imperial') {
  return {
    temp: units === 'imperial' ? '°F' : '°C',
    wind: units === 'imperial' ? 'mph' : 'km/h',
    precip: units === 'imperial' ? 'in' : 'mm',
  };
}

export function formatDayName(isoDate: string, index: number): string {
  if (index === 0) return 'Today';
  if (index === 1) return 'Tomorrow';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function formatClock(isoDateTime: string): string {
  const timePart = isoDateTime.split('T')[1];
  return timePart ? timePart.slice(0, 5) : isoDateTime;
}

export function getLocalTimeInZone(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone,
    }).format(new Date());
  } catch {
    return '--:--';
  }
}
