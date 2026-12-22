# Telegram Weather Tracker

An upgraded **Node.js 22 + React + Express** weather tracker and Telegram Bot platform powered by the free [Open-Meteo API](https://open-meteo.com/) (no weather API key required).

Pre-configured for **Kileleshwa, Nairobi, Kenya**, with instant worldwide geocoding and multi-city tracking.

## Features

- **Live Weather Overview**: Real-time temperature, feels-like, daily high/low, humidity, cloud cover, pressure, wind speed/direction/gusts, peak UV index, and sunrise/sunset.
- **24-Hour Interactive Charts**: Switch between hourly temperature, precipitation probability, and wind trends.
- **5-Day & 7-Day Forecast**: Visual temperature range bars with daily rain probability and peak wind speeds.
- **Air Quality Insights**: Live US AQI rating with PM2.5, PM10, Ozone (O₃), and NO₂ readings.
- **Global Watchlist**: Compare live conditions across multiple cities worldwide and switch your active location with one click.
- **Interactive Telegram Bot Console**: Test every bot command (`/start`, `/help`, `/weather`, `/forecast`, `/hourly`, `/aqi`, `/setlocation`, `/alert on HH:MM`, `/alert off`, `/units`, `/status`), share GPS coordinates, and tap quick reply keyboard buttons.
- **Daily Weather Digest Scheduler**: Configure automated daily alerts in any IANA timezone with test digest delivery and history.
- **Optional Live Telegram Bot Polling**: Add `TELEGRAM_BOT_TOKEN` to `.env` and restart the server to connect directly to Telegram via the official Bot HTTP API.
- **Light & Dark Mode**: Full dual-theme support with saved preferences.

## Running Locally

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000` in your browser.
