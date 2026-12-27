import React, { useEffect, useRef, useState } from 'react';
import type { MuslimState } from '../types';
import { testAdhanNow, prayerReminderOn } from './reminders';
import AppBlocker from '../plugins/AzanNative';
import { PRAYER_LABELS, REMINDER_PRAYERS, type PrayerKey } from './prayer';
import { startAlarmChime, stopAlarmChime } from '../utils/audio';
import { safePad } from '../utils/safeArea';

const GREEN = 'rgb(var(--acc))';

const PRAYER_ICONS: Record<PrayerKey, string> = {
  fajr: '🌙', sunrise: '🌅', dhuhr: '☀️', asr: '🌤️', maghrib: '🌆', isha: '🌃',
};

const ADHAN_TONES: { id: string; name: string; country: string; flag: string }[] = [
  { id: 'azan_makkah',  name: 'Athan (Makkah)',   country: 'Saudi Arabia', flag: '🇸🇦' },
  { id: 'azan_madinah', name: 'Athan (Madinah)',  country: 'Saudi Arabia', flag: '🇸🇦' },
  { id: 'azan_aqsa',    name: 'Athan (Al-Aqsa)',  country: 'Palestine',    flag: '🇵🇸' },
  { id: 'azan_egypt',   name: 'Athan (Egypt)',     country: 'Egypt',        flag: '🇪🇬' },
];

// ── Per-prayer notification bottom sheet ─────────────────────────────────────
interface PrayerNotifSheetProps {
  lang: 'en' | 'ar';
  muslim: MuslimState | undefined;
  /** Saves the change and re-arms the alarms with it. */
  onChangeMuslim: (patch: Partial<MuslimState>) => void;
  onClose: () => void;
}

const Toggle: React.FC<{ on: boolean; onChange: () => void }> = ({ on, onChange }) => (
  <button
    onClick={onChange}
    style={{
      width: 46, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer',
      background: on ? GREEN : 'rgba(var(--fg),0.15)', position: 'relative',
      flexShrink: 0, transition: 'background 0.2s', padding: 0,
    }}
  >
    <span style={{
      position: 'absolute', top: 3, left: on ? 23 : 3, width: 20, height: 20,
      borderRadius: '50%', background: '#fff', transition: 'left 0.2s',
    }} />
  </button>
);

// Shared "grouped list" styles so the sheet reads as connected sections
// instead of scattered floating cards.
const SECTION_LABEL: React.CSSProperties = {
  color: 'rgba(var(--fg),0.6)', fontSize: 12, fontWeight: 800,
  textTransform: 'uppercase', letterSpacing: '.06em', margin: '16px 4px 8px',
};
const GROUP_CARD: React.CSSProperties = {
  background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),0.07)',
  borderRadius: 14, overflow: 'hidden',
};

