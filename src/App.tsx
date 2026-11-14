import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Capacitor } from '@capacitor/core';
import type { AppState, MuslimState } from './types';
import { LANGUAGES, setUiLang, arHelper, type LangCode } from './i18n';
import { Icon } from './components/Icons';
import AzanNative from './plugins/AzanNative';
import { DEFAULT_STATE } from './state/defaultState';
import { PrayerTimes } from './muslim/PrayerTimes';
import { LocationGateView } from './muslim/LocationGateView';
import { MuslimPermissionGate } from './muslim/MuslimPermissionGate';
import { PrayerNotifSheet } from './muslim/PrayerTimesList';
import { PrayerCheckIn } from './muslim/PrayerCheckIn';
import { setPrayerStatus } from './muslim/prayerLog';
import { syncPrayerReminders, syncAzanAlarms } from './muslim/reminders';
import { PrayerSettings } from './components/PrayerSettings';
import { usePrayerTracking } from './hooks/usePrayerTracking';
import { useQuranLog } from './hooks/useQuranLog';
import { useBackHandler } from './hooks/useBackHandler';
import { runBackHandlers } from './utils/backStack';

const QuranTab = lazy(() => import('./components/QuranTab').then(m => ({ default: m.QuranTab })));
const Qibla = lazy(() => import('./muslim/Qibla').then(m => ({ default: m.Qibla })));

const STORAGE_KEY = 'qa_state';
const GREEN = '#059B52';

