// Reciter and tafsir pickers for the Quran reader. Each is a two-column sheet
// (Hafs | Warsh, Language | Tafsir) with a footer to save the current choice for
// offline use.
import React, { useEffect, useRef, useState } from 'react';
import { saveBlob, hasKey, deleteByPrefix, saveJSON, getJSON } from '../utils/quranOffline';
import { safePad } from '../utils/safeArea';
import {
  RECITERS, TAFSIRS, TAFSIR_LANGS, AYAH_COUNTS, ayahUrl, surahUrl, fetchAyahTafsir,
  audioAllKey, tafAllKey, tafKey, isNetErr, type Reciter,
} from './quranShared';

const GREEN = 'rgb(var(--acc))';
const GOLD = 'rgb(var(--gold))';

const AVATAR_COLORS = ['#059B52', '#1D9E75', '#8B5CF6', '#F59E0B', '#0EA5E9', '#EC4899', '#EF4444', '#14B8A6'];
function reciterInitials(name: string): string {
  const parts = name.replace(/^(Al-|Ash-|As-|Abdul |Abdel|Abd )/i, '').trim().split(/[\s-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase();
}
function reciterColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

const ReciterAvatar: React.FC<{ reciter: Reciter; size: number }> = ({ reciter, size }) => {
  const [failed, setFailed] = useState(false);
  const col = reciterColor(reciter.id);
  if (reciter.img && !failed) {
    return <img src={reciter.img} alt={reciter.name} onError={() => setFailed(true)}
      style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: `2px solid ${col}55` }} />;
  }
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.4, fontWeight: 800, color: '#fff', background: `linear-gradient(135deg, ${col}, ${col}99)`, border: `2px solid ${col}55` }}>
      {reciterInitials(reciter.name)}
    </div>
  );
};

type Progress = { surah: number; done: number; total: number };
const pct = (d: Progress) => Math.round((d.done / Math.max(1, d.total)) * 100);