export const PrayerNotifSheet: React.FC<PrayerNotifSheetProps> = ({ lang, muslim, onChangeMuslim, onClose }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [testMsg, setTestMsg] = useState('');
  const [health, setHealth] = useState<{ notif: boolean; battery: boolean } | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Which adhan the prayer NOTIFICATION plays (default = Makkah, so the adhan
  // sounds by default). 'silent' = a soundless notification.
  const adhanTone = (muslim as any)?.adhanTone || 'azan_makkah';
  const isSilent = adhanTone === 'silent';
  const currentTone = isSilent ? '' : adhanTone;
  const vibrate = muslim?.azanAlarm?.vibrate !== false;

  const prayerOn = (key: PrayerKey) => prayerReminderOn(muslim, key);

  const setPrayerOn = (key: PrayerKey, on: boolean) =>
    onChangeMuslim({ reminders: { ...(muslim?.reminders || {}), [key]: on } });

  // Remember the last chosen adhan so toggling Silent OFF restores it.
  const [lastTone, setLastTone] = useState<string>(adhanTone !== 'silent' ? adhanTone : 'azan_makkah');
  const applyTone = (t: string) => onChangeMuslim({ adhanTone: t });
  const toggleSilent = () => applyTone(isSilent ? (lastTone || 'azan_makkah') : 'silent');
  const selectTone = (id: string) => { setLastTone(id); applyTone(id); };
  const setVibrate = (v: boolean) => {
    onChangeMuslim({ azanAlarm: { ...muslim?.azanAlarm, vibrate: v } });
    if (v) AppBlocker.vibrate({ ms: 800, alarm: true }).catch(() => {}); // feel it now
  };

  // Adhan playback loudness (0–100). Persisted to state + pushed to the native
  // player so real prayer-time adhans use it too.
  const adhanVolume = Math.round((muslim as any)?.adhanVolume ?? 70);
  const setAdhanVol = (v: number) => {
    const pct = Math.max(0, Math.min(100, Math.round(v)));
    onChangeMuslim({ adhanVolume: pct } as any);
    AppBlocker.setAdhanVolume({ percent: pct, followSilent }).catch(() => {});
  };
  // Off by default: the adhan plays even on silent. On: a phone on silent,
  // vibrate or Do Not Disturb skips the adhan.
  const followSilent = (muslim as any)?.adhanFollowSilent === true;
  const setFollowSilent = (on: boolean) => {
    onChangeMuslim({ adhanFollowSilent: on } as any);
    AppBlocker.setAdhanVolume({ percent: adhanVolume, followSilent: on }).catch(() => {});
  };
  // Pre-adhan heads-up minutes (0 = off).
  const preAdhanMins = Number((muslim as any)?.preAdhanMins) || 0;
  const setPreAdhan = (n: number) => onChangeMuslim({ preAdhanMins: n } as any);
  // Night / Ramadan alarms.
  const extra = (muslim as any)?.extraAlarms || {};
  const setExtra = (key: 'suhoor' | 'iftar' | 'tahajjud', on: boolean) =>
    onChangeMuslim({ extraAlarms: { ...extra, [key]: on } } as any);
  // Adhan reliability: open the OEM battery/autostart settings that block alarms.
  const openReliability = () => {
    AppBlocker.openManufacturerBatterySettings().catch(() => {});
    setTimeout(() => { AppBlocker.openAutoStartSettings().catch(() => {}); }, 400);
    // Re-check when the user comes back from the settings screen.
    setTimeout(() => refreshHealth(), 1500);
  };

  const stopPreview = () => {
    stopAlarmChime();
    if (previewTimer.current) { clearTimeout(previewTimer.current); previewTimer.current = null; }
    setPreviewId(null);
  };

  const playPreview = (id: string) => {
    if (previewId === id) { stopPreview(); return; }
    stopPreview();
    startAlarmChime(id);
    setPreviewId(id);
    previewTimer.current = setTimeout(stopPreview, 15000);
  };

  useEffect(() => () => { stopAlarmChime(); }, []);

  // Live adhan-reliability check: notifications allowed + battery not restricted.
  const refreshHealth = () => {
    AppBlocker.checkPermissions()
      .then((p: any) => setHealth({ notif: !!p.notifications, battery: !!p.batteryOptimized }))
      .catch(() => {});
  };
  useEffect(() => { refreshHealth(); }, []);

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', flexDirection: 'column',
        justifyContent: 'center', padding: safePad(16), background: 'rgba(0,0,0,0.65)' }}
      onClick={(e) => { if (e.target === e.currentTarget) { stopPreview(); onClose(); } }}
    >
      <div style={{ background: 'rgb(var(--panel))', borderRadius: 20,
        maxHeight: '100%', width: '100%', maxWidth: 560, marginInline: 'auto', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        {/* Handle */}
        <div style={{ width: 36, height: 4, borderRadius: 9999, background: 'rgba(var(--fg),0.15)',
          margin: '12px auto 0', flexShrink: 0 }} />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', padding: '12px 16px',
          borderBottom: '1px solid rgba(var(--fg),0.08)', flexShrink: 0 }}>
          <span style={{ fontSize: 18, marginInlineEnd: 8 }}>🔔</span>
          <span style={{ color: 'rgb(var(--fg))', fontWeight: 900, fontSize: 16, flex: 1 }}>
            {A('إشعارات الصلاة', 'Prayer Notifications')}
          </span>
          <button
            onClick={() => { stopPreview(); onClose(); }}
            style={{ background: 'rgba(var(--fg),0.08)', border: '1px solid rgba(var(--fg),0.12)',
              borderRadius: 10, width: 30, height: 30, cursor: 'pointer',
              color: 'rgba(var(--fg),0.6)', fontSize: 15,
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            ✕
          </button>
        </div>

        {/* Scrollable body */}
        <div style={{ overflowY: 'auto', flex: 1, padding: '14px 16px 28px' }}>

          {/* ── PRAYERS — one grouped card, compact rows ── */}
          <div style={{ ...SECTION_LABEL, marginTop: 2 }}>{A('الصلوات', 'Prayers')}</div>
          <div style={GROUP_CARD}>
            {REMINDER_PRAYERS.map((key, i) => {
              const on = prayerOn(key);
              return (
                <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                  borderTop: i === 0 ? 'none' : '1px solid rgba(var(--fg),0.06)' }}>
                  <span style={{ fontSize: 18, flexShrink: 0, width: 22, textAlign: 'center' }}>{PRAYER_ICONS[key]}</span>
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 14 }}>
                      {PRAYER_LABELS[key][lang === 'ar' ? 'ar' : 'en']}
                    </span>
                    <span style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12 }}>
                      {PRAYER_LABELS[key][lang === 'ar' ? 'en' : 'ar']}
                    </span>
                  </div>
                  <Toggle on={on} onChange={() => setPrayerOn(key, !on)} />
                </div>
              );
            })}
          </div>

          {/* ── ADHAN SOUND — Silent + tones in one grouped card ── */}
          <div style={SECTION_LABEL}>{A('صوت الأذان', 'Adhan Sound')}</div>
          <div style={{ ...GROUP_CARD, padding: '0 14px' }}>
            {/* Silent — a toggle: ON = no sound, OFF = the selected adhan plays */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 4px',
              borderBottom: '1px solid rgba(var(--fg),0.05)' }}>
              <span style={{ fontSize: 18, flexShrink: 0, color: isSilent ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.6)' }}>🔕</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: 'rgb(var(--fg))', fontWeight: isSilent ? 800 : 700, fontSize: 14 }}>{A('صامت', 'Silent')}</div>
                <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>
                  {A('إشعار بدون صوت أذان', 'Notification with no adhan sound')}
                </div>
              </div>
              <Toggle on={isSilent} onChange={toggleSilent} />
            </div>
            {ADHAN_TONES.map((t) => (
              <SoundRow
                key={t.id} id={t.id} icon="🔊"
                name={t.name} sub={`${t.flag} ${t.country}`}
                selected={!isSilent && currentTone === t.id}
                playing={previewId === t.id} canPlay={true}
                onSelect={() => selectTone(t.id)} onPlay={() => playPreview(t.id)} lang={lang}
              />
            ))}
          </div>
          <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.5, margin: '8px 4px 0' }}>
            🌙 {A('الفجر يستخدم أذان الفجر الخاص (مع التثويب) دائماً.',
              'Fajr always uses its dedicated Fajr adhan (with Tathwīb).')}
          </div>

          {/* ── ADHAN VOLUME ── */}
          <div style={SECTION_LABEL}>{A('مستوى صوت الأذان', 'Adhan Volume')}</div>
          <div style={{ ...GROUP_CARD, padding: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: 18, flexShrink: 0 }}>🔊</span>
              <input
                type="range" min={0} max={100} step={5} value={adhanVolume}
                onChange={(e) => setAdhanVol(Number((e.target as HTMLInputElement).value))}
                style={{ flex: 1, accentColor: GREEN, cursor: 'pointer' }}
              />
              <span style={{ width: 40, textAlign: 'right', color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 13 }}>{adhanVolume}%</span>
            </div>
            <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.5, marginTop: 8 }}>
              {A('لإيقاف الأذان: اضغط أي زر جانبي (الصوت أو التشغيل)، أو زر «إيقاف».',
                'To silence the adhan, press any side button (volume or power) or tap Stop.')}
            </div>
          </div>

          {/* ── PRE-ADHAN REMINDER ── */}
          <div style={SECTION_LABEL}>{A('تذكير قبل الأذان', 'Pre-adhan reminder')}</div>
          <div style={{ ...GROUP_CARD, display: 'flex', gap: 8, padding: 10 }}>
            {[{ n: 0, l: A('إيقاف', 'Off') }, { n: 5, l: '5 min' }, { n: 10, l: '10 min' }, { n: 15, l: '15 min' }].map((o) => {
              const sel = preAdhanMins === o.n;
              return (
                <button key={o.n} onClick={() => setPreAdhan(o.n)}
                  style={{ flex: 1, padding: '9px 0', borderRadius: 10, cursor: 'pointer',
                    border: `1px solid ${sel ? GREEN : 'rgba(var(--fg),0.1)'}`,
                    background: sel ? `rgba(var(--acc),0.13)` : 'transparent', color: sel ? 'rgb(var(--fg))' : 'rgba(var(--fg),.6)',
                    fontWeight: 800, fontSize: 12 }}>
                  {o.l}
                </button>
              );
            })}
          </div>

          {/* ── VIBRATE — single compact row ── */}
          <div style={SECTION_LABEL}>{A('الاهتزاز', 'Vibration')}</div>
          <div style={{ ...GROUP_CARD, display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px' }}>
            <span style={{ fontSize: 18, flexShrink: 0, width: 22, textAlign: 'center' }}>📳</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 14 }}>{A('اهتزاز الإشعار', 'Vibrate on adhan')}</div>
            </div>
            <Toggle on={vibrate} onChange={() => setVibrate(!vibrate)} />
          </div>
          <div style={{ ...GROUP_CARD, display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', marginTop: 8 }}>
            <span style={{ fontSize: 18, flexShrink: 0, width: 22, textAlign: 'center' }}>🔕</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 14 }}>{A('احترام الوضع الصامت', 'Follow silent mode')}</div>
              <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.4, marginTop: 2 }}>
                {A('لا يُشغَّل الأذان إذا كان الهاتف صامتاً أو على الاهتزاز أو «عدم الإزعاج».',
                  'Skip the adhan when the phone is on silent, vibrate or Do Not Disturb.')}
              </div>
            </div>
            <Toggle on={followSilent} onChange={() => setFollowSilent(!followSilent)} />
          </div>

          {/* ── NIGHT / RAMADAN ALARMS ── */}
          <div style={SECTION_LABEL}>{A('تنبيهات الليل ورمضان', 'Night & Ramadan alarms')}</div>
          <div style={GROUP_CARD}>
            {([
              { key: 'suhoor' as const, icon: '🌙', en: 'Suhoor ends (Imsak)', ar: 'نهاية السحور (الإمساك)' },
              { key: 'iftar' as const, icon: '🌇', en: 'Iftar time', ar: 'وقت الإفطار' },
              { key: 'tahajjud' as const, icon: '🤲', en: 'Tahajjud (last third of night)', ar: 'التهجد (الثلث الأخير)' },
            ]).map((row, i) => {
              const on = extra[row.key] === true;
              return (
                <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px',
                  borderTop: i === 0 ? 'none' : '1px solid rgba(var(--fg),0.06)' }}>
                  <span style={{ fontSize: 18, flexShrink: 0, width: 22, textAlign: 'center' }}>{row.icon}</span>
                  <div style={{ flex: 1, minWidth: 0, color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 13.5 }}>
                    {A(row.ar, row.en)}
                  </div>
                  <Toggle on={on} onChange={() => setExtra(row.key, !on)} />
                </div>
              );
            })}
          </div>
          <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.5, margin: '8px 4px 0' }}>
            {A('تنبيهات منبّهة (تهتز وترن حتى تُغلقها) محسوبة من مواقيتك.',
              'Full wake alarms (ring until dismissed), computed from your prayer times.')}
          </div>

          {/* ── TEST — fire the adhan now through the real native path ── */}
          <div style={SECTION_LABEL}>{A('اختبار', 'Test')}</div>
          <button
            onClick={() => {
              stopPreview();
              testAdhanNow(muslim, 5);
              setTestMsg(A('يُشغّل الأذان خلال ثوانٍ…', 'Playing the adhan in a few seconds…'));
              setTimeout(() => setTestMsg(''), 6000);
            }}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              background: `rgba(var(--acc),0.09)`, border: `1px solid rgba(var(--acc),0.33)`, borderRadius: 14,
              padding: '13px 14px', cursor: 'pointer', color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 14 }}>
            🔔 {A('تشغيل الأذان الآن (تجربة)', 'Test adhan now')}
          </button>
          <div style={{ fontSize: 12, color: testMsg ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.6)',
            lineHeight: 1.5, margin: '8px 4px 0', minHeight: 14 }}>
            {testMsg || A('يُشغّل الأذان خلال ~5 ثوانٍ عبر نفس مسار وقت الصلاة — دون انتظار.',
              'Plays the adhan in ~5s via the exact prayer-time path — no waiting.')}
          </div>

          {/* ── RELIABILITY — OEM battery / autostart that block alarms ── */}
          <div style={SECTION_LABEL}>{A('موثوقية الأذان', 'Adhan Reliability')}</div>
          {health && (
            <div style={{ ...GROUP_CARD, padding: '10px 14px', marginBottom: 8 }}>
              {[
                { ok: health.notif, en: 'Notifications allowed', ar: 'الإشعارات مسموحة' },
                { ok: health.battery, en: 'Battery not restricted', ar: 'لا قيود على البطارية' },
              ].map((h) => (
                <div key={h.en} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0' }}>
                  <span style={{ fontSize: 14, color: h.ok ? 'rgb(var(--acc2))' : 'rgb(var(--gold))' }}>{h.ok ? '✓' : '⚠'}</span>
                  <span style={{ flex: 1, fontSize: 12.5, color: h.ok ? 'rgba(var(--fg),0.85)' : 'rgb(var(--gold))', fontWeight: 600 }}>{A(h.ar, h.en)}</span>
                </div>
              ))}
            </div>
          )}
          <button
            onClick={openReliability}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),0.12)', borderRadius: 14,
              padding: '12px 14px', cursor: 'pointer', color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 13 }}>
            ⚙️ {A('إصلاح إعدادات الخلفية', 'Fix background settings')}
          </button>
          <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.5, margin: '8px 4px 0' }}>
            {A('إذا لم يُشغّل الأذان أحياناً: اسمح بالتشغيل التلقائي وأوقف تقييد البطارية لهذا التطبيق.',
              "If the adhan sometimes doesn't play: allow Autostart and remove battery restrictions for this app.")}
          </div>

        </div>
      </div>
    </div>
  );
};

