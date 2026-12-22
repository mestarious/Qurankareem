import React, { useRef, useState } from 'react';
import type { AppState } from '../types';
import { ymd } from './hijri';
import { nextPrayer } from './prayer';
import { syncAdhkarReminders } from './reminders';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  onGoBack: () => void;
}

export interface AdhkarItem {
  id: string;
  arabic: string;
  transliteration: string;
  translation: string;
  count: number;
  source: string;
}

export const MORNING: AdhkarItem[] = [
  { id: 'm1', arabic: 'أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لاَ إِلَهَ إِلاَّ اللهُ وَحْدَهُ لاَ شَرِيكَ لَهُ', transliteration: "Asbahna wa asbahal-mulku lillah, walhamdu lillah, la ilaha illallahu wahdahu la sharika lah", translation: "We have reached the morning and at this very time all dominion belongs to Allah...", count: 1, source: 'Abu Dawud' },
  { id: 'm2', arabic: 'اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ', transliteration: "Allahumma bika asbahna, wa bika amsayna, wa bika nahya, wa bika namutu, wa ilaykan-nushur", translation: "O Allah, by Your leave we have reached the morning and by Your leave we have reached the evening...", count: 1, source: 'Tirmidhi' },
  { id: 'm3', arabic: 'اللَّهُمَّ أَنْتَ رَبِّي لاَ إِلَهَ إِلاَّ أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ', transliteration: "Allahumma anta rabbi la ilaha illa ant, khalaqtani wa ana abduk, wa ana ala ahdika wa wa'dika mastata't", translation: "O Allah, You are my Lord, none has the right to be worshipped except You. You created me and I am Your servant...", count: 1, source: 'Bukhari' },
  { id: 'm4', arabic: 'سُبْحَانَ اللهِ وَبِحَمْدِهِ', transliteration: "Subhanallahi wa bihamdih", translation: "Glory be to Allah and I praise Him.", count: 100, source: 'Muslim' },
  { id: 'm5', arabic: 'لاَ إِلَهَ إِلاَّ اللهُ وَحْدَهُ لاَ شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', transliteration: "La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamd, wa huwa ala kulli shay'in qadir", translation: "None has the right to be worshipped except Allah, alone, without partner...", count: 10, source: 'Bukhari / Muslim' },
  { id: 'm6', arabic: 'بِسْمِ اللَّهِ الَّذِي لاَ يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الأَرْضِ وَلاَ فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ', transliteration: "Bismillahil-ladhi la yadurru ma'asmihi shay'un fil-ardi wa la fis-sama', wa huwas-sami'ul-'alim", translation: "In the Name of Allah, Who with His Name nothing can cause harm in the earth nor in the heavens...", count: 3, source: 'Abu Dawud / Tirmidhi' },
  { id: 'm7', arabic: 'رَضِيتُ بِاللَّهِ رَبًّا، وَبِالإِسْلاَمِ دِينًا، وَبِمُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ نَبِيًّا', transliteration: "Raditu billahi rabba, wa bil-islami dina, wa bi-Muhammadin sallallahu alayhi wa sallama nabiyya", translation: "I am pleased with Allah as my Lord, with Islam as my religion, and with Muhammad ﷺ as my Prophet.", count: 3, source: 'Abu Dawud / Tirmidhi' },
  { id: 'm8', arabic: 'يَا حَيُّ يَا قَيُّومُ بِرَحْمَتِكَ أَسْتَغِيثُ، أَصْلِحْ لِي شَأْنِي كُلَّهُ وَلاَ تَكِلْنِي إِلَى نَفْسِي طَرْفَةَ عَيْنٍ', transliteration: "Ya Hayyu ya Qayyumu, bi-rahmatika astaghith, aslih li sha'ni kullahu wa la takilni ila nafsi tarfata 'ayn", translation: "O Ever-Living, O Self-Sustaining, by Your mercy I seek help...", count: 1, source: 'Hakim' },
  { id: 'm9', arabic: 'أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ', transliteration: "A'udhu billahi minash-shaytanir-rajim", translation: "I seek refuge in Allah from the accursed Satan.", count: 1, source: 'Quran 16:98' },
  { id: 'm10', arabic: 'آيَةُ الْكُرْسِيِّ — اللَّهُ لاَ إِلَهَ إِلاَّ هُوَ الْحَيُّ الْقَيُّومُ', transliteration: "Ayat al-Kursi — Allahu la ilaha illa huwal-hayyul-qayyum...", translation: "Ayat al-Kursi (2:255) — Allah: there is no deity except Him, the Ever-Living, the Sustainer of existence...", count: 1, source: 'Bukhari' },
  { id: 'm11', arabic: 'سُبْحَانَ اللهِ', transliteration: "Subhanallah", translation: "Glory be to Allah.", count: 33, source: 'Muslim' },
  { id: 'm12', arabic: 'الْحَمْدُ لِلَّهِ', transliteration: "Alhamdulillah", translation: "All praise is for Allah.", count: 33, source: 'Muslim' },
  { id: 'm13', arabic: 'اللهُ أَكْبَرُ', transliteration: "Allahu Akbar", translation: "Allah is the Greatest.", count: 33, source: 'Muslim' },
  { id: 'm14', arabic: 'اللَّهُمَّ صَلِّ وَسَلِّمْ وَبَارِكْ عَلَى نَبِيِّنَا مُحَمَّدٍ', transliteration: "Allahumma salli wa sallim wa barik ala nabiyyina Muhammad", translation: "O Allah, send peace, blessings and mercy upon our Prophet Muhammad.", count: 10, source: 'Various' },
  { id: 'm15', arabic: 'أَسْتَغْفِرُ اللهَ وَأَتُوبُ إِلَيْهِ', transliteration: "Astaghfirullaha wa atubu ilayh", translation: "I seek forgiveness from Allah and repent to Him.", count: 100, source: 'Bukhari / Muslim' },
];

