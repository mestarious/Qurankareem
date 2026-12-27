import { useEffect, useState } from 'react';

interface Props {
  lang: 'en' | 'ar';
  onPick: (lat: number, lng: number, tz?: string, place?: string) => void;
}

interface City { id: number; name: string; admin1?: string; country?: string; latitude: number; longitude: number; timezone?: string }

/** Set the location by city name instead of GPS. Only the search needs internet;
 *  prayer times are computed on the phone afterwards. */
export function CitySearch({ lang, onPick }: Props) {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<City[]>([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const name = q.trim();
    setResults([]);
    if (name.length < 2) { setMsg(''); return; }
    setMsg(A('جارٍ البحث…', 'Searching…'));
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10&language=${lang}&format=json`,
          { signal: ctl.signal });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const list: City[] = (await r.json()).results || [];
        if (ctl.signal.aborted) return;
        setResults(list);
        setMsg(list.length ? '' : A('لا توجد نتائج. جرّب كتابة الاسم بطريقة أخرى.', 'No matches. Try another spelling.'));
      } catch {
        if (!ctl.signal.aborted) setMsg(A('تعذّر البحث. تحقّق من اتصالك بالإنترنت.', 'Search failed. Check your internet connection.'));
      }
    }, 450);
    return () => { clearTimeout(timer); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, lang]);

  return (
    <div style={{ width: '100%', maxWidth: 400, marginInline: 'auto', textAlign: 'start' }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} type="search" enterKeyHint="search" autoComplete="off"
        aria-label={A('ابحث عن مدينتك', 'Search your city')}
        placeholder={A('🔍 ابحث عن مدينتك…', '🔍 Search your city…')}
        style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(var(--fg),.06)', color: 'rgb(var(--fg))',
          border: '1px solid rgba(var(--fg),.18)', borderRadius: 14, padding: '14px 16px', fontSize: 16, outline: 'none' }} />
      <div role="status" style={{ color: 'rgba(var(--fg),0.7)', fontSize: 13, textAlign: 'center', padding: msg ? '12px 4px 0' : 0 }}>{msg}</div>
      {results.length > 0 && (
        <div style={{ marginTop: 8, background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.1)', borderRadius: 14, overflow: 'hidden' }}>
          {results.map((r, i) => (
            <button key={r.id}
              onClick={() => onPick(r.latitude, r.longitude, r.timezone, [r.name, r.country].filter(Boolean).join(', '))}
              style={{ display: 'block', width: '100%', padding: '12px 16px', background: 'transparent', border: 'none',
                borderTop: i ? '1px solid rgba(var(--fg),0.07)' : 'none', cursor: 'pointer', textAlign: 'start' }}>
              <div style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 15 }}>{r.name}</div>
              <div style={{ color: 'rgba(var(--fg),0.65)', fontSize: 12.5 }}>{[r.admin1, r.country].filter(Boolean).join(', ')}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