interface SoundRowProps {
  id: string; icon: string; name: string; sub: string;
  selected: boolean; playing: boolean; canPlay: boolean;
  onSelect: () => void; onPlay: () => void; lang: 'en' | 'ar';
}

const SoundRow: React.FC<SoundRowProps> = ({ icon, name, sub, selected, playing, canPlay, onSelect, onPlay }) => (
  <div
    onClick={onSelect}
    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 4px',
      borderBottom: '1px solid rgba(var(--fg),0.05)', cursor: 'pointer' }}>
    {/* Speaker icon */}
    <span style={{ fontSize: 18, flexShrink: 0, color: selected ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.6)' }}>
      {icon}
    </span>

    {/* Name + sub */}
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ color: selected ? 'rgb(var(--fg))' : 'rgba(var(--fg),0.85)', fontWeight: selected ? 800 : 600, fontSize: 14 }}>
        {name}
      </div>
      <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>{sub}</div>
    </div>

    {/* Selected checkmark */}
    {selected && (
      <span style={{ color: 'rgb(var(--acc2))', fontWeight: 900, fontSize: 17, flexShrink: 0 }}>✓</span>
    )}

    {/* Play button */}
    {canPlay && (
      <button
        onClick={(e) => { e.stopPropagation(); onPlay(); }}
        style={{ width: 30, height: 30, borderRadius: '50%', background: playing ? GREEN : 'rgba(var(--fg),0.10)',
          border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center',
          justifyContent: 'center', fontSize: 12, color: playing ? '#fff' : 'rgb(var(--fg))', flexShrink: 0 }}>
        {playing ? '■' : '▶'}
      </button>
    )}
  </div>
);
