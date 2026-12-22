# Telegram Weather Tracker

A full-stack **Node.js 22 + Express + React 19** weather dashboard and Telegram Bot platform powered by free, keyless APIs: [Open-Meteo](https://open-meteo.com/) (forecasts, geocoding, air quality), [RainViewer](https://www.rainviewer.com/) (animated radar tiles), Esri Gray Canvas basemaps, and the browser's built-in **Web Speech API** (text-to-speech briefings).

Pre-configured for **Kileleshwa, Nairobi, Kenya**, with instant global search, multi-city tracking, optional **Firebase Firestore** cloud sync, and optional live **Telegram Bot API** polling.

---

## Screenshots

### Weather Overview (Light & Dark Mode)
Real-time hero summary, KPI strip, actionable comfort tips, and 24-hour trend switching across temperature, rain chance, and wind.

| Light Mode | Dark Mode |
| --- | --- |
| ![Weather Overview — Light Mode](docs/screenshots/overview.png) | ![Weather Overview — Dark Mode](docs/screenshots/overview-dark.png) |

### 7-Day Trend Graph, Forecast & Air Quality
Dual-axis Recharts `ComposedChart` pairing high/low temperatures with rain probability or rainfall volume, clickable 5/7-day rows with hourly drill-down, and US AQI particulate breakdowns.

![7-Day Temperature and Precipitation Trend](docs/screenshots/overview-trends.png)

### Live Precipitation Radar
Interactive Leaflet map with animated RainViewer radar playback, observed/nowcast timeline scrubbing, opacity control, and quick-jump markers for saved cities.

![Live Precipitation Radar Map](docs/screenshots/radar-map.png)

### Telegram Bot Console & Audio Briefings
Test every bot command in-app with quick-reply buttons, listen to spoken **Morning** and **Evening** digest briefings with voice/speed controls, or play back individual bot replies via Web Speech synthesis.

![Telegram Bot Console and Audio Briefing](docs/screenshots/telegram-bot.png)

### Custom Digest Templates
Build reusable Telegram digest formats using presets and clickable variables with live rendered previews against your active city's weather data.

![Custom Digest Templates and Live Preview](docs/screenshots/telegram-templates.png)

### Global Watchlist & City Comparison
Side-by-side Recharts comparison chart across saved cities (`Temp & Rain %` or `Wind & Humidity`) with per-city custom alert schedules.

![Global Watchlist and Multi-City Comparison](docs/screenshots/watchlist.png)

### Alerts, Quiet Hours & Delivery History
Configure morning/evening digest schedules, overnight quiet hours, smart threshold alerts (rain, storms, heat, US AQI), and persistent cloud delivery history.

![Alerts, Quiet Hours, and Delivery History](docs/screenshots/alerts-settings.png)

---

## Key Features

- **Live Weather & Air Quality**: Current temperature, feels-like, daily high/low, humidity, cloud cover, pressure, wind speed/direction/gusts, peak UV index, sunrise/sunset, US AQI, PM2.5, PM10, O₃, and NO₂.
- **Interactive Charts & Drill-Downs**: 24-hour area trends, dual-axis 7-day temperature & precipitation `ComposedChart` (toggle rain chance vs. rainfall volume, toggle series from the legend, click a day to inspect its hours), and multi-city watchlist comparison bars.
- **Smart Alerts & Quiet Hours**: Threshold rules for rain probability, WMO convective storms, heat advisories, and US AQI; morning and evening digest schedules in any IANA timezone; overnight quiet hours to mute notifications.
- **Text-to-Speech Briefings**: Client-side audio briefing player in the Telegram Bot view with Morning/Evening scripts, voice selection, playback speed (`0.85x–1.3x`), script preview, and per-message `Listen` buttons (no API key required).
- **Custom Digest Templates**: Preset layouts and clickable placeholders (`{{city}}`, `{{emoji}}`, `{{condition}}`, `{{temp}}`, `{{feels_like}}`, `{{high}}`, `{{low}}`, `{{rain_chance}}`, `{{precip}}`, `{{wind}}`, `{{humidity}}`, `{{uv}}`, `{{aqi}}`, `{{sunrise}}`, `{{sunset}}`, `{{alert_summary}}`).
- **Cloud Sync (Optional)**: Google Sign-In backed by Firebase Authentication and Firestore persists user preferences, saved cities with custom schedules, and digest delivery history. Guest mode works seamlessly with server state and `localStorage`.
- **Live Telegram Bot Integration (Optional)**: Set `TELEGRAM_BOT_TOKEN` in `.env` to enable live polling via the official Telegram Bot HTTP API.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS v4, Recharts, Leaflet, Lucide Icons |
| **Backend** | Node.js 22, Express 4, `tsx`, `dotenv` |
| **Persistence** | Firebase Auth & Cloud Firestore (optional signed-in sync) + `localStorage` |
| **External APIs** | Open-Meteo (forecast, geocoding, air quality), RainViewer (radar), Esri Canvas tiles, Telegram Bot API (optional), Browser Web Speech API |

---

## Getting Started

### 1. Install & Run Locally

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000`.

### 2. Environment Variables

Configure these in `.env` (defaults shown in `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | *(empty)* | Optional token from `@BotFather` to enable live Telegram polling. Leave blank for simulator mode. |
| `DEFAULT_CITY` | `Kileleshwa, Nairobi, Kenya` | Default location label for new users. |
| `DEFAULT_LAT` | `-1.2814` | Default latitude. |
| `DEFAULT_LON` | `36.7833` | Default longitude. |
| `DEFAULT_TIMEZONE` | `Africa/Nairobi` | Default IANA timezone for schedules. |
| `DEFAULT_ALERT_TIME` | `07:00` | Default morning digest time (`HH:MM`). |

### 3. Build & Production Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Starts Express + Vite middleware on port `3000`. |
| `npm run build` | Builds the production frontend into `dist/`. |
| `npm start` | Runs `server.ts` serving the API and built `dist/` assets. |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`). |

---

## Telegram Bot Commands

| Command | Action |
| --- | --- |
| `/start`, `/help` | Welcome message and command menu |
| `/weather [city]` | Current conditions for saved location or any city worldwide |
| `/forecast [city]` | 5-day daily outlook |
| `/hourly` | Next 12-hour forecast breakdown |
| `/aqi` | Current US AQI rating and pollutant levels |
| `/digest` | Preview your custom digest template |
| `/alerts` | Evaluate rain, storm, heat, and AQI threshold rules |
| `/setlocation <city>` | Update your saved default city |
| `/alert on HH:MM` / `/alert off` | Enable, schedule, or disable daily digests |
| `/units` | Toggle Metric (`°C`, `km/h`, `mm`) / Imperial (`°F`, `mph`, `in`) |
| `/status` | Show current saved bot settings |

You can also send a plain city name or share GPS coordinates directly in the console.

---

## REST API Reference

| Method & Endpoint | Description |
| --- | --- |
| `GET /api/geocode?q=...&count=6` | Search worldwide cities via Open-Meteo geocoding |
| `GET /api/weather?lat=...&lon=...&units=metric\|imperial&days=7` | Current weather, 24h hourly, `hourlyByDate`, daily forecast, and air quality |
| `GET /api/preferences` · `PATCH /api/preferences` | Read or update active preferences, schedules, quiet hours, thresholds, and template |
| `GET /api/watchlist` · `POST /api/watchlist` | Fetch watchlist weather or add a city |
| `POST /api/watchlist/weather` | Batch fetch live weather for Firestore-synced cities |
| `PATCH /api/watchlist/:id` · `DELETE /api/watchlist/:id` | Update a city's custom alert schedule or remove it |
| `POST /api/bot/command` · `GET /api/bot/status` | Execute a bot command or check simulator/live polling status |
| `GET /api/alerts/history` · `POST /api/alerts/test` | Retrieve delivery logs or trigger a test digest |

---

## Project Structure

```text
├── server.ts                  # Express API, Open-Meteo client, digest scheduler & Telegram polling
├── firestore.rules            # Security rules for per-user Firestore data
├── docs/screenshots/          # Real application screenshots used in this README
└── src/
    ├── App.tsx                # Layout shell, navigation, theme toggle, Firebase auth sync
    ├── components/            # Overview, RadarMap, TelegramBot, Watchlist, AlertsSettings, CitySearch
    ├── lib/                   # Firebase setup and Firestore CRUD helpers
    ├── types/                 # Shared TypeScript interfaces
    └── utils/                 # WMO mapping, alert evaluation, templates, Web Speech briefing builder
```
