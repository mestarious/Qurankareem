import React, { useEffect, useRef, useState } from 'react';
import { AppState } from '../types';
import { KhatmPlanner } from '../muslim/KhatmPlanner';
import { MUSHAF_EDITIONS, mushafIsDownloaded, mushafRemoveAll, downloadMushaf, type MushafEditionId } from '../muslim/mushafStore';
import { useBackHandler } from '../hooks/useBackHandler';
import bigtextIcon from '../assets/bigtext-quran.jpg';
import madaniIcon from '../assets/madani-quran.png';
import lines21Icon from '../assets/lines21-quran.png';
import lines15Icon from '../assets/lines15-quran.png';
import color16Icon from '../assets/color16-quran.png';
import engtransIcon from '../assets/engtrans-quran.png';
import lines16Icon from '../assets/lines16-quran.png';

// Heavy reader screens are code-split — each loads only when opened.
const OnlineQuran = React.lazy(() => import('../muslim/OnlineQuran').then((m) => ({ default: m.OnlineQuran })));
const MushafFlip = React.lazy(() => import('../muslim/MushafFlip').then((m) => ({ default: m.MushafFlip })));
const QuranMemorization = React.lazy(() => import('../muslim/QuranMemorization').then((m) => ({ default: m.QuranMemorization })));

const LazyFallback: React.FC = () => (
  <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.4)', fontSize: 13, fontWeight: 700 }}>
    …
  </div>
);

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
}

type Section = 'hub' | 'online_quran' | 'mushaf_flip' | 'memorization';