export const EVENING: AdhkarItem[] = [
  { id: 'e1', arabic: 'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لاَ إِلَهَ إِلاَّ اللهُ وَحْدَهُ لاَ شَرِيكَ لَهُ', transliteration: "Amsayna wa amsal-mulku lillah, walhamdu lillah, la ilaha illallahu wahdahu la sharika lah", translation: "We have reached the evening and at this very time all dominion belongs to Allah...", count: 1, source: 'Abu Dawud' },
  { id: 'e2', arabic: 'اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ', transliteration: "Allahumma bika amsayna, wa bika asbahna, wa bika nahya, wa bika namutu, wa ilaykal-masir", translation: "O Allah, by Your leave we have reached the evening and by Your leave we have reached the morning...", count: 1, source: 'Tirmidhi' },
  { id: 'e3', arabic: 'اللَّهُمَّ أَنْتَ رَبِّي لاَ إِلَهَ إِلاَّ أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ', transliteration: "Allahumma anta rabbi la ilaha illa ant, khalaqtani wa ana abduk, wa ana ala ahdika wa wa'dika mastata't", translation: "O Allah, You are my Lord, none has the right to be worshipped except You. You created me and I am Your servant...", count: 1, source: 'Bukhari' },
  { id: 'e4', arabic: 'سُبْحَانَ اللهِ وَبِحَمْدِهِ', transliteration: "Subhanallahi wa bihamdih", translation: "Glory be to Allah and I praise Him.", count: 100, source: 'Muslim' },
  { id: 'e5', arabic: 'لاَ إِلَهَ إِلاَّ اللهُ وَحْدَهُ لاَ شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', transliteration: "La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamd, wa huwa ala kulli shay'in qadir", translation: "None has the right to be worshipped except Allah, alone, without partner...", count: 10, source: 'Bukhari / Muslim' },
  { id: 'e6', arabic: 'بِسْمِ اللَّهِ الَّذِي لاَ يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الأَرْضِ وَلاَ فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ', transliteration: "Bismillahil-ladhi la yadurru ma'asmihi shay'un fil-ardi wa la fis-sama'...", translation: "In the Name of Allah, Who with His Name nothing can cause harm in the earth nor in the heavens...", count: 3, source: 'Abu Dawud / Tirmidhi' },
  { id: 'e7', arabic: 'اللَّهُمَّ عَافِنِي فِي بَدَنِي، اللَّهُمَّ عَافِنِي فِي سَمْعِي، اللَّهُمَّ عَافِنِي فِي بَصَرِي، لاَ إِلَهَ إِلاَّ أَنْتَ', transliteration: "Allahumma afini fi badani, Allahumma afini fi sam'i, Allahumma afini fi basari, la ilaha illa ant", translation: "O Allah, grant me health in my body. O Allah, grant me good hearing. O Allah, grant me good sight. None has the right to be worshipped except You.", count: 3, source: 'Abu Dawud' },
  { id: 'e8', arabic: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْكُفْرِ وَالْفَقْرِ، وَأَعُوذُ بِكَ مِنْ عَذَابِ الْقَبْرِ', transliteration: "Allahumma inni a'udhu bika minal-kufri wal-faqri, wa a'udhu bika min adhabil-qabr", translation: "O Allah, I seek refuge in You from disbelief and poverty, and I seek refuge in You from the punishment of the grave.", count: 3, source: 'Abu Dawud' },
  { id: 'e9', arabic: 'آيَةُ الْكُرْسِيِّ — اللَّهُ لاَ إِلَهَ إِلاَّ هُوَ الْحَيُّ الْقَيُّومُ', transliteration: "Ayat al-Kursi — Allahu la ilaha illa huwal-hayyul-qayyum...", translation: "Ayat al-Kursi (2:255) — Allah: there is no deity except Him, the Ever-Living, the Sustainer of existence...", count: 1, source: 'Bukhari' },
  { id: 'e10', arabic: 'سُبْحَانَ اللهِ', transliteration: "Subhanallah", translation: "Glory be to Allah.", count: 33, source: 'Muslim' },
  { id: 'e11', arabic: 'الْحَمْدُ لِلَّهِ', transliteration: "Alhamdulillah", translation: "All praise is for Allah.", count: 33, source: 'Muslim' },
  { id: 'e12', arabic: 'اللهُ أَكْبَرُ', transliteration: "Allahu Akbar", translation: "Allah is the Greatest.", count: 33, source: 'Muslim' },
  { id: 'e13', arabic: 'اللَّهُمَّ صَلِّ وَسَلِّمْ وَبَارِكْ عَلَى نَبِيِّنَا مُحَمَّدٍ', transliteration: "Allahumma salli wa sallim wa barik ala nabiyyina Muhammad", translation: "O Allah, send peace, blessings and mercy upon our Prophet Muhammad.", count: 10, source: 'Various' },
  { id: 'e14', arabic: 'أَسْتَغْفِرُ اللهَ وَأَتُوبُ إِلَيْهِ', transliteration: "Astaghfirullaha wa atubu ilayh", translation: "I seek forgiveness from Allah and repent to Him.", count: 100, source: 'Bukhari / Muslim' },
  { id: 'e15', arabic: 'سُبْحَانَكَ اللَّهُمَّ وَبِحَمْدِكَ، أَشْهَدُ أَنْ لاَ إِلَهَ إِلاَّ أَنْتَ، أَسْتَغْفِرُكَ وَأَتُوبُ إِلَيْكَ', transliteration: "Subhanakal-lahumma wa bihamdik, ash-hadu an la ilaha illa ant, astaghfiruka wa atubu ilayk", translation: "Glory be to You, O Allah, and I praise You. I testify that there is none worthy of worship but You. I seek Your forgiveness and repent to You.", count: 1, source: 'Abu Dawud' },
];

const GREEN = 'rgb(var(--acc))';

function isMorningSession(): boolean {
  const h = new Date().getHours();
  return h < 15; // Morning = before Asr (approx 3pm)
}

export const Adhkar: React.FC<Props> = ({ state, onChangeState, lang, onGoBack }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const m = state.muslim || {};
  const today = ymd(new Date());
  const adhkarLog = (m as any).adhkarLog as Record<string, { morning?: boolean; evening?: boolean }> || {};

  const [tab, setTab] = useState<'morning' | 'evening'>(isMorningSession() ? 'morning' : 'evening');
  const [showTranslit, setShowTranslit] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const listRef = useRef<HTMLDivElement>(null);

  const list = tab === 'morning' ? MORNING : EVENING;
  const completed = list.filter(a => (counts[a.id] || 0) >= a.count).length;
  const total = list.length;
  const sessionDone = completed === total;

  // Streak calculation
  const streak = (() => {
    let s = 0;
    const d = new Date();
    for (let i = 0; i < 365; i++) {
      d.setDate(d.getDate() - (i === 0 ? 0 : 1));
      const k = ymd(d);
      const log = adhkarLog[k];
      if (log?.morning && log?.evening) s++;
      else if (i === 0 && (log?.morning || log?.evening)) s++; // partial credit for today
      else if (i > 0) break;
    }
    return s;
  })();

  const handleTap = (id: string, target: number) => {
    setCounts(prev => {
      const cur = prev[id] || 0;
      if (cur >= target) return prev;
      const next = { ...prev, [id]: cur + 1 };

      // Auto-scroll to next incomplete
      if (cur + 1 >= target) {
        setTimeout(() => {
          const items = listRef.current?.querySelectorAll('[data-adhkar-id]');
          if (!items) return;
          let found = false;
          items.forEach(el => {
            if (!found) {
              const elId = el.getAttribute('data-adhkar-id')!;
              const elTarget = parseInt(el.getAttribute('data-adhkar-count') || '1');
              const elCount = (elId === id ? cur + 1 : prev[elId] || 0);
              if (elCount < elTarget) {
                found = true;
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }
            }
          });
        }, 100);
      }

      // Mark session complete
      const allDone = list.every(a => (a.id === id ? cur + 1 : prev[a.id] || 0) >= a.count);
      if (allDone) {
        const updated = {
          ...adhkarLog,
          [today]: { ...adhkarLog[today], [tab]: true },
        };
        onChangeState({ muslim: { ...m, adhkarLog: updated } as any });
      }
      return next;
    });
  };

  const handleReset = () => setCounts({});

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, background: 'rgb(var(--bg))' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', padding: '12px 14px 10px', borderBottom: '1px solid rgba(var(--fg),0.06)', flexShrink: 0, position: 'relative' }}>
        <button onClick={onGoBack} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'rgb(var(--acc2))', fontSize: 28, lineHeight: 1, flexShrink: 0, zIndex: 1 }}>‹</button>
        <div style={{ position: 'absolute', left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, pointerEvents: 'none' }}>
          <span style={{ fontSize: 18 }}>📿</span>
          <span style={{ color: 'rgb(var(--fg))', fontWeight: 900, fontSize: 16 }}>{A('الأذكار', 'Adhkar')}</span>
        </div>
        <div style={{ flex: 1 }} />
        <button onClick={() => setShowTranslit(v => !v)} style={{ background: 'rgba(var(--fg),0.06)', border: '1px solid rgba(var(--fg),0.10)', borderRadius: 10, color: showTranslit ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.6)', fontWeight: 800, fontSize: 12, padding: '5px 10px', cursor: 'pointer' }}>
          {A('تحويل', 'Translit')}
        </button>
      </div>

      {/* Tab selector */}
      <div style={{ display: 'flex', margin: '10px 14px 0', background: 'rgb(var(--card))', borderRadius: 12, padding: 3, flexShrink: 0 }}>
        {(['morning', 'evening'] as const).map(t => (
          <button key={t} onClick={() => { setTab(t); setCounts({}); }}
            style={{ flex: 1, padding: '8px 0', borderRadius: 10, border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 12,
              background: tab === t ? GREEN : 'transparent', color: tab === t ? '#fff' : 'rgba(var(--fg),.6)', transition: 'all 0.2s' }}>
            {t === 'morning' ? A('🌅 صباحية', '🌅 Morning') : A('🌙 مسائية', '🌙 Evening')}
          </button>
        ))}
      </div>

      {/* Progress bar */}
      <div style={{ padding: '10px 14px 6px', flexShrink: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
          <span style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, fontWeight: 700 }}>
            {A(`${completed} من ${total} أذكار`, `${completed} of ${total} adhkar`)}
          </span>
          {streak > 0 && (
            <span style={{ color: 'rgb(var(--gold))', fontSize: 12, fontWeight: 700 }}>🔥 {streak} {A('يوم', 'days')}</span>
          )}
        </div>
        <div style={{ height: 5, background: 'rgba(var(--fg),0.06)', borderRadius: 9999, overflow: 'hidden' }}>
          <div style={{ height: '100%', background: sessionDone ? GREEN : 'rgb(var(--gold))', borderRadius: 9999, width: `${(completed / total) * 100}%`, transition: 'width 0.3s' }} />
        </div>
      </div>

      {/* Completed banner */}
      {sessionDone && (
        <div style={{ margin: '8px 14px', background: `rgba(var(--acc),0.09)`, border: `1px solid rgba(var(--acc),0.25)`, borderRadius: 14, padding: '10px 14px', textAlign: 'center', flexShrink: 0 }}>
          <span style={{ color: 'rgb(var(--acc2))', fontWeight: 900, fontSize: 13 }}>✓ {A('اكتملت الأذكار! بارك الله فيك', 'Adhkar complete! May Allah bless you')}</span>
        </div>
      )}

      {/* Adhkar list */}
      <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 14px 20px' }}>
        {/* Reminder for the active session */}
        {(() => {
          const period = tab;
          const ar = (m as any).adhkarReminders || {};
          const cfg = ar[period] || { enabled: false, hour: period === 'morning' ? 6 : 17, minute: 0 };
          const hhmm = `${String(cfg.hour).padStart(2, '0')}:${String(cfg.minute).padStart(2, '0')}`;
          const save = (next: { enabled: boolean; hour: number; minute: number }) => {
            const merged = { ...ar, [period]: next };
            onChangeState({ muslim: { ...m, adhkarReminders: merged } as any });
            syncAdhkarReminders({ ...m, adhkarReminders: merged } as any, lang).catch(() => {});
          };
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12,
              background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.08)', borderRadius: 14, padding: '11px 14px' }}>
              <span style={{ fontSize: 18, flexShrink: 0 }}>⏰</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 13 }}>
                  {A(period === 'morning' ? 'تذكير الأذكار الصباحية' : 'تذكير الأذكار المسائية',
                     period === 'morning' ? 'Morning adhkar reminder' : 'Evening adhkar reminder')}
                </div>
                {cfg.enabled ? (
                  <input type="time" value={hhmm}
                    onChange={(e) => { const [h, mn] = (e.target as HTMLInputElement).value.split(':').map(Number); save({ enabled: true, hour: h || 0, minute: mn || 0 }); }}
                    style={{ marginTop: 4, background: 'rgba(var(--fg),.06)', color: 'rgb(var(--fg))', border: '1px solid rgba(var(--fg),.12)', borderRadius: 8, padding: '4px 8px', fontSize: 12 }} />
                ) : (
                  <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>{A('ذكّرني يومياً', 'Remind me daily')}</div>
                )}
              </div>
              <button onClick={() => save({ enabled: !cfg.enabled, hour: cfg.hour, minute: cfg.minute })}
                style={{ width: 46, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer', flexShrink: 0,
                  background: cfg.enabled ? GREEN : 'rgba(var(--fg),0.15)', position: 'relative', padding: 0 }}>
                <span style={{ position: 'absolute', top: 3, left: cfg.enabled ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
              </button>
            </div>
          );
        })()}
        {list.map((a) => {
          const cur = counts[a.id] || 0;
          const done = cur >= a.count;
          const pct = Math.min(1, cur / a.count);
          const r = 22;
          const circ = 2 * Math.PI * r;
          return (
            <button
              key={a.id}
              data-adhkar-id={a.id}
              data-adhkar-count={a.count}
              onClick={() => handleTap(a.id, a.count)}
              style={{
                width: '100%', display: 'flex', gap: 14, alignItems: 'flex-start',
                background: done ? `rgba(var(--acc),0.06)` : 'rgb(var(--card))',
                border: `1px solid ${done ? 'rgba(var(--acc),0.25)' : 'rgba(var(--fg),0.07)'}`,
                borderRadius: 16, padding: '14px 14px', marginBottom: 10,
                cursor: done ? 'default' : 'pointer', textAlign: 'left', transition: 'all 0.2s',
              }}
            >
              {/* Progress ring */}
              <div style={{ flexShrink: 0, position: 'relative', width: 52, height: 52 }}>
                <svg width={52} height={52} style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx={26} cy={26} r={r} fill="none" stroke="rgba(var(--fg),0.08)" strokeWidth={4} />
                  <circle cx={26} cy={26} r={r} fill="none" stroke={done ? GREEN : 'rgb(var(--gold))'} strokeWidth={4}
                    strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)} strokeLinecap="round" style={{ transition: 'stroke-dashoffset 0.3s' }} />
                </svg>
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 900, color: done ? 'rgb(var(--acc2))' : 'rgb(var(--fg))' }}>
                  {done ? '✓' : `${cur}/${a.count}`}
                </div>
              </div>

              {/* Text */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: 'rgb(var(--fg))', fontSize: 18, lineHeight: 1.7, marginBottom: 6, textAlign: 'right', fontFamily: 'serif', opacity: done ? 0.6 : 1 }}>
                  {a.arabic}
                </div>
                {showTranslit && (
                  <div style={{ color: 'rgb(var(--gold))', fontSize: 12, fontStyle: 'italic', marginBottom: 4, lineHeight: 1.5 }}>{a.transliteration}</div>
                )}
                <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, lineHeight: 1.5 }}>{a.translation}</div>
                <div style={{ color: 'rgba(var(--fg),.6)', fontSize: 12, marginTop: 4, fontWeight: 600 }}>
                  {A(`المصدر: ${a.source} · ${a.count}×`, `${a.source} · ×${a.count}`)}
                </div>
              </div>
            </button>
          );
        })}

        {/* Reset */}
        <button onClick={handleReset} style={{ display: 'block', margin: '4px auto 0', background: 'none', border: '1px solid rgba(var(--fg),0.12)', borderRadius: 12, color: 'rgba(var(--fg),0.6)', fontWeight: 700, fontSize: 12, padding: '8px 22px', cursor: 'pointer' }}>
          {A('إعادة تعيين', 'Reset session')}
        </button>
      </div>
    </div>
  );
};
