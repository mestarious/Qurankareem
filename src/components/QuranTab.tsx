import React, { useEffect, useState } from 'react';
import { AppState } from '../types';
import { KhatmPlanner } from '../muslim/KhatmPlanner';
import { folderStyle, CornerBubble } from './folderCard';
import { useBackHandler } from '../hooks/useBackHandler';

// Load reader screens only when opened.
const OnlineQuran = React.lazy(() => import('../muslim/OnlineQuran').then((m) => ({ default: m.OnlineQuran })));
const QuranMemorization = React.lazy(() => import('../muslim/QuranMemorization').then((m) => ({ default: m.QuranMemorization })));

const LazyFallback: React.FC = () => (
  <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(var(--fg),0.6)', fontSize: 13, fontWeight: 700 }}>
    …
  </div>
);

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
}

type Section = 'hub' | 'online_quran' | 'memorization';

/** Quran tab: Khatm planner, the Quran Kareem reader and the Hifz tracker. */
export const QuranTab: React.FC<Props> = ({ state, onChangeState }) => {
  const lang = (state.language || 'en') === 'ar' ? 'ar' : 'en';
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const [section, setSection] = useState<Section>('hub');

  useBackHandler(section !== 'hub', () => setSection('hub'));

  useEffect(() => {
    const req = state.muslimOpenSection;
    if (!req) return;
    if (req === 'online_quran' || req === 'memorization') setSection(req);
    onChangeState({ muslimOpenSection: undefined });
  }, [state.muslimOpenSection]);

  if (section !== 'hub') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'hidden', boxSizing: 'border-box' }}>
          <React.Suspense fallback={<LazyFallback />}>
            {section === 'online_quran' && <OnlineQuran lang={lang} onBack={() => setSection('hub')} />}
            {section === 'memorization' && <QuranMemorization state={state} onChangeState={onChangeState} lang={lang} onGoBack={() => setSection('hub')} />}
          </React.Suspense>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', boxSizing: 'border-box' }}>
        <div style={{ padding: '16px 14px 24px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
          <KhatmPlanner state={state} onChangeState={onChangeState} lang={lang} />
          <QuranGridCard
            emoji="📖"
            title={A('القرآن الكريم', 'Quran Kareem')}
            sub={A('تكبير وتصغير · تجويد ملوّن · ٤ خطوط · تلاوة', 'Zoom · colour tajweed · 4 fonts · audio')}
            onTap={() => setSection('online_quran')}
          />
          <QuranGridCard
            emoji="🧠"
            title={A('متتبع الحفظ', 'Hifz Tracker')}
            sub={A('تتبع حفظ ١١٤ سورة', '114 surahs progress')}
            onTap={() => setSection('memorization')}
          />
        </div>
      </div>
    </div>
  );
};

const QuranGridCard: React.FC<{
  emoji: string; title: string; sub: string; onTap: () => void;
}> = ({ emoji, title, sub, onTap }) => {
  const [pressed, setPressed] = useState(false);

  return (
    <button
      onClick={onTap}
      onMouseDown={() => setPressed(true)} onMouseUp={() => setPressed(false)} onMouseLeave={() => setPressed(false)}
      onTouchStart={() => setPressed(true)} onTouchEnd={() => setPressed(false)}
      style={{
        position: 'relative', overflow: 'hidden', textAlign: 'center', width: '100%',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', gap: 7,
        borderRadius: 18, padding: '16px 12px 14px', minHeight: 132, boxSizing: 'border-box', cursor: 'pointer',
        ...folderStyle,
        transform: pressed ? 'scale(0.97)' : 'scale(1)', transition: 'transform 0.10s',
      }}
    >
      <CornerBubble />
      <span style={{ fontSize: 30, lineHeight: 1 }}>{emoji}</span>
      <span style={{ fontSize: 13, fontWeight: 900, color: 'rgb(var(--fg))', lineHeight: 1.15,
        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{title}</span>
      <span style={{ marginTop: 'auto', fontSize: 12, fontWeight: 700, color: 'rgba(var(--fg),0.88)', lineHeight: 1.2 }}>{sub}</span>
    </button>
  );
};
