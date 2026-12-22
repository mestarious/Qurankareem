import React, { useEffect, useMemo, useState } from 'react';
import type { AppState, MuslimState } from '../types';
import { computeDay, nextPrayer, fmtCountdown, PRAYER_LABELS, PRAYER_ORDER, type PrayerKey } from '../muslim/prayer';
import { toHijri, fmtHijri } from '../muslim/hijri';
import { todayYmd, setPrayerStatus, FARD_PRAYERS } from '../muslim/prayerLog';
import { syncPrayerReminders, prayerReminderOn } from '../muslim/reminders';
import { nextIslamicEvent } from '../muslim/IslamicEvents';
import { LocationGateView } from '../muslim/LocationGateView';
import { cachedPlaceName, reverseGeocode } from '../muslim/geocode';
import { useBackHandler } from '../hooks/useBackHandler';
import { Icon } from './Icons';
import { folderStyle } from './folderCard';

export const BG = 'rgb(var(--bg))';
export const CARD = 'rgb(var(--card))';
export const GOLD = 'rgb(var(--gold))';
export const MINT = 'rgb(var(--acc2))';

export type HomeFeature = 'adhkar' | 'duas' | 'tasbeeh' | 'calendar' | 'zakat' | 'events';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  onOpenFeature: (f: HomeFeature) => void;
}

