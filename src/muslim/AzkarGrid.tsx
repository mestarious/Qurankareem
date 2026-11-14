import React, { useState, useMemo } from 'react';
import { useBackHandler } from '../hooks/useBackHandler';
import type { AppState } from '../types';
import { Icon } from '../components/Icons';
import { DUAS, type Dua } from './Duas';
import { Dhikr } from './Dhikr';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  onGoBack?: () => void;
}

const GREEN = '#059B52';
const toAr = (n: number | string) => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]);

/** An emoji for each azkar category, so every grid card has a glyph. */
const CAT_EMOJI: Record<string, string> = {
  Morning: '🌅', Evening: '🌇', Sleep: '🌙', Meals: '🍽️', Clothes: '👕',
  Restroom: '🚪', Wudu: '💧', Mosque: '🕌', Home: '🏠', Travel: '🧳',
  Dhikr: '📿', Quranic: '📖', 'After Salah': '🤲', Hardship: '💪',
  Sickness: '🤒', Rain: '🌧️', General: '✨',
};
const emojiFor = (d: Dua) => CAT_EMOJI[d.category] || '🤲';

/**
 * "All Azkar": a searchable grid over the same authentic dua/dhikr dataset the
 * Azkar folders use (DUAS), sharing the duaFavorites list. Tap a card to read
 * the full remembrance; tap the star to save it.
 */
