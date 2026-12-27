import { useState, useEffect, useLayoutEffect, useRef, lazy, Suspense } from 'react';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import type { AppState, MuslimState, ThemeId } from './types';
import { LANGUAGES, setUiLang, arHelper, type LangCode } from './i18n';
import { Icon } from './components/Icons';
import AzanNative from './plugins/AzanNative';
import { DEFAULT_STATE } from './state/defaultState';
import { PrayerTimes } from './muslim/PrayerTimes';
import { PrayerHome, BG, MINT, type HomeFeature } from './components/PrayerHome';
import { PrayerPermissions } from './components/PrayerPermissions';
import { PrayerNotifSheet } from './muslim/PrayerTimesList';
import { PrayerCheckIn } from './muslim/PrayerCheckIn';
import { setPrayerStatus } from './muslim/prayerLog';
import { syncPrayerReminders, syncAzanAlarms } from './muslim/reminders';
import { PrayerSettings } from './components/PrayerSettings';
import { ReviewPrompt } from './components/ReviewPrompt';
import { AboutPrivacy } from './components/AboutPrivacy';
import { usePrayerTracking } from './hooks/usePrayerTracking';
import { useQuranLog } from './hooks/useQuranLog';
import { useBackHandler } from './hooks/useBackHandler';
import { runBackHandlers } from './utils/backStack';
import { safePad } from './utils/safeArea';

const QuranTab = lazy(() => import('./components/QuranTab').then(m => ({ default: m.QuranTab })));
const Qibla = lazy(() => import('./muslim/Qibla').then(m => ({ default: m.Qibla })));
const TasbeehHub = lazy(() => import('./components/TasbeehHub').then(m => ({ default: m.TasbeehHub })));
const Adhkar = lazy(() => import('./muslim/Adhkar').then(m => ({ default: m.Adhkar })));
const Duas = lazy(() => import('./muslim/Duas').then(m => ({ default: m.Duas })));
const HijriFasting = lazy(() => import('./muslim/HijriFasting').then(m => ({ default: m.HijriFasting })));
const ZakatCalculator = lazy(() => import('./muslim/ZakatCalculator').then(m => ({ default: m.ZakatCalculator })));
const IslamicEvents = lazy(() => import('./muslim/IslamicEvents').then(m => ({ default: m.IslamicEvents })));

const STORAGE_KEY = 'qa_state';

// bg + accent feed the Settings swatches; the full palettes live in index.css.
const THEMES: { id: ThemeId; en: string; ar: string; bg: string; acc: string }[] = [
  { id: 'cream',    en: 'Cream',    ar: 'كريمي',  bg: '#F7F1E4', acc: '#0B6B3A' },
  { id: 'teal',     en: 'Teal',     ar: 'فيروزي', bg: '#F6FAFA', acc: '#0E7490' },
  { id: 'burgundy', en: 'Burgundy', ar: 'عنابي',  bg: '#F8F2E9', acc: '#8C2F39' },
  { id: 'night',    en: 'Dark',     ar: 'داكن',   bg: '#121614', acc: '#5FD39B' },
];

function loadState(): AppState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<AppState>;
      return {
        ...DEFAULT_STATE,
        ...parsed,
        screen: 'main',
        tab: (['home', 'quran', 'qibla', 'tasbeeh', 'settings'] as const).includes(parsed.tab as any) ? parsed.tab! : 'home',
        // Older saves hold 'dark'/'light' from before themes existed.
        theme: THEMES.some(t => t.id === parsed.theme) ? parsed.theme : DEFAULT_STATE.theme,
        activeAzanAlarm: null,
        muslim: { ...(parsed.muslim || {}) },
      };
    }
  } catch (e) {
    console.error('Failed to load state:', e);
  }
  return DEFAULT_STATE;
}