/** Quran tab: Khatm planner, the Quran Kareem reader, downloadable Mushaf editions and the Hifz tracker. */
export const QuranTab: React.FC<Props> = ({ state, onChangeState }) => {
  const lang = (state.language || 'en') === 'ar' ? 'ar' : 'en';
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const [section, setSection] = useState<Section>('hub');

  // Mushaf (flip reader) download state per edition — drives each card's delete button.
  const [mushafDl, setMushafDl] = useState<Record<MushafEditionId, boolean>>({ madani: false, lines15: false, lines16: false, lines18: false, lines21: false, color16: false, engtrans: false, bigtext: false });
  const [openEdition, setOpenEdition] = useState<MushafEditionId>('lines15');
  const [confirmDelEdition, setConfirmDelEdition] = useState<MushafEditionId | null>(null);
  // In-place download progress + error, keyed by edition (download happens on the
  // card — no reader window opens for it).
  const [dlProg, setDlProg] = useState<Partial<Record<MushafEditionId, { done: number; total: number }>>>({});
  const [dlError, setDlError] = useState<Partial<Record<MushafEditionId, boolean>>>({});

  const dlCancel = useRef<Partial<Record<MushafEditionId, boolean>>>({});
  useEffect(() => {
    if (section === 'hub') {
      Promise.all([
        mushafIsDownloaded(MUSHAF_EDITIONS.madani.idbKey),
        mushafIsDownloaded(MUSHAF_EDITIONS.lines15.idbKey),
        mushafIsDownloaded(MUSHAF_EDITIONS.lines16.idbKey),
        mushafIsDownloaded(MUSHAF_EDITIONS.lines18.idbKey),
        mushafIsDownloaded(MUSHAF_EDITIONS.lines21.idbKey),
        mushafIsDownloaded(MUSHAF_EDITIONS.color16.idbKey),
        mushafIsDownloaded(MUSHAF_EDITIONS.engtrans.idbKey),
        mushafIsDownloaded(MUSHAF_EDITIONS.bigtext.idbKey),
      ]).then(([m, a, b, h, g, c, e, f]) => setMushafDl({ madani: m, lines15: a, lines16: b, lines18: h, lines21: g, color16: c, engtrans: e, bigtext: f })).catch(() => {});
    }
  }, [section]);

  const startMushafDownload = async (id: MushafEditionId) => {
    if (dlProg[id]) return;               // already downloading
    dlCancel.current[id] = false;
    setDlError(e => ({ ...e, [id]: false }));
    setDlProg(p => ({ ...p, [id]: { done: 0, total: 0 } }));
    try {
      await downloadMushaf(MUSHAF_EDITIONS[id],
        (done, total) => setDlProg(p => ({ ...p, [id]: { done, total } })),
        () => !!dlCancel.current[id]);
      setMushafDl(prev => ({ ...prev, [id]: true }));
    } catch {
      setDlError(e => ({ ...e, [id]: true }));
    } finally {
      setDlProg(p => { const n = { ...p }; delete n[id]; return n; });
    }
  };

  // Tap behaviour: open the reader if downloaded, otherwise start the download.
  const tapMushaf = (id: MushafEditionId) => {
    if (dlProg[id]) return;               // busy
    if (mushafDl[id]) { setOpenEdition(id); setSection('mushaf_flip'); }
    else startMushafDownload(id);
  };


  // Hardware BACK: close the delete dialog, else step back out to the hub.
  useBackHandler(section !== 'hub' || confirmDelEdition !== null, () => {
    if (confirmDelEdition) return setConfirmDelEdition(null);
    setSection('hub');
  });

  // Honor a one-shot request to open a specific section, then clear it.
  useEffect(() => {
    const req = state.muslimOpenSection as Section | undefined;
    if (req) {
      setSection(req);
      onChangeState({ muslimOpenSection: undefined });
    }
  }, [state.muslimOpenSection]);

  if (section !== 'hub') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'hidden', boxSizing: 'border-box' }}>
          <React.Suspense fallback={<LazyFallback />}>
            {section === 'online_quran' && <OnlineQuran lang={lang} onBack={() => setSection('hub')} />}
            {section === 'mushaf_flip'  && <MushafFlip key={openEdition} edition={MUSHAF_EDITIONS[openEdition]} lang={lang} onBack={() => setSection('hub')} />}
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
              {/* Online Quran — counts mirror RECITERS (7 Hafs + 6 Warsh) and TAFSIRS (75). */}
              <QuranGridCard
                emoji="📖" color="#FAC775" lang={lang}
                title={A('القرآن الكريم', 'Quran Kareem')}
                sub={A('تكبير وتصغير · تجويد ملوّن · ٤ خطوط · تلاوة', 'Zoom · colour tajweed · 4 fonts · audio')}
                onTap={() => setSection('online_quran')}
              />
              {(['madani', 'lines15', 'lines16', 'lines18', 'lines21', 'color16', 'engtrans', 'bigtext'] as MushafEditionId[]).map((id) => {
                const colors: Record<MushafEditionId, string> = { madani: '#059B52', lines15: '#8B5CF6', lines16: '#0EA5E9', lines18: '#10B981', lines21: '#4F46E5', color16: '#EC4899', engtrans: '#0D9488', bigtext: '#D97706' };
                const emojis: Record<MushafEditionId, string> = { madani: '🕌', lines15: '📕', lines16: '📗', lines18: '📖', lines21: '📘', color16: '📙', engtrans: '📘', bigtext: '👓' };
                const iconImages: Partial<Record<MushafEditionId, string>> = { bigtext: bigtextIcon, madani: madaniIcon, lines21: lines21Icon, lines15: lines15Icon, lines16: lines16Icon, color16: color16Icon, engtrans: engtransIcon };
                return (
                  <QuranGridCard
                    key={id} emoji={emojis[id]} iconImage={iconImages[id]} color={colors[id]} lang={lang}
                    title={A(MUSHAF_EDITIONS[id].titleAr, MUSHAF_EDITIONS[id].titleEn)}
                    downloaded={mushafDl[id]}
                    progress={dlProg[id] || null}
                    error={!!dlError[id]}
                    onTap={() => tapMushaf(id)}
                    onDelete={mushafDl[id] ? () => setConfirmDelEdition(id) : undefined}
                    deleteLabel={A('حذف المصحف المحمّل', 'Delete the downloaded Mushaf')}
                  />
                );
              })}
              <QuranGridCard
                emoji="🧠" color="#0EA5E9" lang={lang}
                title={A('متتبع الحفظ', 'Hifz Tracker')}
                sub={A('تتبع حفظ ١١٤ سورة', '114 surahs progress')}
                onTap={() => setSection('memorization')}
              />
        </div>
      </div>
        {confirmDelEdition && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setConfirmDelEdition(null); }}
            style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(0,0,0,.65)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <div style={{ background: '#151515', border: '1px solid rgba(255,255,255,.1)', borderRadius: 18,
              padding: 20, width: '100%', maxWidth: 320, textAlign: 'center' }}>
              <div style={{ fontSize: 30, marginBottom: 8 }}>🗑</div>
              <div style={{ color: '#fff', fontWeight: 900, fontSize: 16, marginBottom: 6 }}>
                {A(`حذف ${MUSHAF_EDITIONS[confirmDelEdition].titleAr} من الجهاز؟`,
                   `Delete the ${MUSHAF_EDITIONS[confirmDelEdition].titleEn} from this device?`)}
              </div>
              <div style={{ color: 'rgba(255,255,255,.5)', fontSize: 12, lineHeight: 1.5, marginBottom: 16 }}>
                {A('سيتم تحرير المساحة. يمكنك تنزيله مرة أخرى في أي وقت.',
                   'This frees up storage. You can download it again any time.')}
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setConfirmDelEdition(null)}
                  style={{ flex: 1, padding: '11px 0', borderRadius: 12, border: '1px solid rgba(255,255,255,.12)',
                    background: 'rgba(255,255,255,.06)', color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>
                  {A('إلغاء', 'Cancel')}
                </button>
                <button onClick={async () => {
                    const ed = confirmDelEdition;
                    try { await mushafRemoveAll(MUSHAF_EDITIONS[ed]); } catch { /* ignore */ }
                    setMushafDl(prev => ({ ...prev, [ed]: false }));
                    setConfirmDelEdition(null);
                  }}
                  style={{ flex: 1, padding: '11px 0', borderRadius: 12, border: 'none',
                    background: '#E24B4A', color: '#fff', fontWeight: 900, fontSize: 14, cursor: 'pointer' }}>
                  {A('حذف', 'Delete')}
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
};

const darken = (hex: string, f = 0.42): string => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = Math.round(((n >> 16) & 255) * (1 - f));
  const g = Math.round(((n >> 8) & 255) * (1 - f));
  const b = Math.round((n & 255) * (1 - f));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
};

