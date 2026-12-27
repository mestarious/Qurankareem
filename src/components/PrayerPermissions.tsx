import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import AzanNative from '../plugins/AzanNative';
import { hasPrayerNotificationPermission } from '../muslim/reminders';

const GREEN = 'rgb(var(--acc))';

const ADHAN_STATUS: Record<string, [string, string]> = {
  played:  ['شُغِّل', 'Played'],
  late:    ['وصل متأخراً، لم يُشغَّل', 'Arrived too late'],
  blocked: ['منعه الهاتف', 'Blocked by phone'],
  missed:  ['لم يصل إلى التطبيق', 'Never reached the app'],
  nosound: ['تعذّر تشغيل الصوت', 'Sound failed'],
};
// Android ApplicationExitInfo codes that explain a silent adhan.
const EXIT_REASON: Record<number, [string, string]> = {
  3:  ['ذاكرة الهاتف ممتلئة', 'phone ran low on memory'],
  4:  ['تعطّل التطبيق', 'the app crashed'],
  5:  ['تعطّل التطبيق', 'the app crashed'],
  6:  ['توقّف التطبيق عن الاستجابة', 'the app stopped responding'],
  9:  ['استهلاك الموارد', 'using too many resources'],
  10: ['أُغلق من التطبيقات الأخيرة أو بالإيقاف الإجباري', 'closed from recent apps or force-stopped'],
  14: ['جمّده الهاتف', 'frozen by the phone'],
};
interface History { log: { task: string; at: number; status: string }[]; exitAt?: number; exitReason?: number }

interface Props {
  lang: 'en' | 'ar';
  onNotificationsChanged: () => void;
}

export function PrayerPermissions({ lang, onNotificationsChanged }: Props) {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const android = Capacitor.getPlatform() === 'android';
  const [perms, setPerms] = useState<{ notif?: boolean; exact?: boolean; battery?: boolean }>({});
  const [history, setHistory] = useState<History>({ log: [] });
  const checkPerms = useCallback(async () => {
    AzanNative.getAdhanLog().then(h => setHistory({ ...h, log: JSON.parse(h.log) })).catch(() => {});
    const [notif, exact, battery] = await Promise.all([
      hasPrayerNotificationPermission(),
      android ? AzanNative.canScheduleExactAlarms().then(res => res.granted).catch(() => undefined) : undefined,
      android ? AzanNative.checkPermissions().then(res => res.batteryOptimized).catch(() => undefined) : undefined,
    ]);
    setPerms({ notif, exact, battery });
  }, [android]);

  useEffect(() => {
    void checkPerms();
    const onVisible = () => { if (!document.hidden) void checkPerms(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [checkPerms]);

  const enableNotifications = async () => {
    if (android) {
      await AzanNative.requestNotificationPermission();
    } else if ((await LocalNotifications.requestPermissions()).display === 'granted') {
      onNotificationsChanged();
    }
  };

  const when = (at: number) => new Date(at).toLocaleString(lang === 'ar' ? 'ar' : 'en-US',
    { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const exit = EXIT_REASON[history.exitReason ?? -1];

  const items = [
    {
      id: 'notif', icon: '🔔', done: perms.notif,
      title: A('الإشعارات', 'Notifications'),
      why: A('لتلقي إشعارات مواقيت الصلاة والأذان.', 'Receive prayer time and adhan notifications.'),
      fix: enableNotifications,
    },
    {
      id: 'exact', icon: '⏰', done: perms.exact,
      title: A('التنبيه الدقيق', 'Exact Alarm'),
      why: A('لإطلاق التنبيهات في وقتها.', 'Let prayer alarms ring at the scheduled time.'),
      fix: () => AzanNative.requestExactAlarmPermission(),
    },
    {
      id: 'battery', icon: '🔋', done: perms.battery,
      title: A('بدون تقييد بطارية', 'Battery Unrestricted'),
      why: A('للسماح بتنبيهات الصلاة في الخلفية.', 'Allow prayer alerts to run in the background.'),
      fix: () => AzanNative.openBatterySettings(),
    },
    {
      id: 'autostart', icon: '🚀', done: false,
      title: A('التشغيل التلقائي', 'Auto-start'),
      why: A('فعّله إذا كان هاتفك يوفر هذا الخيار.', 'Enable this if your phone offers an auto-start setting.'),
      fix: () => AzanNative.openAutoStartSettings(),
      action: A('فتح الإعدادات', 'Open settings'),
    },
  ];

  return (
    <section aria-labelledby="prayer-permissions-title" className="flex flex-col gap-2.5">
      <h2 id="prayer-permissions-title" className="text-[12px] font-bold tracking-widest text-white/60 uppercase">
        {A('أذونات تنبيهات الصلاة', 'Prayer alert permissions')}
      </h2>
      {items.slice(0, android ? items.length : 1).map(it => (
        <div key={it.id} style={{
          borderRadius: 18, padding: 16, display: 'flex', alignItems: 'center', gap: 12,
          background: it.done === true ? 'rgba(var(--acc),0.08)' : 'rgba(var(--acc),0.04)',
          border: `1px solid ${it.done === true ? 'rgba(var(--acc),0.3)' : 'rgba(var(--acc),0.2)'}`,
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 16, display: 'flex', alignItems: 'center',
            justifyContent: 'center', fontSize: 22, flexShrink: 0,
            background: 'rgba(var(--acc),0.1)', border: '1px solid rgba(var(--acc),0.2)',
          }}>{it.icon}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 13, color: 'rgb(var(--fg))' }}>{it.title}</div>
            <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 2, lineHeight: 1.4 }}>{it.why}</div>
          </div>
          {it.done === true ? (
            <span aria-label={A('مفعّل', 'Enabled')} style={{ color: 'rgb(var(--acc2))', fontWeight: 900 }}>✓</span>
          ) : it.done === false && (
            <button onClick={() => it.fix().catch(() => {}).finally(checkPerms)}
              aria-label={it.action ? A('فتح إعدادات التشغيل التلقائي', 'Open auto-start settings') : A(`تفعيل ${it.title}`, `Enable ${it.title}`)}
              style={{
                flexShrink: 0, background: GREEN, color: '#fff', border: 'none', borderRadius: 10,
                padding: '8px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer',
              }}>
              {it.action || A('فعّل', 'Enable')}
            </button>
          )}
        </div>
      ))}
      {history.log.length > 0 && (
        <div className="rounded-2xl border border-white/10 p-4 text-[13px]" style={{ background: 'rgb(var(--card))' }}>
          <div className="font-black mb-2">{A('آخر الأذانات', 'Recent adhans')}</div>
          {history.log.slice(0, 5).map((e, i) => (
            <div key={i} className="flex justify-between gap-3 py-1">
              <span className="min-w-0">{e.task} · {when(e.at)}</span>
              <span className="text-end font-bold" style={{ color: e.status === 'played' ? 'rgb(var(--acc2))' : 'rgb(var(--gold))' }}>
                {A(...(ADHAN_STATUS[e.status] || [e.status, e.status]))}
              </span>
            </div>
          ))}
          {exit && history.exitAt && (
            <div className="text-[12px] text-white/60 mt-2">
              {A('آخر إغلاق للتطبيق', 'App last closed')}: {when(history.exitAt)} · {A(...exit)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
