import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bell,
  CloudSun,
  Globe2,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Radar,
  RefreshCw,
  Sun,
  X,
} from 'lucide-react';
import type {
  AlertDelivery,
  AlertKind,
  BotRuntimeStatus,
  GeoLocation,
  UserPrefs,
  WatchlistCity,
  WatchlistWeatherItem,
  WeatherBundle,
} from './types/weather';
import { auth, signInWithGoogle, signOutAccount } from './lib/firebase';
import {
  addDeliveryRecord,
  buildDefaultPrefs,
  deleteDeliveryRecord,
  loadDeliveries,
  loadSavedCities,
  loadUserSettings,
  removeSavedCity,
  saveUserSettings,
  upsertSavedCity,
} from './lib/firestoreStore';
import { OverviewView } from './components/OverviewView';
import { RadarMapView } from './components/RadarMapView';
import { TelegramBotView } from './components/TelegramBotView';
import { WatchlistView } from './components/WatchlistView';
import { AlertsSettingsView } from './components/AlertsSettingsView';

type TabId = 'overview' | 'radar' | 'bot' | 'watchlist' | 'alerts';

const DEFAULT_PREFS: UserPrefs = buildDefaultPrefs('web-default');

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof CloudSun }> = [
  { id: 'overview', label: 'Overview', icon: CloudSun },
  { id: 'radar', label: 'Radar Map', icon: Radar },
  { id: 'bot', label: 'Telegram Bot', icon: MessageSquare },
  { id: 'watchlist', label: 'Watchlist', icon: Globe2 },
  { id: 'alerts', label: 'Alerts & Settings', icon: Bell },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('weather-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [prefs, setPrefs] = useState<UserPrefs>(() => {
    try {
      const saved = localStorage.getItem('weather-prefs');
      if (saved) return { ...DEFAULT_PREFS, ...(JSON.parse(saved) as Partial<UserPrefs>) };
    } catch {
      // ignore
    }
    return DEFAULT_PREFS;
  });

  const [weather, setWeather] = useState<WeatherBundle | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [watchlist, setWatchlist] = useState<WatchlistWeatherItem[]>([]);
  const [watchlistLoading, setWatchlistLoading] = useState(false);

  const [botStatus, setBotStatus] = useState<BotRuntimeStatus | null>(null);
  const [alertHistory, setAlertHistory] = useState<AlertDelivery[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('weather-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const persistPrefsLocally = useCallback((next: UserPrefs) => {
    setPrefs(next);
    try {
      localStorage.setItem('weather-prefs', JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const fetchWeather = useCallback(async (target: UserPrefs) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const resp = await fetch(
        `/api/weather?lat=${target.latitude}&lon=${target.longitude}&units=${target.units}&days=7`,
      );
      if (!resp.ok) throw new Error('Open-Meteo request failed');
      const data = (await resp.json()) as WeatherBundle;
      setWeather(data);
    } catch (err) {
      setWeatherError(err instanceof Error ? err.message : 'Unable to reach Open-Meteo');
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  const fetchWatchlistServer = useCallback(async (units: UserPrefs['units']) => {
    setWatchlistLoading(true);
    try {
      const resp = await fetch(`/api/watchlist?units=${units}`);
      if (!resp.ok) return [] as WatchlistWeatherItem[];
      const data = (await resp.json()) as { items: WatchlistWeatherItem[] };
      const items = data.items || [];
      setWatchlist(items);
      return items;
    } finally {
      setWatchlistLoading(false);
    }
  }, []);

  const fetchWatchlistBatch = useCallback(async (cities: WatchlistCity[], units: UserPrefs['units']) => {
    setWatchlistLoading(true);
    try {
      const resp = await fetch('/api/watchlist/weather', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cities, units }),
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as { items: WatchlistWeatherItem[] };
      setWatchlist(data.items || []);
    } finally {
      setWatchlistLoading(false);
    }
  }, []);

  const fetchMeta = useCallback(async () => {
    const [statusRes, historyRes] = await Promise.allSettled([
      fetch('/api/bot/status'),
      fetch('/api/alerts/history'),
    ]);
    if (statusRes.status === 'fulfilled' && statusRes.value.ok) {
      setBotStatus((await statusRes.value.json()) as BotRuntimeStatus);
    }
    if (historyRes.status === 'fulfilled' && historyRes.value.ok && !user) {
      const body = (await historyRes.value.json()) as { history: AlertDelivery[] };
      setAlertHistory(body.history || []);
    }
  }, [user]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load local/server or Firestore-synced state when auth is ready
  useEffect(() => {
    if (!authReady) return;
    let active = true;

    (async () => {
      if (user) {
        try {
          let cloudPrefs = await loadUserSettings(user.uid);
          if (!cloudPrefs) {
            cloudPrefs = { ...prefs, chatId: user.uid };
            await saveUserSettings(user.uid, cloudPrefs);
          }
          if (!active) return;
          persistPrefsLocally(cloudPrefs);

          // Mirror cloud settings to server bot simulator
          void fetch('/api/preferences', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cloudPrefs),
          });

          const [cloudCities, cloudDeliveries] = await Promise.all([
            loadSavedCities(user.uid),
            loadDeliveries(user.uid),
          ]);
          if (!active) return;
          setAlertHistory(cloudDeliveries);

          if (cloudCities.length > 0) {
            await Promise.all([
              fetchWeather(cloudPrefs),
              fetchWatchlistBatch(cloudCities, cloudPrefs.units),
              fetchMeta(),
            ]);
          } else {
            // Seed starter city from current active location once
            const seedCity: WatchlistCity = {
              id: `${cloudPrefs.locationName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${cloudPrefs.latitude.toFixed(2)}`,
              name: cloudPrefs.locationName.split(',')[0].trim() || cloudPrefs.locationName,
              displayName: cloudPrefs.locationName,
              latitude: cloudPrefs.latitude,
              longitude: cloudPrefs.longitude,
              timezone: cloudPrefs.timezone,
              alertEnabled: true,
              morningTime: cloudPrefs.morningTime,
              eveningTime: cloudPrefs.eveningTime,
              rainThresholdPct: cloudPrefs.rainThresholdPct,
              aqiThreshold: cloudPrefs.aqiThreshold,
            };
            const saved = await upsertSavedCity(user.uid, seedCity);
            await Promise.all([
              fetchWeather(cloudPrefs),
              fetchWatchlistBatch([saved], cloudPrefs.units),
              fetchMeta(),
            ]);
          }
          return;
        } catch (err) {
          console.error('Failed to sync from Firestore:', err);
          if (active) showToast('Cloud sync failed — using local view.');
        }
      }

      // Guest mode: load from Express server
      try {
        const resp = await fetch('/api/preferences');
        if (resp.ok && active) {
          const serverPrefs = (await resp.json()) as UserPrefs;
          persistPrefsLocally(serverPrefs);
          await Promise.all([
            fetchWeather(serverPrefs),
            fetchWatchlistServer(serverPrefs.units),
            fetchMeta(),
          ]);
          return;
        }
      } catch {
        // Fallback
      }
      if (active) {
        await Promise.all([fetchWeather(prefs), fetchWatchlistServer(prefs.units), fetchMeta()]);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.uid]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in — syncing settings to cloud database.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled';
      if (!msg.includes('popup-closed')) showToast('Unable to sign in with Google.');
    }
  };

  const handleSignOut = async () => {
    await signOutAccount();
    showToast('Signed out of cloud sync.');
  };

  const savePrefsPatch = useCallback(
    async (patch: Partial<UserPrefs>) => {
      const merged: UserPrefs = {
        ...prefs,
        ...patch,
        alertEnabled: patch.morningEnabled ?? patch.alertEnabled ?? prefs.morningEnabled,
        alertTime: patch.morningTime ?? patch.alertTime ?? prefs.morningTime,
      };
      persistPrefsLocally(merged);

      // Mirror to server backend for bot simulator
      const resp = await fetch('/api/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(merged),
      });
      if (resp.ok) {
        const serverNext = (await resp.json()) as UserPrefs;
        persistPrefsLocally(serverNext);
      }

      // Persist to Firebase Firestore when authenticated
      if (user) {
        try {
          await saveUserSettings(user.uid, merged);
        } catch {
          showToast('Saved locally, but cloud sync failed.');
        }
      }

      await fetchWeather(merged);
      if (patch.units && patch.units !== prefs.units) {
        if (user) {
          const cities = await loadSavedCities(user.uid);
          await fetchWatchlistBatch(cities, merged.units);
        } else {
          await fetchWatchlistServer(merged.units);
        }
      }
      await fetchMeta();
    },
    [fetchMeta, fetchWatchlistBatch, fetchWatchlistServer, fetchWeather, persistPrefsLocally, prefs, showToast, user],
  );

  const handleSelectCity = useCallback(
    async (city: GeoLocation) => {
      await savePrefsPatch({
        locationName: city.displayName,
        latitude: city.latitude,
        longitude: city.longitude,
        timezone: city.timezone,
      });
      showToast(`Location set to ${city.displayName}`);
    },
    [savePrefsPatch, showToast],
  );

  const handleUseGps = useCallback(() => {
    if (!navigator.geolocation) {
      showToast('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        void savePrefsPatch({
          locationName: `GPS (${lat}, ${lon})`,
          latitude: lat,
          longitude: lon,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || prefs.timezone,
        }).then(() => showToast('Updated to your current GPS position.'));
      },
      () => showToast('Location permission denied. Search for a city instead.'),
      { timeout: 8000 },
    );
  }, [prefs.timezone, savePrefsPatch, showToast]);

  const isBookmarked = watchlist.some(
    (item) =>
      Math.abs(item.latitude - prefs.latitude) < 0.01 &&
      Math.abs(item.longitude - prefs.longitude) < 0.01,
  );

  const refreshWatchlist = useCallback(async () => {
    if (user) {
      const cities = await loadSavedCities(user.uid);
      await fetchWatchlistBatch(cities, prefs.units);
    } else {
      await fetchWatchlistServer(prefs.units);
    }
  }, [fetchWatchlistBatch, fetchWatchlistServer, prefs.units, user]);

  const handleAddWatchlistCity = useCallback(
    async (city: GeoLocation) => {
      const id = `${city.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${city.latitude.toFixed(2)}-${city.longitude.toFixed(2)}`.replace(/[^a-z0-9_-]/g, '-');
      const payload: WatchlistCity = {
        id,
        name: city.name,
        displayName: city.displayName,
        latitude: city.latitude,
        longitude: city.longitude,
        timezone: city.timezone,
        alertEnabled: false,
        morningTime: '07:00',
        eveningTime: '19:00',
        rainThresholdPct: 60,
        aqiThreshold: 100,
      };
      if (user) {
        await upsertSavedCity(user.uid, payload);
      } else {
        await fetch('/api/watchlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }
      await refreshWatchlist();
      showToast(`Added ${city.name} to watchlist.`);
    },
    [refreshWatchlist, showToast, user],
  );

  const handleRemoveWatchlistCity = useCallback(
    async (id: string) => {
      if (user) {
        await removeSavedCity(user.uid, id);
      } else {
        await fetch(`/api/watchlist/${encodeURIComponent(id)}`, { method: 'DELETE' });
      }
      await refreshWatchlist();
    },
    [refreshWatchlist, user],
  );

  const handleUpdateCitySchedule = useCallback(
    async (city: WatchlistCity) => {
      if (user) {
        await upsertSavedCity(user.uid, city);
      } else {
        await fetch(`/api/watchlist/${encodeURIComponent(city.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(city),
        });
      }
      await refreshWatchlist();
      showToast(`Updated alert schedule for ${city.name}.`);
    },
    [refreshWatchlist, showToast, user],
  );

  const handleToggleBookmark = useCallback(async () => {
    const existing = watchlist.find(
      (item) =>
        Math.abs(item.latitude - prefs.latitude) < 0.01 &&
        Math.abs(item.longitude - prefs.longitude) < 0.01,
    );
    if (existing) {
      await handleRemoveWatchlistCity(existing.id);
      showToast(`Removed ${existing.name} from watchlist.`);
    } else {
      await handleAddWatchlistCity({
        name: prefs.locationName.split(',')[0].trim() || prefs.locationName,
        admin1: '',
        country: '',
        displayName: prefs.locationName,
        latitude: prefs.latitude,
        longitude: prefs.longitude,
        timezone: prefs.timezone,
      });
    }
  }, [handleAddWatchlistCity, handleRemoveWatchlistCity, prefs, showToast, watchlist]);

  const handleSendTestDigest = useCallback(
    async (kind: AlertKind = 'test') => {
      const resp = await fetch('/api/alerts/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          triggeredRule: kind === 'test' ? 'Manual test digest' : `${kind} digest`,
          overridePrefs: prefs,
        }),
      });
      if (!resp.ok) {
        showToast('Failed to send test digest.');
        return;
      }
      const delivery = (await resp.json()) as AlertDelivery;
      if (user) {
        await addDeliveryRecord(user.uid, delivery);
      }
      setAlertHistory((prev) => [delivery, ...prev]);
      showToast(`Test digest delivered for ${delivery.locationName}.`);
    },
    [prefs, showToast, user],
  );

  const handleDeleteDelivery = useCallback(
    async (id: string) => {
      if (user) {
        await deleteDeliveryRecord(user.uid, id);
      }
      setAlertHistory((prev) => prev.filter((item) => item.id !== id));
    },
    [user],
  );

  const currentTabLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Overview';

  return (
    <div className="min-h-screen flex bg-[#F7F9FB] dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1720] flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="h-16 px-6 flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80">
            <button
              type="button"
              onClick={() => {
                setActiveTab('overview');
                setMobileMenuOpen(false);
              }}
              className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
            >
              Weather Tracker
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
          {user ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                  {user.displayName || user.email}
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Cloud synced</p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignIn()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in with Google
            </button>
          )}

          <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
            <p className="truncate">{prefs.locationName}</p>
            <p className="font-mono tabular-nums">
              AM {prefs.morningEnabled ? prefs.morningTime : 'Off'} · PM {prefs.eveningEnabled ? prefs.eveningTime : 'Off'}
            </p>
            <p className="text-slate-400">Open-Meteo &amp; RainViewer</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F1720]/95 backdrop-blur-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap shrink-0">
                Telegram Weather
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentTabLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void savePrefsPatch({ units: prefs.units === 'metric' ? 'imperial' : 'metric' })}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] font-mono text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              aria-label="Toggle measurement units"
            >
              {prefs.units === 'metric' ? '°C / km/h' : '°F / mph'}
            </button>

            <button
              type="button"
              onClick={() => {
                void fetchWeather(prefs);
                void refreshWatchlist();
                showToast('Weather data refreshed.');
              }}
              aria-label="Refresh weather data"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${weatherLoading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              prefs={prefs}
              weather={weather}
              loading={weatherLoading}
              error={weatherError}
              isBookmarked={isBookmarked}
              onSelectCity={(city) => void handleSelectCity(city)}
              onUseGps={handleUseGps}
              onToggleBookmark={() => void handleToggleBookmark()}
              onOpenRadar={() => setActiveTab('radar')}
              onRetry={() => void fetchWeather(prefs)}
            />
          )}

          {activeTab === 'radar' && (
            <RadarMapView prefs={prefs} watchlist={watchlist} darkMode={darkMode} />
          )}

          {activeTab === 'bot' && (
            <TelegramBotView
              prefs={prefs}
              weather={weather}
              botStatus={botStatus}
              onPrefsUpdated={(next) => {
                void savePrefsPatch(next);
              }}
              onSaveTemplate={async (template) => {
                await savePrefsPatch({ digestTemplate: template });
                showToast('Digest template saved.');
              }}
            />
          )}

          {activeTab === 'watchlist' && (
            <WatchlistView
              items={watchlist}
              loading={watchlistLoading}
              units={prefs.units}
              prefs={prefs}
              onAddCity={(city) => void handleAddWatchlistCity(city)}
              onRemoveCity={(id) => void handleRemoveWatchlistCity(id)}
              onUpdateCitySchedule={handleUpdateCitySchedule}
              onSetActive={(item) => {
                void savePrefsPatch({
                  locationName: item.displayName,
                  latitude: item.latitude,
                  longitude: item.longitude,
                  timezone: item.timezone,
                }).then(() => setActiveTab('overview'));
              }}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsSettingsView
              prefs={prefs}
              history={alertHistory}
              isCloudSynced={Boolean(user)}
              userEmail={user?.email ?? null}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onSavePrefs={savePrefsPatch}
              onSelectCity={(city) => void handleSelectCity(city)}
              onUseGps={handleUseGps}
              onSendTestDigest={handleSendTestDigest}
              onDeleteDelivery={handleDeleteDelivery}
            />
          )}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
