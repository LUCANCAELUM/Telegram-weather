import type { UserPrefs, WeatherBundle } from '../types/weather';
import { classifyAqi, classifyUv, describeWmo, formatClock, formatDayName } from './wmo';
import { evaluateThresholdAlerts, generateComfortTips } from './alerts';

export type BriefingKind = 'morning' | 'evening';

function unitWords(units: 'metric' | 'imperial') {
  return {
    temp: units === 'imperial' ? 'degrees Fahrenheit' : 'degrees Celsius',
    wind: units === 'imperial' ? 'miles per hour' : 'kilometers per hour',
    precip: units === 'imperial' ? 'inches' : 'millimeters',
  };
}

function shortCityName(label: string): string {
  return label.split(',')[0].trim() || label;
}

export function buildMorningBriefingScript(
  locationName: string,
  data: WeatherBundle,
  prefs: UserPrefs,
): string {
  const city = shortCityName(locationName);
  const wmo = describeWmo(data.current.weatherCode).label.toLowerCase();
  const u = unitWords(data.units);
  const alerts = evaluateThresholdAlerts(data, prefs);
  const tips = generateComfortTips(data);
  const uv = classifyUv(data.today.uvIndexMax);

  const parts: string[] = [
    `Good morning. Here is your ${prefs.morningTime} weather briefing for ${city}.`,
    `Right now it is ${Math.round(data.current.temperature)} ${u.temp} with ${wmo}, feeling like ${Math.round(data.current.feelsLike)}.`,
    `Today expects a high of ${Math.round(data.today.tempMax)} and a low of ${Math.round(data.today.tempMin)} ${u.temp}.`,
    `There is a ${data.today.precipProbabilityMax} percent chance of rain today, with winds at ${Math.round(data.current.windSpeed)} ${u.wind} and humidity at ${data.current.humidity} percent.`,
    `Sunrise is at ${formatClock(data.today.sunrise)} and sunset is at ${formatClock(data.today.sunset)}. Peak UV is ${data.today.uvIndexMax.toFixed(1)}, which is ${uv.label.toLowerCase()}.`,
  ];

  if (data.airQuality) {
    const aqiInfo = classifyAqi(data.airQuality.usAqi);
    parts.push(`Air quality is ${aqiInfo.label.toLowerCase()} with a U.S. A Q I of ${data.airQuality.usAqi}.`);
  }

  if (alerts.length > 0) {
    parts.push(
      `Weather alert: ${alerts.map((a) => `${a.title}, ${a.valueLabel}`).join('. ')}.`,
    );
  } else {
    parts.push('No weather threshold alerts are triggered today.');
  }

  if (tips.length > 0) {
    parts.push(`Quick tip: ${tips[0].title}. ${tips[0].advice}`);
  }

  return parts.join(' ');
}

export function buildEveningBriefingScript(
  locationName: string,
  data: WeatherBundle,
  prefs: UserPrefs,
): string {
  const city = shortCityName(locationName);
  const wmo = describeWmo(data.current.weatherCode).label.toLowerCase();
  const u = unitWords(data.units);
  const alerts = evaluateThresholdAlerts(data, prefs);
  const tomorrow = data.daily[1];

  const parts: string[] = [
    `Good evening. Here is your ${prefs.eveningTime} weather wrap-up for ${city}.`,
    `Current conditions show ${wmo} at ${Math.round(data.current.temperature)} ${u.temp}, with winds near ${Math.round(data.current.windSpeed)} ${u.wind} and ${data.current.humidity} percent humidity.`,
    `Sunset today is at ${formatClock(data.today.sunset)}.`,
  ];

  if (tomorrow) {
    const tmrwDesc = describeWmo(tomorrow.weatherCode).label.toLowerCase();
    parts.push(
      `Looking ahead to ${formatDayName(tomorrow.date, 1).toLowerCase()}: expect ${tmrwDesc} with a high of ${Math.round(tomorrow.tempMax)} and a low of ${Math.round(tomorrow.tempMin)} ${u.temp}, and a ${tomorrow.precipProbabilityMax} percent chance of rain.`,
    );
  }

  if (alerts.length > 0) {
    parts.push(
      `Active weather alerts to keep in mind: ${alerts.map((a) => a.title).join(', ')}.`,
    );
  } else {
    parts.push('No weather threshold alerts are currently active.');
  }

  if (prefs.quietHoursEnabled) {
    parts.push(`Quiet hours are scheduled from ${prefs.quietStart} to ${prefs.quietEnd}. Have a restful evening.`);
  }

  return parts.join(' ');
}

export function sanitizeTextForSpeech(raw: string): string {
  return raw
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/°C/g, ' degrees Celsius')
    .replace(/°F/g, ' degrees Fahrenheit')
    .replace(/km\/h/g, ' kilometers per hour')
    .replace(/mph/g, ' miles per hour')
    .replace(/hPa/g, ' hectopascals')
    .replace(/µg\/m³/g, ' micrograms per cubic meter')
    .replace(/·|\|/g, ', ')
    .replace(/→/g, ' to ')
    .replace(/≥/g, ' at least ')
    .replace(/\s+/g, ' ')
    .trim();
}
