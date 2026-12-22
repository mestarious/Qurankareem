import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useBackHandler } from '../hooks/useBackHandler';
import type { AppState, MuslimState } from '../types';
import { Icon } from '../components/Icons';
import {
  computeDay, nextPrayer, PRAYER_ORDER, PRAYER_LABELS, REMINDER_PRAYERS,
  CALC_METHODS, fmtTime, fmtCountdown, withNewCoords, type PrayerKey,
} from './prayer';
import { getCurrentCoords, LocationError } from './location';
import { syncPrayerReminders, prayerReminderOn } from './reminders';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import AppBlocker from '../plugins/AzanNative';
import { startAlarmChime, stopAlarmChime, speakOffline, stopSpeak } from '../utils/audio';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
}

const GREEN = 'rgb(var(--acc))';
const RED = '#DC2626';

// Selectable adhan recitations for the prayer-time alarm. Fajr always uses the
// dedicated Fajr adhan (with Tathwīb) regardless of this pick — see reminders.ts.
const AZAN_TONES: { id: string; en: string; ar: string }[] = [
  { id: 'azan_makkah',  en: 'Makkah Adhan',  ar: 'أذان مكة' },
  { id: 'azan_madinah', en: 'Madinah Adhan', ar: 'أذان المدينة' },
];

