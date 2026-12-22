import React from 'react';
import { fmtDate } from '../i18n';
import { toHijri } from './hijri';
import type { AppState } from '../types';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  onGoBack?: () => void;
}

const GREEN = 'rgb(var(--acc))';

interface IslamicEvent {
  id: string;
  emoji: string;
  enName: string;
  arName: string;
  hijriDate: string;
  /** Hijri month/day — the Gregorian date is worked out from the Umm al-Qura calendar each year. */
  hijri: { month: number; day: number };
  enDesc: string;
}

const EVENTS: IslamicEvent[] = [
  {
    id: 'new_year', emoji: '🌙', enName: 'Islamic New Year', arName: 'رأس السنة الهجرية',
    hijriDate: '1 Muharram',
    hijri: { month: 1, day: 1 },
    enDesc: 'Beginning of the Hijri calendar year',
  },
  {
    id: 'ashura', emoji: '🤲', enName: 'Day of Ashura', arName: 'يوم عاشوراء',
    hijriDate: '10 Muharram',
    hijri: { month: 1, day: 10 },
    enDesc: 'Fasting on this day expiates the sins of the previous year',
  },
  {
    id: 'mawlid', emoji: '⭐', enName: "Mawlid an-Nabi", arName: 'المولد النبوي الشريف',
    hijriDate: '12 Rabi al-Awwal',
    hijri: { month: 3, day: 12 },
    enDesc: "Commemoration of the Prophet Muhammad ﷺ's birthday",
  },
  {
    id: 'isra_miraj', emoji: '🌟', enName: "Isra & Mi'raj", arName: 'الإسراء والمعراج',
    hijriDate: "27 Rajab",
    hijri: { month: 7, day: 27 },
    enDesc: "The Night Journey and Ascension of the Prophet ﷺ",
  },
  {
    id: 'shaban15', emoji: '💫', enName: 'Laylat al-Bara\'ah', arName: 'ليلة البراءة',
    hijriDate: '15 Sha\'ban',
    hijri: { month: 8, day: 15 },
    enDesc: 'Night of Fortune — night of the 15th of Sha\'ban',
  },
  {
    id: 'ramadan_start', emoji: '🌙', enName: 'Ramadan Begins', arName: 'بداية رمضان',
    hijriDate: '1 Ramadan',
    hijri: { month: 9, day: 1 },
    enDesc: 'The blessed month of fasting begins',
  },
  {
    id: 'laylat_qadr', emoji: '✨', enName: "Laylat al-Qadr", arName: 'ليلة القدر',
    hijriDate: '27 Ramadan (likely)',
    hijri: { month: 9, day: 27 },
    enDesc: 'Night of Power — better than a thousand months',
  },
  {
    id: 'eid_fitr', emoji: '🎉', enName: 'Eid al-Fitr', arName: 'عيد الفطر',
    hijriDate: '1 Shawwal',
    hijri: { month: 10, day: 1 },
    enDesc: 'Celebration marking the end of Ramadan',
  },
  {
    id: 'arafah', emoji: '🕋', enName: 'Day of Arafah', arName: 'يوم عرفة',
    hijriDate: '9 Dhul Hijjah',
    hijri: { month: 12, day: 9 },
    enDesc: 'Fasting expiates two years of sins — the greatest day of Hajj',
  },
  {
    id: 'eid_adha', emoji: '🐏', enName: 'Eid al-Adha', arName: 'عيد الأضحى',
    hijriDate: '10 Dhul Hijjah',
    hijri: { month: 12, day: 10 },
    enDesc: 'Celebration of sacrifice — commemorating Ibrahim ﷺ',
  },
  {
    id: 'dhul_hijjah', emoji: '🌿', enName: 'First 10 Days of Dhul Hijjah', arName: 'العشر الأوائل من ذي الحجة',
    hijriDate: '1–9 Dhul Hijjah',
    hijri: { month: 12, day: 1 },
    enDesc: 'Best days of the year — increase in ibadah and good deeds',
  },
];

/** The next Gregorian date (today included) whose Hijri date is ev.hijri, within ~13 months. */
function getNextOccurrence(ev: IslamicEvent): { days: number; date: { year: number; month: number; day: number } } | null {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  for (let i = 0; i < 400; i++) {
    const d = new Date(today.getTime() + i * 86400000);
    const h = toHijri(d);
    if (h.month === ev.hijri.month && h.day === ev.hijri.day) {
      return { days: i, date: { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() } };
    }
  }
  return null;
}

