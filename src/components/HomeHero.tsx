import React from 'react';
import { PRAYER_LABELS, fmtCountdown, type DayTimes, type NextPrayerInfo, type PrayerKey } from '../muslim/prayer';
import { FARD_PRAYERS } from '../muslim/prayerLog';
import { Icon } from './Icons';

type Sky = 'night' | 'dawn' | 'day' | 'afternoon' | 'dusk';

// Deep enough everywhere that the white text on top stays readable.
const SKY: Record<Sky, string> = {
  night:     'linear-gradient(180deg, #0A1430 0%, #16294F 55%, #2B4A73 100%)',
  dawn:      'linear-gradient(180deg, #17204A 0%, #46376B 55%, #A15A63 100%)',
  day:       'linear-gradient(180deg, #0B416B 0%, #1A6190 55%, #2F82A6 100%)',
  afternoon: 'linear-gradient(180deg, #173F60 0%, #4C5668 55%, #A66C3C 100%)',
  dusk:      'linear-gradient(180deg, #231A48 0%, #6B2B52 55%, #B9523A 100%)',
};

function skyNow(next: NextPrayerInfo | null): Sky {
  if (!next) {
    const h = new Date().getHours();
    return h < 5 || h >= 20 ? 'night' : h < 7 ? 'dawn' : h < 15 ? 'day' : h < 18 ? 'afternoon' : 'dusk';
  }
  switch (next.currentKey) {
    case 'fajr': return 'dawn';
    case 'sunrise': case 'dhuhr': return 'day';
    case 'asr': return 'afternoon';
    case 'maghrib': return 'dusk';
    default: return 'night';
  }
}

const STARS = [[24, 40], [70, 92], [118, 28], [160, 74], [205, 36], [232, 104], [262, 22], [300, 120], [338, 88], [44, 134], [186, 128], [352, 34]];

/** Sky, sun or moon, and a mosque skyline. Decorative only. */
const Scene: React.FC<{ sky: Sky; flip: boolean }> = ({ sky, flip }) => {
  const dark = sky === 'night' || sky === 'dawn' || sky === 'dusk';
  return (
    <svg aria-hidden="true" viewBox="0 0 372 330" preserveAspectRatio="xMaxYMax slice"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', transform: flip ? 'scaleX(-1)' : undefined }}>
      {dark && STARS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 ? 1 : 1.6} fill="#fff" opacity={sky === 'night' ? .75 : .35} />)}
      {sky === 'night'
        ? <path d="M312 92a30 30 0 1 0 22 48 24 24 0 1 1-22-48z" fill="#F6E7B8" />
        : <>
            <circle cx="300" cy={sky === 'day' ? 110 : 158} r="42" fill="#FFE3A3" opacity=".18" />
            <circle cx="300" cy={sky === 'day' ? 110 : 158} r="25" fill="#FFE3A3" />
          </>}
      {/* far skyline */}
      <path fill="#050B12" opacity=".35" d="M0 330V236h26v-12q14-20 28 0v12h40v-40l5-12 5 12v40h40v-8q20-28 40 0v8h188v94z" />
      {/* mosque */}
      <path fill="#070D12" opacity=".82" d="M0 330v-78h176v-10h14v-76l-3-3v-5h4l5-17 5 17h4v5l-3 3v76h14v-14q4-10 12-10h2c0-26 18-34 30-52v-13h2v13c12 18 30 26 30 52h2q8 0 12 10v14h14v-76l-3-3v-5h4l5-17 5 17h4v5l-3 3v76h41v88z" />
    </svg>
  );
};

interface Props {
  lang: 'en' | 'ar';
  next: NextPrayerInfo | null;
  today: DayTimes | null;
  hijri: string;
  place: string | null;
  fmt: (d: Date) => string;
  icons: Record<PrayerKey, string>;
  onSetLocation: () => void;
}

export const HomeHero: React.FC<Props> = ({ lang, next, today, hijri, place, fmt, icons, onSetLocation }) => {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const soft = 'rgba(255,255,255,.82)';
  const sky = skyNow(next);
  return (
    <section className="on-solid" style={{ position: 'relative', overflow: 'hidden', borderRadius: 28, marginBottom: 14,
      minHeight: 318, display: 'flex', flexDirection: 'column', padding: 18, color: '#fff', background: SKY[sky] }}>
      <Scene sky={sky} flip={lang === 'ar'} />

      <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>{A('السلام عليكم', 'Assalamu Alaikum')}</div>
          <div style={{ fontSize: 13, color: soft, marginTop: 2 }}>{hijri}</div>
        </div>
        {place && (
          <button onClick={onSetLocation} aria-label={A(`الموقع: ${place}. تغيير`, `Location: ${place}. Change`)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 13px', borderRadius: 999, maxWidth: 170,
              background: 'rgba(0,0,0,.28)', border: '1px solid rgba(255,255,255,.22)', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            <Icon name="pin" sz={14} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{place}</span>
          </button>
        )}
      </div>

      {next && today ? (
        <>
          <div style={{ position: 'relative', marginTop: 24, marginBottom: 26 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: soft }}>
              {next.key === 'sunrise' ? A('ينتهي وقت الفجر عند', 'Fajr ends at') : A('الصلاة القادمة', 'Next prayer')}
            </div>
            <div style={{ fontSize: 42, fontWeight: 900, lineHeight: 1.12, letterSpacing: lang === 'ar' ? 0 : -1 }}>{PRAYER_LABELS[next.key][lang]}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
              <span dir="ltr" style={{ fontSize: 19, fontWeight: 700 }}>{fmt(next.at)}</span>
              <span style={{ display: 'inline-flex', gap: 5, padding: '4px 11px', borderRadius: 999, background: 'rgba(0,0,0,.3)', fontSize: 14, fontWeight: 700 }}>
                {A('بعد', 'in')}
                <span dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtCountdown(next.msUntil)}</span>
              </span>
            </div>
          </div>
          <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 2,
            margin: 'auto -8px -8px', padding: 5, borderRadius: 20, background: 'rgba(5,11,16,.62)' }}>
            {FARD_PRAYERS.map(k => {
              const on = next.key === k;
              return (
                <div key={k} aria-current={on || undefined} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '9px 0', borderRadius: 16,
                  background: on ? '#fff' : 'transparent', color: on ? '#10202B' : '#fff' }}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{PRAYER_LABELS[k][lang]}</span>
                  <Icon name={icons[k]} sz={18} />
                  <span dir="ltr" style={{ fontSize: 'clamp(10.5px, 3.2vw, 12px)', fontWeight: 700, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{fmt(on ? next.at : today.times[k])}</span>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div style={{ position: 'relative', marginTop: 26, maxWidth: 205 }}>
          <div style={{ fontSize: 27, fontWeight: 900, lineHeight: 1.18 }}>{A('مواقيت الصلاة حيث أنت', 'Prayer times near you')}</div>
          <div style={{ fontSize: 14, lineHeight: 1.5, color: soft, margin: '8px 0 18px' }}>
            {A('حدد موقعك مرة واحدة لعرض الأذان والقبلة.', 'Set your location once to get the adhan and Qibla.')}
          </div>
          <button onClick={onSetLocation}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 48, padding: '0 20px', borderRadius: 999,
              background: '#fff', color: '#10202B', border: 'none', fontSize: 15, fontWeight: 800, cursor: 'pointer' }}>
            <Icon name="pin" sz={18} />{A('تحديد موقعي', 'Set my location')}
          </button>
        </div>
      )}
    </section>
  );
};