const Shell: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }> = ({ title, onClose, children, footer }) => (
  <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,.6)', display: 'flex', flexDirection: 'column',
    justifyContent: 'center', padding: safePad(14), fontFamily: "'Space Grotesk Variable', system-ui, sans-serif" }}>
    <div onClick={(e) => e.stopPropagation()} style={{ background: 'rgb(var(--panel))', borderRadius: 20, maxHeight: '86vh', width: '100%', maxWidth: 560, marginInline: 'auto', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', padding: '14px 16px 12px', borderBottom: '1px solid rgba(var(--fg),.08)', flexShrink: 0 }}>
        <span style={{ color: 'rgb(var(--fg))', fontWeight: 900, fontSize: 16, flex: 1 }}>{title}</span>
        <button onClick={onClose} aria-label="close" style={{ background: 'rgba(var(--fg),.08)', border: '1px solid rgba(var(--fg),.12)',
          borderRadius: 10, width: 30, height: 30, cursor: 'pointer', color: 'rgba(var(--fg),.6)', fontSize: 15 }}>✕</button>
      </div>
      {children}
      <div style={{ padding: '10px 12px 12px', borderTop: '1px solid rgba(var(--fg),.08)', flexShrink: 0 }}>{footer}</div>
    </div>
  </div>
);

const colHead: React.CSSProperties = { fontSize: 12, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '.05em',
  color: 'rgba(var(--fg),0.6)', padding: '2px 2px 8px', textAlign: 'center' };
const saveBtn = (saved: boolean): React.CSSProperties => ({ width: '100%', padding: '9px 10px', cursor: 'pointer', color: 'rgb(var(--fg))', fontSize: 12.5, fontWeight: 800,
  borderRadius: 12, border: `1px solid ${saved ? GREEN : 'rgba(var(--fg),.18)'}`, background: saved ? 'rgba(var(--acc),.35)' : 'rgba(var(--fg),.06)',
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
const note: React.CSSProperties = { fontSize: 12, marginTop: 6, color: 'rgba(var(--fg),0.6)' };

export const ReciterPicker: React.FC<{
  lang: 'en' | 'ar'; reciterId: string; onPick: (id: string) => void; onClose: () => void;
}> = ({ lang, reciterId, onPick, onClose }) => {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const current = RECITERS.find((r) => r.id === reciterId) || RECITERS[0];
  const [saved, setSaved] = useState(false);
  const [dl, setDl] = useState<Progress | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cancel = useRef(false);

  useEffect(() => { hasKey('qaudio', audioAllKey(current.id)).then(setSaved).catch(() => setSaved(false)); }, [current.id]);
  useEffect(() => () => { cancel.current = true; }, []);

  // Download the whole Quran for the current reciter. Tap again to stop.
  const download = async () => {
    if (dl) { cancel.current = true; return; }
    cancel.current = false; setErr(null);
    try {
      for (let s = 1; s <= 114; s++) {
        if (cancel.current) return;
        if (current.mode === 'surah') {
          setDl({ surah: s, done: 0, total: 1 });
          const key = `${current.id}|${s}|surah`;
          if (!(await hasKey('qaudio', key))) {
            const r = await fetch(surahUrl(current.base, s));
            if (!r.ok) throw new Error('http ' + r.status);
            await saveBlob('qaudio', key, await r.blob());
          }
          setDl({ surah: s, done: 1, total: 1 });
        } else {
          const total = AYAH_COUNTS[s - 1];
          for (let n = 1; n <= total; n++) {
            if (cancel.current) return;
            const key = `${current.id}|${s}|${n}`;
            if (!(await hasKey('qaudio', key))) {
              const r = await fetch(ayahUrl(current.base, s, n));
              if (!r.ok) throw new Error('http ' + r.status);
              await saveBlob('qaudio', key, await r.blob());
            }
            setDl({ surah: s, done: n, total });
          }
        }
      }
      await saveJSON('qaudio', audioAllKey(current.id), 1);
      setSaved(true);
    } catch (e) {
      setErr(isNetErr(e) ? A('فشل تحميل الصوت — تحقق من اتصالك بالإنترنت', 'Audio download failed — check your internet connection')
        : A('تعذّر تحميل بعض المقاطع الصوتية', 'Some audio files could not be downloaded'));
    } finally { setDl(null); }
  };
  const remove = async () => {
    await deleteByPrefix('qaudio', `${current.id}|`).catch(() => {});
    await deleteByPrefix('qaudio', audioAllKey(current.id)).catch(() => {});
    setSaved(false);
  };

  return (
    <Shell title={A('اختر القارئ', 'Choose reciter')} onClose={onClose} footer={
      <>
        <button onClick={saved ? remove : download} style={saveBtn(saved)}>
          {dl ? `⏹ ${current.name} · ${dl.surah}/114 · ${pct(dl)}%`
            : saved ? `✓ ${current.name} — ${A('محفوظ دون اتصال', 'saved offline')} 🗑`
            : `⬇ ${A('حفظ تلاوة', 'Save')} ${current.name} ${A('دون اتصال', 'for offline')}`}
        </button>
        {dl && <div style={note}>{A('أبقِ هذه النافذة مفتوحة أثناء التحميل · اضغط ⏹ للإيقاف', 'Keep this window open while it downloads · tap ⏹ to stop')}</div>}
        {err && !dl && <div style={{ ...note, color: 'rgb(var(--bad))', fontWeight: 700 }}>{err}</div>}
      </>
    }>
      <div style={{ overflowY: 'auto', minHeight: 0, padding: '12px 10px' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          {(['Hafs', 'Warsh'] as const).map((s) => (
            <div key={s} style={{ flex: 1, minWidth: 0 }}>
              <div style={colHead}>{s === 'Warsh' ? A('ورش عن نافع', 'Warsh') : A('حفص عن عاصم', 'Hafs')}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {RECITERS.filter((r) => r.style === s).map((r) => {
                  const on = r.id === reciterId;
                  return (
                    <button key={r.id} onClick={() => onPick(r.id)}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: '100%', cursor: 'pointer',
                        background: on ? `rgba(var(--acc),0.13)` : 'rgb(var(--card))', border: `1px solid ${on ? GREEN : 'rgba(var(--fg),.07)'}`,
                        borderRadius: 14, padding: '10px 6px' }}>
                      <div style={{ position: 'relative' }}>
                        <ReciterAvatar reciter={r} size={40} />
                        {on && <span style={{ position: 'absolute', bottom: -2, right: -2, width: 18, height: 18, borderRadius: '50%', background: GREEN,
                          border: '2px solid rgb(var(--panel))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgb(var(--fg))', fontSize: 12, fontWeight: 900 }}>✓</span>}
                      </div>
                      <div style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 12.5, textAlign: 'center', lineHeight: 1.3 }}>{r.name}</div>
                      <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, textAlign: 'center' }}>
                        {r.mode === 'ayah' ? A('آية بآية', 'Verse by verse') : A('السورة كاملة', 'Full surah')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Shell>
  );
};

export const TafsirPicker: React.FC<{
  lang: 'en' | 'ar'; tafsirSlug: string | null; onPick: (slug: string) => void; onClose: () => void;
}> = ({ lang, tafsirSlug, onPick, onClose }) => {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const current = TAFSIRS.find((t) => t.slug === tafsirSlug) || null;
  const [tLang, setTLang] = useState<string>(() => current?.lang || (lang === 'ar' ? 'العربية' : 'English'));
  const [saved, setSaved] = useState(false);
  const [dl, setDl] = useState<Progress | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cancel = useRef(false);

  useEffect(() => {
    if (!tafsirSlug) { setSaved(false); return; }
    hasKey('qtafsir', tafAllKey(tafsirSlug)).then(setSaved).catch(() => setSaved(false));
  }, [tafsirSlug]);
  useEffect(() => () => { cancel.current = true; }, []);

  // Download the whole tafsir for the current edition. Tap again to stop.
  const download = async () => {
    if (!tafsirSlug) return;
    if (dl) { cancel.current = true; return; }
    cancel.current = false; setErr(null);
    let netFail = false, anyOk = false;
    try {
      for (let s = 1; s <= 114; s++) {
        if (cancel.current) return;
        const total = AYAH_COUNTS[s - 1];
        const existing = await getJSON<Record<number, string>>('qtafsir', tafKey(tafsirSlug, s)).catch(() => null);
        const map: Record<number, string> = { ...(existing || {}) };
        for (let n = 1; n <= total; n++) {
          if (cancel.current) return;
          if (!(map[n]?.trim())) {
            try { map[n] = await fetchAyahTafsir(tafsirSlug, s, n); anyOk = true; }
            catch (e) {
              if (isNetErr(e)) { netFail = true; break; } // offline: stop, don't save junk
              map[n] = ''; // this ayah has no tafsir in this edition
            }
          } else anyOk = true;
          setDl({ surah: s, done: n, total });
        }
        if (netFail) break;
        await saveJSON('qtafsir', tafKey(tafsirSlug, s), map);
      }
      if (netFail || !anyOk) { setErr(A('فشل تحميل التفسير — تحقق من اتصالك بالإنترنت', 'Tafsir download failed — check your internet connection')); return; }
      await saveJSON('qtafsir', tafAllKey(tafsirSlug), 1);
      setSaved(true);
    } finally { setDl(null); }
  };
  const remove = async () => {
    if (!tafsirSlug) return;
    await deleteByPrefix('qtafsir', `${tafsirSlug}|`).catch(() => {});
    await deleteByPrefix('qtafsir', tafAllKey(tafsirSlug)).catch(() => {});
    setSaved(false);
  };

  const col: React.CSSProperties = { minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0 };
  const list: React.CSSProperties = { overflowY: 'auto', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 4 };

  return (
    <Shell title={A('اختر التفسير', 'Choose tafsir')} onClose={onClose} footer={
      current ? (
        <>
          <button onClick={saved ? remove : download} style={saveBtn(saved)}>
            {dl ? `⏹ ${current.name} · ${dl.surah}/114 · ${pct(dl)}%`
              : saved ? `✓ ${current.name} — ${A('محفوظ دون اتصال', 'saved offline')} 🗑`
              : `⬇ ${A('حفظ', 'Save')} ${current.name} ${A('دون اتصال', 'for offline')}`}
          </button>
          {dl && <div style={note}>{A('أبقِ هذه النافذة مفتوحة أثناء التحميل · اضغط ⏹ للإيقاف', 'Keep this window open while it downloads · tap ⏹ to stop')}</div>}
          {err && !dl && <div style={{ ...note, color: 'rgb(var(--bad))', fontWeight: 700 }}>{err}</div>}
        </>
      ) : <div style={{ ...note, marginTop: 0 }}>{A('اختر لغة ثم تفسيراً.', 'Pick a language, then a tafsir.')}</div>
    }>
      <div style={{ display: 'flex', gap: 10, padding: '12px 10px', minHeight: 0, flex: 1 }}>
        <div style={{ ...col, flex: '0 0 38%' }}>
          <div style={colHead}>{A('اللغة', 'Language')}</div>
          <div style={list}>
            {TAFSIR_LANGS.map((lg) => {
              const on = lg === tLang;
              return (
                <button key={lg} onClick={() => setTLang(lg)}
                  style={{ padding: '9px 8px', borderRadius: 12, fontSize: 13, fontWeight: 700, cursor: 'pointer', color: 'rgb(var(--fg))', flexShrink: 0,
                    background: on ? GREEN : 'rgb(var(--card))', border: `1px solid ${on ? GREEN : 'rgba(var(--fg),.1)'}` }}>
                  {lg}
                </button>
              );
            })}
          </div>
        </div>
        <div style={{ ...col, flex: 1 }}>
          <div style={colHead}>{A('التفسير', 'Tafsir')}</div>
          <div style={list}>
            {TAFSIRS.filter((t) => t.lang === tLang).map((t) => {
              const on = t.slug === tafsirSlug;
              return (
                <button key={t.slug} onClick={() => onPick(t.slug)}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 10px', borderRadius: 12, cursor: 'pointer', flexShrink: 0,
                    background: on ? `rgba(var(--gold),0.13)` : 'rgb(var(--card))', border: `1px solid ${on ? GOLD : 'rgba(var(--fg),.08)'}` }}>
                  <span style={{ flex: 1, minWidth: 0, color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 13.5, textAlign: 'start', direction: t.rtl ? 'rtl' : 'ltr' }}>{t.name}</span>
                  {on && <span style={{ color: GOLD, fontWeight: 900 }}>✓</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Shell>
  );
};
