import React, { useEffect, useState } from 'react';
import { takeLastSession } from './quranLog';
import type { AppState } from '../types';
import { arHelper, numHelper, fmtDate, type LangCode } from '../i18n';
import { todayYmd } from './prayerLog';
import { MUSHAF_PAGES, addDays, daysBetween, khatmStatus } from './khatm';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: LangCode;
}

const GOLD = 'rgb(var(--gold))';
const GREEN = 'rgb(var(--acc))';
const PRESETS = [30, 60, 120];

/** "One page after each prayer" — the check-in popup invites you to read right after "Yes, I prayed". */
const PageAfterPrayerToggle: React.FC<{ m: any; save: (v: boolean) => void; A: (a: string, e: string) => string }> = ({ m, save, A }) => (
  <button onClick={() => save(!m.pageAfterPrayer)}
    style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'start' }}>
    <span style={{ position: 'relative', width: 38, height: 22, borderRadius: 999, flexShrink: 0,
      background: m.pageAfterPrayer ? GREEN : 'rgba(var(--fg),.15)', transition: 'background .2s' }}>
      <span style={{ position: 'absolute', top: 3, insetInlineStart: m.pageAfterPrayer ? 19 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'all .2s' }} />
    </span>
    <span style={{ fontSize: 12, color: 'rgba(var(--fg),.75)', fontWeight: 700 }}>
      {A('صفحة بعد كل صلاة — ذكّرني بالقراءة بعد «نعم، صلّيت»', 'One page after each prayer — remind me to read after "Yes, I prayed"')}
    </span>
  </button>
);