const QuranGridCard: React.FC<{
  emoji: string; color: string; lang: 'en' | 'ar'; title: string;
  iconImage?: string;                              // real page image instead of emoji
  sub?: string;                                    // link card (online Quran)
  downloaded?: boolean;                            // mushaf cards only
  progress?: { done: number; total: number } | null;
  error?: boolean;
  onTap: () => void;
  onDelete?: () => void; deleteLabel?: string;
}> = ({ emoji, color, lang, title, iconImage, sub, downloaded, progress, error, onTap, onDelete, deleteLabel }) => {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [pressed, setPressed] = useState(false);
  const c2 = darken(color);
  const pct = progress && progress.total > 0 ? Math.min(100, Math.floor((progress.done / progress.total) * 100)) : null;

  let footer: React.ReactNode;
  if (progress) {
    footer = (
      <div style={{ width: '100%', marginTop: 2 }}>
        <div style={{ height: 5, borderRadius: 4, background: 'rgba(255,255,255,0.28)', overflow: 'hidden' }}>
          <div style={{ height: '100%', borderRadius: 4, background: '#fff',
            width: pct != null ? `${pct}%` : '38%', transition: 'width .3s',
            ...(pct == null ? { animation: 'qgInd 1.1s ease-in-out infinite' } : {}) }} />
        </div>
        <div style={{ fontSize: 12, fontWeight: 900, color: '#fff', marginTop: 4 }}>
          {pct != null ? `${A('تنزيل', 'Downloading')} ${pct}%` : A('جارٍ…', 'Starting…')}
        </div>
      </div>
    );
  } else if (downloaded === true) {
    footer = <span style={{ fontSize: 12, fontWeight: 800, color: 'rgba(255,255,255,0.92)' }}>{A('اضغط للقراءة', 'Tap to read')}</span>;
  } else if (downloaded === false) {
    footer = <span style={{ fontSize: 12, fontWeight: 900, color: '#fff' }}>
      {error ? A('فشل — أعد المحاولة', 'Failed — retry') : `⬇ ${A('تنزيل', 'Download')}`}
    </span>;
  } else {
    footer = <span style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.88)', lineHeight: 1.2 }}>{sub}</span>;
  }

  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={onTap}
        onMouseDown={() => setPressed(true)} onMouseUp={() => setPressed(false)} onMouseLeave={() => setPressed(false)}
        onTouchStart={() => setPressed(true)} onTouchEnd={() => setPressed(false)}
        style={{
          position: 'relative', overflow: 'hidden', textAlign: 'center', width: '100%',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', gap: 7,
          borderRadius: 18, padding: '16px 12px 14px', minHeight: 132, boxSizing: 'border-box', cursor: 'pointer',
          backgroundImage: `linear-gradient(150deg, ${color}, ${c2})`,
          border: '1px solid rgba(255,255,255,0.15)', boxShadow: `0 6px 16px ${c2}55`,
          transform: pressed ? 'scale(0.97)' : 'scale(1)', transition: 'transform 0.10s',
        }}
      >
        <span aria-hidden="true" style={{ position: 'absolute', bottom: -18, right: -18, width: 54, height: 54,
          borderRadius: '50%', background: 'rgba(255,255,255,0.12)' }} />
        {iconImage
          ? <img src={iconImage} alt="" style={{ width: 42, height: 56, objectFit: 'cover', borderRadius: 6,
              boxShadow: '0 2px 7px rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.5)' }} />
          : <span style={{ fontSize: 30, lineHeight: 1 }}>{emoji}</span>}
        <span style={{ fontSize: 13, fontWeight: 900, color: '#fff', lineHeight: 1.15, textShadow: '0 1px 3px rgba(0,0,0,0.28)',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{title}</span>
        <div style={{ marginTop: 'auto', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>{footer}</div>
      </button>
      {onDelete && (
        <button aria-label={deleteLabel || 'Delete'}
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          style={{ position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 9,
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: 13,
            background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.25)', color: '#fff' }}>
          🗑
        </button>
      )}
    </div>
  );
};
