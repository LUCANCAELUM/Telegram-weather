import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  MapPin,
  Pause,
  Play,
  Send,
  Square,
  Terminal,
  Volume2,
} from 'lucide-react';
import type {
  BotChatMessage,
  BotCommandResponse,
  BotRuntimeStatus,
  UserPrefs,
  WeatherBundle,
} from '../types/weather';
import { describeWmo, unitSymbols } from '../utils/wmo';
import {
  DEFAULT_DIGEST_TEMPLATE,
  TEMPLATE_PRESETS,
  TEMPLATE_VARIABLES,
  renderDigestTemplate,
} from '../utils/templates';
import {
  buildEveningBriefingScript,
  buildMorningBriefingScript,
  sanitizeTextForSpeech,
  type BriefingKind,
} from '../utils/speech';
import { WeatherIcon } from './WeatherIcon';

interface TelegramBotViewProps {
  prefs: UserPrefs;
  weather: WeatherBundle | null;
  botStatus: BotRuntimeStatus | null;
  onPrefsUpdated: (next: UserPrefs) => void;
  onSaveTemplate: (template: string) => Promise<void>;
}

const COMMAND_DOCS = [
  { cmd: '/weather', desc: 'Current weather for saved location' },
  { cmd: '/weather Tokyo', desc: 'Live weather anywhere worldwide' },
  { cmd: '/forecast London', desc: '5-day daily forecast' },
  { cmd: '/hourly', desc: 'Next 12-hour outlook' },
  { cmd: '/aqi', desc: 'Air quality index & pollutants' },
  { cmd: '/digest', desc: 'Preview your custom digest template' },
  { cmd: '/alerts', desc: 'Check rain, storm, heat & AQI rules' },
  { cmd: '/setlocation Mombasa, Kenya', desc: 'Update saved default city' },
  { cmd: '/alert on 07:30', desc: 'Schedule morning weather digest' },
  { cmd: '/units', desc: 'Toggle Metric (°C) / Imperial (°F)' },
  { cmd: '/status', desc: 'Show saved bot settings' },
];