/** Khatm planner card: pick a finish date → daily page target, with pace from the reading log. */
export const KhatmPlanner: React.FC<Props> = ({ state, onChangeState, lang }) => {
  const A = arHelper(lang);
  const N = numHelper(lang);
  const m: any = state.muslim || {};
  const k = m.khatm;
  const today = todayYmd();
  const [editing, setEditing] = useState(!k);
  const [target, setTarget] = useState(k?.targetYmd || addDays(today, 29));
  const [startPage, setStartPage] = useState(String(k?.startPage || ''));
  // Dropdown: collapsed to one summary line unless opened (remembered).
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('khatm_open') === '1'; } catch { return false; } });
  const toggleOpen = () => setOpen(v => { try { localStorage.setItem('khatm_open', v ? '0' : '1'); } catch { /* ignore */ } return !v; });
  // "You read N pages" right after closing a Mushaf.
  const [session, setSession] = useState<{ pages: number } | null>(null);
  useEffect(() => {
    const sess = takeLastSession();
    if (!sess) return;
    setSession(sess);
    const id = setTimeout(() => setSession(null), 6000);
    return () => clearTimeout(id);
  }, []);

  const save = (khatm: any) => onChangeState({ muslim: { ...m, khatm } } as any);
  const fmt = (ymd: string) => N(fmtDate(lang, new Date(`${ymd}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }));
  const already = Math.max(0, Math.min(MUSHAF_PAGES - 1, parseInt(startPage, 10) || 0));
  const perDay = (days: number) => Math.ceil((MUSHAF_PAGES - already) / Math.max(1, days));

  const card: React.CSSProperties = {
    gridColumn: '1 / -1', borderRadius: 18, padding: '14px 16px',
    background: 'linear-gradient(135deg, rgba(var(--gold),.10), rgba(var(--acc),.06))',
    border: '1px solid rgba(var(--gold),.28)',
  };
  const btn = (bg: string, fg: string): React.CSSProperties => ({
    padding: '9px 12px', borderRadius: 12, fontWeight: 900, fontSize: 12, cursor: 'pointer', background: bg, color: fg, border: 'none',
  });

  const sNow = k ? khatmStatus(m) : null;
  const sessionNote = session && (
    <div style={{ gridColumn: '1 / -1', borderRadius: 14, padding: '9px 12px', marginBottom: -4,
      background: 'rgba(var(--acc),.14)', border: '1px solid rgba(var(--acc),.4)', color: 'rgb(var(--fg))', fontSize: 12, fontWeight: 800 }}>
      📖 {session.pages === 1 ? A('قرأت صفحة واحدة الآن', 'You read 1 page just now') : A(`قرأت ${N(session.pages)} صفحة الآن`, `You read ${session.pages} pages just now`)}
      {sNow && !sNow.done && <span style={{ color: GOLD }}> · {A(`اليوم ${N(sNow.readToday)}/${N(sNow.todayTarget)}`, `today ${sNow.readToday}/${sNow.todayTarget}`)}</span>}
    </div>
  );
  const header = (
    <button onClick={toggleOpen} aria-expanded={open}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'start' }}>
      <span style={{ fontSize: 20 }}>📖</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 900, fontSize: 14, color: 'rgb(var(--fg))' }}>{A('مخطِّط الختمة', 'Khatm planner')}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'rgba(var(--fg),.6)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {!k || !sNow ? A('اختر موعداً لختم القرآن', 'Pick a date to finish the Quran')
            : sNow.done ? A('ختمتَ القرآن 🎉', 'Khatm complete 🎉')
            : A(`${N(sNow.read)}/${N(sNow.total)} · اليوم ${N(sNow.readToday)}/${N(sNow.todayTarget)} صفحة`,
                `${sNow.read}/${sNow.total} · today ${sNow.readToday}/${sNow.todayTarget} pages`)}
        </span>
      </span>
      {sNow && !sNow.done && (
        <span style={{ fontSize: 12, fontWeight: 900, color: sNow.onPace ? 'rgb(var(--acc2))' : GOLD, flexShrink: 0 }}>
          {sNow.onPace ? A('على المسار', 'On pace') : A(`متأخر ${N(sNow.behind)}`, `${sNow.behind} behind`)}
        </span>
      )}
      <span style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, flexShrink: 0 }}>{open ? '▲' : '▼'}</span>
    </button>
  );

  if (!open) {
    return (<>
      {sessionNote}
      <div style={card}>{header}</div>
    </>);
  }

  if (editing || !k) {
    const days = Math.max(1, daysBetween(today, target) + 1);
    return (
      <>{sessionNote}<div style={card}>
        {header}
        <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 8 }}>
          {A('اختر متى تريد أن تختم القرآن، وسنعطيك وِردك اليومي بالصفحات.', 'Pick when you want to finish the Quran and get a daily target in pages.')}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {PRESETS.map(d => {
            const ymd = addDays(today, d - 1);
            const on = target === ymd;
            return (
              <button key={d} onClick={() => setTarget(ymd)}
                style={{ ...btn(on ? GOLD : 'rgba(var(--fg),.06)', on ? 'rgb(var(--bg))' : 'rgba(var(--fg),.75)'), flex: 1, minWidth: 80 }}>
                {A(`${N(d)} يوماً`, `${d} days`)}
                <div style={{ fontSize: 12, fontWeight: 700, opacity: .7 }}>{A(`${N(perDay(d))} ص/يوم`, `${perDay(d)} pages/day`)}</div>
              </button>
            );
          })}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12, color: 'rgba(var(--fg),.6)' }}>
          {A('أو اختر تاريخاً', 'Or pick a date')}
          <input type="date" value={target} min={today} onChange={e => e.target.value && setTarget(e.target.value)}
            style={{ flex: 1, background: 'rgb(var(--panel))', color: 'rgb(var(--fg))', border: '1px solid rgba(var(--fg),.12)', borderRadius: 10, padding: '6px 8px' }} />
        </label>
        {!k && <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12, color: 'rgba(var(--fg),.6)' }}>
          {A('وصلتُ إلى الصفحة', 'Already read up to page')}
          <input type="number" inputMode="numeric" min={0} max={MUSHAF_PAGES} value={startPage} placeholder="0"
            onChange={e => setStartPage(e.target.value)}
            style={{ width: 80, background: 'rgb(var(--panel))', color: 'rgb(var(--fg))', border: '1px solid rgba(var(--fg),.12)', borderRadius: 10, padding: '6px 8px' }} />
        </label>}
        <div style={{ fontSize: 12, color: GOLD, fontWeight: 800, marginTop: 10 }}>
          {k
            ? A(`الموعد الجديد: ${fmt(target)}`, `New finish date: ${fmt(target)}`)
            : A(`${N(perDay(days))} صفحة يومياً لتختم في ${fmt(target)}`, `${perDay(days)} pages a day to finish by ${fmt(target)}`)}
        </div>
        <PageAfterPrayerToggle m={m} save={(v) => onChangeState({ muslim: { ...m, pageAfterPrayer: v } } as any)} A={A} />
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button style={{ ...btn(GREEN, '#fff'), flex: 1 }} onClick={() => {
            // Changing the date keeps the pages already read under this khatm.
            save(k ? { ...k, targetYmd: target } : { startYmd: today, targetYmd: target, startPage: already || undefined });
            setEditing(false);
          }}>{k ? A('حفظ', 'Save') : A('ابدأ الختمة', 'Start khatm')}</button>
          {k && <button style={btn('rgba(var(--fg),.06)', 'rgba(var(--fg),.6)')} onClick={() => setEditing(false)}>{A('إلغاء', 'Cancel')}</button>}
        </div>
      </div></>
    );
  }

  const s = khatmStatus(m);
  if (!s) return null;
  const pctDone = Math.round((s.read / s.total) * 100);
  const todayPct = s.todayTarget > 0 ? Math.min(100, Math.round((s.readToday / s.todayTarget) * 100)) : 100;

  if (s.done) {
    return (
      <div style={{ ...card, textAlign: 'center' }}>
        {header}
        <div style={{ fontSize: 30, marginTop: 8 }}>🎉</div>
        <div style={{ fontWeight: 900, fontSize: 16, color: GOLD }}>{A('ختمتَ القرآن، تقبّل الله!', 'Khatm complete — may Allah accept it!')}</div>
        <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 4 }}>
          {A('ادعُ الله بدعاء الختم، فالدعاء عند ختم القرآن مستجاب.', 'Make dua now — the dua at completing the Quran is answered.')}
        </div>
        <button style={{ ...btn(GREEN, '#fff'), marginTop: 12 }} onClick={() => {
          save(undefined); setStartPage(''); setTarget(addDays(today, 29)); setEditing(true);
        }}>{A('ابدأ ختمة جديدة', 'Start a new khatm')}</button>
      </div>
    );
  }

  const statusLine = s.overdue
    ? { c: 'rgb(var(--bad))', t: A(`فات موعد الختمة، بقي ${N(s.total - s.read)} صفحة`, `Finish date passed — ${s.total - s.read} pages left`) }
    : s.onPace
      ? { c: GREEN, t: s.ahead > 0 ? A(`متقدّم بـ${N(s.ahead)} صفحة ✓`, `${s.ahead} pages ahead ✓`) : A('على المسار ✓', 'On pace ✓') }
      : { c: GOLD, t: A(`متأخر ${N(s.behind)} صفحة عن الخطة`, `${s.behind} pages behind plan`) };

  return (
    <>{sessionNote}<div style={card}>
      {header}
      <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 8 }}>
        {A(`الموعد ${fmt(k.targetYmd)}`, `Finish by ${fmt(k.targetYmd)}`)}
      </div>

      <div style={{ height: 8, borderRadius: 999, background: 'rgba(var(--fg),.08)', overflow: 'hidden', marginTop: 10 }}>
        <div style={{ width: `${pctDone}%`, height: '100%', background: GOLD, borderRadius: 999 }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'rgba(var(--fg),.6)', marginTop: 5 }}>
        <span>{A(`${N(s.read)} من ${N(s.total)} صفحة`, `${s.read} of ${s.total} pages`)}</span>
        <span style={{ color: statusLine.c, fontWeight: 800 }}>{statusLine.t}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12, padding: '10px 12px', borderRadius: 14, background: 'rgb(var(--card))' }}>
        <div style={{ position: 'relative', width: 46, height: 46, flexShrink: 0, borderRadius: '50%',
          background: `conic-gradient(${todayPct >= 100 ? GREEN : GOLD} ${todayPct * 3.6}deg, rgba(var(--fg),.08) 0)` }}>
          <div style={{ position: 'absolute', inset: 5, borderRadius: '50%', background: 'rgb(var(--panel))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 900, color: 'rgb(var(--fg))' }}>
            {todayPct >= 100 ? '✓' : N(s.readToday)}
          </div>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 900, fontSize: 13, color: 'rgb(var(--fg))' }}>
            {todayPct >= 100
              ? A('أتممت وِرد اليوم، ما شاء الله', "Today's target done, MashaAllah")
              : A(`وِرد اليوم: ${N(s.todayTarget)} صفحة`, `Today's target: ${s.todayTarget} pages`)}
          </div>
          <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 2 }}>
            {A(`قرأت ${N(s.readToday)} اليوم · بقي ${N(s.daysLeft)} يوماً`, `${s.readToday} read today · ${s.daysLeft} day${s.daysLeft > 1 ? 's' : ''} left`)}
          </div>
        </div>
      </div>

      <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 8 }}>
        {A('تُحتسب الصفحات تلقائياً: كل صفحة تقلّبها في المصحف وتبقى عليها ٣ ثوانٍ، والآيات التي تقرؤها في قارئ القرآن.',
           'Pages count automatically: every Mushaf page you swipe to and stay on for 3 seconds, plus verses read in the Quran reader.')}
      </div>
      <PageAfterPrayerToggle m={m} save={(v) => onChangeState({ muslim: { ...m, pageAfterPrayer: v } } as any)} A={A} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button style={btn('rgba(var(--fg),.06)', 'rgba(var(--fg),.7)')} onClick={() => { setTarget(k.targetYmd); setEditing(true); }}>
          {A('تغيير الموعد', 'Change date')}
        </button>
        <button style={btn('rgb(var(--card))', 'rgba(var(--fg),.6)')} onClick={() => { save(undefined); setStartPage(''); setEditing(true); }}>
          {A('إلغاء الختمة', 'Stop khatm')}
        </button>
      </div>
    </div></>
  );
};
