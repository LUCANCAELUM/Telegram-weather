export type Units = 'metric' | 'imperial';

export interface GeoLocation {
  name: string;
  country: string;
  admin1: string;
  latitude: number;
  longitude: number;
  timezone: string;
  displayName: string;
}

export interface UserPrefs {
  chatId: string;
  locationName: string;
  latitude: number;
  longitude: number;
  timezone: string;
  units: Units;
  alertEnabled: boolean;
  alertTime: string;
  morningEnabled: boolean;
  morningTime: string;
  eveningEnabled: boolean;
  eveningTime: string;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  rainAlertEnabled: boolean;
  rainThresholdPct: number;
  stormAlertEnabled: boolean;
  heatAlertEnabled: boolean;
  heatThresholdC: number;
  aqiAlertEnabled: boolean;
  aqiThreshold: number;
  digestTemplate: string;
}

export interface WatchlistCity {
  id: string;
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
  timezone: string;
  alertEnabled: boolean;
  morningTime: string;
  eveningTime: string;
  rainThresholdPct: number;
  aqiThreshold: number;
}

export interface CurrentWeather {
  time: string;
  temperature: number;
  feelsLike: number;
  humidity: number;
  precipitation: number;
  weatherCode: number;
  cloudCover: number;
  surfacePressure: number;
  windSpeed: number;
  windDirection: number;
  windGusts: number;
  isDay: number;
}

export interface HourlyPoint {
  time: string;
  label: string;
  temperature: number;
  precipProbability: number;
  precipitation: number;
  weatherCode: number;
  windSpeed: number;
  humidity: number;
}

export interface DailyForecast {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  precipitationSum: number;
  precipProbabilityMax: number;
  windSpeedMax: number;
  uvIndexMax: number;
  sunrise: string;
  sunset: string;
}

export interface AirQualityData {
  usAqi: number;
  pm25: number;
  pm10: number;
  ozone: number;
  nitrogenDioxide: number;
}

export interface WeatherBundle {
  latitude: number;
  longitude: number;
  timezone: string;
  timezoneAbbreviation: string;
  units: Units;
  current: CurrentWeather;
  today: {
    tempMax: number;
    tempMin: number;
    precipProbabilityMax: number;
    sunrise: string;
    sunset: string;
    uvIndexMax: number;
  };
  hourly: HourlyPoint[];
  hourlyByDate: Record<string, HourlyPoint[]>;
  daily: DailyForecast[];
  airQuality: AirQualityData | null;
}

export interface WatchlistWeatherItem extends WatchlistCity {
  weather: {
    temperature: number;
    feelsLike: number;
    weatherCode: number;
    precipProbabilityMax: number;
    windSpeed: number;
    humidity: number;
    timezoneAbbreviation: string;
    isDay: number;
    localTime: string;
  } | null;
}

export type AlertKind = 'morning' | 'evening' | 'threshold' | 'test';
export type AlertChannel = 'telegram' | 'simulator' | 'web';

export interface AlertDelivery {
  id: string;
  chatId: string;
  locationName: string;
  kind: AlertKind;
  sentAt: string;
  channel: AlertChannel;
  summary: string;
  messagePreview: string;
  triggeredRule: string;
  temperature: number;
  units: Units;
  weatherCode: number;
}

export interface TriggeredAlert {
  id: string;
  type: 'rain' | 'storm' | 'heat' | 'aqi';
  severity: 'warning' | 'critical';
  title: string;
  detail: string;
  valueLabel: string;
}

export interface ComfortTip {
  id: string;
  category: 'rain' | 'uv' | 'wind' | 'air';
  title: string;
  advice: string;
  level: 'good' | 'caution' | 'alert';
}

export interface BotRuntimeStatus {
  mode: 'live' | 'simulator';
  tokenConfigured: boolean;
  defaultCity: string;
  defaultTimezone: string;
  activeAlerts: number;
  botUsername: string | null;
}

export interface BotCommandResponse {
  text: string;
  prefs: UserPrefs;
  weatherCard?: {
    label: string;
    data: WeatherBundle;
    kind: 'current' | 'forecast' | 'aqi' | 'hourly';
  };
}

export interface BotChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  timestamp: string;
  weatherCard?: BotCommandResponse['weatherCard'];
}
