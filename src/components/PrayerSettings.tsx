import { CALC_METHODS, PRAYER_LABELS, REMINDER_PRAYERS } from '../muslim/prayer';
import { arHelper, numHelper, type LangCode } from '../i18n';
import type { MuslimState } from '../types';

interface Props {
  muslim: MuslimState | undefined;
  lang: LangCode;
  /** Applies a prayer-config change and re-arms the adhan alarms. */
  applyPrayerCfg: (patch: Partial<MuslimState>) => void;
}

/** Calculation method, Asr madhab, high-latitude rule and manual minute offsets. */
export const PrayerSettings: React.FC<Props> = ({ muslim, lang, applyPrayerCfg }) => {
  const A = arHelper(lang);
  const N = numHelper(lang);
  const state = { muslim };
  return (
    <>
      {/* ── PRAYER TIMES ─────────────────────────────────────── */}
      <div>
        <div className="text-[12px] font-bold tracking-widest text-white/60 uppercase mb-2">
          {A('مواقيت الصلاة', 'PRAYER TIMES')}
        </div>
        <div className="flex flex-col gap-3 bg-[rgb(var(--card))] border border-white/10 rounded-2xl p-4">
          {/* Calculation method */}
          <div>
            <div className="text-[12px] font-bold text-white/80 mb-1.5">{A('طريقة الحساب', 'Calculation method')}</div>
            <div className="max-h-44 overflow-y-auto rounded-xl border border-white/8">
              {CALC_METHODS.map(cm => {
                const sel = (state.muslim?.calcMethod ?? 'UmmAlQura') === cm.key;
                return (
                  <button key={cm.key}
                    onClick={() => applyPrayerCfg({ calcMethod: cm.key, calcMethodAuto: false })}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left cursor-pointer border-b border-white/5 active:bg-white/5"
                    style={{ background: sel ? 'rgba(var(--acc),0.12)' : 'transparent' }}>
                    <span className="w-4 h-4 rounded-full flex-shrink-0 flex items-center justify-center border-2"
                      style={{ borderColor: sel ? 'rgb(var(--acc))' : 'rgba(var(--fg),0.2)', background: sel ? 'rgb(var(--acc))' : 'transparent' }}>
                      {sel && <span className="w-1.5 h-1.5 rounded-full bg-[#fff]" />}
                    </span>
                    <span className="text-xs font-semibold" style={{ color: sel ? 'rgb(var(--fg))' : 'rgba(var(--fg),0.65)' }}>{cm.label}</span>
                  </button>
                );
              })}
            </div>
            {state.muslim?.calcMethodAuto !== false && (
              <div className="text-[12px] text-white/60 mt-1">{A('يُختار تلقائياً حسب موقعك', 'Auto-selected from your location')}</div>
            )}
          </div>

          {/* Asr madhab */}
          <div>
            <div className="text-[12px] font-bold text-white/80 mb-1.5">{A('مذهب وقت العصر', 'Asr time (madhab)')}</div>
            <div className="flex gap-2">
              {(['shafi', 'hanafi'] as const).map(md => {
                const sel = (state.muslim?.madhab ?? 'shafi') === md;
                return (
                  <button key={md} onClick={() => applyPrayerCfg({ madhab: md, calcMethodAuto: false })}
                    className="flex-1 py-2 rounded-xl text-xs font-black cursor-pointer active:scale-[0.98] border"
                    style={{ borderColor: sel ? 'rgb(var(--acc))' : 'rgba(var(--fg),0.1)', background: sel ? 'rgba(var(--acc),0.16)' : 'transparent', color: sel ? 'rgb(var(--fg))' : 'rgba(var(--fg),.6)' }}>
                    {md === 'shafi' ? A('شافعي / مالكي', 'Shafi / Maliki') : A('حنفي', 'Hanafi')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* High-latitude rule */}
          <div>
            <div className="text-[12px] font-bold text-white/80 mb-1.5">{A('قاعدة أقصى الشمال والجنوب', 'Far-north / far-south rule')}</div>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { key: undefined, label: A('تلقائي', 'Auto') },
                { key: 'middleOfNight', label: A('منتصف الليل', 'Middle of night') },
                { key: 'seventhOfNight', label: A('سُبع الليل', '1/7 of night') },
                { key: 'twilightAngle', label: A('زاوية الشفق', 'Twilight angle') },
              ] as const).map(opt => {
                const sel = (state.muslim?.highLatRule ?? undefined) === opt.key;
                return (
                  <button key={opt.label} onClick={() => applyPrayerCfg({ highLatRule: opt.key })}
                    className="py-2 rounded-xl text-[12px] font-bold cursor-pointer active:scale-[0.98] border"
                    style={{ borderColor: sel ? 'rgb(var(--acc))' : 'rgba(var(--fg),0.1)', background: sel ? 'rgba(var(--acc),0.16)' : 'transparent', color: sel ? 'rgb(var(--fg))' : 'rgba(var(--fg),.6)' }}>
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <div className="text-[12px] text-white/60 mt-1">{A('للمناطق البعيدة شمالاً/جنوباً فقط', 'Only affects far-north / far-south locations')}</div>
          </div>

          {/* Manual per-prayer adjustments */}
          <div>
            <div className="text-[12px] font-bold text-white/80 mb-1.5">{A('ضبط يدوي (دقائق)', 'Manual adjustment (minutes)')}</div>
            <div className="flex flex-col gap-1">
              {REMINDER_PRAYERS.map(key => {
                const val = state.muslim?.adjustments?.[key] ?? 0;
                const setVal = (v: number) => {
                  const clamped = Math.max(-59, Math.min(59, v));
                  applyPrayerCfg({ adjustments: { ...(state.muslim?.adjustments || {}), [key]: clamped } });
                };
                return (
                  <div key={key} className="flex items-center gap-2 py-1">
                    <span className="flex-1 text-xs font-semibold text-white/80">{PRAYER_LABELS[key][lang === 'ar' ? 'ar' : 'en']}</span>
                    <button onClick={() => setVal(val - 1)} aria-label={A('ناقص', 'minus')}
                      className="w-7 h-7 rounded-lg bg-white/6 border border-white/12 text-white font-black cursor-pointer active:scale-90 flex items-center justify-center">−</button>
                    <span className="w-10 text-center text-xs font-black" style={{ color: val === 0 ? 'rgba(var(--fg),.6)' : 'rgb(var(--acc))' }}>
                      <span dir="ltr">{val > 0 ? `+${N(val)}` : val < 0 ? `-${N(-val)}` : N(0)}</span>
                    </span>
                    <button onClick={() => setVal(val + 1)} aria-label={A('زائد', 'plus')}
                      className="w-7 h-7 rounded-lg bg-white/6 border border-white/12 text-white font-black cursor-pointer active:scale-90 flex items-center justify-center">+</button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
