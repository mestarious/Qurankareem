import React, { useEffect, useState } from 'react';
import type { AppState, MuslimState } from '../types';
import { toHijri, fmtHijri, hijriMonthLabel, fastingHint, ymd } from './hijri';
import { computeDay, fmtTime, fmtCountdown } from './prayer';
import { syncFastingReminders } from './reminders';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
}

const GREEN = 'rgb(var(--acc))';

function daysUntilRamadan(): number {
  const d = new Date();
  for (let i = 1; i <= 365; i++) {
    d.setDate(d.getDate() + 1);
    const h = toHijri(d);
    if (h.month === 9 && h.day === 1) return i;
  }
  return 0;
}

export const HijriFasting: React.FC<Props> = ({ state, onChangeState, lang }) => {
  const m = state.muslim || {};
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [, setTick] = useState(0);
  const patch = (p: Partial<MuslimState>) => onChangeState({ muslim: { ...m, ...p } });

  // Live countdown re-render every second during Ramadan.
  useEffect(() => {
    const id = setInterval(() => setTick(n => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const today = new Date();
  const hToday = toHijri(today);
  const day = computeDay(m);
  const fasts = m.fasts || {};
  const isRamadan = hToday.month === 9;

  const toggleFast = (d: Date) => {
    if (d.getTime() > today.getTime() + 864e5) return; // no far-future logging
    const key = ymd(d);
    const next = { ...fasts };
    if (next[key]) delete next[key]; else next[key] = true;
    patch({ fasts: next });
  };

  const year = cursor.getFullYear(), month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const startDow = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));

  const monthFasts = Object.keys(fasts).filter((k) => k.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`)).length;
  const dow = lang === 'ar' ? ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  return (
    <div style={{ padding: '12px 14px 28px' }}>

      {/* ── Ramadan Mode Banner ── */}
      {isRamadan && (
        <div className="on-solid" style={{
          background: `linear-gradient(135deg, ${GREEN}, rgb(var(--acc-d)))`,
          borderRadius: 20, padding: '16px 20px', marginBottom: 12, color: 'rgb(var(--fg))',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 24 }}>🌙</span>
            <div>
              <div style={{ fontSize: 18, fontWeight: 900 }}>
                {lang === 'ar' ? `رمضان — اليوم ${hToday.day}` : `Ramadan — Day ${hToday.day}`}
              </div>
              <div style={{ fontSize: 12, opacity: .8, fontWeight: 600 }}>
                {lang === 'ar' ? 'رمضان المبارك' : 'Blessed month of fasting'}
              </div>
            </div>
          </div>
          {day && (
            <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
              <RamadanPill
                label={lang === 'ar' ? 'الإفطار' : 'Iftar'}
                time={fmtTime(day.iftar, lang)}
                countdown={fmtCountdown(day.iftar.getTime() - Date.now())}
                done={Date.now() > day.iftar.getTime()}
                lang={lang}
              />
              <RamadanPill
                label={lang === 'ar' ? 'السحور ينتهي' : 'Suhoor ends'}
                time={fmtTime(day.suhoorEnds, lang)}
                countdown={fmtCountdown(day.suhoorEnds.getTime() - Date.now())}
                done={Date.now() > day.suhoorEnds.getTime()}
                lang={lang}
              />
            </div>
          )}
        </div>
      )}

      {/* ── Days until Ramadan ── */}
      {!isRamadan && hToday.month === 8 && (
        <div style={{
          background: 'rgba(var(--acc),0.12)', border: '1px solid rgba(var(--acc),0.30)',
          borderRadius: 16, padding: '12px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12,
        }}>
          <span style={{ fontSize: 24 }}>🌙</span>
          <div>
            <div style={{ color: 'rgb(var(--acc2))', fontWeight: 900, fontSize: 14 }}>
              {lang === 'ar' ? `رمضان بعد ${daysUntilRamadan()} يوم` : `Ramadan in ${daysUntilRamadan()} days`}
            </div>
            <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>
              {lang === 'ar' ? 'شعبان — استعد لاستقبال رمضان' : "Sha'ban — prepare your heart for Ramadan"}
            </div>
          </div>
        </div>
      )}

      {/* Today Hijri hero */}
      <div style={{ background: `linear-gradient(150deg, ${GREEN}, rgb(var(--acc-d)))`, borderRadius: 20, padding: '16px 20px', color: '#fff' }}>
        <div style={{ fontSize: 12, fontWeight: 700, opacity: .85, letterSpacing: 1, textTransform: 'uppercase' }}>
          {lang === 'ar' ? 'التاريخ الهجري' : 'Today (Hijri)'}
        </div>
        <div style={{ fontSize: 24, fontWeight: 900, marginTop: 3 }}>{fmtHijri(hToday, lang)}</div>
        <div style={{ fontSize: 13, opacity: .9, marginTop: 2 }}>
          {today.toLocaleDateString(lang === 'ar' ? 'ar' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </div>
      </div>

      {/* Sunnah fasting reminder */}
      {(() => {
        const mm = state.muslim || {};
        const fr = (mm as any).fastingReminders || { enabled: false, hour: 20, minute: 0 };
        const hhmm = `${String(fr.hour).padStart(2, '0')}:${String(fr.minute).padStart(2, '0')}`;
        const save = (next: { enabled: boolean; hour: number; minute: number }) => {
          onChangeState({ muslim: { ...mm, fastingReminders: next } as any });
          syncFastingReminders({ ...mm, fastingReminders: next } as any, lang).catch(() => {});
        };
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12,
            background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.08)', borderRadius: 14, padding: '11px 14px' }}>
            <span style={{ fontSize: 18, flexShrink: 0 }}>🌙</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 13 }}>{lang === 'ar' ? 'تذكير الصيام المسنون' : 'Sunnah fasting reminder'}</div>
              {fr.enabled ? (
                <input type="time" value={hhmm}
                  onChange={(e) => { const [h, mn] = (e.target as HTMLInputElement).value.split(':').map(Number); save({ enabled: true, hour: h || 0, minute: mn || 0 }); }}
                  style={{ marginTop: 4, background: 'rgba(var(--fg),.06)', color: 'rgb(var(--fg))', border: '1px solid rgba(var(--fg),.12)', borderRadius: 8, padding: '4px 8px', fontSize: 12 }} />
              ) : (
                <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>
                  {lang === 'ar' ? 'ذكّرني ليلة الاثنين/الخميس والأيام البيض وعاشوراء وعرفة' : 'Remind me before Mon/Thu, White Days, Ashura & Arafah'}
                </div>
              )}
            </div>
            <button onClick={() => save({ enabled: !fr.enabled, hour: fr.hour, minute: fr.minute })}
              style={{ width: 46, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer', flexShrink: 0,
                background: fr.enabled ? GREEN : 'rgba(var(--fg),0.15)', position: 'relative', padding: 0 }}>
              <span style={{ position: 'absolute', top: 3, left: fr.enabled ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
            </button>
          </div>
        );
      })()}

      {/* Suhoor / Iftar */}
      {day && !isRamadan && (
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <Pill label={lang === 'ar' ? 'السحور ينتهي' : 'Suhoor ends'} value={fmtTime(day.suhoorEnds, lang)} />
          <Pill label={lang === 'ar' ? 'الإفطار' : 'Iftar'} value={fmtTime(day.iftar, lang)} />
        </div>
      )}

      {/* Month header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '20px 0 8px' }}>
        <button onClick={() => setCursor(new Date(year, month - 1, 1))} style={navBtn}>‹</button>
        <div style={{ color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 15, textAlign: 'center' }}>
          {cursor.toLocaleDateString(lang === 'ar' ? 'ar' : 'en-US', { month: 'long', year: 'numeric' })}
          <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', fontWeight: 600 }}>
            {hijriMonthLabel(toHijri(new Date(year, month, 15)).month, lang)}
          </div>
        </div>
        <button onClick={() => setCursor(new Date(year, month + 1, 1))} style={navBtn}>›</button>
      </div>

      {/* Weekday row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4, marginBottom: 4 }}>
        {dow.map((d, i) => <div key={i} style={{ textAlign: 'center', fontSize: 12, color: 'rgba(var(--fg),0.6)', fontWeight: 700 }}>{d}</div>)}
      </div>

      {/* Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4 }}>
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const h = toHijri(d);
          const key = ymd(d);
          const fasted = !!fasts[key];
          const hint = fastingHint(d);
          const isToday = ymd(d) === ymd(today);
          return (
            <button key={i} onClick={() => toggleFast(d)}
              style={{ aspectRatio: '1', borderRadius: 10, cursor: 'pointer', position: 'relative',
                border: '1px solid ' + (isToday ? GREEN : 'rgba(var(--fg),.07)'),
                background: fasted ? GREEN : hint ? 'rgba(var(--acc),.12)' : 'rgb(var(--card))',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: fasted ? '#fff' : 'rgba(var(--fg),.85)' }}>{d.getDate()}</span>
              <span style={{ fontSize: 12, color: fasted ? 'rgba(255,255,255,.8)' : 'rgba(var(--fg),.6)' }}>{h.day}</span>
              {fasted && <span style={{ position: 'absolute', top: 2, right: 3, fontSize: 12 }}>✓</span>}
              {!fasted && hint && <span style={{ position: 'absolute', top: 2, right: 3, width: 5, height: 5, borderRadius: '50%', background: GREEN }} />}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 14, flexWrap: 'wrap' }}>
        <Legend color={GREEN} label={lang === 'ar' ? 'صمت' : 'Fasted'} />
        <Legend dot label={lang === 'ar' ? 'يُستحب صيامه' : 'Recommended'} />
        <span style={{ marginLeft: 'auto', color: 'rgba(var(--fg),.6)', fontSize: 12 }}>
          {lang === 'ar' ? 'هذا الشهر' : 'This month'}: <b style={{ color: 'rgb(var(--fg))' }}>{monthFasts}</b>
        </span>
      </div>

      {fastingHint(today) && !fasts[ymd(today)] && (
        <div style={{ marginTop: 14, background: 'rgba(var(--acc),.12)', border: `1px solid ${GREEN}`, borderRadius: 12, padding: '11px 14px', color: 'rgb(var(--fg))', fontSize: 13 }}>
          {lang === 'ar' ? 'اليوم يُستحب صيامه: ' : 'Today is recommended to fast: '}<b>{lang === 'ar' ? fastingHint(today)!.reasonAr : fastingHint(today)!.reason}</b>
        </div>
      )}
    </div>
  );
};

const RamadanPill: React.FC<{ label: string; time: string; countdown: string; done: boolean; lang: 'en' | 'ar' }> = ({ label, time, countdown, done }) => (
  <div style={{ flex: 1, background: 'rgba(var(--fg),0.12)', borderRadius: 14, padding: '10px 12px' }}>
    <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.65)', fontWeight: 700 }}>{label}</div>
    <div style={{ fontSize: 16, color: 'rgb(var(--fg))', fontWeight: 900, marginTop: 2 }}>{time}</div>
    <div style={{ fontSize: 12, color: done ? 'rgba(var(--fg),.6)' : 'rgb(var(--gold))', fontWeight: 700, marginTop: 1 }}>
      {done ? '✓ passed' : countdown}
    </div>
  </div>
);

const navBtn: React.CSSProperties = { background: 'rgba(var(--fg),.06)', color: 'rgb(var(--fg))', border: 'none', borderRadius: 10, width: 34, height: 34, fontSize: 18, cursor: 'pointer' };
const Pill: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div style={{ flex: 1, background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.07)', borderRadius: 14, padding: '11px 14px' }}>
    <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 16, color: 'rgb(var(--fg))', fontWeight: 800, marginTop: 2 }}>{value}</div>
  </div>
);
const Legend: React.FC<{ color?: string; dot?: boolean; label: string }> = ({ color, dot, label }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'rgba(var(--fg),.6)' }}>
    {dot ? <span style={{ width: 6, height: 6, borderRadius: '50%', background: GREEN }} />
      : <span style={{ width: 11, height: 11, borderRadius: 3, background: color }} />}
    {label}
  </span>
);
