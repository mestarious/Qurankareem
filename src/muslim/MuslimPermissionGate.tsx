import React, { useState, useEffect, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import AppBlocker from '../plugins/AzanNative';
import { getCurrentCoords, LocationError } from './location';
import { syncPrayerReminders } from './reminders';
import type { AppState } from '../types';

const GREEN = '#059B52';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  onDismiss: () => void; // called when all alarm perms OK + location set/skipped
}

export const MuslimPermissionGate: React.FC<Props> = ({ state, onChangeState, lang, onDismiss }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const m = state.muslim || {};

  // ── Alarm permission states ──────────────────────────────────────────────
  const [perms, setPerms] = useState({ notif: false, exact: false, battery: false });
  const [permsChecked, setPermsChecked] = useState(false);
  const [autostartAck, setAutostartAck] = useState(() => {
    try { return localStorage.getItem('muslim_autostart_ack') === '1'; } catch { return false; }
  });
  const ackAutostart = () => {
    try { localStorage.setItem('muslim_autostart_ack', '1'); } catch {}
    setAutostartAck(true);
  };

  // ── Location state ────────────────────────────────────────────────────────
  const [locBusy, setLocBusy] = useState(false);
  const [locErr, setLocErr] = useState<string | null>(null);
  const [locDiag, setLocDiag] = useState<string | null>(null);
  const [locSkipped, setLocSkipped] = useState(false);

  const hasCoords = !!m.coords;
  const locOk = hasCoords || locSkipped;

  const checkPerms = useCallback(async () => {
    try {
      const [p, exact] = await Promise.all([
        AppBlocker.checkPermissions(),
        AppBlocker.canScheduleExactAlarms(),
      ]);
      setPerms({ notif: p.notifications, exact: exact.granted, battery: p.batteryOptimized });
    } catch {}
    setPermsChecked(true);
  }, []);

  useEffect(() => {
    checkPerms();
    const onVisible = () => { if (!document.hidden) checkPerms(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [checkPerms]);

  // Auto-dismiss when everything is done
  const alarmPermsOk = perms.notif && perms.exact && perms.battery;
  useEffect(() => {
    if (permsChecked && alarmPermsOk && autostartAck && locOk) {
      onDismiss();
    }
  }, [permsChecked, alarmPermsOk, autostartAck, locOk, onDismiss]);

  const tryGetLocation = async () => {
    setLocBusy(true); setLocErr(null); setLocDiag(null);
    try {
      const c = await getCurrentCoords();
      const next = { ...m, coords: { lat: c.lat, lng: c.lng, ts: Date.now() } };
      onChangeState({ muslim: next });
      syncPrayerReminders(next, lang).catch(() => {});
    } catch (e: any) {
      setLocDiag(e instanceof LocationError ? e.details : String(e?.message || e));
      const reason = e instanceof LocationError ? e.reason : 'unknown';
      setLocErr(
        reason === 'denied'
          ? A('تم رفض إذن الموقع. اضغط «فتح إعدادات الموقع» أدناه.', 'Permission denied. Tap "Open Location Settings" below.')
          : A('تعذّر الحصول على الموقع. شغّل الـ GPS ثم أعد المحاولة.', 'Could not get a fix. Turn on GPS and retry.'),
      );
    } finally {
      setLocBusy(false);
    }
  };

  const items = [
    {
      id: 'notif', icon: '🔔', col: '#3B82F6', done: perms.notif,
      title: A('الإشعارات', 'Notifications'),
      why: A('بدونها لا تصلك تنبيهات أوقات الصلاة ولا الأذان.', 'Without this you won\'t receive prayer time alerts or adhan reminders.'),
      fix: async () => { try { await AppBlocker.requestNotificationPermission(); } catch {} setTimeout(checkPerms, 1200); },
    },
    {
      id: 'exact', icon: '⏰', col: '#8B5CF6', done: perms.exact,
      title: A('التنبيه الدقيق', 'Exact Alarm'),
      why: A('بدونه قد يتأخر تنبيه الصلاة أو يُحذف في وضع توفير الطاقة.', 'Without it prayer alerts can be delayed or silently dropped.'),
      fix: async () => { try { await AppBlocker.requestExactAlarmPermission(); } catch {} setTimeout(checkPerms, 1500); },
    },
    {
      id: 'battery', icon: '🔋', col: GREEN, done: perms.battery,
      title: A('بدون تقييد بطارية', 'Battery Unrestricted'),
      why: A('توفير الطاقة يوقف تنبيهات الصلاة الخلفية فلا تصلك.', 'Power-saving shuts down background prayer alerts so they never arrive.'),
      fix: async () => { try { await AppBlocker.openBatterySettings(); } catch {} setTimeout(checkPerms, 1500); },
    },
    {
      id: 'autostart', icon: '🚀', col: '#FAC775', done: autostartAck,
      title: A('التشغيل التلقائي', 'Auto-start'),
      why: A('يسمح للتطبيق ببدء نفسه وإرسال تنبيهات الصلاة حتى بعد إغلاقه.', 'Lets the app launch itself and send prayer alerts even after it\'s closed.'),
      fix: async () => { try { await AppBlocker.openAutoStartSettings(); } catch {} ackAutostart(); },
    },
    {
      id: 'location', icon: '📍', col: '#F59E0B', done: hasCoords,
      title: A('الموقع', 'Location'),
      why: A('لحساب مواقيت الصلاة واتجاه القبلة بدقة.', 'Required for accurate prayer times and Qibla direction.'),
      fix: tryGetLocation,
    },
  ];

  const remaining = items.filter(i => !i.done).length;

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 1000, background: '#050505', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{ padding: '40px 24px 16px', textAlign: 'center', flexShrink: 0 }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>🕌</div>
        <div style={{ color: '#fff', fontWeight: 900, fontSize: 20, marginBottom: 6 }}>
          {A('فعّل الخدمات أولاً', 'Finish Quran & Azan setup')}
        </div>
        <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12, lineHeight: 1.6, maxWidth: 300, margin: '0 auto' }}>
          {A('لن تعمل تنبيهات الصلاة حتى تُفعّل كل وظيفة بالأسفل.',
             'Prayer alerts will NOT work until every function below is ON.')}
        </div>
      </div>

      {/* Permission rows */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 16px 8px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {items.map((it) => (
          <div key={it.id} style={{
            borderRadius: 18, padding: 16, display: 'flex', alignItems: 'center', gap: 12,
            background: it.done ? 'rgba(29,158,117,0.08)' : `${it.col}0d`,
            border: `1px solid ${it.done ? 'rgba(29,158,117,0.3)' : `${it.col}33`}`,
          }}>
            <div style={{
              width: 44, height: 44, borderRadius: 16, display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: 22, flexShrink: 0,
              background: `${it.col}1a`, border: `1px solid ${it.col}33`,
            }}>{it.icon}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 900, fontSize: 13, color: '#fff' }}>{it.title}</div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', marginTop: 2, lineHeight: 1.4 }}>{it.why}</div>
              {/* Location extras */}
              {it.id === 'location' && !it.done && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {locErr && (
                    <div style={{ fontSize: 12, color: '#f87171', lineHeight: 1.4 }}>{locErr}</div>
                  )}
                  {locDiag && (
                    <pre style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,0.5)', whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word', background: 'rgba(255,255,255,0.04)', borderRadius: 8,
                      padding: '6px 8px', fontFamily: 'monospace', lineHeight: 1.4 }}>
                      {locDiag}
                    </pre>
                  )}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button onClick={() => AppBlocker.openLocationSettings().catch(() => {})}
                      style={{ fontSize: 12, padding: '5px 10px', borderRadius: 8, border: '1px solid rgba(245,158,11,0.4)',
                        background: 'rgba(245,158,11,0.12)', color: '#F59E0B', cursor: 'pointer', fontWeight: 700 }}>
                      {A('⚙️ إعدادات الموقع', '⚙️ Location Settings')}
                    </button>
                    <button onClick={() => AppBlocker.openAppSettings().catch(() => {})}
                      style={{ fontSize: 12, padding: '5px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)',
                        background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontWeight: 700 }}>
                      {A('⚙️ إذن التطبيق', '⚙️ App Permission')}
                    </button>
                  </div>
                </div>
              )}
            </div>
            {it.done ? (
              <span style={{ color: '#1D9E75', fontWeight: 900, fontSize: 14, flexShrink: 0 }}>✓</span>
            ) : it.id === 'location' ? (
              <button onClick={it.fix} disabled={locBusy} style={{
                flexShrink: 0, background: '#F59E0B', color: '#fff', border: 'none',
                borderRadius: 10, padding: '8px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer',
                opacity: locBusy ? 0.6 : 1, whiteSpace: 'nowrap',
              }}>
                {locBusy ? A('...', '…') : A('اكتشاف', 'FIX')}
              </button>
            ) : (
              <button onClick={it.fix} style={{
                flexShrink: 0, color: '#fff', border: 'none',
                borderRadius: 10, padding: '8px 14px', fontSize: 12, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap',
                background: it.col,
              }}>
                {A('فعّل', 'FIX')}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Footer */}
      <div style={{ padding: '8px 16px 32px', flexShrink: 0 }}>
        <div style={{
          width: '100%', padding: '14px', borderRadius: 18, textAlign: 'center', fontWeight: 900, fontSize: 13,
          background: remaining === 0 ? GREEN : 'rgba(255,255,255,0.05)',
          color: remaining === 0 ? '#fff' : 'rgba(255,255,255,0.35)',
        }}>
          {remaining === 0
            ? A('✓ تم — جارٍ الفتح...', '✓ All set — unlocking...')
            : A(`فعّل ${remaining} خدمة للمتابعة`, `Enable ${remaining} more to continue`)}
        </div>
        {/* Location skip — only show when location is the only thing left (or user just wants to skip) */}
        {!locSkipped && !hasCoords && (
          <button onClick={() => setLocSkipped(true)}
            style={{ marginTop: 12, width: '100%', background: 'none', border: 'none',
              color: 'rgba(255,255,255,0.3)', fontWeight: 700, fontSize: 12, cursor: 'pointer', padding: 8 }}>
            {A('المتابعة بدون موقع', 'Continue without location')}
          </button>
        )}
      </div>
    </div>
  );
};
