import type { ComfortTip, TriggeredAlert, UserPrefs, WeatherBundle } from '../types/weather';
import { getLocalTimeInZone, unitSymbols } from './wmo';

const STORM_CODES = new Set([82, 95, 96, 99]);

export function isWithinQuietHours(prefs: UserPrefs, referenceDate = new Date()): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const localHhmm = getLocalTimeInZone(prefs.timezone || 'UTC');
  if (!/^\d{2}:\d{2}$/.test(localHhmm)) return false;

  const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  const now = toMinutes(localHhmm);
  const start = toMinutes(prefs.quietStart);
  const end = toMinutes(prefs.quietEnd);
  if (start === end) return false;
  if (start < end) {
    return now >= start && now < end;
  }
  // Overnight wrap-around (e.g. 22:00 -> 06:30)
  return now >= start || now < end;
  void referenceDate;
}

export function evaluateThresholdAlerts(data: WeatherBundle, prefs: UserPrefs): TriggeredAlert[] {
  const alerts: TriggeredAlert[] = [];
  const sym = unitSymbols(data.units);

  // Rain chance threshold (today peak or next 24h max)
  const peakRain = Math.max(
    data.today.precipProbabilityMax,
    ...data.hourly.slice(0, 24).map((h) => h.precipProbability),
  );
  if (prefs.rainAlertEnabled && peakRain >= prefs.rainThresholdPct) {
    alerts.push({
      id: 'rain-threshold',
      type: 'rain',
      severity: peakRain >= 80 ? 'critical' : 'warning',
      title: 'Rain likelihood above threshold',
      detail: `Peak rain probability reaches ${peakRain}% within the next 24 hours (rule: ≥${prefs.rainThresholdPct}%).`,
      valueLabel: `${peakRain}%`,
    });
  }

  // Storm alert
  const currentStorm = STORM_CODES.has(data.current.weatherCode);
  const upcomingStorm = data.hourly.slice(0, 24).find((h) => STORM_CODES.has(h.weatherCode));
  if (prefs.stormAlertEnabled && (currentStorm || upcomingStorm)) {
    alerts.push({
      id: 'storm-alert',
      type: 'storm',
      severity: 'critical',
      title: currentStorm ? 'Active storm conditions' : `Storm risk around ${upcomingStorm?.label ?? 'today'}`,
      detail: currentStorm
        ? 'Severe rain showers or thunderstorm reported right now.'
        : 'Open-Meteo forecasts convective storm activity within the next 24 hours.',
      valueLabel: currentStorm ? 'Active' : upcomingStorm?.label ?? 'Soon',
    });
  }

  // Heat threshold (convert threshold C -> F when imperial)
  const heatLimit =
    data.units === 'imperial'
      ? Math.round((prefs.heatThresholdC * 9) / 5 + 32)
      : prefs.heatThresholdC;
  const peakTemp = Math.max(data.current.temperature, data.today.tempMax);
  if (prefs.heatAlertEnabled && peakTemp >= heatLimit) {
    alerts.push({
      id: 'heat-threshold',
      type: 'heat',
      severity: peakTemp >= heatLimit + (data.units === 'imperial' ? 7 : 4) ? 'critical' : 'warning',
      title: 'High heat advisory',
      detail: `Temperature reaches ${Math.round(peakTemp)}${sym.temp} today (rule: ≥${heatLimit}${sym.temp}).`,
      valueLabel: `${Math.round(peakTemp)}${sym.temp}`,
    });
  }

  // Air quality threshold
  if (prefs.aqiAlertEnabled && data.airQuality && data.airQuality.usAqi >= prefs.aqiThreshold) {
    alerts.push({
      id: 'aqi-threshold',
      type: 'aqi',
      severity: data.airQuality.usAqi >= 150 ? 'critical' : 'warning',
      title: 'Air quality above threshold',
      detail: `US AQI is ${data.airQuality.usAqi} (PM2.5 ${data.airQuality.pm25} µg/m³; rule: ≥${prefs.aqiThreshold}).`,
      valueLabel: `AQI ${data.airQuality.usAqi}`,
    });
  }

  return alerts;
}