export const PrayerTimes: React.FC<Props> = ({ state, onChangeState, lang }) => {
  const m = state.muslim || {};
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [showAzan, setShowAzan] = useState(false);
  useBackHandler(showManual || showSettings || showAzan, () => { setShowAzan(false); setShowSettings(false); setShowManual(false); });
  const [preview, setPreview] = useState<string | null>(null);
  const previewTimer = useRef<number | null>(null);
  const azanCardRef = useRef<HTMLDivElement>(null);
  const openAzanSettings = () => {
    if (!azan.enabled) patchAzan({ enabled: true });
    setShowAzan(true);
    setTimeout(() => azanCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };
  const [, force] = useState(0);
  const tick = useRef<number | null>(null);

  const patch = (p: Partial<MuslimState>) => onChangeState({ muslim: { ...m, ...p } });

  // ── Azan-alarm config helpers ──────────────────────────────────────────
  const azan = m.azanAlarm || { enabled: false, mode: 'azan' as const, tone: 'azan_makkah', prayers: {} };
  const azanMode = azan.mode || 'azan';
  const patchAzan = (p: Partial<NonNullable<MuslimState['azanAlarm']>>) =>
    patch({ azanAlarm: { enabled: azan.enabled, mode: azanMode, tone: azan.tone || 'azan_makkah', prayers: azan.prayers, ...p } });
  const stopPreview = () => {
    stopAlarmChime();
    stopSpeak();
    if (previewTimer.current) { clearTimeout(previewTimer.current); previewTimer.current = null; }
    setPreview(null);
  };
  const previewVoice = () => {
    if (preview === '__voice__') { stopPreview(); return; }
    stopPreview();
    speakOffline(lang === 'ar' ? 'حان وقت صلاة الفجر.' : "It's time to pray Fajr.");
    setPreview('__voice__');
    previewTimer.current = window.setTimeout(stopPreview, 6000);
  };
  const previewTone = (id: string) => {
    if (preview === id) { stopPreview(); return; }
    stopAlarmChime();
    startAlarmChime(id);
    setPreview(id);
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = window.setTimeout(stopPreview, 15000);
  };
  // Stop any preview when leaving the screen.
  useEffect(() => () => stopPreview(), []);

  // ── Location-gate step status (device GPS on? · app permission granted?) ──
  const [locOn, setLocOn] = useState(false);
  const [permOk, setPermOk] = useState(false);
  const refreshLocStatus = async () => {
    try {
      const s = await Geolocation.checkPermissions();
      setPermOk(s.location === 'granted' || (s as any).coarseLocation === 'granted');
    } catch { /* ignore */ }
    if (Capacitor.isNativePlatform()) {
      try { const { enabled } = await AppBlocker.isLocationEnabled(); setLocOn(!!enabled); } catch { /* ignore */ }
    }
  };
  useEffect(() => {
    refreshLocStatus();
    const onVis = () => { if (document.visibilityState === 'visible') refreshLocStatus(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render every second for the live countdown.
  useEffect(() => {
    tick.current = window.setInterval(() => force((n) => n + 1), 1000);
    return () => { if (tick.current) clearInterval(tick.current); };
  }, []);

  const day = useMemo(() => computeDay(m), [m.coords, m.calcMethod, m.madhab]);
  const np = useMemo(() => nextPrayer(m), [m.coords, m.calcMethod, m.madhab, Math.floor(Date.now() / 1000)]);

  const refreshLocation = async () => {
    setBusy(true); setErr(null);
    try {
      const c = await getCurrentCoords();
      const next = withNewCoords(m, c.lat, c.lng);
      onChangeState({ muslim: next });
      syncPrayerReminders(next, lang).catch(() => {});
    } catch (e: any) {
      const reason = e instanceof LocationError ? e.reason : 'unknown';
      const msg = reason === 'denied'
        ? (lang === 'ar'
            ? 'تم رفض إذن الموقع. فعّله من إعدادات الهاتف > التطبيقات > Quran & Azan > الأذونات، أو أدخل الإحداثيات يدوياً.'
            : 'Location permission was denied. Enable it in Settings > Apps > Quran & Azan > Permissions, or enter coordinates manually.')
        : reason === 'unavailable'
        ? (lang === 'ar'
            ? 'تأكد أن خدمة الموقع (GPS) مفعّلة في هاتفك ثم أعد المحاولة، أو أدخل الإحداثيات يدوياً.'
            : 'Turn on device Location (GPS) and retry, or enter coordinates manually.')
        : reason === 'timeout'
        ? (lang === 'ar'
            ? 'انتهت مهلة تحديد الموقع. انتقل إلى مكان مفتوح وأعد المحاولة، أو أدخل الإحداثيات يدوياً.'
            : 'Timed out getting a fix. Move to an open area and retry, or enter coordinates manually.')
        : (lang === 'ar'
            ? 'تعذّر تحديد الموقع — فعّل إذن الموقع في إعدادات الجهاز أو أدخل الإحداثيات يدوياً.'
            : 'Could not get location. Grant location permission in device Settings, or enter coordinates manually.');
      setErr(msg);
    } finally {
      setBusy(false);
      refreshLocStatus();
    }
  };

  const applyManual = () => {
    const lat = parseFloat(manualLat);
    const lng = parseFloat(manualLng);
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setErr(lang === 'ar' ? 'إحداثيات غير صالحة' : 'Invalid coordinates');
      return;
    }
    const next = withNewCoords(m, lat, lng);
    onChangeState({ muslim: next });
    syncPrayerReminders(next, lang).catch(() => {});
    setShowManual(false);
    setErr(null);
  };

  // Keep OS reminders in sync when method/madhab/coords/toggles change.
  useEffect(() => { if (m.coords) syncPrayerReminders(m, lang).catch(() => {}); },
    [m.coords, m.calcMethod, m.madhab, JSON.stringify(m.reminders), JSON.stringify(m.azanAlarm)]);

  const toggleReminder = (k: PrayerKey) =>
    patch({ reminders: { ...(m.reminders || {}), [k]: !prayerReminderOn(m, k) } });

  // No location yet → there's nothing to show here. Location is set from the
  // Home tab's GPS button, so bounce straight there instead of showing a gate.
  useEffect(() => {
    if (!m.coords) onChangeState({ tab: 'profile' } as any);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.coords]);
  if (!m.coords) return null;

  return (
    <div style={{ padding: '8px 14px 24px' }}>
      {/* Next prayer hero */}
      {np && (
        <div className="on-solid" style={{ background: `linear-gradient(150deg, ${GREEN} 0%, rgb(var(--acc-d)) 100%)`,
          borderRadius: 20, padding: '18px 20px', marginBottom: 16, color: 'rgb(var(--fg))' }}>
          <div style={{ fontSize: 12, fontWeight: 700, opacity: .85, letterSpacing: 1, textTransform: 'uppercase' }}>
            {lang === 'ar' ? 'الصلاة القادمة' : 'Next Prayer'}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 }}>
            <div style={{ fontSize: 30, fontWeight: 900 }}>
              {lang === 'ar' ? PRAYER_LABELS[np.key].ar : PRAYER_LABELS[np.key].en}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{fmtTime(np.at, lang, m.coords?.tz)}</div>
          </div>
          <div style={{ marginTop: 6, fontSize: 14, fontWeight: 700, opacity: .95 }}>
            {lang === 'ar' ? 'بعد' : 'in'} {fmtCountdown(np.msUntil)}
          </div>

          {/* Animated Azan-alarm shortcut — customize the adhan/voice right from
              the Next Prayer window instead of scrolling to the settings below. */}
          {Capacitor.isNativePlatform() && (
            <button onClick={openAzanSettings} className="azan-hero-pulse"
              style={{ marginTop: 14, width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                background: 'rgba(var(--fg),.16)', border: '1px solid rgba(var(--fg),.4)', borderRadius: 14,
                padding: '11px 13px', cursor: 'pointer', color: 'rgb(var(--fg))' }}>
              <span className="azan-hero-bell" style={{ fontSize: 20, lineHeight: 1 }}>🕌</span>
              <div style={{ flex: 1, textAlign: lang === 'ar' ? 'right' : 'left' }}>
                <div style={{ fontSize: 13, fontWeight: 900 }}>
                  {lang === 'ar' ? 'أذان عند وقت الصلاة' : 'Azan at prayer time'}
                </div>
                <div style={{ fontSize: 12, opacity: .92, fontWeight: 700, marginTop: 1 }}>
                  {azan.enabled
                    ? (azanMode === 'voice'
                        ? (lang === 'ar' ? '🗣️ تذكير صوتي • مفعّل — اضغط للتخصيص' : '🗣️ Voice reminder • ON — tap to customize')
                        : (lang === 'ar' ? '🕌 أذان كامل • مفعّل — اضغط للتخصيص' : '🕌 Full Azan • ON — tap to customize'))
                    : (lang === 'ar' ? 'اضغط للتفعيل والتخصيص' : 'Tap to enable & customize')}
                </div>
              </div>
              <span style={{ fontSize: 18, fontWeight: 900, opacity: .9 }}>›</span>
            </button>
          )}
        </div>
      )}

      {/* Times list */}
      <div style={{ background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.07)', borderRadius: 18, overflow: 'hidden' }}>
        {PRAYER_ORDER.map((k) => {
          const isNext = np?.key === k;
          const isCurrent = np?.currentKey === k;
          return (
            <div key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '13px 16px', borderBottom: '1px solid rgba(var(--fg),.05)',
              background: isNext ? 'rgba(var(--acc),.14)' : isCurrent ? 'rgba(var(--fg),.03)' : 'transparent' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {k !== 'sunrise' && (
                  <button onClick={() => toggleReminder(k)} title={lang === 'ar' ? 'تذكير' : 'reminder'}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, opacity: prayerReminderOn(m, k) ? 1 : .3 }}>
                    <Icon name="bell" sz={16} col={prayerReminderOn(m, k) ? GREEN : 'rgba(var(--fg),.5)'} />
                  </button>
                )}
                {k === 'sunrise' && <span style={{ width: 20 }} />}
                <span style={{ color: isNext ? 'rgb(var(--fg))' : 'rgba(var(--fg),.85)', fontWeight: isNext ? 800 : 600, fontSize: 15 }}>
                  {lang === 'ar' ? PRAYER_LABELS[k].ar : PRAYER_LABELS[k].en}
                </span>
              </div>
              <span style={{ color: isNext ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.7)', fontWeight: 700, fontSize: 15 }}>
                {day ? fmtTime(day.times[k], lang, m.coords?.tz) : '—'}
              </span>
            </div>
          );
        })}
      </div>

      {/* Suhoor / Iftar */}
      {day && (
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <InfoPill label={lang === 'ar' ? 'السحور ينتهي' : 'Suhoor ends'} value={fmtTime(day.suhoorEnds, lang, m.coords?.tz)} />
          <InfoPill label={lang === 'ar' ? 'الإفطار' : 'Iftar'} value={fmtTime(day.iftar, lang, m.coords?.tz)} />
        </div>
      )}

      {/* Settings toggle */}
      <button onClick={() => setShowSettings((s) => !s)}
        style={{ marginTop: 16, width: '100%', background: 'rgb(var(--card))', color: 'rgba(var(--fg),.8)',
          border: '1px solid rgba(var(--fg),.08)', borderRadius: 14, padding: '11px', fontSize: 13, fontWeight: 700,
          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Icon name="settings" sz={15} col="rgba(var(--fg),.8)" />
        {lang === 'ar' ? 'طريقة الحساب والمذهب' : 'Calculation method & madhab'}
      </button>

      {showSettings && (
        <div style={{ marginTop: 12, background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.07)', borderRadius: 16, padding: 14 }}>
          <label style={{ fontSize: 12, fontWeight: 700, color: 'rgba(var(--fg),.6)' }}>
            {lang === 'ar' ? 'طريقة الحساب' : 'Calculation method'}
          </label>
          <select value={m.calcMethod || 'UmmAlQura'}
            onChange={(e) => patch({ calcMethod: e.target.value, calcMethodAuto: false })}
            style={{ width: '100%', marginTop: 6, background: 'rgb(var(--panel))', color: 'rgb(var(--fg))', border: '1px solid rgba(var(--fg),.12)',
              borderRadius: 10, padding: '10px', fontSize: 14 }}>
            {CALC_METHODS.map((cm) => <option key={cm.key} value={cm.key}>{cm.label}</option>)}
          </select>

          <div style={{ marginTop: 14, fontSize: 12, fontWeight: 700, color: 'rgba(var(--fg),.6)' }}>
            {lang === 'ar' ? 'مذهب العصر' : 'Asr madhab'}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            {(['shafi', 'hanafi'] as const).map((md) => (
              <button key={md} onClick={() => patch({ madhab: md, calcMethodAuto: false })}
                style={{ flex: 1, padding: '10px', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  border: '1px solid ' + (m.madhab === md ? GREEN : 'rgba(var(--fg),.12)'),
                  background: m.madhab === md ? 'rgba(var(--acc),.18)' : 'transparent',
                  color: m.madhab === md ? 'rgb(var(--fg))' : 'rgba(var(--fg),.7)' }}>
                {md === 'shafi' ? (lang === 'ar' ? 'شافعي/مالكي/حنبلي' : 'Shafi / Maliki / Hanbali') : (lang === 'ar' ? 'حنفي' : 'Hanafi')}
              </button>
            ))}
          </div>

          <button onClick={refreshLocation} disabled={busy}
            style={{ marginTop: 14, width: '100%', background: 'transparent', color: 'rgb(var(--acc2))', border: `1px solid ${GREEN}`,
              borderRadius: 10, padding: '10px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
            {busy ? '…' : (lang === 'ar' ? 'تحديث الموقع' : 'Update location')}
          </button>
        </div>
      )}

      {/* ── Azan Alarm (native only) ─────────────────────────────── */}
      {Capacitor.isNativePlatform() && (
        <div ref={azanCardRef} style={{ scrollMarginTop: 12 }}>
          <button onClick={() => setShowAzan((s) => !s)}
            style={{ marginTop: 10, width: '100%', background: azan.enabled ? 'rgba(var(--acc),.14)' : 'rgb(var(--card))',
              color: azan.enabled ? 'rgb(var(--fg))' : 'rgba(var(--fg),.8)',
              border: '1px solid ' + (azan.enabled ? GREEN : 'rgba(var(--fg),.08)'), borderRadius: 14, padding: '11px',
              fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <span style={{ fontSize: 15 }}>🕌</span>
            {lang === 'ar' ? 'أذان عند وقت الصلاة' : 'Azan alarm at prayer time'}
            {azan.enabled && <span style={{ fontSize: 12, color: 'rgb(var(--acc2))', fontWeight: 900 }}>● {lang === 'ar' ? 'مفعّل' : 'ON'}</span>}
          </button>

          {showAzan && (
            <div style={{ marginTop: 12, background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.07)', borderRadius: 16, padding: 14 }}>
              {/* Master switch */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'rgb(var(--fg))' }}>
                    {lang === 'ar' ? 'تشغيل الأذان' : 'Play Azan at prayer time'}
                  </div>
                  <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 2 }}>
                    {azanMode === 'voice'
                      ? (lang === 'ar' ? 'تذكير صوتي قصير عند دخول كل وقت' : 'A short spoken reminder at each prayer time')
                      : (lang === 'ar' ? 'ينبّهك بالأذان كاملاً عند دخول الوقت' : 'A full adhan rings when each prayer enters')}
                  </div>
                </div>
                <button onClick={() => patchAzan({ enabled: !azan.enabled })}
                  style={{ width: 46, height: 27, borderRadius: 20, border: 'none', cursor: 'pointer', flexShrink: 0, position: 'relative',
                    background: azan.enabled ? GREEN : 'rgba(var(--fg),.15)', transition: 'background .2s' }}>
                  <span style={{ position: 'absolute', top: 3, left: azan.enabled ? 22 : 3, width: 21, height: 21, borderRadius: '50%',
                    background: '#fff', transition: 'left .2s' }} />
                </button>
              </div>

              {azan.enabled && (
                <>
                  {/* Mode: full adhan vs a short spoken reminder */}
                  <div style={{ marginTop: 14, display: 'flex', gap: 6, background: 'rgb(var(--card))', borderRadius: 12, padding: 4 }}>
                    {([
                      { id: 'azan',  en: 'Full Azan',      ar: 'أذان كامل' },
                      { id: 'voice', en: 'Voice reminder', ar: 'تذكير صوتي' },
                    ] as const).map((opt) => {
                      const on = azanMode === opt.id;
                      return (
                        <button key={opt.id} onClick={() => { stopPreview(); patchAzan({ mode: opt.id }); }}
                          style={{ flex: 1, padding: '8px', borderRadius: 9, fontSize: 12.5, fontWeight: 800, cursor: 'pointer', border: 'none',
                            background: on ? GREEN : 'transparent', color: on ? '#fff' : 'rgba(var(--fg),.6)' }}>
                          {opt.id === 'azan' ? '🕌 ' : '🗣️ '}{lang === 'ar' ? opt.ar : opt.en}
                        </button>
                      );
                    })}
                  </div>

                  {azanMode === 'azan' && (
                  <>
                  {/* Tone picker */}
                  <div style={{ marginTop: 14, fontSize: 12, fontWeight: 700, color: 'rgba(var(--fg),.6)' }}>
                    {lang === 'ar' ? 'اختر الأذان' : 'Adhan recitation'}
                  </div>
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {AZAN_TONES.map((t) => {
                      const sel = (azan.tone || 'azan_makkah') === t.id;
                      return (
                        <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <button onClick={() => patchAzan({ tone: t.id })}
                            style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', cursor: 'pointer',
                              background: sel ? 'rgba(var(--acc),.18)' : 'rgb(var(--card))',
                              border: '1px solid ' + (sel ? GREEN : 'rgba(var(--fg),.1)'), borderRadius: 10, padding: '9px 11px' }}>
                            <span style={{ width: 16, height: 16, borderRadius: '50%', flexShrink: 0,
                              border: '2px solid ' + (sel ? GREEN : 'rgba(var(--fg),.3)'),
                              background: sel ? GREEN : 'transparent', boxShadow: sel ? 'inset 0 0 0 2px rgb(var(--panel))' : 'none' }} />
                            <span style={{ fontSize: 13, fontWeight: 700, color: sel ? 'rgb(var(--fg))' : 'rgba(var(--fg),.7)' }}>
                              {lang === 'ar' ? t.ar : t.en}
                            </span>
                          </button>
                          <button onClick={() => previewTone(t.id)}
                            style={{ width: 38, height: 38, borderRadius: 10, flexShrink: 0, cursor: 'pointer',
                              background: preview === t.id ? GREEN : 'rgba(var(--fg),.06)',
                              border: '1px solid ' + (preview === t.id ? GREEN : 'rgba(var(--fg),.12)'),
                              color: 'rgb(var(--fg))', fontSize: 14 }}>
                            {preview === t.id ? '⏸' : '▶'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 6 }}>
                    {lang === 'ar' ? 'الفجر يستخدم أذان الفجر دائماً (مع التثويب).' : 'Fajr always uses the Fajr adhan (with Tathwīb).'}
                  </div>
                  </>
                  )}

                  {azanMode === 'voice' && (
                    <div style={{ marginTop: 14, background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.08)', borderRadius: 12, padding: 12 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'rgba(var(--fg),.8)', lineHeight: 1.5 }}>
                        {lang === 'ar'
                          ? 'صوت لطيف يقول «حان وقت صلاة الفجر» عند دخول كل صلاة — بدل الأذان الكامل.'
                          : 'A gentle voice says “It’s time to pray — Fajr” at each prayer time, instead of the full adhan.'}
                      </div>
                      <button onClick={previewVoice}
                        style={{ marginTop: 10, width: '100%', padding: '10px', borderRadius: 10, cursor: 'pointer',
                          background: preview === '__voice__' ? GREEN : 'rgba(var(--acc),.15)',
                          border: '1px solid ' + GREEN, color: 'rgb(var(--fg))', fontSize: 13, fontWeight: 700 }}>
                        {preview === '__voice__'
                          ? (lang === 'ar' ? '⏸ إيقاف' : '⏸ Stop')
                          : (lang === 'ar' ? '▶ استماع للتذكير الصوتي' : '▶ Preview voice')}
                      </button>
                    </div>
                  )}

                  {/* Per-prayer toggles */}
                  <div style={{ marginTop: 14, fontSize: 12, fontWeight: 700, color: 'rgba(var(--fg),.6)' }}>
                    {lang === 'ar' ? 'صلوات الأذان' : 'Ring for these prayers'}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {REMINDER_PRAYERS.map((k) => {
                      const on = prayerReminderOn(m, k);
                      // Must write `reminders` — the field the scheduler reads.
                      // Writing only azanAlarm.prayers left this toggle inert.
                      const toggle = () => {
                        patch({ reminders: { ...(m.reminders || {}), [k]: !on } });
                        patchAzan({ prayers: { ...((azan.prayers as Record<string, boolean>) || {}), [k]: !on } });
                      };
                      return (
                        <button key={k} onClick={toggle}
                          style={{ padding: '7px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                            border: '1px solid ' + (on ? GREEN : 'rgba(var(--fg),.12)'),
                            background: on ? 'rgba(var(--acc),.18)' : 'transparent',
                            color: on ? 'rgb(var(--fg))' : 'rgba(var(--fg),.6)' }}>
                          {on ? '🔔 ' : '🔕 '}{PRAYER_LABELS[k][lang === 'ar' ? 'ar' : 'en']}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <p style={{ textAlign: 'center', color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 14 }}>
        {lang === 'ar' ? 'يعمل بلا إنترنت • محسوب محلياً' : 'Works offline • computed on-device'}
      </p>
    </div>
  );
};

const InfoPill: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div style={{ flex: 1, background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),.07)',
    borderRadius: 14, padding: '11px 14px' }}>
    <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 16, color: 'rgb(var(--fg))', fontWeight: 800, marginTop: 2 }}>{value}</div>
  </div>
);