/** The soonest upcoming event (today counts) — used by the Profile date box. */
export function nextIslamicEvent(): { emoji: string; enName: string; arName: string; days: number } | null {
  let best: { emoji: string; enName: string; arName: string; days: number } | null = null;
  for (const ev of EVENTS) {
    const n = getNextOccurrence(ev);
    if (n && (!best || n.days < best.days)) best = { emoji: ev.emoji, enName: ev.enName, arName: ev.arName, days: n.days };
  }
  return best;
}

function formatDate(d: { year: number; month: number; day: number }, lang: 'en' | 'ar'): string {
  return fmtDate(lang, new Date(d.year, d.month - 1, d.day), { day: 'numeric', month: 'long', year: 'numeric' });
}

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export const IslamicEvents: React.FC<Props> = ({ lang, onGoBack }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;

  const eventsWithNext = EVENTS.map(ev => ({ ev, next: getNextOccurrence(ev) }))
    .filter(x => x.next !== null)
    .sort((a, b) => a.next!.days - b.next!.days);

  const upcoming = eventsWithNext[0];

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
          <span style={{ fontSize: 20 }}>🗓</span>
          <span style={{ color: 'rgb(var(--fg))', fontWeight: 900, fontSize: 18 }}>
            {A('المناسبات الإسلامية', 'Islamic Events')}
          </span>
        </div>
      </div>

      {/* Countdown hero */}
      {upcoming && (
        <div className="on-solid" style={{ background: `linear-gradient(135deg, ${GREEN}, rgb(var(--acc-d)))`, borderRadius: 20,
          padding: '18px 20px', marginBottom: 16, color: 'rgb(var(--fg))' }}>
          <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, opacity: .8 }}>
            {A('القادم', 'Coming up')}
          </div>
          <div style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }}>
            {upcoming.ev.emoji} {A(upcoming.ev.arName, upcoming.ev.enName)}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 10 }}>
            <span style={{ fontSize: 48, fontWeight: 900, lineHeight: 1 }}>
              {upcoming.next!.days === 0 ? '🎉' : upcoming.next!.days}
            </span>
            {upcoming.next!.days > 0 && (
              <span style={{ fontSize: 16, fontWeight: 700, opacity: .85 }}>
                {A('يوم', upcoming.next!.days === 1 ? 'day' : 'days')}
              </span>
            )}
            {upcoming.next!.days === 0 && (
              <span style={{ fontSize: 16, fontWeight: 700, opacity: .85 }}>{A('اليوم!', 'Today!')}</span>
            )}
          </div>
          <div style={{ fontSize: 12, opacity: .75, marginTop: 4 }}>{formatDate(upcoming.next!.date, lang)}</div>
          <div style={{ fontSize: 12, opacity: .7, marginTop: 6 }}>{A(upcoming.ev.enDesc, upcoming.ev.enDesc)}</div>
        </div>
      )}

      {/* All events list */}
      <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(var(--fg),0.6)', textTransform: 'uppercase',
        letterSpacing: 1, marginBottom: 8 }}>
        {A('جميع المناسبات', 'All Events')}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {eventsWithNext.map(({ ev, next }) => {
          const isToday = next!.days === 0;
          const isSoon = next!.days <= 7;
          return (
            <div key={ev.id}
              style={{ background: isToday ? `rgba(var(--acc),0.13)` : 'rgb(var(--card))',
                border: `1px solid ${isToday ? 'rgba(var(--acc),0.38)' : 'rgba(var(--fg),.07)'}`,
                borderRadius: 14, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: 26, flexShrink: 0 }}>{ev.emoji}</span>
              <div style={{ flex: 1 }}>
                <div style={{ color: isToday ? 'rgb(var(--acc2))' : 'rgb(var(--fg))', fontWeight: 700, fontSize: 14 }}>
                  {A(ev.arName, ev.enName)}
                </div>
                <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>
                  {ev.hijriDate} · {formatDate(next!.date, lang)}
                </div>
                <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 1 }}>{ev.enDesc}</div>
              </div>
              <div style={{ flexShrink: 0, textAlign: 'center' }}>
                {isToday ? (
                  <span style={{ background: GREEN, color: '#fff', borderRadius: 8, padding: '3px 8px',
                    fontSize: 12, fontWeight: 800 }}>{A('اليوم', 'Today')}</span>
                ) : (
                  <>
                    <div style={{ color: isSoon ? 'rgb(var(--gold))' : 'rgba(var(--fg),.6)', fontWeight: 800, fontSize: 18, lineHeight: 1 }}>
                      {next!.days}
                    </div>
                    <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12 }}>{A('يوم', 'days')}</div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