export function generateComfortTips(data: WeatherBundle): ComfortTip[] {
  const tips: ComfortTip[] = [];
  const sym = unitSymbols(data.units);

  // Rain tip
  const rainPct = data.today.precipProbabilityMax;
  if (rainPct >= 60) {
    tips.push({
      id: 'tip-rain',
      category: 'rain',
      title: 'Bring an umbrella',
      advice: `High chance of showers (${rainPct}%). Plan waterproof layers for outdoor errands.`,
      level: 'alert',
    });
  } else if (rainPct >= 30) {
    tips.push({
      id: 'tip-rain',
      category: 'rain',
      title: 'Possible passing rain',
      advice: `Moderate rain risk (${rainPct}%). A light packable jacket is recommended.`,
      level: 'caution',
    });
  } else {
    tips.push({
      id: 'tip-rain',
      category: 'rain',
      title: 'Dry conditions expected',
      advice: `Low rain chance (${rainPct}%) makes for smooth commuting and outdoor plans.`,
      level: 'good',
    });
  }

  // UV tip
  const uv = data.today.uvIndexMax;
  if (uv >= 8) {
    tips.push({
      id: 'tip-uv',
      category: 'uv',
      title: 'Strong midday UV',
      advice: `Peak UV hits ${uv.toFixed(1)}. Seek shade 11:00–15:00 and apply SPF 30+.`,
      level: 'alert',
    });
  } else if (uv >= 5) {
    tips.push({
      id: 'tip-uv',
      category: 'uv',
      title: 'Moderate to high UV',
      advice: `Peak UV ${uv.toFixed(1)}. Sunglasses and sunscreen advised outdoors.`,
      level: 'caution',
    });
  } else {
    tips.push({
      id: 'tip-uv',
      category: 'uv',
      title: 'Gentle UV exposure',
      advice: `Peak UV stays low at ${uv.toFixed(1)}. Comfortable daytime exposure.`,
      level: 'good',
    });
  }

  // Wind tip
  const gustThreshold = data.units === 'imperial' ? 28 : 45;
  const breezyThreshold = data.units === 'imperial' ? 14 : 22;
  if (data.current.windGusts >= gustThreshold) {
    tips.push({
      id: 'tip-wind',
      category: 'wind',
      title: 'Gusty wind advisory',
      advice: `Gusts up to ${data.current.windGusts} ${sym.wind}. Secure loose items outdoors.`,
      level: 'alert',
    });
  } else if (data.current.windSpeed >= breezyThreshold) {
    tips.push({
      id: 'tip-wind',
      category: 'wind',
      title: 'Breezy layering',
      advice: `Steady wind at ${data.current.windSpeed} ${sym.wind}. A wind-resistant outer layer helps.`,
      level: 'caution',
    });
  } else {
    tips.push({
      id: 'tip-wind',
      category: 'wind',
      title: 'Calm breeze',
      advice: `Light winds at ${data.current.windSpeed} ${sym.wind}. Ideal for cycling or running.`,
      level: 'good',
    });
  }

  // Air quality tip
  const aqi = data.airQuality?.usAqi;
  if (aqi != null) {
    if (aqi > 100) {
      tips.push({
        id: 'tip-air',
        category: 'air',
        title: 'Limit heavy outdoor cardio',
        advice: `US AQI is ${aqi}. Keep windows closed during peak traffic hours.`,
        level: 'alert',
      });
    } else if (aqi > 50) {
      tips.push({
        id: 'tip-air',
        category: 'air',
        title: 'Moderate air quality',
        advice: `US AQI is ${aqi}. Sensitive groups should take breaks during long runs.`,
        level: 'caution',
      });
    } else {
      tips.push({
        id: 'tip-air',
        category: 'air',
        title: 'Fresh, clean air',
        advice: `US AQI is ${aqi} (Good). Great conditions for open windows and outdoor workouts.`,
        level: 'good',
      });
    }
  }

  return tips;
}