function loadState(): AppState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<AppState>;
      return {
        ...DEFAULT_STATE,
        ...parsed,
        screen: 'main',
        theme: parsed.theme === 'light' ? 'light' : 'dark',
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
  const [showSettings, setShowSettings] = useState(false);
  const [showAdhanSheet, setShowAdhanSheet] = useState(false);
  // One-time native setup check (notifications, exact alarms, battery) so the
  // adhan rings reliably. Shown once a location is set, until dismissed.
  const [permGateDone, setPermGateDone] = useState(() => {
    try { return localStorage.getItem('qa_perm_gate_done') === '1'; } catch { return false; }
  });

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

  // Exact alarms (Android 12+) — without them the adhan can be deferred.
  useEffect(() => {
    (async () => {
      try {
        const res = await AzanNative.canScheduleExactAlarms();
        if (res && res.granted === false) await AzanNative.requestExactAlarmPermission();
      } catch { /* ignore */ }
    })();
  }, []);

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
  useBackHandler(showSettings || showAdhanSheet, () => {
    if (showAdhanSheet) return setShowAdhanSheet(false);
    setShowSettings(false);
  });

  // Hardware / gesture BACK: let open screens step back first, then return to
  // the Prayer tab, and only minimise at the root.
  const tabRef = useRef(state.tab);
  tabRef.current = state.tab;
  useEffect(() => {
    const onBack = () => {
      if (runBackHandlers()) return;
      if (tabRef.current !== 'prayer') { updateState({ tab: 'prayer' }); return; }
      AzanNative.minimizeApp().catch(() => {});
    };
    window.addEventListener('hardwareBack', onBack);
    return () => window.removeEventListener('hardwareBack', onBack);
  }, []);

  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => { mainRef.current?.scrollTo({ top: 0 }); }, [state.tab]);

  // ── First launch: pick a language ─────────────────────────────────────────
  if (!state.languageSelected) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 p-8 text-white"
        style={{ background: 'linear-gradient(155deg, #059B52 0%, #047A40 42%, #026a37 100%)' }}>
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
    { id: 'prayer' as const, icon: 'mosque',  label: A('الصلاة', 'Prayer') },
    { id: 'quran'  as const, icon: 'book',    label: A('القرآن', 'Quran')  },
    { id: 'qibla'  as const, icon: 'compass', label: A('القبلة', 'Qibla')  },
  ];

  return (
    <div dir={isRTL ? 'rtl' : 'ltr'}
      className="fixed inset-0 h-full w-full overflow-hidden bg-[#02100a] flex items-center justify-center select-none">
      <div id="app" className="m360-shell app-theme-dark w-full h-full bg-[#050505] text-white overflow-hidden relative flex flex-col">
        <div className="m360-app-bg" aria-hidden="true">
          <div className="m360-aurora m360-aurora-a" />
          <div className="m360-aurora m360-aurora-b" />
          <div className="m360-aurora m360-aurora-c" />
          <div className="m360-aurora-d" />
        </div>

        {/* Header (hidden inside the Quran readers, which draw their own) */}
        {state.tab !== 'quran' && (
          <header className="relative z-[2] flex items-center justify-between px-4 flex-shrink-0"
            style={{ paddingTop: 'calc(env(safe-area-inset-top) + 10px)', paddingBottom: 10 }}>
            <div className="flex items-center gap-2">
              <span style={{ fontSize: 22 }}>📖</span>
              <span className="text-lg font-black">{A('القرآن والأذان', 'Quran & Azan')}</span>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setShowAdhanSheet(true)} aria-label={A('إعدادات الأذان', 'Adhan settings')}
                className="w-9 h-9 rounded-xl bg-white/8 border border-white/12 flex items-center justify-center cursor-pointer">
                <Icon name="bell" sz={16} col={GREEN} />
              </button>
              <button onClick={() => setShowSettings(true)} aria-label={A('الإعدادات', 'Settings')}
                className="w-9 h-9 rounded-xl bg-white/8 border border-white/12 flex items-center justify-center cursor-pointer">
                <Icon name="settings" sz={16} col="rgba(255,255,255,0.75)" />
              </button>
            </div>
          </header>
        )}

        <main ref={mainRef}
          className={`flex-1 min-h-0 relative z-[1] ${state.tab === 'quran' ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'}`}
          style={state.tab === 'quran' ? { paddingTop: 'env(safe-area-inset-top)' } : undefined}>
          <Suspense fallback={<div role="status" aria-label="Loading" className="min-h-full" />}>
            {state.tab === 'prayer' && (state.muslim?.coords
              ? <PrayerTimes state={state} onChangeState={updateState} lang={lg} />
              : <LocationGateView state={state} onChangeState={updateState} lang={lg} />)}
            {state.tab === 'quran'  && <QuranTab state={state} onChangeState={updateState} />}
            {state.tab === 'qibla'  && <Qibla state={state} onChangeState={updateState} lang={lg} />}
          </Suspense>
          <PrayerCheckIn state={state} onChangeState={updateState} />
        </main>

        {/* Bottom navigation */}
        <nav className="relative z-[50] flex pt-1 px-2 select-none flex-shrink-0 gap-1 backdrop-blur-md"
          style={{ background: 'rgba(2,16,10,0.55)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 8px)' }}>
          {tabs.map(item => {
            const active = state.tab === item.id;
            return (
              <button key={item.id} onClick={() => updateState({ tab: item.id })}
                className="flex-1 flex flex-col items-center gap-1 py-2 rounded-xl cursor-pointer"
                style={{ background: active ? 'rgba(5,155,82,0.14)' : 'transparent' }}>
                <Icon name={item.icon} sz={20} col={active ? GREEN : 'rgba(255,255,255,0.35)'} />
                <span className="text-[12px] font-black" style={{ color: active ? GREEN : 'rgba(255,255,255,0.4)' }}>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Settings sheet */}
        {showSettings && (
          <div className="absolute inset-0 z-[900] flex flex-col bg-black/70"
            onClick={(e) => { if (e.target === e.currentTarget) setShowSettings(false); }}>
            <div className="mt-auto max-h-[88%] overflow-y-auto rounded-t-3xl bg-[#111] border-t border-white/10 p-5 flex flex-col gap-5"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 24px)' }}>
              <div className="flex items-center justify-between">
                <div className="text-lg font-black">{A('الإعدادات', 'Settings')}</div>
                <button onClick={() => setShowSettings(false)} aria-label={A('إغلاق', 'Close')}
                  className="w-8 h-8 rounded-lg bg-white/8 flex items-center justify-center cursor-pointer">
                  <Icon name="x" sz={14} col="#fff" />
                </button>
              </div>

              <div>
                <div className="text-[12px] font-bold tracking-widest text-white/35 uppercase mb-2">{A('اللغة', 'LANGUAGE')}</div>
                <div className="flex gap-2">
                  {LANGUAGES.map(l => {
                    const sel = l.code === lang;
                    return (
                      <button key={l.code} onClick={() => updateState({ language: l.code })}
                        className="flex-1 py-2.5 rounded-xl text-sm font-black cursor-pointer border"
                        style={{ borderColor: sel ? GREEN : 'rgba(255,255,255,0.1)', background: sel ? 'rgba(5,155,82,0.16)' : 'transparent', color: sel ? '#fff' : 'rgba(255,255,255,0.5)' }}>
                        {l.flag} {l.native}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button onClick={() => { setShowSettings(false); setShowAdhanSheet(true); }}
                className="flex items-center gap-3 p-3 rounded-2xl bg-white/4 border border-white/10 text-left cursor-pointer">
                <span className="text-xl">🔔</span>
                <span className="flex-1">
                  <span className="block text-sm font-black" style={{ color: GREEN }}>{A('إشعارات الأذان', 'Adhan notifications')}</span>
                  <span className="block text-[12px] text-white/40">{A('الصوت · صامت · اهتزاز · تجربة', 'Sound · silent · vibrate · test')}</span>
                </span>
              </button>

              <PrayerSettings muslim={state.muslim} lang={lang} applyPrayerCfg={applyPrayerCfg} />

              <div className="text-center text-[12px] text-white/30">Quran &amp; Azan · v1.0</div>
            </div>
          </div>
        )}

        {Capacitor.isNativePlatform() && !permGateDone && !!state.muslim?.coords && (
          <MuslimPermissionGate state={state} onChangeState={updateState} lang={lg}
            onDismiss={() => {
              try { localStorage.setItem('qa_perm_gate_done', '1'); } catch { /* ignore */ }
              setPermGateDone(true);
            }} />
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
      </div>
    </div>
  );
}
