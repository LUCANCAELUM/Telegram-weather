import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import type { GeoLocation } from '../types/weather';

interface CitySearchProps {
  onSelect: (city: GeoLocation) => void;
  placeholder?: string;
  className?: string;
}

export function CitySearch({
  onSelect,
  placeholder = 'Search any city worldwide...',
  className = '',
}: CitySearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const resp = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}&count=6`, {
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error('Search unavailable');
        const data = (await resp.json()) as { results: GeoLocation[] };
        setResults(data.results || []);
        setOpen(true);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError('Unable to search cities right now.');
          setResults([]);
          setOpen(true);
        }
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handleChoose = (city: GeoLocation) => {
    onSelect(city);
    setQuery('');
    setResults([]);
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open && e.target.value.trim().length >= 2) setOpen(true);
          }}
          onFocus={() => {
            if (results.length > 0 || error) setOpen(true);
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full h-10 pl-9 pr-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 transition-colors"
        />
        {loading && (
          <Loader2 className="w-4 h-4 text-slate-400 animate-spin absolute right-3" />
        )}
        {!loading && query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
            }}
            aria-label="Clear search"
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute right-2 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && query.trim().length >= 2 && (
        <div className="absolute z-40 mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A24] shadow-lg overflow-hidden">
          {error && (
            <div className="px-3.5 py-3 text-sm text-red-600 dark:text-red-400">{error}</div>
          )}
          {!error && !loading && results.length === 0 && (
            <div className="px-3.5 py-3 text-sm text-slate-500 dark:text-slate-400">
              No locations found for &ldquo;{query.trim()}&rdquo;.
            </div>
          )}
          {!error && results.length > 0 && (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {results.map((city) => (
                <li key={`${city.latitude}-${city.longitude}-${city.displayName}`}>
                  <button
                    type="button"
                    onClick={() => handleChoose(city)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {city.displayName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                          {city.latitude.toFixed(4)}, {city.longitude.toFixed(4)} · {city.timezone}
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
