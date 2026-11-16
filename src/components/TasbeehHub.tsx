import React, { useMemo, useState } from 'react';
import type { AppState } from '../types';
import { Dhikr } from '../muslim/Dhikr';
import { DUAS, CATS } from '../muslim/Duas';
import { MORNING, EVENING } from '../muslim/Adhkar';
import { useBackHandler } from '../hooks/useBackHandler';
import { MINT, GOLD } from './PrayerHome';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
}

/** One dhikr ready to count in the tasbih. */
interface ZikrItem { id: string; ar: string; title: string; arTitle: string; translation: string; target: number }
interface Folder { key: string; en: string; ar: string; emoji: string; color: string; items: ZikrItem[] }

const norm = (s: string) => s.replace(/[ً-ْٰ\s،,.]/g, '');

/** Builds every azkar folder: Hisnul Muslim morning/evening first, then each dua category. */
function buildFolders(): Folder[] {
  return CATS.map(c => {
    const items: ZikrItem[] = [];
    const seen = new Set<string>();
    const add = (z: ZikrItem) => { const k = norm(z.ar); if (seen.has(k)) return; seen.add(k); items.push(z); };
    const hisn = c.key === 'Morning' ? MORNING : c.key === 'Evening' ? EVENING : [];
    hisn.forEach((a, i) => add({
      id: a.id, ar: a.arabic, translation: a.translation, target: Math.max(1, a.count),
      title: `${c.en} adhkar ${i + 1}`, arTitle: `${c.ar} ${i + 1}`,
    }));
    DUAS.filter(d => d.category === c.key).forEach(d => add({
      id: d.id, ar: d.arabic, translation: d.translation, title: d.title, arTitle: d.arTitle,
      target: d.tasbih ?? d.repeat ?? (d.arabic.length <= 60 ? 33 : 1),
    }));
    return { ...c, items };
  }).filter(f => f.items.length > 0);
}

