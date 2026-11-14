import React, { useEffect, useMemo, useState } from 'react';
import type { AppState, MuslimState } from '../types';
import { computeDay, nextPrayer, fmtCountdown, PRAYER_LABELS, PRAYER_ORDER, type PrayerKey } from '../muslim/prayer';
import { toHijri, fmtHijri } from '../muslim/hijri';
import { todayYmd, setPrayerStatus, FARD_PRAYERS } from '../muslim/prayerLog';
import { syncPrayerReminders } from '../muslim/reminders';
import { nextIslamicEvent } from '../muslim/IslamicEvents';
import { LocationGateView } from '../muslim/LocationGateView';
import { useBackHandler } from '../hooks/useBackHandler';

export const NAVY = '#152540';
export const NAVY_CARD = 'rgba(40,62,100,0.55)';
export const GOLD = '#F5B841';
export const MINT = '#3DDC84';

export type HomeFeature = 'adhkar' | 'duas' | 'tasbeeh' | 'calendar' | 'zakat' | 'events';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  onOpenFeature: (f: HomeFeature) => void;
}

const ICONS: Record<PrayerKey, string> = {
  fajr: '🌙', sunrise: '🌅', dhuhr: '☀️', asr: '🌤️', maghrib: '🌇', isha: '🌌',
};

/** Short, well-known prophetic sayings — one is shown per day. */
const DAILY_HADITH: { en: string; ar: string }[] = [
  { en: 'Do not become angry.', ar: 'لا تغضب' },
  { en: 'Actions are judged by intentions.', ar: 'إنما الأعمال بالنيات' },
  { en: 'Smiling at your brother is charity.', ar: 'تبسمك في وجه أخيك صدقة' },
  { en: 'The best of you are those who learn the Quran and teach it.', ar: 'خيركم من تعلم القرآن وعلمه' },
  { en: 'Make things easy, do not make them hard.', ar: 'يسروا ولا تعسروا' },
  { en: 'Purity is half of faith.', ar: 'الطهور شطر الإيمان' },
  { en: 'The most beloved deeds to Allah are the most consistent, even if small.', ar: 'أحب الأعمال إلى الله أدومها وإن قل' },
  { en: 'Whoever believes in Allah and the Last Day, let him speak good or remain silent.', ar: 'من كان يؤمن بالله واليوم الآخر فليقل خيرا أو ليصمت' },
  { en: 'None of you truly believes until he loves for his brother what he loves for himself.', ar: 'لا يؤمن أحدكم حتى يحب لأخيه ما يحب لنفسه' },
  { en: 'Religion is sincere advice.', ar: 'الدين النصيحة' },
];