export default function App() {
  const [state, setState] = useState<AppState>(loadState);
  // Full-screen page opened from Home (feature grid) or Settings (adhan alarm).
  const [page, setPage] = useState<HomeFeature | 'adhan_alarm' | 'about' | null>(null);
  const [showAdhanSheet, setShowAdhanSheet] = useState(false);
  const updateState = (update: Partial<AppState>) => setState(prev => ({ ...prev, ...update }));

  const lang = ((state.language || 'en') as LangCode);
  setUiLang(lang);
  const A = arHelper(lang);
  const lg: 'en' | 'ar' = lang === 'ar' ? 'ar' : 'en';
  const isRTL = !!LANGUAGES.find(l => l.code === lang)?.rtl;

  // Tell the boot splash the app has painted, so it hides only then.
  useEffect(() => {
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => window.dispatchEvent(new Event('app-ready'))));
    return () => cancelAnimationFrame(raf);
  }, []);

  // Layout effect, so the first paint is already in the chosen theme.
  const theme = state.theme || 'night';
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES.find(t => t.id === theme)!.bg);
    // Style names the background: Light = dark status-bar icons.
    if (Capacitor.isNativePlatform()) {
      SystemBars.setStyle({ style: theme === 'night' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
    }
  }, [theme]);

  // Persist everything locally (fully offline).
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { console.error('Failed to save state:', e); }
  }, [state]);

  useEffect(() => { AzanNative.setUiLanguage({ lang }).catch(() => {}); }, [lang]);

  usePrayerTracking(setState);
  useQuranLog(setState);

  // Apply a prayer-time configuration change, then re-arm the adhan + reminders.
  const applyPrayerCfg = (patch: Partial<MuslimState>) => {
    const muslim = { ...(state.muslim || {}), ...patch } as MuslimState;
    updateState({ muslim });
    syncPrayerReminders(muslim, lg).catch(() => {});
    syncAzanAlarms(muslim, lg).catch(() => {});
  };

  // Re-arm the adhan alarms + reminders on launch and every resume, reading the
  // latest coords/config through a ref.
  const prayerSyncRef = useRef({ m: state.muslim, lang: lg });
  prayerSyncRef.current = { m: state.muslim, lang: lg };
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const sync = () => {
      const { m, lang: l } = prayerSyncRef.current;
      if (m?.coords) syncPrayerReminders(m, l).catch(() => {});
    };
    sync();
    const onVis = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // "Did you pray?" notification actions → prayer log.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: { remove: () => void } | undefined;
    (async () => {
      try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        handle = await LocalNotifications.addListener('localNotificationActionPerformed', (ev: any) => {
          const extra = ev?.notification?.extra || {};
          if (!extra.prayerKey || !extra.ymd) return;
          if (ev.actionId === 'PRAYED_YES') setPrayerStatus(extra.ymd, extra.prayerKey, 'prayed');
          else if (ev.actionId === 'PRAYED_NO') setPrayerStatus(extra.ymd, extra.prayerKey, 'missed');
          else window.dispatchEvent(new CustomEvent('m360:checkin', { detail: { ymd: extra.ymd, prayer: extra.prayerKey } }));
        });
      } catch { /* platform unsupported */ }
    })();
    return () => { try { handle?.remove(); } catch { /* ignore */ } };
  }, []);

  // Sheets opened from the shell step back on hardware BACK.
  useBackHandler(page !== null || showAdhanSheet, () => {
    if (showAdhanSheet) return setShowAdhanSheet(false);
    setPage(null);
  });

  // Native: finishing an adhkar alarm opens the adhkar screen.
  useEffect(() => {
    const open = () => setPage('adhkar');
    window.addEventListener('openAdhkar', open);
    return () => window.removeEventListener('openAdhkar', open);
  }, []);

  // Hardware / gesture BACK: let open screens step back first, then return to
  // the Home tab, and only minimise at the root.
  const tabRef = useRef(state.tab);
  tabRef.current = state.tab;
  useEffect(() => {
    const onBack = () => {
      if (runBackHandlers()) return;
      if (tabRef.current !== 'home') { updateState({ tab: 'home' }); return; }
      AzanNative.minimizeApp().catch(() => {});
    };
    window.addEventListener('hardwareBack', onBack);
    return () => window.removeEventListener('hardwareBack', onBack);
  }, []);

  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => { mainRef.current?.scrollTo({ top: 0 }); }, [state.tab, page]);

  // ── First launch: pick a language ─────────────────────────────────────────
  if (!state.languageSelected) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 p-8 text-white on-solid"
        style={{ padding: safePad(32), background: 'linear-gradient(155deg, rgb(var(--acc)), rgb(var(--acc-d)))' }}>
        <div style={{ fontSize: 56 }}>📖</div>
        <div className="text-3xl font-black">Quran &amp; Azan</div>
        <div className="text-2xl font-black" dir="rtl">القرآن والأذان</div>
        <div className="text-sm text-white/80 mb-4">Choose your language · اختر لغتك</div>
        {LANGUAGES.map(l => (
          <button key={l.code}
            onClick={() => updateState({ language: l.code, languageSelected: true })}
            className="w-full max-w-xs py-4 rounded-2xl bg-white/15 border border-white/30 text-lg font-black cursor-pointer active:scale-[0.98]">
            {l.flag} {l.native}
          </button>
        ))}
      </div>
    );
  }

  const tabs = [
    { id: 'home'     as const, icon: 'home',     label: A('الرئيسية', 'Home')   },
    { id: 'quran'    as const, icon: 'book',     label: A('القرآن', 'Quran')    },
    { id: 'qibla'    as const, icon: 'compass',  label: A('القبلة', 'Qibla')    },
    { id: 'tasbeeh'  as const, icon: 'beads',    label: A('التسبيح', 'Tasbeeh') },
    { id: 'settings' as const, icon: 'settings', label: A('الإعدادات', 'Settings') },
  ];

  const PAGE_TITLES: Record<NonNullable<typeof page>, { en: string; ar: string; icon: string }> = {
    adhkar:      { en: 'Adhkar',          ar: 'الأذكار',        icon: 'notebook' },
    duas:        { en: 'Duas',            ar: 'الأدعية',        icon: 'heart' },
    tasbeeh:     { en: 'Tasbeeh',         ar: 'التسبيح',        icon: 'beads' },
    calendar:    { en: 'Hijri Calendar',  ar: 'التقويم الهجري', icon: 'calendar' },
    zakat:       { en: 'Zakat',           ar: 'الزكاة',         icon: 'coin' },
    events:      { en: 'Islamic Events',  ar: 'المناسبات',      icon: 'star' },
    adhan_alarm: { en: 'Adhan alarm',     ar: 'منبه الأذان',    icon: 'mosque' },
    about:       { en: 'Privacy & credits', ar: 'الخصوصية والمصادر', icon: 'info' },
  };
  // Screens that draw their own header with a back button.
  const SELF_HEADER = new Set(['adhkar', 'duas', 'events']);
  const openPage = (p: NonNullable<typeof page>) => {
    if (p === 'tasbeeh') { updateState({ tab: 'tasbeeh' }); return; }
    setPage(p);
  };
  const closePage = () => setPage(null);

  const pageView = page && (
    <div className="flex flex-col h-full min-h-0">
      {!SELF_HEADER.has(page) && (
        <div className="relative flex items-center px-4 flex-shrink-0 border-b border-white/5"
          style={{ paddingTop: '10px', paddingBottom: 10 }}>
          <button onClick={closePage} aria-label={A('رجوع', 'Back')}
            className="text-3xl leading-none cursor-pointer z-[1]" style={{ color: MINT, background: 'none', border: 'none' }}>‹</button>
          <div className="absolute inset-x-0 flex justify-center items-center gap-2 pointer-events-none">
            <Icon name={PAGE_TITLES[page].icon} sz={18} col={MINT} />
            <span className="font-black text-base">{A(PAGE_TITLES[page].ar, PAGE_TITLES[page].en)}</span>
          </div>
        </div>
      )}
      <div className={`flex-1 min-h-0 ${SELF_HEADER.has(page) ? 'overflow-hidden' : 'overflow-y-auto'}`}
        style={SELF_HEADER.has(page) ? undefined : undefined}>
        {page === 'adhkar'      && <Adhkar state={state} onChangeState={updateState} lang={lg} onGoBack={closePage} />}
        {page === 'duas'        && <Duas state={state} onChangeState={updateState} lang={lg} onGoBack={closePage} />}
        {page === 'events'      && <IslamicEvents state={state} onChangeState={updateState} lang={lg} onGoBack={closePage} />}
        {page === 'calendar'    && <HijriFasting state={state} onChangeState={updateState} lang={lg} />}
        {page === 'zakat'       && <ZakatCalculator state={state} onChangeState={updateState} lang={lg} />}
        {page === 'adhan_alarm' && <PrayerTimes state={state} onChangeState={updateState} lang={lg} />}
        {page === 'about'       && <AboutPrivacy lang={lang} />}
      </div>
    </div>
  );

  const settingsView = (
    <div className="flex flex-col gap-5 px-4 pb-32" style={{ paddingTop: '16px' }}>
      <div className="text-2xl font-black">{A('الإعدادات', 'Settings')}</div>

      <div>
        <div className="text-[12px] font-bold tracking-widest text-white/60 uppercase mb-2">{A('اللغة', 'LANGUAGE')}</div>
        <div className="flex gap-2">
          {LANGUAGES.map(l => {
            const sel = l.code === lang;
            return (
              <button key={l.code} onClick={() => updateState({ language: l.code })}
                className="flex-1 py-2.5 rounded-xl text-sm font-black cursor-pointer border"
                style={{ borderColor: sel ? MINT : 'rgba(var(--fg),0.1)', background: sel ? 'rgba(var(--acc2),0.14)' : 'transparent', color: sel ? 'rgb(var(--fg))' : 'rgba(var(--fg),.6)' }}>
                {l.flag} {l.native}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="text-[12px] font-bold tracking-widest text-white/60 uppercase mb-2">{A('المظهر', 'THEME')}</div>
        <div className="grid grid-cols-4 gap-2">
          {THEMES.map(t => {
            const sel = t.id === theme;
            return (
              <button key={t.id} onClick={() => updateState({ theme: t.id })} aria-pressed={sel}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl text-[12px] font-black cursor-pointer border"
                style={{ borderColor: sel ? MINT : 'rgba(var(--fg),0.12)', background: sel ? 'rgba(var(--acc2),0.14)' : 'transparent' }}>
                <span aria-hidden className="w-9 h-9 rounded-full flex items-center justify-center"
                  style={{ background: t.bg, border: '1px solid rgba(var(--fg),0.25)' }}>
                  <span className="w-4 h-4 rounded-full" style={{ background: t.acc }} />
                </span>
                {A(t.ar, t.en)}
              </button>
            );
          })}
        </div>
      </div>

      {[
        { icon: 'bell', en: 'Adhan sound & notifications', ar: 'صوت الأذان والإشعارات', subEn: 'Tone · silent · per-prayer · test', subAr: 'النغمة · صامت · لكل صلاة · تجربة', go: () => setShowAdhanSheet(true) },
        { icon: 'mosque', en: 'Adhan alarm & voice', ar: 'منبه الأذان والصوت', subEn: 'Full adhan or spoken reminder, Suhoor · Iftar', subAr: 'أذان كامل أو تذكير صوتي، سحور · إفطار', go: () => openPage('adhan_alarm') },
        { icon: 'info', en: 'Privacy & credits', ar: 'الخصوصية والمصادر', subEn: 'What the app shares · sources and licences', subAr: 'ما يشاركه التطبيق · المصادر والتراخيص', go: () => openPage('about') },
      ].map(r => (
        <button key={r.en} onClick={r.go}
          className="flex items-center gap-3 p-3.5 rounded-2xl border border-white/10 text-start cursor-pointer"
          style={{ background: 'rgb(var(--card))' }}>
          <Icon name={r.icon} sz={24} col={MINT} />
          <span className="flex-1">
            <span className="block text-sm font-black" style={{ color: MINT }}>{A(r.ar, r.en)}</span>
            <span className="block text-[12px] text-white/60">{A(r.subAr, r.subEn)}</span>
          </span>
          <span className="text-white/60 text-xl">›</span>
        </button>
      ))}

      {Capacitor.isNativePlatform() && <PrayerPermissions lang={lg} onNotificationsChanged={() => {
        syncPrayerReminders(state.muslim, lg).catch(() => {});
      }} />}

      <PrayerSettings muslim={state.muslim} lang={lang} applyPrayerCfg={applyPrayerCfg} />

      <div className="text-center text-[12px] text-white/60">Quran &amp; Azan · v1.0</div>
    </div>
  );

  return (
    <div dir={isRTL ? 'rtl' : 'ltr'}
      className="fixed inset-0 h-full w-full overflow-hidden flex items-center justify-center select-none" style={{ background: BG }}>
      <div id="app" className="m360-shell qa-shell w-full h-full overflow-hidden relative flex flex-col"
        >
        <main ref={mainRef}
          className={`flex-1 min-h-0 relative z-[1] ${(state.tab === 'quran' && !page) || page ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'}`}
          style={state.tab === 'quran' && !page ? undefined : undefined}>
          <Suspense fallback={<div role="status" aria-label="Loading" className="min-h-full" />}>
            {page ? pageView : (
              <>
                {state.tab === 'home'     && <PrayerHome state={state} onChangeState={updateState} onOpenFeature={openPage} />}
                {state.tab === 'quran'    && <QuranTab state={state} onChangeState={updateState} />}
                {state.tab === 'qibla'    && <div className="pb-28" style={{ paddingTop: '8px' }}><Qibla state={state} onChangeState={updateState} lang={lg} /></div>}
                {state.tab === 'tasbeeh'  && <TasbeehHub state={state} onChangeState={updateState} />}
                {state.tab === 'settings' && settingsView}
              </>
            )}
          </Suspense>
          <PrayerCheckIn state={state} onChangeState={updateState} />
        </main>

        {/* ── Floating footer navigation ─────────────────────────────── */}
        {!page && (
          <nav className="absolute z-[50] left-3 right-3 flex items-center gap-1 px-2 py-2 rounded-full backdrop-blur-md select-none"
            style={{ bottom: 'calc(10px + var(--sa-b))', background: 'rgba(var(--card),0.95)',
              border: '1px solid rgba(var(--acc),0.2)', boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>
            {tabs.map(item => {
              const active = state.tab === item.id;
              return (
                <button key={item.id} onClick={() => { setPage(null); updateState({ tab: item.id }); }}
                  aria-current={active ? 'page' : undefined}
                  className="flex-1 flex flex-col items-center gap-1 py-2 rounded-full cursor-pointer transition-colors"
                  style={{ background: active ? 'rgba(var(--acc2),0.16)' : 'transparent' }}>
                  <Icon name={item.icon} sz={22} col={active ? MINT : 'rgba(var(--fg),.6)'} />
                  <span className="text-[12px] font-bold" style={{ color: active ? MINT : 'rgba(var(--fg),0.6)' }}>{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {showAdhanSheet && (
          <PrayerNotifSheet
            prayerKey={'fajr'}
            lang={lg}
            muslim={state.muslim}
            onChangeMuslim={(patch) => applyPrayerCfg(patch)}
            onClose={() => setShowAdhanSheet(false)}
          />
        )}

        {/* Google Play reviews only; iOS has its own rules */}
        {Capacitor.getPlatform() !== 'ios' && <ReviewPrompt lang={lang} blocked={page !== null || showAdhanSheet} />}
      </div>
    </div>
  );
}