// House line icons (Icons.tsx) rather than emoji: emoji render differently on
// every OEM and don't inherit the row's colour.
const ICONS: Record<PrayerKey, string> = {
  fajr: 'crescent', sunrise: 'sunrise', dhuhr: 'sun', asr: 'sun-cloud', maghrib: 'sunset', isha: 'moon',
};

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

  // 1 s so the next-prayer countdown actually counts down.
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

  const patch = (p: Partial<MuslimState>) => {
    const muslim = { ...m, ...p };
    onChangeState({ muslim });
    syncPrayerReminders(muslim, lang).catch(() => {});
  };
  // Sunrise is informational and defaults OFF; the five fard prayers share the
  // scheduler's own rule so the bell can't disagree with what is armed.
  const reminderOn = (k: PrayerKey) => k === 'sunrise' ? m.reminders?.sunrise === true : prayerReminderOn(m, k);
  const toggleReminder = (k: PrayerKey) => patch({ reminders: { ...(m.reminders || {}), [k]: !reminderOn(k) } });
  const isChecked = (k: PrayerKey) => !!m.salahLog?.[viewYmd]?.[k as typeof FARD_PRAYERS[number]];
  const toggleChecked = (k: PrayerKey) => setPrayerStatus(viewYmd, k, isChecked(k) ? null : 'prayed');

  const fmt = (d: Date) => d.toLocaleTimeString(lang === 'ar' ? 'ar' : 'en-US',
    { hour: 'numeric', minute: '2-digit', ...(m.coords?.tz ? { timeZone: m.coords.tz } : {}) });
  // Show a real place name rather than raw decimals. Resolved once per location
  // and cached by the geocode module; coords stay the fallback when offline.
  const [geoName, setGeoName] = useState<string | null>(null);
  useEffect(() => {
    const c = m.coords;
    if (!c || m.coords?.place) { setGeoName(null); return; }
    const cached = cachedPlaceName(c.lat, c.lng);
    if (cached) { setGeoName(cached); return; }
    let alive = true;
    reverseGeocode(c.lat, c.lng).then(n => { if (alive && n) setGeoName(n); }).catch(() => {});
    return () => { alive = false; };
  }, [m.coords?.lat, m.coords?.lng, m.coords?.place]);
  const place = m.coords?.place || geoName
    || (m.coords ? `${m.coords.lat.toFixed(2)}, ${m.coords.lng.toFixed(2)}` : A('حدد موقعك', 'Set location'));
  const greeting = A('السلام عليكم', 'Assalamu Alaikum');

  // 🧿 (nazar amulet) previously stood for Tasbeeh — an amulet against the evil
  // eye is superstition, not something an Islamic app should ship. House icons
  // throughout, so the grid matches the bottom nav instead of clashing with it.
  const features: { id: HomeFeature; icon: string; en: string; ar: string }[] = [
    { id: 'adhkar',   icon: 'notebook', en: 'Adhkar',   ar: 'الأذكار' },
    { id: 'tasbeeh',  icon: 'beads',    en: 'Tasbeeh',  ar: 'التسبيح' },
    { id: 'calendar', icon: 'calendar', en: 'Calendar', ar: 'التقويم' },
    { id: 'duas',     icon: 'heart',    en: 'Duas',     ar: 'الأدعية' },
    { id: 'zakat',    icon: 'coin',     en: 'Zakat',    ar: 'الزكاة' },
    { id: 'events',   icon: 'star',     en: 'Events',   ar: 'المناسبات' },
  ];

  const card: React.CSSProperties = { background: CARD, border: '1px solid rgba(var(--acc),.18)', borderRadius: 22 };

  return (
    <div style={{ minHeight: '100%', padding: '0 14px 120px', color: 'rgb(var(--fg))',
      paddingTop: '14px' }}>
      {/* ── Greeting + location ─────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <Icon name="crescent" sz={21} col={MINT} />
        <span style={{ flex: 1, fontSize: 16, color: 'rgba(var(--fg),0.8)', letterSpacing: 0.5 }}>{greeting}</span>
        <button onClick={() => setShowLocation(true)}
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 999,
            background: 'rgba(var(--fg),0.06)', border: '1px solid rgba(var(--fg),0.15)', color: 'rgb(var(--fg))',
            fontWeight: 800, fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase', cursor: 'pointer', maxWidth: 190 }}>
          <Icon name="compass" sz={14} col={MINT} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textTransform: 'none' }}>{place}</span>
        </button>
      </div>

      {/* ── Next prayer + live countdown ───────────────────────────── */}
      {next && (
        <div style={{ ...card, padding: '18px 18px 16px', marginBottom: 14, position: 'relative', overflow: 'hidden',
          background: 'linear-gradient(145deg, rgba(var(--acc2),0.16), rgb(var(--card)) 60%)',
          border: '1px solid rgba(var(--acc2),0.3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
            <Icon name="clock" sz={14} col={MINT} />
            <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.4, textTransform: 'uppercase',
              color: 'rgba(var(--fg),0.6)' }}>{A('الصلاة القادمة', 'Next Prayer')}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <Icon name={ICONS[next.key]} sz={27} col={MINT} />
                <span style={{ fontSize: 31, fontWeight: 900, lineHeight: 1.05 }}>{PRAYER_LABELS[next.key][lang]}</span>
                <span style={{ fontSize: 17, fontWeight: 700, color: GOLD }}>{PRAYER_LABELS[next.key][lang === 'ar' ? 'en' : 'ar']}</span>
              </div>
              <div dir="ltr" style={{ fontSize: 15, fontWeight: 700, color: 'rgba(var(--fg),0.72)', marginTop: 5 }}>
                {fmt(next.at)}
              </div>
            </div>
            <div style={{ textAlign: 'end' }}>
              <div dir="ltr" style={{ fontSize: 29, fontWeight: 900, color: MINT, lineHeight: 1,
                fontFamily: '"JetBrains Mono Variable", monospace', fontVariantNumeric: 'tabular-nums' }}>
                {fmtCountdown(next.msUntil)}
              </div>
              <div style={{ fontSize: 11, color: 'rgba(var(--fg),0.6)', marginTop: 5 }}>
                {A('متبقّية', 'remaining')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Streak + next Islamic event ────────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
        <div style={{ ...card, padding: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="flame" sz={24} col={streak > 0 ? GOLD : 'rgba(var(--fg),.6)'} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 24, fontWeight: 900 }}>{streak}</div>
            <div style={{ fontSize: 13, color: 'rgba(var(--fg),0.65)' }}>{A('سلسلة الصلاة', 'Prayer Streak')}</div>
          </div>
        </div>
        <button onClick={() => onOpenFeature('events')}
          style={{ ...card, padding: 16, display: 'flex', alignItems: 'center', gap: 10, color: 'rgb(var(--fg))', textAlign: 'start', cursor: 'pointer' }}>
          <Icon name="star" sz={23} col={GOLD} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)' }}>{A('مناسبة إسلامية', 'Islamic Event')}</div>
            <div style={{ fontSize: 15, fontWeight: 900, color: GOLD, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {event ? (lang === 'ar' ? event.arName : event.enName) : '—'}
            </div>
            {event && <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)' }}>
              {event.days === 0 ? A('اليوم', 'Today') : A(`بعد ${event.days} يوم`, `${event.days} days`)}
            </div>}
          </div>
        </button>
      </div>

      {/* ── Day's prayer list ───────────────────────────────────────── */}
      <div style={{ ...card, padding: '16px 14px 10px', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 6px 10px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, color: 'rgba(var(--fg),0.75)' }}>{fmtHijri(hijri, lang)}</div>
            <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)' }}>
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

        {day && PRAYER_ORDER.map(k => {
          const upcoming = dayOffset === 0 && next?.key === k && todayYmd(next.at) === viewYmd;
          const isSunrise = k === 'sunrise';
          const on = reminderOn(k);
          const checked = isChecked(k);
          return (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '9px 10px', margin: '1px 0', borderRadius: 14,
              background: upcoming ? 'rgba(var(--gold),0.12)' : 'transparent', border: upcoming ? `1px solid rgba(var(--gold),0.35)` : '1px solid transparent' }}>
              <Icon name={ICONS[k]} sz={21} col={upcoming ? GOLD : (isSunrise ? 'rgba(var(--fg),.6)' : 'rgba(var(--fg),0.72)')} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: upcoming ? 800 : 600,
                color: upcoming ? GOLD : (isSunrise ? 'rgba(var(--fg),0.6)' : 'rgb(var(--fg))') }}>
                {PRAYER_LABELS[k][lang]}
              </span>
              <button onClick={() => toggleReminder(k)}
                aria-label={on ? A('إيقاف الأذان', 'Turn adhan off') : A('تشغيل الأذان', 'Turn adhan on')}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center' }}>
                <Icon name={on ? 'bell' : 'bell-off'} sz={17} col={on ? MINT : 'rgba(var(--fg),.6)'} />
              </button>
              <span dir="ltr" style={{ fontSize: 16, fontWeight: upcoming ? 800 : 600, color: upcoming ? GOLD : 'rgba(var(--fg),0.92)',
                fontVariantNumeric: 'tabular-nums', minWidth: 74, textAlign: 'end' }}>{fmt(day.times[k])}</span>
              {isSunrise ? <span style={{ width: 28 }} /> : (
                <button onClick={() => !isFuture && toggleChecked(k)} disabled={isFuture}
                  aria-label={checked ? A('إلغاء', 'Mark not prayed') : A('صليت', 'Mark prayed')}
                  style={{ width: 28, height: 28, borderRadius: 9, cursor: isFuture ? 'default' : 'pointer', opacity: isFuture ? 0.35 : 1,
                    border: `2px solid ${checked ? MINT : 'rgba(var(--acc2),0.45)'}`, background: checked ? MINT : 'transparent',
                    color: BG, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                  {checked && <Icon name="check" sz={16} col={BG} />}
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
              ...folderStyle }}>
            <Icon name={f.icon} sz={25} col={GOLD} />
            <span style={{ fontSize: 13, fontWeight: 800 }}>{A(f.ar, f.en)}</span>
          </button>
        ))}
      </div>

      {showLocation && (
        <div onClick={(e) => { if (e.target === e.currentTarget) setShowLocation(false); }}
          style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(0,0,0,0.7)', display: 'flex', flexDirection: 'column',
            paddingTop: 'var(--sa-t)', paddingLeft: 'var(--sa-l)', paddingRight: 'var(--sa-r)' }}>
          <div style={{ marginTop: 'auto', maxHeight: '90%', overflowY: 'auto', background: BG, borderRadius: '24px 24px 0 0',
            width: '100%', maxWidth: 640, marginInline: 'auto', paddingBottom: 'calc(16px + var(--sa-b))' }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: 12 }}>
              <button onClick={() => setShowLocation(false)} aria-label={A('إغلاق', 'Close')}
                style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(var(--fg),0.08)', border: 'none', color: 'rgb(var(--fg))', cursor: 'pointer' }}>✕</button>
            </div>
            <LocationGateView state={state} onChangeState={onChangeState} lang={lang} onDone={() => setShowLocation(false)} />
          </div>
        </div>
      )}
    </div>
  );
};