/** Consecutive days (ending today, or yesterday if today isn't finished) with all five prayers logged. */
function prayerStreak(m: MuslimState | undefined): number {
  const log = m?.salahLog || {};
  const full = (ymd: string) => FARD_PRAYERS.every(p => log[ymd]?.[p]);
  const d = new Date();
  if (!full(todayYmd(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (n < 3650 && full(todayYmd(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const PrayerHome: React.FC<Props> = ({ state, onChangeState, onOpenFeature }) => {
  const lang: 'en' | 'ar' = state.language === 'ar' ? 'ar' : 'en';
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const m = state.muslim || {};
  const [, tick] = useState(0);
  const [dayOffset, setDayOffset] = useState(0);
  const [showLocation, setShowLocation] = useState(false);
  useBackHandler(showLocation, () => setShowLocation(false));

  useEffect(() => {
    const id = window.setInterval(() => tick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const now = new Date();
  const viewDate = useMemo(() => {
    const d = new Date(); d.setDate(d.getDate() + dayOffset); d.setHours(12, 0, 0, 0); return d;
  }, [dayOffset, todayYmd(now)]);
  const viewYmd = todayYmd(viewDate);
  const isFuture = dayOffset > 0;
  const day = computeDay(m, viewDate);
  const next = nextPrayer(m, now);
  const hijri = toHijri(viewDate);
  const streak = prayerStreak(m);
  const event = nextIslamicEvent();
  const hadith = DAILY_HADITH[Math.floor(Date.now() / 86400000) % DAILY_HADITH.length];

  const patch = (p: Partial<MuslimState>) => {
    const muslim = { ...m, ...p };
    onChangeState({ muslim });
    syncPrayerReminders(muslim, lang).catch(() => {});
  };
  const reminderOn = (k: PrayerKey) => k === 'sunrise' ? m.reminders?.sunrise === true : m.reminders?.[k] !== false;
  const toggleReminder = (k: PrayerKey) => patch({ reminders: { ...(m.reminders || {}), [k]: !reminderOn(k) } });
  const isChecked = (k: PrayerKey) => !!m.salahLog?.[viewYmd]?.[k as typeof FARD_PRAYERS[number]];
  const toggleChecked = (k: PrayerKey) => setPrayerStatus(viewYmd, k, isChecked(k) ? null : 'prayed');

  const fmt = (d: Date) => d.toLocaleTimeString(lang === 'ar' ? 'ar' : 'en-US',
    { hour: 'numeric', minute: '2-digit', ...(m.coords?.tz ? { timeZone: m.coords.tz } : {}) });
  const place = m.coords?.place || (m.coords ? `${m.coords.lat.toFixed(2)}, ${m.coords.lng.toFixed(2)}` : A('حدد موقعك', 'Set location'));
  const greeting = A('السلام عليكم', 'Assalamu Alaikum');

  const features: { id: HomeFeature; emoji: string; en: string; ar: string; color: string }[] = [
    { id: 'adhkar',   emoji: '📿', en: 'Adhkar',   ar: 'الأذكار',  color: '#10B981' },
    { id: 'tasbeeh',  emoji: '🧿', en: 'Tasbeeh',  ar: 'التسبيح',  color: '#8B5CF6' },
    { id: 'calendar', emoji: '🗓️', en: 'Calendar', ar: 'التقويم',  color: '#F59E0B' },
    { id: 'duas',     emoji: '🤲', en: 'Duas',     ar: 'الأدعية',  color: '#06B6D4' },
    { id: 'zakat',    emoji: '💰', en: 'Zakat',    ar: 'الزكاة',   color: '#EAB308' },
    { id: 'events',   emoji: '🎉', en: 'Events',   ar: 'المناسبات', color: '#6366F1' },
  ];

  const card: React.CSSProperties = { background: NAVY_CARD, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 22 };

  return (
    <div style={{ minHeight: '100%', padding: '0 14px 120px', color: '#fff',
      paddingTop: '14px' }}>
      {/* ── Greeting + location ─────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <span style={{ fontSize: 22 }}>👤</span>
        <span style={{ flex: 1, fontSize: 16, color: 'rgba(255,255,255,0.8)', letterSpacing: 0.5 }}>{greeting}</span>
        <button onClick={() => setShowLocation(true)}
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 999,
            background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff',
            fontWeight: 800, fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase', cursor: 'pointer', maxWidth: 190 }}>
          <span style={{ color: MINT }}>📍</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{place}</span>
        </button>
      </div>

      {/* ── Next prayer hero ────────────────────────────────────────── */}
      <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 26, padding: '22px 20px 20px', marginBottom: 14,
        background: 'linear-gradient(160deg, #1f3a66 0%, #183056 55%, #132644 100%)', border: '1px solid rgba(255,255,255,0.07)' }}>
        <div aria-hidden style={{ position: 'absolute', top: -30, right: -20, width: 130, height: 130, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,226,120,0.95) 0%, rgba(255,214,90,0.35) 45%, transparent 70%)' }} />
        <div style={{ fontSize: 13, fontWeight: 900, letterSpacing: 3, color: 'rgba(255,255,255,0.85)' }}>{A('الصلاة القادمة', 'NEXT PRAYER')}</div>
        {next ? (
          <>
            <div style={{ fontSize: 36, fontWeight: 900, marginTop: 6 }}>{PRAYER_LABELS[next.key][lang]}</div>
            <div style={{ fontSize: 46, fontWeight: 900, lineHeight: 1.05, marginTop: 4 }}>{fmt(next.at)}</div>
            <div style={{ marginTop: 10, fontSize: 16, fontWeight: 800, letterSpacing: 1, color: GOLD }}>
              {A('تبدأ خلال', 'STARTS IN')} <span dir="ltr">{fmtCountdown(next.at.getTime() - now.getTime())}</span>
            </div>
          </>
        ) : (
          <div style={{ fontSize: 15, marginTop: 10, color: 'rgba(255,255,255,0.7)' }}>
            {A('حدد موقعك لعرض مواقيت الصلاة', 'Set your location to see prayer times')}
          </div>
        )}
        <div style={{ marginTop: 14, textAlign: lang === 'ar' ? 'left' : 'right' }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 2, color: 'rgba(255,255,255,0.5)' }}>{A('حديث اليوم', 'DAILY HADITH')}</div>
          <div style={{ fontSize: 15, fontStyle: 'italic', color: GOLD, marginTop: 4 }}>{hadith[lang]}</div>
        </div>
      </div>

      {/* ── Streak + next Islamic event ────────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
        <div style={{ ...card, padding: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 26 }}>🔥</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 24, fontWeight: 900 }}>{streak}</div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.65)' }}>{A('سلسلة الصلاة', 'Prayer Streak')}</div>
          </div>
          <span style={{ fontSize: 26 }}>{streak >= 7 ? '🌳' : streak >= 1 ? '🌿' : '🌱'}</span>
        </div>
        <button onClick={() => onOpenFeature('events')}
          style={{ ...card, padding: 16, display: 'flex', alignItems: 'center', gap: 10, color: '#fff', textAlign: 'start', cursor: 'pointer' }}>
          <span style={{ fontSize: 26 }}>{event?.emoji || '📅'}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>{A('مناسبة إسلامية', 'Islamic Event')}</div>
            <div style={{ fontSize: 15, fontWeight: 900, color: GOLD, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {event ? (lang === 'ar' ? event.arName : event.enName) : '—'}
            </div>
            {event && <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
              {event.days === 0 ? A('اليوم', 'Today') : A(`بعد ${event.days} يوم`, `${event.days} days`)}
            </div>}
          </div>
        </button>
      </div>

      {/* ── Day's prayer list ───────────────────────────────────────── */}
      <div style={{ ...card, padding: '16px 14px 10px', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 6px 10px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, color: 'rgba(255,255,255,0.75)' }}>{fmtHijri(hijri, lang)}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>
              {viewDate.toLocaleDateString(lang === 'ar' ? 'ar' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' })}
              {dayOffset !== 0 && (
                <button onClick={() => setDayOffset(0)} style={{ marginInlineStart: 8, color: MINT, background: 'none', border: 'none', fontWeight: 800, cursor: 'pointer' }}>
                  {A('اليوم', 'Today')}
                </button>
              )}
            </div>
          </div>
          <button aria-label={A('اليوم السابق', 'Previous day')} onClick={() => setDayOffset(o => o - 1)}
            style={{ width: 36, height: 36, background: 'none', border: 'none', color: MINT, fontSize: 24, cursor: 'pointer' }}>‹</button>
          <button aria-label={A('اليوم التالي', 'Next day')} onClick={() => setDayOffset(o => o + 1)}
            style={{ width: 36, height: 36, background: 'none', border: 'none', color: MINT, fontSize: 24, cursor: 'pointer' }}>›</button>
        </div>

        {!day && (
          <div style={{ padding: '16px 6px 18px', textAlign: 'center' }}>
            <button onClick={() => setShowLocation(true)}
              style={{ padding: '12px 20px', borderRadius: 14, background: MINT, color: '#06301a', fontWeight: 900, border: 'none', cursor: 'pointer' }}>
              📍 {A('حدد موقعك', 'Set your location')}
            </button>
          </div>
        )}

        {day && PRAYER_ORDER.map(k => {
          const upcoming = dayOffset === 0 && next?.key === k && todayYmd(next.at) === viewYmd;
          const isSunrise = k === 'sunrise';
          const on = reminderOn(k);
          const checked = isChecked(k);
          return (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 8px', margin: '2px 0', borderRadius: 18,
              background: upcoming ? 'rgba(245,184,65,0.12)' : 'transparent', border: upcoming ? `1px solid rgba(245,184,65,0.35)` : '1px solid transparent' }}>
              <span style={{ fontSize: 30, width: 40, textAlign: 'center' }}>{ICONS[k]}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 20, fontWeight: upcoming ? 900 : 600, color: upcoming ? GOLD : '#fff' }}>{PRAYER_LABELS[k][lang]}</span>
                  <button onClick={() => toggleReminder(k)}
                    aria-label={on ? A('إيقاف الأذان', 'Turn adhan off') : A('تشغيل الأذان', 'Turn adhan on')}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, padding: 2, opacity: on ? 1 : 0.45 }}>
                    {isSunrise ? (on ? '🔔' : '🔕') : (on ? '🔊' : '🔇')}
                  </button>
                </div>
                {upcoming && <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, color: GOLD }}>{A('الصلاة القادمة', 'UPCOMING PRAYER')}</div>}
              </div>
              <span dir="ltr" style={{ fontSize: 19, fontWeight: upcoming ? 900 : 500, letterSpacing: 1.5, color: upcoming ? GOLD : '#fff',
                fontFamily: '"JetBrains Mono Variable", monospace' }}>{fmt(day.times[k])}</span>
              {isSunrise ? <span style={{ width: 34 }} /> : (
                <button onClick={() => !isFuture && toggleChecked(k)} disabled={isFuture}
                  aria-label={checked ? A('إلغاء', 'Mark not prayed') : A('صليت', 'Mark prayed')}
                  style={{ width: 34, height: 34, borderRadius: 10, cursor: isFuture ? 'default' : 'pointer', opacity: isFuture ? 0.35 : 1,
                    border: `2px solid ${checked ? MINT : 'rgba(61,220,132,0.55)'}`, background: checked ? MINT : 'transparent',
                    color: '#fff', fontSize: 20, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {checked ? '✓' : ''}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Feature grid ───────────────────────────────────────────── */}
      <div style={{ ...card, padding: 14, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
        {features.map(f => (
          <button key={f.id} onClick={() => onOpenFeature(f.id)}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '14px 4px', borderRadius: 18, cursor: 'pointer',
              background: `linear-gradient(160deg, ${f.color}33, ${f.color}14)`, border: `1px solid ${f.color}55`, color: '#fff' }}>
            <span style={{ fontSize: 30 }}>{f.emoji}</span>
            <span style={{ fontSize: 13, fontWeight: 800 }}>{A(f.ar, f.en)}</span>
          </button>
        ))}
      </div>

      {showLocation && (
        <div onClick={(e) => { if (e.target === e.currentTarget) setShowLocation(false); }}
          style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(0,0,0,0.7)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ marginTop: 'auto', maxHeight: '90%', overflowY: 'auto', background: NAVY, borderRadius: '24px 24px 0 0',
            paddingBottom: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: 12 }}>
              <button onClick={() => setShowLocation(false)} aria-label={A('إغلاق', 'Close')}
                style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(255,255,255,0.08)', border: 'none', color: '#fff', cursor: 'pointer' }}>✕</button>
            </div>
            <LocationGateView state={state} onChangeState={onChangeState} lang={lang} onDone={() => setShowLocation(false)} />
          </div>
        </div>
      )}
    </div>
  );
};
