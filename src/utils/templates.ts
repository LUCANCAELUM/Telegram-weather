import type { UserPrefs, WeatherBundle } from '../types/weather';
import { classifyAqi, describeWmo, formatClock, unitSymbols } from './wmo';
import { evaluateThresholdAlerts, generateComfortTips } from './alerts';

export const DEFAULT_DIGEST_TEMPLATE = `{{emoji}} {{city}} — Daily Weather Brief
{{condition}}

Temp: {{temp}} (feels like {{feels_like}})
High / Low: {{high}} / {{low}}
Rain chance: {{rain_chance}} ({{precip}})
Wind: {{wind}} · Humidity: {{humidity}}
Peak UV: {{uv}} · Air Quality: {{aqi}}
Sunrise: {{sunrise}} · Sunset: {{sunset}}

{{alert_summary}}
{{tips}}`;

export const TEMPLATE_PRESETS: Array<{ id: string; name: string; body: string }> = [
  {
    id: 'morning-brief',
    name: 'Morning Brief',
    body: DEFAULT_DIGEST_TEMPLATE,
  },
  {
    id: 'compact',
    name: 'Compact Mobile',
    body: `{{emoji}} {{city}}: {{temp}} ({{condition}})
Range {{low}} → {{high}} · Rain {{rain_chance}} · Wind {{wind}}
{{alert_summary}}`,
  },
  {
    id: 'meteorologist',
    name: 'Full Report',
    body: `Weather Report — {{city}}
Condition: {{condition}}
Current: {{temp}} (Feels like {{feels_like}})
Today: High {{high}} / Low {{low}}
Precipitation: {{rain_chance}} ({{precip}})
Wind: {{wind}}
Humidity: {{humidity}}
UV Index: {{uv}}
Air Quality: {{aqi}}
Daylight: {{sunrise}} → {{sunset}}

Active Alerts:
{{alert_summary}}

Guidance:
{{tips}}`,
  },
];

export const TEMPLATE_VARIABLES: Array<{ token: string; desc: string }> = [
  { token: '{{city}}', desc: 'Location name' },
  { token: '{{emoji}}', desc: 'Weather icon' },
  { token: '{{condition}}', desc: 'WMO description' },
  { token: '{{temp}}', desc: 'Current temperature' },
  { token: '{{feels_like}}', desc: 'Feels-like temp' },
  { token: '{{high}}', desc: 'Today high' },
  { token: '{{low}}', desc: 'Today low' },
  { token: '{{rain_chance}}', desc: 'Peak rain %' },
  { token: '{{precip}}', desc: 'Current precip' },
  { token: '{{wind}}', desc: 'Wind speed' },
  { token: '{{humidity}}', desc: 'Relative humidity' },
  { token: '{{uv}}', desc: 'Peak UV index' },
  { token: '{{aqi}}', desc: 'US AQI reading' },
  { token: '{{sunrise}}', desc: 'Sunrise clock' },
  { token: '{{sunset}}', desc: 'Sunset clock' },
  { token: '{{alert_summary}}', desc: 'Triggered rules' },
  { token: '{{tips}}', desc: 'Top comfort tip' },
];

export function renderDigestTemplate(
  template: string,
  cityLabel: string,
  data: WeatherBundle,
  prefs: UserPrefs,
): string {
  const sym = unitSymbols(data.units);
  const wmo = describeWmo(data.current.weatherCode);
  const alerts = evaluateThresholdAlerts(data, prefs);
  const tips = generateComfortTips(data);
  const aqiText = data.airQuality
    ? `US AQI ${data.airQuality.usAqi} (${classifyAqi(data.airQuality.usAqi).label})`
    : 'Unavailable';

  const alertSummary =
    alerts.length > 0
      ? alerts.map((a) => `Alert: ${a.title} (${a.valueLabel})`).join('\n')
      : 'No active weather alerts.';

  const topTip = tips
    .slice(0, 2)
    .map((t) => `- ${t.title}: ${t.advice}`)
    .join('\n');

  const map: Record<string, string> = {
    '{{city}}': cityLabel,
    '{{emoji}}': wmo.emoji,
    '{{condition}}': wmo.label,
    '{{temp}}': `${data.current.temperature}${sym.temp}`,
    '{{feels_like}}': `${data.current.feelsLike}${sym.temp}`,
    '{{high}}': `${data.today.tempMax}${sym.temp}`,
    '{{low}}': `${data.today.tempMin}${sym.temp}`,
    '{{rain_chance}}': `${data.today.precipProbabilityMax}%`,
    '{{precip}}': `${data.current.precipitation} ${sym.precip}`,
    '{{wind}}': `${data.current.windSpeed} ${sym.wind}`,
    '{{humidity}}': `${data.current.humidity}%`,
    '{{uv}}': data.today.uvIndexMax.toFixed(1),
    '{{aqi}}': aqiText,
    '{{sunrise}}': formatClock(data.today.sunrise),
    '{{sunset}}': formatClock(data.today.sunset),
    '{{alert_summary}}': alertSummary,
    '{{tips}}': topTip,
  };

  let out = template || DEFAULT_DIGEST_TEMPLATE;
  for (const [token, value] of Object.entries(map)) {
    out = out.split(token).join(value);
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}