export const AzkarGrid: React.FC<Props> = ({ state, onChangeState, lang, onGoBack }) => {
  const m = state.muslim || {};
  const ar = lang === 'ar';
  const A = (a: string, e: string) => (ar ? a : e);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [favOnly, setFavOnly] = useState(false);
  const [reciting, setReciting] = useState(false);

  const favs: string[] = (m as any).duaFavorites || [];
  const toggleFav = (id: string) => {
    const next = favs.includes(id) ? favs.filter(f => f !== id) : [...favs, id];
    onChangeState({ muslim: { ...m, duaFavorites: next } as any });
  };

  useBackHandler(reciting || open !== null || q !== '' || favOnly, () => {
    if (reciting) return setReciting(false);
    if (open) return setOpen(null);
    if (q) return setQ('');
    setFavOnly(false);
  });

  // Tasbih target: the Sunnah count if there is one, else 33 for a short dhikr, 1 for a long one.
  const targetOf = (d: Dua) => d.tasbih ?? d.repeat ?? (d.arabic.length <= 60 ? 33 : 1);

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return DUAS.filter(d => {
      if (favOnly && !favs.includes(d.id)) return false;
      if (!needle) return true;
      return (
        d.title.toLowerCase().includes(needle) ||
        d.translation.toLowerCase().includes(needle) ||
        d.transliteration.toLowerCase().includes(needle) ||
        d.category.toLowerCase().includes(needle) ||
        d.arTitle.includes(q.trim()) ||
        d.arabic.includes(q.trim())
      );
    });
  }, [q, favOnly, favs]);

  const openDua = DUAS.find(d => d.id === open);

  // ── Reciting one dhikr in the tasbih ──────────────────────────────────────
  if (openDua && reciting) {
    return (
      <div style={{ height: '100%', overflowY: 'auto' }}>
        <Dhikr state={state} onChangeState={onChangeState} lang={lang}
          custom={{ ar: openDua.arabic, title: ar ? openDua.arTitle : openDua.title, target: targetOf(openDua), onBack: () => setReciting(false) }} />
      </div>
    );
  }

  // ── One azkar ─────────────────────────────────────────────────────────────
  if (openDua) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,.08)', flexShrink: 0 }}>
          <button onClick={() => setOpen(null)} aria-label={A('رجوع', 'Back')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: GREEN, fontSize: 28, lineHeight: 1 }}>
            {ar ? '›' : '‹'}
          </button>
          <div style={{ flex: 1, color: '#fff', fontWeight: 800, fontSize: 15, textAlign: 'center' }}>
            {emojiFor(openDua)} {ar ? openDua.arTitle : openDua.title}
          </div>
          <button onClick={() => toggleFav(openDua.id)} aria-label={A('المفضلة', 'Favourite')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
            <Icon name="star" sz={20} col={favs.includes(openDua.id) ? '#FAC775' : 'rgba(255,255,255,.4)'} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 16px 40px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            <span style={{ color: 'rgba(255,255,255,.45)', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1 }}>
              {emojiFor(openDua)} {ar ? openDua.arCategory : openDua.category}
            </span>
            {openDua.repeat && (
              <span style={{ fontSize: 12, fontWeight: 900, padding: '3px 9px', borderRadius: 10, background: 'rgba(250,199,117,.15)', color: '#FAC775' }}>
                {A(`${toAr(openDua.repeat)} مرات`, `${openDua.repeat}×`)}
              </span>
            )}
          </div>
          <div style={{ color: '#fff', fontFamily: 'serif', fontSize: 26, lineHeight: 2.1, textAlign: 'right', direction: 'rtl', marginBottom: 20, padding: 16, background: 'rgba(5,155,82,.08)', borderRadius: 16, border: '1px solid rgba(5,155,82,.2)' }}>
            {openDua.arabic}
          </div>
          <button onClick={() => setReciting(true)}
            style={{ width: '100%', marginBottom: 18, padding: '13px 0', borderRadius: 14, border: 'none', cursor: 'pointer',
              background: GREEN, color: '#fff', fontWeight: 900, fontSize: 15, boxShadow: '0 6px 18px rgba(5,155,82,.35)' }}>
            📿 {A(`اقرأه في السبحة · ${toAr(targetOf(openDua))}`, `Recite in tasbih · ${targetOf(openDua)}×`)}
          </button>
          <div style={{ color: 'rgba(255,255,255,.5)', fontSize: 13, fontStyle: 'italic', lineHeight: 1.7, marginBottom: 16, padding: '0 4px' }}>
            {openDua.transliteration}
          </div>
          <div style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 14, padding: '14px 16px' }}>
            <div style={{ color: 'rgba(255,255,255,.4)', fontSize: 12, fontWeight: 700, marginBottom: 8, textTransform: 'uppercase' }}>
              {A('المعنى', 'Meaning')}
            </div>
            <div style={{ color: 'rgba(255,255,255,.85)', fontSize: 14, lineHeight: 1.7 }}>
              {openDua.translation}
            </div>
          </div>
          {openDua.ref && (
            <div style={{ color: 'rgba(255,255,255,.4)', fontSize: 12, marginTop: 12, padding: '0 4px' }}>
              📚 {openDua.ref}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Grid + search ─────────────────────────────────────────────────────────
  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '10px 14px 24px', boxSizing: 'border-box' }} dir={ar ? 'rtl' : 'ltr'}>
      <div style={{ display: 'flex', alignItems: 'center', padding: '6px 0 10px', position: 'relative' }}>
        {onGoBack && (
          <button onClick={onGoBack} aria-label={A('رجوع', 'Back')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: GREEN, fontSize: 28, lineHeight: 1, flexShrink: 0, zIndex: 1 }}>
            {ar ? '›' : '‹'}
          </button>
        )}
        <div style={{ position: 'absolute', left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, pointerEvents: 'none' }}>
          <span style={{ fontSize: 18 }}>🤲</span>
          <span style={{ color: '#fff', fontWeight: 900, fontSize: 16 }}>{A('كل الأذكار', 'All Azkar')}</span>
        </div>
      </div>
      <div style={{ color: 'rgba(255,255,255,.45)', fontSize: 12, textAlign: 'center', marginBottom: 12 }}>
        {A('أذكار وأدعية لكل لحظة من يومك', 'Essential invocations for every moment of your day')}
      </div>

      {/* Search */}
      <div style={{ position: 'relative', marginBottom: 10 }}>
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={A('ابحث بالعنوان أو المعنى…', 'Search by title or meaning…')}
          style={{ width: '100%', boxSizing: 'border-box', padding: ar ? '12px 40px 12px 14px' : '12px 14px 12px 40px',
            borderRadius: 14, background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.1)',
            color: '#fff', fontSize: 14, outline: 'none' }}
        />
        <span style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [ar ? 'right' : 'left']: 14, opacity: .5, fontSize: 15 } as React.CSSProperties}>🔍</span>
        {q && (
          <button onClick={() => setQ('')} aria-label={A('مسح', 'Clear')}
            style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [ar ? 'left' : 'right']: 10, background: 'none', border: 'none', color: 'rgba(255,255,255,.5)', cursor: 'pointer', fontSize: 18 } as React.CSSProperties}>×</button>
        )}
      </div>

      {/* Favourites filter */}
      {favs.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <button onClick={() => setFavOnly(false)} style={pill(!favOnly)}>{A('الكل', 'All')}</button>
          <button onClick={() => setFavOnly(true)} style={pill(favOnly)}>⭐ {A('المفضلة', 'Favourites')}</button>
        </div>
      )}

      {/* Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 9 }}>
        {results.map(d => (
          <button key={d.id} onClick={() => setOpen(d.id)}
            style={{ position: 'relative', overflow: 'hidden', borderRadius: 16, padding: '14px 10px 12px', minHeight: 104,
              cursor: 'pointer', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center',
              justifyContent: 'center', gap: 6, background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)', color: '#fff' }}>
            <span
              role="button"
              tabIndex={0}
              onClick={e => { e.stopPropagation(); toggleFav(d.id); }}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); toggleFav(d.id); } }}
              aria-label={A('المفضلة', 'Favourite')}
              style={{ position: 'absolute', top: 7, [ar ? 'left' : 'right']: 7, padding: 2, lineHeight: 0 } as React.CSSProperties}>
              <Icon name="star" sz={16} col={favs.includes(d.id) ? '#FAC775' : 'rgba(255,255,255,.28)'} />
            </span>
            <span style={{ fontSize: 28, lineHeight: 1 }}>{emojiFor(d)}</span>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', lineHeight: 1.25 }}>{ar ? d.arTitle : d.title}</span>
          </button>
        ))}
      </div>

      {results.length === 0 && (
        <div style={{ color: 'rgba(255,255,255,.45)', fontSize: 13, textAlign: 'center', padding: '34px 10px' }}>
          {favOnly ? A('اضغط ⭐ داخل أي ذكر لحفظه هنا.', 'Tap ⭐ on any azkar to save it here.')
                   : A('لا نتائج. جرّب كلمة أخرى.', 'No matches. Try another word.')}
        </div>
      )}
    </div>
  );
};

const pill = (on: boolean): React.CSSProperties => ({
  padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 800, cursor: 'pointer',
  background: on ? 'rgba(5,155,82,.18)' : 'rgba(255,255,255,.05)',
  color: on ? '#fff' : 'rgba(255,255,255,.6)',
  border: `1px solid ${on ? 'rgba(5,155,82,.5)' : 'rgba(255,255,255,.1)'}`,
});
