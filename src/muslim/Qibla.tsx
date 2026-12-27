import React, { useEffect, useRef, useState } from 'react';
import type { AppState } from '../types';
import { qiblaDirection, withNewCoords } from './prayer';
import { getCurrentCoords, LocationError, type LocationFailReason } from './location';
import { CitySearch } from './CitySearch';
import { syncPrayerReminders } from './reminders';
import AppBlocker from '../plugins/AzanNative';
import { Capacitor } from '@capacitor/core';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
}

const GREEN = 'rgb(var(--acc))';
const GOLD  = 'rgb(var(--gold))';

// Compass size
const SIZE = 260;
const R    = SIZE / 2; // 130 — compass radius

// Screen rotation offset (0 on a portrait-locked app; kept for web robustness).
function screenAngle(): number {
  try {
    const so = (screen as any).orientation;
    if (so && typeof so.angle === 'number') return so.angle;
    if (typeof (window as any).orientation === 'number') return (window as any).orientation;
  } catch { /* ignore */ }
  return 0;
}

export const Qibla: React.FC<Props> = ({ state, onChangeState, lang }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const m = state.muslim || {};
  const [heading, setHeading] = useState<number | null>(null);
  const [needsPerm, setNeedsPerm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locErr, setLocErr] = useState<LocationFailReason | null>(null);
  const qibla = qiblaDirection(m);

  // Once we've received a true-north (absolute / iOS compass) reading, never let
  // a relative `deviceorientation` reading overwrite it — relative alpha is
  // measured from an arbitrary start, not North, and makes the compass drift.
  const hasAbsolute = useRef(false);

  const onOrient = useRef((e: DeviceOrientationEvent) => {
    const anyE = e as any;
    let h: number | null = null;

    if (typeof anyE.webkitCompassHeading === 'number' && !isNaN(anyE.webkitCompassHeading)) {
      // iOS Safari / WKWebView — already a true compass heading (0 = N, clockwise).
      h = anyE.webkitCompassHeading;
      hasAbsolute.current = true;
    } else if (e.alpha != null && (e.absolute === true || e.type === 'deviceorientationabsolute')) {
      // Android absolute — alpha is measured counter-clockwise from magnetic North.
      h = (360 - e.alpha + screenAngle()) % 360;
      hasAbsolute.current = true;
    } else if (e.alpha != null && !hasAbsolute.current) {
      // Last-resort relative reading (no magnetometer / absolute unsupported).
      // Only used until a real absolute reading arrives, so it can't clobber it.
      h = (360 - e.alpha + screenAngle()) % 360;
    }

    if (h != null && !isNaN(h)) setHeading((h + 360) % 360);
  });

  const save = (lat: number, lng: number, tz?: string, place?: string) => {
    const next = withNewCoords(m, lat, lng, tz, place);
    onChangeState({ muslim: next });
    syncPrayerReminders(next, lang).catch(() => {});
  };

  const fetchLocation = async () => {
    if (m.coords) return;
    setLocErr(null);
    try {
      const c = await getCurrentCoords();
      save(c.lat, c.lng);
    } catch (e: any) {
      setLocErr(e instanceof LocationError ? e.reason : 'unknown');
    }
  };

  const start = async () => {
    setBusy(true);
    await fetchLocation();
    const DOE: any = (window as any).DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === 'function') {
      try {
        const res = await DOE.requestPermission();
        if (res !== 'granted') { setNeedsPerm(true); setBusy(false); return; }
      } catch { setNeedsPerm(true); setBusy(false); return; }
    }
    window.addEventListener('deviceorientationabsolute', onOrient.current as any, true);
    window.addEventListener('deviceorientation', onOrient.current as any, true);
    setBusy(false);
  };

  useEffect(() => {
    window.addEventListener('deviceorientationabsolute', onOrient.current as any, true);
    window.addEventListener('deviceorientation', onOrient.current as any, true);
    fetchLocation();
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrient.current as any, true);
      window.removeEventListener('deviceorientation', onOrient.current as any, true);
    };
  }, []);

  // needle = degrees clockwise you need to turn to face Qibla.
  // 0° → already facing Qibla (Ka'ba at 12 o'clock).
  const needle  = qibla != null && heading != null ? (qibla - heading + 360) % 360 : qibla ?? 0;
  const aligned = heading != null && qibla != null && Math.abs(((needle + 180) % 360) - 180) < 5;

  // Shortest-path angle and direction for the text label.
  const shortAngle = Math.round(Math.abs(((needle + 180) % 360) - 180));
  const turnRight  = ((needle + 360) % 360) <= 180;

  const arrowColor = aligned ? GOLD : GREEN;
  const arrowAt = (a: number) => `rgba(var(--${aligned ? 'gold' : 'acc'}),${a})`;

  return (
    <div style={{ padding: '14px 18px 28px', textAlign: 'center', overflowY: 'auto' }}>

      {/* Subtitle */}
      <p style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, margin: '0 0 20px', lineHeight: 1.5 }}>
        {qibla != null
          ? `${A('اتجاه القبلة', 'Qibla')} ${Math.round(qibla)}° ${A('من الشمال', 'from North')}`
          : A('حدّد موقعك أولاً', 'Set your location first')}
      </p>

      {/* ── Compass dial ── */}
      <div style={{ position: 'relative', width: SIZE, height: SIZE, margin: '0 auto' }}>

        {/* Outer ring */}
        <div style={{
          position: 'absolute', inset: 0, borderRadius: '50%',
          border: `2px solid ${aligned ? 'rgba(var(--gold),0.38)' : 'rgba(var(--fg),.15)'}`,
          background: aligned
            ? `radial-gradient(circle, rgba(var(--gold),0.04) 0%, transparent 70%)`
            : 'radial-gradient(circle, rgba(var(--acc),.07) 0%, transparent 70%)',
          transition: 'border-color .4s, background .4s',
          boxShadow: aligned ? `0 0 30px rgba(var(--gold),0.15)` : 'none',
        }} />

        {/* ── Rotating compass face ──
             The whole layer counter-rotates by the phone heading so N always
             points at true North, E at East, etc. Each glyph then rotates back
             by +heading so the letters stay upright and readable. */}
        <div style={{
          position: 'absolute', inset: 0,
          transform: `rotate(${heading != null ? -heading : 0}deg)`,
          transition: heading != null ? 'transform .15s linear' : 'none',
        }}>
          {/* Tick marks × 12 */}
          {Array.from({ length: 12 }, (_, i) => {
            const major = i % 3 === 0;
            return (
              <div key={i} style={{
                position: 'absolute', left: '50%',
                top: major ? 10 : 14,
                transformOrigin: `0 ${R - (major ? 10 : 14)}px`,
                transform: `translateX(-50%) rotate(${i * 30}deg)`,
                width: major ? 2 : 1,
                height: major ? 12 : 8,
                background: major ? 'rgba(var(--fg),.45)' : 'rgba(var(--fg),.18)',
                borderRadius: 1,
              }} />
            );
          })}
          {[
            { label: 'N', col: GREEN, top: 24, left: R - 5 },
            { label: 'E', col: 'rgba(var(--fg),.6)', top: R - 8, left: SIZE - 36 },
            { label: 'S', col: 'rgba(var(--fg),.6)', top: SIZE - 42, left: R - 6 },
            { label: 'W', col: 'rgba(var(--fg),.6)', top: R - 8, left: 26 },
          ].map(c => (
            <span key={c.label} style={{
              position: 'absolute', top: c.top, left: c.left,
              fontSize: 12, fontWeight: 900, color: c.col,
              display: 'inline-block',
              transform: `rotate(${heading != null ? heading : 0}deg)`,
              transition: heading != null ? 'transform .15s linear' : 'none',
            }}>{c.label}</span>
          ))}
        </div>

        {/* ── Fixed "facing" notch at 12 o'clock ──
             Marks the direction the top of the phone points. Turn your body
             until the Qibla needle below swings up into this notch. */}
        <div style={{
          position: 'absolute', left: '50%', top: -2,
          transform: 'translateX(-50%)',
          width: 0, height: 0,
          borderLeft: '7px solid transparent',
          borderRight: '7px solid transparent',
          borderTop: `11px solid ${aligned ? GOLD : 'rgba(var(--fg),.55)'}`,
          transition: 'border-top-color .4s',
        }} />

        {/* ── Qibla needle — rotates to point AT the Ka'ba ──
             `needle` = the Qibla bearing relative to the phone's top edge, so
             the arrow literally points toward Makkah. When it swings up to the
             notch (needle ≈ 0) you are facing the Qibla and it turns gold. */}
        <div style={{
          position: 'absolute', left: '50%', top: '50%',
          transform: `translate(-50%, -50%) rotate(${needle}deg)`,
          transition: heading != null ? 'transform .15s linear' : 'none',
          width: 0, height: 0,
          opacity: qibla != null ? 1 : 0.4,
        }}>
          {/* Needle shaft (points outward toward Qibla) */}
          <div style={{
            position: 'absolute',
            left: -2, top: -(R - 42),
            width: 4, height: R - 60,
            background: `linear-gradient(to top, transparent, ${arrowAt(.67)}, ${arrowColor})`,
            borderRadius: '3px 3px 0 0',
          }} />
          {/* Ka'ba at the tip — this is the Qibla */}
          <div style={{
            position: 'absolute',
            left: -15, top: -(R - 14),
            fontSize: 26,
            filter: aligned
              ? `drop-shadow(0 0 12px ${GOLD}) drop-shadow(0 0 6px ${GOLD})`
              : `drop-shadow(0 0 4px rgba(var(--acc),0.5))`,
            transition: 'filter .4s',
          }}>
            🕋
          </div>
          {/* Faint tail so the needle reads as a full pointer */}
          <div style={{
            position: 'absolute',
            left: -1.5, top: 6,
            width: 3, height: R - 78,
            background: `linear-gradient(to bottom, ${arrowAt(.33)}, transparent)`,
            borderRadius: '0 0 3px 3px',
          }} />
        </div>

        {/* Center dot */}
        <div style={{
          position: 'absolute', left: '50%', top: '50%',
          transform: 'translate(-50%, -50%)',
          width: 14, height: 14, borderRadius: '50%',
          background: arrowColor,
          boxShadow: `0 0 10px ${arrowAt(.5)}`,
          transition: 'background .4s, box-shadow .4s',
        }} />

        {/* Degree readout inside compass */}
        {qibla != null && heading != null && (
          <div style={{
            position: 'absolute', left: '50%', top: '58%',
            transform: 'translateX(-50%)',
            fontSize: aligned ? 16 : 22,
            fontWeight: 900,
            color: aligned ? GOLD : 'rgb(var(--fg))',
            letterSpacing: -.5,
            transition: 'color .4s, font-size .2s',
          }}>
            {aligned ? A('✓ قبلة', '✓ 0°') : `${shortAngle}°`}
          </div>
        )}
      </div>

      {/* Status + CTA */}
      <div style={{ marginTop: 24 }}>
        {qibla == null ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <CitySearch lang={lang} onPick={save} />
            <button onClick={start} disabled={busy}
              style={{ background: GREEN, color: '#fff', fontWeight: 800, border: 'none', borderRadius: 14,
                padding: '13px 26px', fontSize: 15, cursor: 'pointer', opacity: busy ? .6 : 1 }}>
              {busy ? '…' : A('📍 استخدم موقع الهاتف', '📍 Use my location')}
            </button>
            {locErr && (
              <p style={{ color: 'rgb(var(--bad))', fontSize: 12, margin: 0, lineHeight: 1.5 }}>
                {locErr === 'denied'
                  ? A('تم رفض إذن الموقع. فعّله من إعدادات الهاتف > التطبيقات > Quran & Azan > الأذونات.',
                      'Location permission denied. Enable it in Settings > Apps > Quran & Azan > Permissions.')
                  : locErr === 'unavailable'
                  ? A('فعّل خدمة الموقع (GPS) في هاتفك ثم أعد المحاولة.',
                      'Turn on device Location (GPS), then retry.')
                  : locErr === 'timeout'
                  ? A('انتهت مهلة تحديد الموقع. انتقل لمكان مفتوح وأعد المحاولة.',
                      'Timed out. Move to an open area and retry.')
                  : A('تعذّر تحديد الموقع — فعّل الموقع وأعد المحاولة.',
                      'Could not get location. Enable location and retry.')}
              </p>
            )}
            {locErr && Capacitor.isNativePlatform() && (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button onClick={() => AppBlocker.openLocationSettings().catch(() => {})}
                  style={{ background: GREEN, color: '#fff', fontWeight: 800, border: 'none', borderRadius: 12,
                    padding: '9px 15px', fontSize: 13, cursor: 'pointer' }}>
                  {A('📍 تشغيل الموقع (GPS)', '📍 Turn on Location')}
                </button>
                <button onClick={() => AppBlocker.openAppSettings().catch(() => {})}
                  style={{ background: 'rgba(var(--fg),.06)', color: 'rgb(var(--fg))', fontWeight: 800,
                    border: '1px solid rgba(var(--fg),.15)', borderRadius: 12, padding: '9px 15px', fontSize: 13, cursor: 'pointer' }}>
                  {A('⚙️ إذن التطبيق', '⚙️ App permission')}
                </button>
              </div>
            )}
          </div>
        ) : heading == null ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <p style={{ color: 'rgba(var(--fg),0.6)', fontSize: 13, margin: 0 }}>
              {A('فعّل البوصلة لرؤية الاتجاه في الوقت الفعلي', 'Enable compass for live direction')}
            </p>
            <button onClick={start} disabled={busy}
              style={{ background: GREEN, color: '#fff', fontWeight: 800, border: 'none', borderRadius: 14,
                padding: '13px 26px', fontSize: 15, cursor: 'pointer', opacity: busy ? .6 : 1 }}>
              {busy ? '…' : A('تفعيل البوصلة', 'Enable Compass')}
            </button>
          </div>
        ) : aligned ? (
          <div style={{ color: GOLD, fontWeight: 900, fontSize: 18, lineHeight: 1.5 }}>
            {A('أنت تواجه القبلة — استقم وصلّ', 'You are facing the Qibla — align and pray')}
          </div>
        ) : (
          <div style={{ color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 16 }}>
            {turnRight
              ? A(`↻ استدر ${shortAngle}° يميناً`, `↻ Turn ${shortAngle}° right`)
              : A(`↺ استدر ${shortAngle}° يساراً`, `↺ Turn ${shortAngle}° left`)}
          </div>
        )}
      </div>

      {needsPerm && (
        <p style={{ color: 'rgb(var(--bad))', fontSize: 12, marginTop: 14 }}>
          {A('الرجاء السماح بالوصول إلى بوصلة الجهاز.', 'Please allow motion & orientation access.')}
        </p>
      )}

      <p style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 20, lineHeight: 1.6 }}>
        {A('حرّك الهاتف على شكل رقم 8 لمعايرة البوصلة', 'Move your phone in a figure-8 to calibrate the compass')}
      </p>
    </div>
  );
};
