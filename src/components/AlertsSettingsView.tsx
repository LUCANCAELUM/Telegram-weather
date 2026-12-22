import { Fragment, useEffect, useState } from 'react';
import { Bell, Check, Loader2, LocateFixed, Moon, Send, Trash2 } from 'lucide-react';
import type { AlertDelivery, GeoLocation, Units, UserPrefs } from '../types/weather';
import { describeWmo, unitSymbols } from '../utils/wmo';
import { isWithinQuietHours } from '../utils/alerts';
import { CitySearch } from './CitySearch';

interface AlertsSettingsViewProps {
  prefs: UserPrefs;
  history: AlertDelivery[];
  isCloudSynced: boolean;
  userEmail: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSavePrefs: (patch: Partial<UserPrefs>) => Promise<void>;
  onSelectCity: (city: GeoLocation) => void;
  onUseGps: () => void;
  onSendTestDigest: (kind?: 'morning' | 'evening' | 'threshold' | 'test') => Promise<void>;
  onDeleteDelivery: (id: string) => Promise<void>;
}

export function AlertsSettingsView({
  prefs,
  history,
  isCloudSynced,
  userEmail,
  onSignIn,
  onSignOut,
  onSavePrefs,
  onSelectCity,
  onUseGps,
  onSendTestDigest,
  onDeleteDelivery,
}: AlertsSettingsViewProps) {
  const [form, setForm] = useState<UserPrefs>(prefs);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  useEffect(() => {
    setForm(prefs);
  }, [prefs]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedFeedback(false);
    try {
      await onSavePrefs({
        units: form.units,
        morningEnabled: form.morningEnabled,
        morningTime: form.morningTime,
        alertEnabled: form.morningEnabled,
        alertTime: form.morningTime,
        eveningEnabled: form.eveningEnabled,
        eveningTime: form.eveningTime,
        quietHoursEnabled: form.quietHoursEnabled,
        quietStart: form.quietStart,
        quietEnd: form.quietEnd,
        rainAlertEnabled: form.rainAlertEnabled,
        rainThresholdPct: form.rainThresholdPct,
        stormAlertEnabled: form.stormAlertEnabled,
        heatAlertEnabled: form.heatAlertEnabled,
        heatThresholdC: form.heatThresholdC,
        aqiAlertEnabled: form.aqiAlertEnabled,
        aqiThreshold: form.aqiThreshold,
      });
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      await onSendTestDigest('test');
    } finally {
      setTesting(false);
    }
  };

  const quietActive = isWithinQuietHours(form);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Alerts &amp; Settings
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Configure morning and evening digests, quiet hours, threshold alerts, and cloud sync.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {isCloudSynced ? (
            <>
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                Synced · {userEmail}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Sign out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
            >
              Sign in with Google to Sync
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Location & Units */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Default Location &amp; Units
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Used across Overview, Radar Map, and Telegram commands.
              </p>
            </div>

            <div className="rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200/80 dark:border-slate-800 p-4">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {prefs.locationName}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {prefs.latitude.toFixed(4)}, {prefs.longitude.toFixed(4)} · {prefs.timezone}
              </p>
            </div>

            <CitySearch onSelect={onSelectCity} placeholder="Change default city..." />

            <button
              type="button"
              onClick={onUseGps}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
            >
              <LocateFixed className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Use Current GPS Position
            </button>

            <div className="pt-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                Measurement Units
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                {(
                  [
                    { id: 'metric', label: 'Metric (°C, km/h, mm)' },
                    { id: 'imperial', label: 'Imperial (°F, mph, in)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, units: opt.id as Units }))}
                    className={`py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      form.units === opt.id
                        ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Morning/Evening Digests & Quiet Hours */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Digest Schedules &amp; Quiet Hours
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                All schedules run in {prefs.timezone}.
              </p>
            </div>

            <div className="space-y-4">
              {/* Morning */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label className="text-sm font-medium text-slate-900 dark:text-slate-100 block">
                    Morning Digest
                  </label>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Daily outlook before your day starts
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="time"
                    value={form.morningTime}
                    onChange={(e) => setForm((f) => ({ ...f, morningTime: e.target.value }))}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono text-xs tabular-nums"
                  />
                  <input
                    type="checkbox"
                    checked={form.morningEnabled}
                    onChange={(e) => setForm((f) => ({ ...f, morningEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-sky-600"
                    aria-label="Enable morning digest"
                  />
                </div>
              </div>

              {/* Evening */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label className="text-sm font-medium text-slate-900 dark:text-slate-100 block">
                    Evening Digest
                  </label>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Overnight &amp; tomorrow preview
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="time"
                    value={form.eveningTime}
                    onChange={(e) => setForm((f) => ({ ...f, eveningTime: e.target.value }))}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono text-xs tabular-nums"
                  />
                  <input
                    type="checkbox"
                    checked={form.eveningEnabled}
                    onChange={(e) => setForm((f) => ({ ...f, eveningEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-sky-600"
                    aria-label="Enable evening digest"
                  />
                </div>
              </div>

              {/* Quiet Hours */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <Moon className="w-4 h-4 text-slate-500" />
                    <div>
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 block">
                        Quiet Hours
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {quietActive ? 'Currently active — alerts muted' : 'Silences overnight notifications'}
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.quietHoursEnabled}
                    onChange={(e) => setForm((f) => ({ ...f, quietHoursEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-sky-600"
                    aria-label="Enable quiet hours"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Start</span>
                    <input
                      type="time"
                      value={form.quietStart}
                      onChange={(e) => setForm((f) => ({ ...f, quietStart: e.target.value }))}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono text-xs tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">End</span>
                    <input
                      type="time"
                      value={form.quietEnd}
                      onChange={(e) => setForm((f) => ({ ...f, quietEnd: e.target.value }))}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono text-xs tabular-nums"
                    />
                  </label>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Threshold Alert Rules */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Smart Threshold Alerts
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Trigger warnings on Overview and inside your Telegram digests whenever conditions cross these limits.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Rain Probability
                </span>
                <input
                  type="checkbox"
                  checked={form.rainAlertEnabled}
                  onChange={(e) => setForm((f) => ({ ...f, rainAlertEnabled: e.target.checked }))}
                  className="h-4 w-4 accent-sky-600"
                />
              </div>
              <label className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Alert when peak rain ≥</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.rainThresholdPct}
                    onChange={(e) => setForm((f) => ({ ...f, rainThresholdPct: Number(e.target.value) }))}
                    className="w-20 h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono text-right text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                  <span>%</span>
                </div>
              </label>
            </div>

            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Thunderstorm &amp; Severe Showers
                </span>
                <input
                  type="checkbox"
                  checked={form.stormAlertEnabled}
                  onChange={(e) => setForm((f) => ({ ...f, stormAlertEnabled: e.target.checked }))}
                  className="h-4 w-4 accent-sky-600"
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Flags WMO convective storm codes (82, 95, 96, 99) within the next 24 hours.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  High Heat Advisory
                </span>
                <input
                  type="checkbox"
                  checked={form.heatAlertEnabled}
                  onChange={(e) => setForm((f) => ({ ...f, heatAlertEnabled: e.target.checked }))}
                  className="h-4 w-4 accent-sky-600"
                />
              </div>
              <label className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Alert when high ≥</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={form.heatThresholdC}
                    onChange={(e) => setForm((f) => ({ ...f, heatThresholdC: Number(e.target.value) }))}
                    className="w-20 h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono text-right text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                  <span>°C</span>
                </div>
              </label>
            </div>

            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Air Quality (US AQI)
                </span>
                <input
                  type="checkbox"
                  checked={form.aqiAlertEnabled}
                  onChange={(e) => setForm((f) => ({ ...f, aqiAlertEnabled: e.target.checked }))}
                  className="h-4 w-4 accent-sky-600"
                />
              </div>
              <label className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Alert when US AQI ≥</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={form.aqiThreshold}
                  onChange={(e) => setForm((f) => ({ ...f, aqiThreshold: Number(e.target.value) }))}
                  className="w-20 h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D141C] font-mono text-right text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-medium hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : savedFeedback ? (
                <Check className="w-4 h-4" />
              ) : null}
              {savedFeedback ? 'Settings Saved' : 'Save All Settings'}
            </button>

            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {testing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              )}
              Send Test Digest
            </button>
          </div>
        </section>
      </form>

      {/* Alert Delivery History Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Persistent Digest &amp; Alert History
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isCloudSynced
                ? 'Synced to Firebase Firestore across devices and restarts.'
                : 'Sign in with Google above to persist delivery history in the cloud.'}
            </p>
          </div>
          <Bell className="w-4 h-4 text-slate-400" />
        </div>

        {history.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No digests delivered yet. Click &ldquo;Send Test Digest&rdquo; above to preview one immediately.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-6 py-3">Time</th>
                  <th className="px-6 py-3">Location</th>
                  <th className="px-6 py-3">Rule / Type</th>
                  <th className="px-6 py-3">Summary</th>
                  <th className="px-6 py-3 text-right">Temp</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((row) => (
                  <Fragment key={row.id}>
                    <tr
                      onClick={() => setExpandedLogId(expandedLogId === row.id ? null : row.id)}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="px-6 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {new Date(row.sentAt).toLocaleString()}
                      </td>
                      <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {row.locationName}
                      </td>
                      <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-300 capitalize whitespace-nowrap">
                        {row.kind} · {row.triggeredRule}
                      </td>
                      <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {row.summary || describeWmo(row.weatherCode).label}
                      </td>
                      <td className="px-6 py-3 text-right font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                        {row.temperature}{unitSymbols(row.units).temp}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onDeleteDelivery(row.id);
                          }}
                          aria-label="Delete delivery log"
                          className="p-1.5 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                    {expandedLogId === row.id && row.messagePreview && (
                      <tr className="bg-slate-50/70 dark:bg-[#0D141C]">
                        <td colSpan={6} className="px-6 py-4">
                          <pre className="whitespace-pre-wrap font-mono text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            {row.messagePreview}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
