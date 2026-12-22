import React, { useMemo, useState } from 'react';
import type { AppState, MuslimState } from '../types';
import { SURAHS } from '../data/quran';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  onGoBack?: () => void;
}

const GREEN = 'rgb(var(--acc))';
type Filter = 'all' | 'memorized' | 'remaining';

const TOTAL_VERSES = SURAHS.reduce((s, x) => s + x.total_verses, 0); // 6236

export const QuranMemorization: React.FC<Props> = ({ state, onChangeState, lang, onGoBack }) => {
  const m = state.muslim || {};
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const patch = (p: Partial<MuslimState>) => onChangeState({ muslim: { ...m, ...p } });

  const memo: number[] = m.quranMemo || [];
  const [filter, setFilter] = useState<Filter>('all');

  const memorizedVerses = useMemo(
    () => SURAHS.filter(s => memo.includes(s.id)).reduce((acc, s) => acc + s.total_verses, 0),
    [memo],
  );

  const filtered = useMemo(() => {
    if (filter === 'memorized') return SURAHS.filter(s => memo.includes(s.id));
    if (filter === 'remaining') return SURAHS.filter(s => !memo.includes(s.id));
    return SURAHS;
  }, [filter, memo]);

  const toggle = (id: number) => {
    const next = memo.includes(id) ? memo.filter(x => x !== id) : [...memo, id];
    patch({ quranMemo: next });
  };

  const pct = Math.round((memo.length / 114) * 100);

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '10px 14px 24px', boxSizing: 'border-box' }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', padding: '10px 0 14px', position: 'relative' }}>
        {onGoBack && (
          <button onClick={onGoBack} aria-label="Back"
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0,
              color: 'rgb(var(--acc2))', fontSize: 28, lineHeight: 1, flexShrink: 0, zIndex: 1 }}>
            ‹
          </button>
        )}
        <div style={{ position: 'absolute', left: 0, right: 0, display: 'flex', justifyContent: 'center',
          alignItems: 'center', gap: 8, pointerEvents: 'none' }}>
          <span style={{ fontSize: 20 }}>🧠</span>
          <span style={{ color: 'rgb(var(--fg))', fontWeight: 900, fontSize: 18 }}>
            {A('متتبع الحفظ', 'Memorization Tracker')}
          </span>
        </div>
      </div>

      {/* Progress card */}
      <div style={{ background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.08)',
        borderRadius: 18, padding: '16px 18px', marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 10 }}>
          <div>
            <div style={{ color: 'rgb(var(--acc2))', fontWeight: 900, fontSize: 28, lineHeight: 1 }}>{memo.length}</div>
            <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>
              {A('من ١١٤ سورة', `of 114 surahs`)}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 18 }}>{memorizedVerses.toLocaleString()}</div>
            <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12 }}>
              {A(`من ${TOTAL_VERSES} آية`, `of ${TOTAL_VERSES} verses`)}
            </div>
          </div>
        </div>
        {/* Progress bar */}
        <div style={{ background: 'rgba(var(--fg),.08)', borderRadius: 99, height: 8, overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: GREEN, borderRadius: 99,
            transition: 'width .4s ease' }} />
        </div>
        <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 6, textAlign: 'right' }}>
          {pct}% {A('محفوظ', 'memorized')}
        </div>
      </div>

      {/* Filter chips */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        {(['all', 'memorized', 'remaining'] as Filter[]).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            style={{ padding: '7px 14px', borderRadius: 20, border: 'none', cursor: 'pointer',
              fontWeight: 700, fontSize: 12,
              background: filter === f ? GREEN : 'rgba(var(--fg),.07)',
              color: filter === f ? '#fff' : 'rgba(var(--fg),.6)' }}>
            {f === 'all' ? A('الكل', 'All') : f === 'memorized' ? A('محفوظ', 'Memorized') : A('المتبقي', 'Remaining')}
            {' '}({f === 'all' ? 114 : f === 'memorized' ? memo.length : 114 - memo.length})
          </button>
        ))}
      </div>

      {/* Surah list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {filtered.map(s => {
          const done = memo.includes(s.id);
          return (
            <button key={s.id} onClick={() => toggle(s.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
                background: done ? `rgba(var(--acc),0.08)` : 'rgb(var(--card))',
                border: `1px solid ${done ? 'rgba(var(--acc),0.25)' : 'rgba(var(--fg),.06)'}`,
                borderRadius: 14, padding: '11px 13px', cursor: 'pointer', color: 'rgb(var(--fg))' }}>
              <span style={{ flexShrink: 0, width: 32, height: 32, display: 'flex', alignItems: 'center',
                justifyContent: 'center', background: done ? `rgba(var(--acc),0.19)` : 'rgba(var(--fg),.06)',
                borderRadius: 8, fontWeight: 800, fontSize: 12, color: done ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.6)' }}>
                {s.id}
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ fontWeight: 700, fontSize: 14, color: done ? 'rgb(var(--fg))' : 'rgba(var(--fg),.85)' }}>
                  {s.transliteration}
                </span>
                <span style={{ display: 'block', fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 1 }}>
                  {s.translation} · {s.total_verses} {A('آية', 'verses')}
                </span>
              </span>
              <span style={{ fontSize: 14, fontFamily: 'serif', color: 'rgba(var(--fg),.7)', marginRight: 4 }}>
                {s.name}
              </span>
              {/* Checkbox */}
              <span style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0,
                border: `2px solid ${done ? GREEN : 'rgba(var(--fg),.2)'}`,
                background: done ? GREEN : 'transparent',
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {done && <span style={{ color: '#fff', fontSize: 14, lineHeight: 1 }}>✓</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