export function TelegramBotView({
  prefs,
  weather,
  botStatus,
  onPrefsUpdated,
  onSaveTemplate,
}: TelegramBotViewProps) {
  const [mode, setMode] = useState<'chat' | 'template'>('chat');
  const [messages, setMessages] = useState<BotChatMessage[]>(() => [
    {
      id: 'welcome-0',
      role: 'bot',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: [
        'Welcome to Global Weather Tracker Bot.',
        '',
        `Saved location: ${prefs.locationName} (${prefs.timezone}).`,
        'Send a command below (try /digest or /alerts), tap a quick button, or customize your digest message template.',
      ].join('\n'),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [draftTemplate, setDraftTemplate] = useState(prefs.digestTemplate || DEFAULT_DIGEST_TEMPLATE);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateSaved, setTemplateSaved] = useState(false);

  // Text-to-speech briefing state
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>('');
  const [speechRate, setSpeechRate] = useState<number>(1);
  const [briefingKind, setBriefingKind] = useState<BriefingKind>('morning');
  const [speechState, setSpeechState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [showScript, setShowScript] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraftTemplate(prefs.digestTemplate || DEFAULT_DIGEST_TEMPLATE);
  }, [prefs.digestTemplate]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Load available browser TTS voices and clean up speech on unmount
  useEffect(() => {
    if (!speechSupported) return;
    const synth = window.speechSynthesis;
    const refreshVoices = () => {
      const list = synth.getVoices();
      if (list.length === 0) return;
      const englishFirst = [...list].sort((a, b) => {
        const aEn = a.lang.toLowerCase().startsWith('en') ? 0 : 1;
        const bEn = b.lang.toLowerCase().startsWith('en') ? 0 : 1;
        return aEn - bEn;
      });
      setVoices(englishFirst);
      setSelectedVoiceUri((prev) => prev || englishFirst[0]?.voiceURI || '');
    };
    refreshVoices();
    synth.onvoiceschanged = refreshVoices;
    return () => {
      synth.onvoiceschanged = null;
      synth.cancel();
    };
  }, [speechSupported]);

  const stopSpeech = () => {
    if (!speechSupported) return;
    window.speechSynthesis.cancel();
    setSpeechState('idle');
    setActiveAudioId(null);
  };

  const speakText = (text: string, audioId: string) => {
    if (!speechSupported || !text.trim()) return;
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = speechRate;
    const match = voices.find((v) => v.voiceURI === selectedVoiceUri);
    if (match) utterance.voice = match;

    utterance.onend = () => {
      setSpeechState('idle');
      setActiveAudioId(null);
    };
    utterance.onerror = () => {
      setSpeechState('idle');
      setActiveAudioId(null);
    };

    setActiveAudioId(audioId);
    setSpeechState('playing');
    synth.speak(utterance);
  };

  const togglePauseSpeech = () => {
    if (!speechSupported) return;
    const synth = window.speechSynthesis;
    if (speechState === 'playing') {
      synth.pause();
      setSpeechState('paused');
    } else if (speechState === 'paused') {
      synth.resume();
      setSpeechState('playing');
    }
  };

  const activeBriefingScript = useMemo(() => {
    if (!weather) return '';
    return briefingKind === 'morning'
      ? buildMorningBriefingScript(prefs.locationName, weather, prefs)
      : buildEveningBriefingScript(prefs.locationName, weather, prefs);
  }, [briefingKind, prefs, weather]);

  const livePreview = useMemo(() => {
    if (!weather) {
      return 'Load weather data on Overview to preview this template with live readings.';
    }
    return renderDigestTemplate(draftTemplate, prefs.locationName, weather, prefs);
  }, [draftTemplate, prefs, weather]);

  const insertToken = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDraftTemplate((prev) => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') ? '' : ' '}${token}`);
      return;
    }
    const start = el.selectionStart ?? draftTemplate.length;
    const end = el.selectionEnd ?? draftTemplate.length;
    const updated = draftTemplate.slice(0, start) + token + draftTemplate.slice(end);
    setDraftTemplate(updated.slice(0, 1500));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const handleSaveTemplate = async () => {
    setSavingTemplate(true);
    setTemplateSaved(false);
    try {
      await onSaveTemplate(draftTemplate);
      setTemplateSaved(true);
      setTimeout(() => setTemplateSaved(false), 2500);
    } finally {
      setSavingTemplate(false);
    }
  };

  const sendCommand = async (raw: string, location?: { latitude: number; longitude: number }) => {
    const trimmed = raw.trim();
    if (!trimmed && !location) return;
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: location
          ? `Shared GPS Pin (${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)})`
          : trimmed,
        timestamp: nowLabel,
      },
    ]);
    setInput('');
    setSending(true);
    setMode('chat');

    try {
      const resp = await fetch('/api/bot/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: trimmed, location }),
      });
      if (!resp.ok) throw new Error('Bot endpoint failed');
      const data = (await resp.json()) as BotCommandResponse;
      onPrefsUpdated(data.prefs);
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: 'bot',
          text: data.text,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          weatherCard: data.weatherCard,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'bot',
          text: 'Could not reach the weather service right now. Please try again.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const shareLocation = () => {
    if (!navigator.geolocation) {
      void sendCommand('/status');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void sendCommand('', { latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      },
      () => {
        setMessages((prev) => [
          ...prev,
          {
            id: `geo-err-${Date.now()}`,
            role: 'bot',
            text: 'Location permission was denied. You can also run /setlocation <city>.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      },
      { timeout: 8000 },
    );
  };

  return (
    <div className="space-y-5">
      {/* Sub-mode Segmented Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Telegram Bot Console
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Test live bot commands or customize your automated digest message format.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 self-start">
          <button
            type="button"
            onClick={() => setMode('chat')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'chat'
                ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Live Chat
          </button>
          <button
            type="button"
            onClick={() => setMode('template')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'template'
                ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Digest Templates
          </button>
        </div>
      </div>

      {/* Audio Briefing Player Bar (Morning & Evening Digests) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 shrink-0">
              <Volume2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span className="font-display text-sm font-semibold">Audio Briefing</span>
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
              {(['morning', 'evening'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setBriefingKind(kind);
                    if (activeAudioId === 'briefing-bar') stopSpeech();
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 capitalize ${
                    briefingKind === kind
                      ? 'bg-white dark:bg-[#111A24] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {kind} ({kind === 'morning' ? prefs.morningTime : prefs.eveningTime})
                </button>
              ))}
            </div>

            <span className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
              {speechState === 'playing'
                ? 'Speaking live briefing...'
                : speechState === 'paused'
                  ? 'Paused'
                  : 'Listen to today’s forecast aloud'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {voices.length > 0 && (
              <select
                value={selectedVoiceUri}
                onChange={(e) => setSelectedVoiceUri(e.target.value)}
                aria-label="Select voice"
                className="h-8 max-w-[165px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D141C] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-500"
              >
                {voices.slice(0, 18).map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            )}

            <select
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              aria-label="Playback speed"
              className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D141C] font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums focus:outline-none focus:border-sky-500"
            >
              <option value={0.85}>0.85x</option>
              <option value={1}>1.0x</option>
              <option value={1.15}>1.15x</option>
              <option value={1.3}>1.3x</option>
            </select>

            {speechSupported ? (
              <>
                {activeAudioId === 'briefing-bar' && speechState !== 'idle' ? (
                  <>
                    <button
                      type="button"
                      onClick={togglePauseSpeech}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      {speechState === 'playing' ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          Resume
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={stopSpeech}
                      aria-label="Stop briefing"
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3 h-3" />
                      Stop
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={!activeBriefingScript}
                    onClick={() => speakText(activeBriefingScript, 'briefing-bar')}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Play Briefing
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowScript((v) => !v)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {showScript ? 'Hide Script' : 'Script'}
                </button>
              </>
            ) : (
              <span className="text-xs text-slate-400">
                Speech synthesis unavailable in this browser.
              </span>
            )}
          </div>
        </div>

        {showScript && activeBriefingScript && (
          <p className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {activeBriefingScript}
          </p>
        )}
      </section>

      {mode === 'template' ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Template Editor */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Custom Message Template
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                {TEMPLATE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraftTemplate(preset.body)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              ref={textareaRef}
              value={draftTemplate}
              maxLength={1500}
              onChange={(e) => setDraftTemplate(e.target.value)}
              rows={12}
              className="w-full p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D141C] font-mono text-xs text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
            />

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>Click any variable below to insert it</span>
              <span>{draftTemplate.length}/1500</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => insertToken(v.token)}
                  title={v.desc}
                  className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D141C] text-left hover:border-sky-400 transition-colors"
                >
                  <code className="block font-mono text-[11px] text-sky-700 dark:text-sky-400">
                    {v.token}
                  </code>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {v.desc}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={savingTemplate}
                onClick={() => void handleSaveTemplate()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-medium hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {savingTemplate ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : templateSaved ? (
                  <Check className="w-4 h-4" />
                ) : null}
                {templateSaved ? 'Template Saved' : 'Save Template'}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveTemplate().then(() => void sendCommand('/digest'))}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Test in Chat
              </button>
            </div>
          </section>

          {/* Live Rendered Telegram Preview */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] flex flex-col overflow-hidden">
            <header className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Live Message Preview
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rendered with live weather data for {prefs.locationName}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </header>

            <div className="flex-1 p-6 bg-slate-50/70 dark:bg-[#0D141C] flex items-start">
              <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15202B] p-4 shadow-xs">
                <pre className="whitespace-pre-wrap font-mono text-xs text-slate-800 dark:text-slate-100 leading-relaxed tabular-nums">
                  {livePreview}
                </pre>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                  <span>{botStatus?.botUsername ? `@${botStatus.botUsername}` : 'Weather Tracker Bot'}</span>
                  <span>Morning {prefs.morningTime} · Evening {prefs.eveningTime}</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Live Bot Chat Console */}
          <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] flex flex-col h-[calc(100vh-14rem)] min-h-[520px] max-h-[760px] overflow-hidden">
            <header className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {botStatus?.botUsername ? `@${botStatus.botUsername}` : 'Global Weather Tracker Bot'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {botStatus?.mode === 'live'
                    ? 'Live Telegram polling active'
                    : 'Interactive bot command console synced with saved settings'}
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                {prefs.units === 'imperial' ? '°F / mph' : '°C / km/h'}
              </span>
            </header>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/70 dark:bg-[#0D141C]">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-sky-600 text-white'
                        : 'bg-white dark:bg-[#15202B] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {m.weatherCard && m.weatherCard.kind === 'current' ? (
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-700/60">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {m.weatherCard.label}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {describeWmo(m.weatherCard.data.current.weatherCode).label}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <WeatherIcon
                              code={m.weatherCard.data.current.weatherCode}
                              isDay={m.weatherCard.data.current.isDay}
                              className="w-5 h-5 text-sky-600 dark:text-sky-400"
                            />
                            <span className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                              {m.weatherCard.data.current.temperature}
                              {unitSymbols(m.weatherCard.data.units).temp}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs font-mono text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed tabular-nums">
                          {m.text}
                        </p>
                      </div>
                    ) : (
                      <span className={m.role === 'bot' ? 'font-mono text-xs leading-relaxed tabular-nums' : ''}>
                        {m.text}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 px-1 flex items-center gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
                    <span>{m.timestamp}</span>
                    {m.role === 'bot' && speechSupported && (
                      <button
                        type="button"
                        onClick={() => {
                          if (activeAudioId === m.id && speechState !== 'idle') {
                            stopSpeech();
                          } else {
                            speakText(sanitizeTextForSpeech(m.text), m.id);
                          }
                        }}
                        className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        {activeAudioId === m.id && speechState !== 'idle' ? (
                          <>
                            <Square className="w-2.5 h-2.5" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3 h-3" />
                            Listen
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Fetching Open-Meteo response...
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <div className="px-4 pt-3 pb-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={() => void sendCommand('My Weather')}
                className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                My Weather
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void sendCommand('5-Day Forecast')}
                className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                5-Day Forecast
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={shareLocation}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Share Location
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void sendCommand('/digest')}
                className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                Preview Digest
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendCommand(input);
              }}
              className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#111A24] flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type /weather Nairobi, /digest, /alerts, or any city..."
                className="flex-1 h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D141C] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="h-10 px-4 rounded-lg bg-sky-600 text-white text-sm font-medium hover:bg-sky-700 disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                Send
              </button>
            </form>
          </section>

          <aside className="space-y-6">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5">
              <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
                <Terminal className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="font-display text-sm font-semibold">Quick Commands</h3>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Click any command to run it in the bot console.
              </p>
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {COMMAND_DOCS.map((item) => (
                  <li key={item.cmd}>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => void sendCommand(item.cmd)}
                      className="w-full py-2 text-left flex flex-col gap-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded px-1.5 -mx-1.5 transition-colors"
                    >
                      <code className="font-mono text-xs font-medium text-sky-700 dark:text-sky-400">
                        {item.cmd}
                      </code>
                      <span className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A24] p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Connecting a Real Telegram Bot
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Current mode:{' '}
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {botStatus?.mode === 'live'
                    ? `Live polling (${botStatus.botUsername ? `@${botStatus.botUsername}` : 'connected'})`
                    : 'Simulator (set TELEGRAM_BOT_TOKEN in .env for live polling)'}
                </span>
              </p>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