export const TasbeehHub: React.FC<Props> = ({ state, onChangeState }) => {
  const lang: 'en' | 'ar' = state.language === 'ar' ? 'ar' : 'en';
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const folders = useMemo(buildFolders, []);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [free, setFree] = useState(false);
  const [idx, setIdx] = useState(0);
  const [showList, setShowList] = useState(false);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [finished, setFinished] = useState(false);

  const folder = folders.find(f => f.key === openKey) || null;
  const close = () => { setOpenKey(null); setFree(false); setShowList(false); setFinished(false); };
  useBackHandler(openKey !== null || free, () => (showList ? setShowList(false) : close()));

  const open = (key: string) => { setOpenKey(key); setIdx(0); setDoneIds(new Set()); setFinished(false); setShowList(false); };

  const header = (title: string, right?: React.ReactNode) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px' }}>
      <button onClick={close} aria-label={A('رجوع', 'Back')}
        style={{ background: 'none', border: 'none', color: MINT, fontSize: 30, lineHeight: 1, cursor: 'pointer', padding: '0 6px' }}>‹</button>
      <div style={{ flex: 1, fontWeight: 900, fontSize: 17, textAlign: 'center' }}>{title}</div>
      <div style={{ minWidth: 42, display: 'flex', justifyContent: 'flex-end' }}>{right}</div>
    </div>
  );

  // ── Free tasbih (presets) ────────────────────────────────────────────────
  if (free) {
    return (
      <div style={{ paddingBottom: 110 }}>
        {header(A('تسبيح حر', 'Free Tasbih'))}
        <Dhikr state={state} onChangeState={onChangeState} lang={lang} />
      </div>
    );
  }

  // ── A folder: every dhikr loaded into the tasbih, one after another ─────
  if (folder) {
    const item = folder.items[Math.min(idx, folder.items.length - 1)];
    const go = (i: number) => { setIdx(Math.max(0, Math.min(folder.items.length - 1, i))); setShowList(false); setFinished(false); };
    const onComplete = () => {
      const completed = new Set(doneIds).add(item.id);
      setDoneIds(completed);
      const isUnfinished = (z: ZikrItem) => !completed.has(z.id);
      const next = folder.items.findIndex((z, i) => i > idx && isUnfinished(z));
      const remaining = next >= 0 ? next : folder.items.findIndex(isUnfinished);
      if (remaining >= 0) setIdx(remaining);
      else setFinished(true);
    };
    const navBtn = (label: string, disabled: boolean, onClick: () => void) => (
      <button onClick={onClick} disabled={disabled}
        style={{ flex: 1, padding: '11px 0', borderRadius: 14, fontWeight: 900, fontSize: 14, cursor: disabled ? 'default' : 'pointer',
          background: disabled ? 'rgba(255,255,255,0.04)' : 'rgba(61,220,132,0.14)', color: disabled ? 'rgba(255,255,255,0.3)' : MINT,
          border: `1px solid ${disabled ? 'rgba(255,255,255,0.06)' : 'rgba(61,220,132,0.35)'}` }}>{label}</button>
    );
    return (
      <div style={{ paddingBottom: 110 }}>
        {header(`${folder.emoji} ${A(folder.ar, folder.en)}`,
          <button onClick={() => setShowList(s => !s)} aria-label={A('كل الأذكار', 'All azkar in this folder')}
            style={{ padding: '6px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)',
              color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
            {showList ? '✕' : '☰'}
          </button>)}

        {/* Progress through the folder */}
        <div style={{ padding: '0 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800, color: 'rgba(255,255,255,0.6)', marginBottom: 6 }}>
            <span>{A(`الذكر ${idx + 1} من ${folder.items.length}`, `Dhikr ${idx + 1} of ${folder.items.length}`)}</span>
            <span style={{ color: GOLD }}>{A(`أُنجز ${doneIds.size}`, `${doneIds.size} done`)}</span>
          </div>
          <div style={{ display: 'flex', gap: 3 }}>
            {folder.items.map((z, i) => (
              <button key={z.id} onClick={() => go(i)} aria-label={`${i + 1}`}
                style={{ flex: 1, height: 6, borderRadius: 3, border: 'none', padding: 0, cursor: 'pointer',
                  background: i === idx ? GOLD : doneIds.has(z.id) ? MINT : 'rgba(255,255,255,0.15)' }} />
            ))}
          </div>
        </div>

        {showList ? (
          <div style={{ padding: '14px 14px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {folder.items.map((z, i) => (
              <button key={z.id} onClick={() => go(i)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, textAlign: 'start', cursor: 'pointer', color: '#fff',
                  background: i === idx ? 'rgba(245,184,65,0.12)' : 'rgba(40,62,100,0.45)',
                  border: `1px solid ${i === idx ? 'rgba(245,184,65,0.4)' : 'rgba(255,255,255,0.06)'}` }}>
                <span style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 13,
                  background: doneIds.has(z.id) ? MINT : 'rgba(255,255,255,0.08)', color: doneIds.has(z.id) ? '#06301a' : '#fff' }}>
                  {doneIds.has(z.id) ? '✓' : i + 1}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 800, fontSize: 14 }}>{A(z.arTitle, z.title)}</span>
                  <span dir="rtl" style={{ display: 'block', fontSize: 14, color: 'rgba(255,255,255,0.6)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'serif' }}>{z.ar}</span>
                </span>
                <span style={{ fontSize: 12, fontWeight: 900, color: GOLD }}>×{z.target}</span>
              </button>
            ))}
          </div>
        ) : finished ? (
          <div style={{ textAlign: 'center', padding: '50px 24px' }}>
            <div style={{ fontSize: 60 }}>🤲</div>
            <div style={{ fontSize: 22, fontWeight: 900, marginTop: 10 }}>{A('أتممت الأذكار، تقبّل الله', 'All azkar complete — may Allah accept')}</div>
            <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
              {navBtn(A('من البداية', 'Start again'), false, () => { setDoneIds(new Set()); go(0); })}
              {navBtn(A('المجلدات', 'Folders'), false, close)}
            </div>
          </div>
        ) : (
          <>
            <Dhikr key={`${folder.key}:${item.id}`} state={state} onChangeState={onChangeState} lang={lang}
              custom={{ ar: item.ar, title: A(item.arTitle, item.title), translation: lang === 'en' ? item.translation : undefined,
                target: item.target, onBack: close, onComplete, hideBack: true }} />
            <div style={{ display: 'flex', gap: 10, padding: '0 16px' }}>
              {navBtn(A('السابق', '‹ Previous'), idx === 0, () => go(idx - 1))}
              {navBtn(A('التالي', 'Next ›'), idx >= folder.items.length - 1, () => go(idx + 1))}
            </div>
          </>
        )}
      </div>
    );
  }

  // ── Folder grid ──────────────────────────────────────────────────────────
  const total = folders.reduce((n, f) => n + f.items.length, 0);
  return (
    <div style={{ padding: '14px 14px 120px' }}>
      <div style={{ fontSize: 24, fontWeight: 900 }}>{A('التسبيح والأذكار', 'Tasbeeh & Azkar')}</div>
      <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.55)', marginTop: 2, marginBottom: 14 }}>
        {A(`${total} ذكرًا جاهزًا في المسبحة — اختر مجلدًا`, `${total} azkar ready in the tasbih — pick a folder`)}
      </div>

      <button onClick={() => setFree(true)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, marginBottom: 14, cursor: 'pointer', color: '#fff', textAlign: 'start',
          background: 'linear-gradient(135deg, rgba(61,220,132,0.28), rgba(61,220,132,0.08))', border: '1px solid rgba(61,220,132,0.4)' }}>
        <span style={{ fontSize: 34 }}>📿</span>
        <span style={{ flex: 1 }}>
          <span style={{ display: 'block', fontWeight: 900, fontSize: 17 }}>{A('تسبيح حر', 'Free Tasbih')}</span>
          <span style={{ display: 'block', fontSize: 12.5, color: 'rgba(255,255,255,0.65)' }}>{A('سبحان الله · الحمد لله · الله أكبر …', 'SubhanAllah · Alhamdulillah · Allahu Akbar …')}</span>
        </span>
        <span style={{ fontSize: 22, color: MINT }}>›</span>
      </button>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
        {folders.map(f => (
          <button key={f.key} onClick={() => open(f.key)}
            style={{ position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6, padding: '16px 14px', minHeight: 116,
              borderRadius: 20, cursor: 'pointer', color: '#fff', textAlign: 'start',
              background: `linear-gradient(150deg, ${f.color}55, ${f.color}1f)`, border: `1px solid ${f.color}66` }}>
            <span aria-hidden style={{ position: 'absolute', right: -14, bottom: -14, width: 56, height: 56, borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
            <span style={{ fontSize: 30 }}>📁<span style={{ fontSize: 20, marginInlineStart: -10 }}>{f.emoji}</span></span>
            <span style={{ fontWeight: 900, fontSize: 15, lineHeight: 1.2 }}>{A(f.ar, f.en)}</span>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.7)' }}>{A(`${f.items.length} ذكر`, `${f.items.length} azkar`)}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
