// "Quran Kareem" — opens straight into the reader (src/muslim/QuranReader.tsx)
// at the last place read, or at 1:1 the first time. Another surah is reached
// from the reader's own Go to / Search.
// Text is bundled; audio (everyayah.com / mp3quran.net) and tafsir (jsDelivr,
// spa5k/tafsir_api) need the internet unless saved for offline in the reader's pickers.
import React, { useState } from 'react';
import { QuranReader, loadLastQuranPos } from './QuranReader';
import { loadReciterId, loadTafsirSlug, loadRate } from './quranShared';

const GREEN = 'rgb(var(--acc))';

// ── Error boundary: keep a render crash from blacking out the whole app ───────
class VerseErrorBoundary extends React.Component<
  { children: React.ReactNode; onBack: () => void; lang: 'en' | 'ar' },
  { crashed: boolean }
> {
  state = { crashed: false };
  static getDerivedStateFromError() { return { crashed: true }; }
  componentDidCatch(err: unknown) { console.error('[OnlineQuran] reader crashed:', err); }
  render() {
    if (!this.state.crashed) return this.props.children;
    const ar = this.props.lang === 'ar';
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'rgb(var(--bg))' }}>
        <div style={{ padding: '10px 14px', borderBottom: '1px solid rgba(var(--fg),.08)', flexShrink: 0 }}>
          <button onClick={this.props.onBack}
            style={{ background: 'rgba(var(--fg),.08)', border: '1px solid rgba(var(--fg),.12)',
              borderRadius: 10, width: 36, height: 36, color: 'rgb(var(--fg))', fontSize: 22, lineHeight: 1, cursor: 'pointer' }}>
            ‹
          </button>
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', textAlign: 'center', padding: 28, gap: 14 }}>
          <span style={{ fontSize: 34 }}>⚠️</span>
          <p style={{ color: 'rgb(var(--bad))', fontSize: 14, lineHeight: 1.6, margin: 0 }}>
            {ar ? 'تعذّر عرض القرآن. حاول مرة أخرى.' : 'Could not display the Quran. Please try again.'}
          </p>
          <button onClick={this.props.onBack}
            style={{ marginTop: 4, background: `rgba(var(--acc),0.13)`, border: `1px solid rgba(var(--acc),0.33)`, color: 'rgb(var(--fg))',
              borderRadius: 12, padding: '9px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
            {ar ? 'رجوع' : 'Back'}
          </button>
        </div>
      </div>
    );
  }
}

export const OnlineQuran: React.FC<{ lang: 'en' | 'ar'; onBack: () => void }> = ({ lang, onBack }) => {
  // Where to open: the last place read, else the very beginning. Read once so a
  // position logged while reading can't jump the view mid-session.
  const [start] = useState(() => loadLastQuranPos() || { s: 1, a: 1 });
  const [reciterId, setReciterId]   = useState<string>(loadReciterId);
  const [tafsirSlug, setTafsirSlug] = useState<string | null>(loadTafsirSlug);
  const [rate, setRate]             = useState<number>(loadRate);

  return (
    <VerseErrorBoundary lang={lang} onBack={onBack}>
      <QuranReader start={start} lang={lang} onBack={onBack}
        reciterId={reciterId} setReciterId={setReciterId} rate={rate} setRate={setRate}
        tafsirSlug={tafsirSlug} setTafsirSlug={setTafsirSlug} />
    </VerseErrorBoundary>
  );
};
