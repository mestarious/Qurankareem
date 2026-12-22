import { Capacitor } from '@capacitor/core';
import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AppState } from '../types';
import { arHelper, numHelper, type LangCode } from '../i18n';
import { computeDay, fmtTime, PRAYER_LABELS } from './prayer';
import { FARD_PRAYERS, type FardPrayer, type PrayerHow, setPrayerHow, setPrayerStatus, todayYmd } from './prayerLog';
import { safePad } from '../utils/safeArea';
// No prayer-time app lock in Quran & Azan.
const activeLockWindow = (_m: unknown, _now?: Date): { ymd: string; prayer: string } | null => null;

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
}

const CHECKIN_DELAY_MS = 45 * 60 * 1000;
const ASK_LATER_MS = 30 * 60 * 1000;
const DAY_MS = 86_400_000;

const EMOJI: Record<FardPrayer, string> = { fajr: '🌅', dhuhr: '☀️', asr: '🌤️', maghrib: '🌇', isha: '🌙' };

interface Pending { ymd: string; prayer: FardPrayer; at: Date }

function pendingCheckIns(state: AppState, now: Date): Pending[] {
  const m: any = state.muslim;
  if (!m?.coords) return [];
  const log = m.salahLog || {};
  const missed = m.salahMissed || {};
  const later: Record<string, number> = m.salahAskLater || {};
  const out: Pending[] = [];
  // Never interrogate a new user about prayers that passed before they set up
  // the app — on a fresh install that fired three modals back to back.
  const setUpAt = Number(m.coords?.ts) || 0;
  // With the prayer lock on, the question is the key to unlocking — ask from the adhan.
  const lock = activeLockWindow(m, now);
  const consider = (date: Date, keys: readonly FardPrayer[]) => {
    const day = computeDay(m, date);
    if (!day) return;
    const ymd = todayYmd(date);
    for (const k of keys) {
      const at = day.times[k];
      const locked = lock?.ymd === ymd && lock.prayer === k;
      if (!locked && at.getTime() + CHECKIN_DELAY_MS > now.getTime()) continue;
      if (at.getTime() < setUpAt) continue; // predates this install
      if (log[ymd]?.[k] || missed[ymd]?.[k]) continue;
      if ((later[`${ymd}:${k}`] || 0) > now.getTime()) continue;
      out.push({ ymd, prayer: k, at });
    }
  };
  const today = computeDay(m, now);
  // Between midnight and Fajr, last night's Isha is still the open question.
  if (today && now.getTime() < today.times.fajr.getTime()) consider(new Date(now.getTime() - DAY_MS), ['isha']);
  consider(now, FARD_PRAYERS);
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

export const PrayerCheckIn: React.FC<Props> = ({ state, onChangeState }) => {
  const lang = ((state as any).language || 'en') as LangCode;
  const A = arHelper(lang);
  const N = numHelper(lang);
  const [now, setNow] = useState(() => new Date());
  const [forced, setForced] = useState<{ ymd: string; prayer: FardPrayer } | null>(null);
  // After "Yes": ask how it was prayed before moving on.
  const [howFor, setHowFor] = useState<{ ymd: string; prayer: FardPrayer } | null>(null);
  // "One page after each prayer": invite to read once the prayer is logged.
  const [readFor, setReadFor] = useState<FardPrayer | null>(null);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = setInterval(tick, 60_000);
    const onVis = () => { if (!document.hidden) tick(); };
    const onForce = (ev: Event) => {
      const d = (ev as CustomEvent).detail || {};
      if (d.ymd && (FARD_PRAYERS as readonly string[]).includes(d.prayer)) setForced({ ymd: d.ymd, prayer: d.prayer });
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('m360:checkin', onForce);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('m360:checkin', onForce);
    };
  }, []);

  const blocked = state.screen !== 'main' || !state.name || !!state.activeAlarm || !!(state as any).activeAzanAlarm;
  // On the phone the question comes as a notification with Yes / No buttons
  // (reminders.ts → syncCheckIns); in-app it only opens when asked for — from the
  // lock screen's "I prayed" button. The browser preview has no notifications.
  const queue = blocked || Capacitor.isNativePlatform() ? [] : pendingCheckIns(state, now);
  const m: any = state.muslim || {};
  const forcedStillOpen = forced && !m.salahLog?.[forced.ymd]?.[forced.prayer] && !m.salahMissed?.[forced.ymd]?.[forced.prayer];
  const current: Pending | null = !blocked && forced && forcedStillOpen
    ? { ...forced, at: computeDay(m, new Date(`${forced.ymd}T12:00:00`))?.times[forced.prayer] || now }
    : queue[0] || null;

  const answer = useCallback((status: 'prayed' | 'missed') => {
    if (!current) return;
    setPrayerStatus(current.ymd, current.prayer, status);
    if (status === 'prayed') setHowFor({ ymd: current.ymd, prayer: current.prayer });
    setForced(null);
  }, [current]);

  const chooseHow = (how: PrayerHow | null) => {
    if (howFor && how) setPrayerHow(howFor.ymd, howFor.prayer, how);
    if (howFor && (state.muslim as any)?.pageAfterPrayer && howFor.ymd === todayYmd()) setReadFor(howFor.prayer);
    setHowFor(null);
  };

  const readNow = () => {
    setReadFor(null);
    onChangeState({ screen: 'main', tab: 'home', muslimOpenSection: 'quran_hub' } as any);
  };

  const askLater = () => {
    if (!current) return;
    onChangeState({ muslim: { ...m, salahAskLater: { ...(m.salahAskLater || {}), [`${current.ymd}:${current.prayer}`]: Date.now() + ASK_LATER_MS } } } as any);
    setForced(null);
  };

  if (readFor && !howFor) {
    const rl = PRAYER_LABELS[readFor];
    return createPortal(
      <div className="fixed inset-0 z-[998] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in" role="dialog" aria-modal="true" style={{ padding: safePad(16) }}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div className="w-full max-w-sm bg-[rgb(var(--panel))] border border-white/10 rounded-3xl p-5 pb-6 flex flex-col gap-3 text-center">
          <div className="text-4xl">📖</div>
          <div className="font-black text-lg text-white">{A(`صفحتك بعد ${rl.ar}`, `Your page after ${rl.en}`)}</div>
          <div className="text-[12px] text-white/60 leading-relaxed">
            {A('صفحة واحدة الآن — خمس صفحات في اليوم تختم القرآن في أربعة أشهر.', 'One page now — five a day finishes the Quran in four months.')}
          </div>
          <button onClick={readNow} className="w-full py-3.5 rounded-2xl font-black text-white cursor-pointer active:scale-[0.98]"
            style={{ background: 'rgb(var(--acc))' }}>{A('اقرأ الآن', 'Read now')}</button>
          <button onClick={() => setReadFor(null)} className="text-[12px] text-white/60 underline cursor-pointer">{A('لاحقاً', 'Later')}</button>
        </div>
      </div>,
      document.body,
    );
  }

  if (howFor) {
    const hl = PRAYER_LABELS[howFor.prayer];
    const OPTIONS: { how: PrayerHow; icon: string; ar: string; en: string; color: string }[] = [
      { how: 'jamaah', icon: '🕌', ar: 'في المسجد مع الجماعة', en: 'In the masjid, with the congregation', color: 'acc' },
      { how: 'ontime', icon: '⏰', ar: 'منفرداً في وقتها', en: 'Alone, on time', color: 'acc' },
      { how: 'late',   icon: '🐢', ar: 'متأخراً', en: 'Late', color: 'gold' },
    ];
    return createPortal(
      <div className="fixed inset-0 z-[998] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in" role="dialog" aria-modal="true" style={{ padding: safePad(16) }}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div className="w-full max-w-sm bg-[rgb(var(--panel))] border border-white/10 rounded-3xl p-5 pb-6 flex flex-col gap-3 shadow-[0_-20px_60px_rgba(0,0,0,0.9)]">
          <div className="text-center mb-1">
            <div className="text-[12px] font-black text-[rgb(var(--acc))] mb-1">{A('تقبّل الله ✓', 'May Allah accept it ✓')}</div>
            <div className="font-black text-lg text-white">{A(`كيف صلّيت ${hl.ar}؟`, `How did you pray ${hl.en}?`)}</div>
          </div>
          {OPTIONS.map(o => (
            <button key={o.how} onClick={() => chooseHow(o.how)}
              className="w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl text-start cursor-pointer active:scale-[0.98] transition-transform"
              style={{ background: `rgba(var(--${o.color}),.08)`, border: `1px solid rgba(var(--${o.color}),.33)` }}>
              <span className="text-2xl leading-none">{o.icon}</span>
              <span className="font-bold text-sm text-white">{A(o.ar, o.en)}</span>
            </button>
          ))}
          <button onClick={() => chooseHow(null)}
            className="text-[12px] text-white/60 underline underline-offset-2 cursor-pointer text-center mt-1">
            {A('تخطَّ', 'Skip')}
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  if (!current) return null;
  const label = PRAYER_LABELS[current.prayer];
  const lockedNow = (() => { const w = activeLockWindow(m, now); return !!w && w.ymd === current.ymd && w.prayer === current.prayer; })();
  const isYesterday = current.ymd !== todayYmd(now);
  const remaining = forced ? 0 : queue.length - 1;

  // Portal to <body>: inside <main> the bottom tab bar would paint over the buttons.
  return createPortal(
    <div className="fixed inset-0 z-[998] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in" role="dialog" aria-modal="true" style={{ padding: safePad(16) }}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="w-full max-w-sm bg-[rgb(var(--panel))] border border-white/10 rounded-3xl p-5 pb-6 flex flex-col gap-4 shadow-[0_-20px_60px_rgba(0,0,0,0.9)]">
        <div className="text-center">
          <div className="text-4xl mb-2">{EMOJI[current.prayer]}</div>
          <div className="font-black text-xl text-white">
            {A(`هل صلّيت ${label.ar}؟`, `Did you pray ${label.en}?`)}
          </div>
          <div className="text-[12px] text-white/60 mt-1">
            {isYesterday ? A('أمس', 'Yesterday') + ' · ' : ''}
            {A('دخل وقتها', 'Prayer time was')} {N(fmtTime(current.at, lang === 'ar' ? 'ar' : 'en'))}
          </div>
          {remaining > 0 && (
            <div className="text-[12px] text-white/60 mt-1">
              {A(remaining === 1 ? 'وصلاة أخرى بانتظار الإجابة' : remaining === 2 ? 'وصلاتان أخريان بانتظار الإجابة' : `و${N(remaining)} صلوات أخرى بانتظار الإجابة`,
                 `${remaining} more prayer${remaining > 1 ? 's' : ''} waiting`)}
            </div>
          )}
        </div>

        <div className="flex gap-3">
          <button onClick={() => answer('missed')}
            className="flex-1 py-4 rounded-2xl font-black text-base cursor-pointer active:scale-[0.97] transition-transform flex flex-col items-center gap-1"
            style={{ background: 'rgba(var(--bad),0.12)', border: '1px solid rgba(var(--bad),0.4)', color: 'rgb(var(--bad))' }}>
            <span className="text-2xl leading-none">✕</span>
            {A('لا', 'No')}
          </button>
          <button onClick={() => answer('prayed')}
            className="flex-1 py-4 rounded-2xl font-black text-base cursor-pointer active:scale-[0.97] transition-transform flex flex-col items-center gap-1"
            style={{ background: 'rgb(var(--acc))', color: '#fff', boxShadow: '0 6px 24px rgba(var(--acc),0.35)' }}>
            <span className="text-2xl leading-none">✓</span>
            {A('نعم، صلّيت', 'Yes, I prayed')}
          </button>
        </div>

        {lockedNow && (
          <div className="text-[12px] font-bold text-center rounded-xl px-3 py-2 -mt-1"
            style={{ background: 'rgba(var(--acc),0.1)', color: 'rgb(var(--acc))', border: '1px solid rgba(var(--acc),0.3)' }}>
            🔒 {A('تطبيقاتك مقفلة حتى تجيب بـ«نعم» أو ينتهي وقت الصلاة.', 'Your apps stay locked until you answer Yes, or the prayer time ends.')}
          </div>
        )}

        <div className="text-[12px] text-white/60 text-center leading-relaxed -mt-1">
          {A('"لا" تضيفها إلى صلوات القضاء — يمكنك تغيير الإجابة من متتبّع الصلاة.',
             '"No" adds it to your Qada (make-up) list — you can change it later in the Salah tracker.')}
        </div>

        <button onClick={askLater}
          className="text-[12px] text-white/60 underline underline-offset-2 cursor-pointer text-center -mt-1">
          {A('ذكّرني بعد ٣٠ دقيقة', 'Ask me in 30 minutes')}
        </button>
      </div>
    </div>,
    document.body,
  );
};
