import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AppState, MuslimState } from '../types';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';
import AzanNative from '../plugins/AzanNative';
import { ymd } from './hijri';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  /** Recite one dhikr from the Azkar screen: its own text, target and count
   *  (kept apart from the main tasbih session; still adds to today's total). */
  custom?: { ar: string; title: string; target: number; onBack: () => void;
    /** Called when the count reaches the target (e.g. to advance to the next dhikr). */
    onComplete?: () => void;
    /** Meaning shown under the Arabic. */
    translation?: string;
    /** Hide the built-in back link (the host draws its own navigation). */
    hideBack?: boolean };
}

const GREEN = 'rgb(var(--acc))';

// ── Bead skins ───────────────────────────────────────────────────────────────
// Each skin is a glossy 3D sphere built from a radial gradient (hi → mid → lo)
// plus a dark rim. `sound` picks the tap timbre; `seeds` adds watermelon pips.
interface BeadSkin {
  id: string;
  nameEn: string; nameAr: string;
  hi: string; mid: string; lo: string; rim: string;
  sound: 'wood' | 'stone' | 'crystal';
  seeds?: boolean;
}

const BEAD_SKINS: BeadSkin[] = [
  { id: 'onyx',       nameEn: 'Onyx',    nameAr: 'أونيكس', hi: '#8a8a8a', mid: '#242424', lo: '#050505', rim: '#000000', sound: 'stone'   },
  { id: 'pearl',      nameEn: 'Pearl',   nameAr: 'لؤلؤ',   hi: '#ffffff', mid: '#d7dae2', lo: '#9096a3', rim: '#787f8d', sound: 'crystal' },
  { id: 'watermelon', nameEn: 'Melon',   nameAr: 'بطيخ',   hi: '#ff9b9b', mid: '#e0322f', lo: '#8e1414', rim: '#2f7d32', sound: 'stone', seeds: true },
  { id: 'amber',      nameEn: 'Amber',   nameAr: 'كهرمان', hi: '#ffe9a8', mid: '#e8a317', lo: '#a9730a', rim: '#7a5406', sound: 'crystal' },
  { id: 'olive',      nameEn: 'Olive',   nameAr: 'خشب',    hi: '#e6cda0', mid: '#b0895a', lo: '#7c5a35', rim: '#5b4026', sound: 'wood'    },
  { id: 'walnut',     nameEn: 'Walnut',  nameAr: 'جوز',    hi: '#a5754c', mid: '#6e4728', lo: '#3f2614', rim: '#2c1a0e', sound: 'wood'    },
];

// ── Dhikr presets ────────────────────────────────────────────────────────────
interface Preset { id: string; ar: string; en: string; target: number }
const PRESETS: Preset[] = [
  { id: 'subhanallah',    ar: 'سبحان الله',        en: 'SubhanAllah',       target: 33 },
  { id: 'alhamdulillah', ar: 'الحمد لله',         en: 'Alhamdulillah',     target: 33 },
  { id: 'allahuakbar',   ar: 'الله أكبر',         en: 'Allahu Akbar',      target: 34 },
  { id: 'lailaha',       ar: 'لا إله إلا الله',   en: 'La ilaha illAllah', target: 100 },
  { id: 'astaghfirullah',ar: 'أستغفر الله',       en: 'Astaghfirullah',    target: 100 },
  { id: 'salawat',       ar: 'اللهم صل على محمد', en: 'Salawat',           target: 100 },
];

// ── Audio (Web Audio API) ────────────────────────────────────────────────────
let audioCtx: AudioContext | null = null;
function getCtx(): AudioContext {
  if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AudioContext();
  return audioCtx;
}

function playSound(kind: BeadSkin['sound']) {
  try {
    const ctx = getCtx();
    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    if (kind === 'wood') {
      // Woody thud: white-noise burst, fast decay, low-passed
      const bufLen = Math.floor(ctx.sampleRate * 0.08);
      const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 3);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 900;
      src.connect(lp); lp.connect(gain);
      gain.gain.setValueAtTime(0.55, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      src.start(); src.stop(ctx.currentTime + 0.09);

    } else if (kind === 'stone') {
      // Stone tap: short dual-tone with quick resonant decay
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc.type = 'triangle'; osc2.type = 'sine';
      osc.frequency.value = 520; osc2.frequency.value = 1040;
      osc.connect(gain); osc2.connect(gain);
      gain.gain.setValueAtTime(0.35, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
      osc.start(); osc.stop(ctx.currentTime + 0.15);
      osc2.start(); osc2.stop(ctx.currentTime + 0.12);

    } else {
      // Crystal: bright sine chime, longer bell-like tail
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1400, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.gain.setValueAtTime(0.28, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
      osc.start(); osc.stop(ctx.currentTime + 0.33);
    }
  } catch { /* audio unavailable — fail silently */ }
}

// ── Haptics ──────────────────────────────────────────────────────────────────
function buzz(heavy = false) {
  // Android's touch haptics are off when the phone's touch vibration is off.
  if (Capacitor.getPlatform() === 'android') { AzanNative.vibrate({ ms: heavy ? 60 : 25 }).catch(() => {}); return; }
  if (Capacitor.isNativePlatform()) {
    Haptics.impact({ style: heavy ? ImpactStyle.Heavy : ImpactStyle.Light }).catch(() => {});
  } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(heavy ? 30 : 12);
  }
}

// ── One glossy 3D bead (reusable for the strand and the skin tray) ────────────
// `gid` must be unique within the whole document, so callers namespace it.
const BeadSphere: React.FC<{
  gid: string; skin: BeadSkin; cx: number; cy: number; r: number;
  active?: boolean;
}> = ({ gid, skin, cx, cy, r, active }) => (
  <g>
    <defs>
      <radialGradient id={gid} cx="35%" cy="30%" r="75%">
        <stop offset="0%"  stopColor={skin.hi} />
        <stop offset="45%" stopColor={skin.mid} />
        <stop offset="100%" stopColor={skin.lo} />
      </radialGradient>
    </defs>
    {/* contact shadow under the bead */}
    <ellipse cx={cx} cy={cy + r * 0.92} rx={r * 0.72} ry={r * 0.2}
      fill="#000" opacity={0.28} />
    {/* active halo */}
    {active && <circle cx={cx} cy={cy} r={r + 4} fill="none" stroke={GREEN} strokeWidth={2} opacity={0.9} />}
    {/* body */}
    <circle cx={cx} cy={cy} r={r} fill={`url(#${gid})`} stroke={skin.rim} strokeWidth={Math.max(1, r * 0.06)} />
    {/* watermelon pips */}
    {skin.seeds && [-0.28, 0.05, 0.3].map((dx, i) => (
      <ellipse key={i} cx={cx + dx * r} cy={cy + (i - 1) * r * 0.28 + r * 0.1}
        rx={r * 0.06} ry={r * 0.11} fill="#1c0d0d"
        transform={`rotate(${dx * 40} ${cx + dx * r} ${cy + (i - 1) * r * 0.28 + r * 0.1})`} />
    ))}
    {/* specular highlight */}
    <ellipse cx={cx - r * 0.32} cy={cy - r * 0.38} rx={r * 0.3} ry={r * 0.2}
      fill="#fff" opacity={0.55}
      transform={`rotate(-30 ${cx - r * 0.32} ${cy - r * 0.38})`} />
  </g>
);

// ── Bead strand (an animated tasbih: each count slides a bead across) ─────────
// The strand is a window of beads centred on the current count. As `count`
// rises, every bead's target x shifts one slot left, and each bead's CSS
// transform transitions to it — so a bead visibly glides from the right
// (un-recited) side, across the centre marker, to the left (recited) side,
// exactly like flicking a physical bead. Beads that scroll past the edge are
// clipped by the viewBox; new ones enter from the right off-screen.
const SVG_W = 340, SVG_H = 122;
const CENTER_X = SVG_W / 2;
const SPACING = 42;          // gap between adjacent bead centres
const BEAD_R = 17;
const EDGE_Y = 48, SAG = 22; // string droops lowest at the centre
const WINDOW = 6;            // beads rendered on each side of the active one

function curveY(x: number): number {
  let nx = (x - CENTER_X) / (SVG_W / 2);
  if (nx < -1) nx = -1; if (nx > 1) nx = 1;
  return EDGE_Y + SAG * (1 - nx * nx); // parabola: low in the middle
}

const BeadStrand: React.FC<{ skin: BeadSkin; count: number; pulse: boolean }> = ({ skin, count, pulse }) => {
  const indices: number[] = [];
  for (let i = count - WINDOW; i <= count + WINDOW; i++) indices.push(i);
  // Static string: a quadratic whose apex gives the mid a droop of SAG.
  const d = `M 0 ${EDGE_Y} Q ${CENTER_X} ${EDGE_Y + 2 * SAG} ${SVG_W} ${EDGE_Y}`;
  return (
    <svg width="100%" viewBox={`0 0 ${SVG_W} ${SVG_H}`} style={{ display: 'block' }}>
      <path d={d} fill="none" stroke={skin.rim} strokeWidth={2.5} opacity={0.5} strokeLinecap="round" />
      {/* centre marker — the bead sitting here is the one just recited */}
      <path d={`M ${CENTER_X - 7} 6 L ${CENTER_X + 7} 6 L ${CENTER_X} 16 Z`} fill={GREEN} opacity={0.85} />
      {indices.map((i) => {
        const pos = i - count;               // 0 = centre (active)
        const x = CENTER_X + pos * SPACING;
        const y = curveY(x);
        const active = i === count;
        // fade beads as they approach either edge so entry/exit is soft
        const dist = Math.abs(x - CENTER_X);
        const op = dist >= CENTER_X ? 0 : dist > CENTER_X - 46 ? (CENTER_X - dist) / 46 : 1;
        const scale = active && pulse ? 1.16 : active ? 1.06 : 1;
        return (
          <g key={i} style={{
            transform: `translate(${x}px, ${y}px) scale(${scale})`,
            transition: 'transform .28s cubic-bezier(.34,1.4,.6,1), opacity .28s linear',
            opacity: op,
          }}>
            <BeadSphere gid={`strand-${((i % 997) + 997) % 997}`} skin={skin} cx={0} cy={0} r={BEAD_R} active={active} />
          </g>
        );
      })}
    </svg>
  );
};

// ── Main component ───────────────────────────────────────────────────────────
export const Dhikr: React.FC<Props> = ({ state, onChangeState, lang, custom }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const m = state.muslim || {};

  const presetId = m.dhikrPreset || 'subhanallah';
  const preset   = PRESETS.find((p) => p.id === presetId) || PRESETS[0];
  const [customCount, setCustomCount] = useState(0);
  const count    = custom ? customCount : (m.dhikrSessionCount || 0);

  const [skinId, setSkinId]       = useState<string>(() => localStorage.getItem('dhikr:beadType') || 'olive');
  const [target, setTarget]       = useState<number>(custom ? custom.target : preset.target);
  const [editing, setEditing]     = useState(false);
  const [muted, setMuted]         = useState<boolean>(() => localStorage.getItem('dhikr:muted') === '1');
  const [pulse, setPulse]         = useState(false);

  // One-time swipe teaching overlay — shown the first time anyone opens a
  // counter (main tasbih or a Recite-in-tasbih), then remembered for good.
  const [showSwipeTeach, setShowSwipeTeach] = useState<boolean>(() => {
    try { return localStorage.getItem('dhikr:swipeTeachSeen') !== '1'; } catch { return false; }
  });
  const dismissSwipeTeach = useCallback(() => {
    setShowSwipeTeach(false);
    try { localStorage.setItem('dhikr:swipeTeachSeen', '1'); } catch {}
  }, []);
  useEffect(() => {
    if (!showSwipeTeach) return;
    const t = setTimeout(dismissSwipeTeach, 5000);
    return () => clearTimeout(t);
  }, [showSwipeTeach, dismissSwipeTeach]);

  // Migrate any legacy saved skin id (wood/aqeeq/pearl) to the new set.
  const skin = BEAD_SKINS.find((b) => b.id === skinId)
    || BEAD_SKINS.find((b) => (skinId === 'wood' && b.id === 'olive') || (skinId === 'aqeeq' && b.id === 'watermelon'))
    || BEAD_SKINS[0];

  const patch = (p: Partial<MuslimState>) => onChangeState({ muslim: { ...m, ...p } });

  const safeTarget = Math.max(1, target);
  const loop      = Math.floor(count / safeTarget) + 1;
  const inLoop    = count % safeTarget;
  const complete  = count > 0 && inLoop === 0;

  const firePulse = () => { setPulse(true); window.setTimeout(() => setPulse(false), 160); };

  const tap = useCallback(() => {
    const willComplete = (count + 1) % safeTarget === 0;
    if (!muted) playSound(skin.sound);
    buzz(willComplete);
    firePulse();
    const today = ymd(new Date());
    const daily = { ...(m.dhikrDaily || {}) };
    daily[today] = (daily[today] || 0) + 1;
    if (custom) setCustomCount(count + 1);
    patch({
      ...(custom ? {} : { dhikrSessionCount: count + 1 }),
      dhikrTotal: (m.dhikrTotal || 0) + 1,
      dhikrDaily: daily,
    });
    if (willComplete) custom?.onComplete?.();
  }, [count, safeTarget, skin, m, muted, custom]);

  const decrease = useCallback(() => {
    if (count <= 0) return;
    buzz(false);
    firePulse();
    const today = ymd(new Date());
    const daily = { ...(m.dhikrDaily || {}) };
    daily[today] = Math.max(0, (daily[today] || 0) - 1);
    if (custom) setCustomCount(count - 1);
    patch({
      ...(custom ? {} : { dhikrSessionCount: count - 1 }),
      dhikrTotal: Math.max(0, (m.dhikrTotal || 0) - 1),
      dhikrDaily: daily,
    });
  }, [count, m, custom]);

  const reset = () => (custom ? setCustomCount(0) : patch({ dhikrSessionCount: 0 }));

  const pickPreset = (p: Preset) => { setTarget(p.target); patch({ dhikrPreset: p.id, dhikrSessionCount: 0 }); };

  const pickSkin = (id: string) => { setSkinId(id); localStorage.setItem('dhikr:beadType', id); };

  const toggleMute = () => { const n = !muted; setMuted(n); localStorage.setItem('dhikr:muted', n ? '1' : '0'); };

  // Tap anywhere to count; a right-to-left swipe decreases. Pointer events unify
  // touch + mouse and let us tell a tap from a swipe by horizontal travel.
  const downRef = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent) => { if (showSwipeTeach) dismissSwipeTeach(); downRef.current = { x: e.clientX, y: e.clientY }; };
  const onUp = (e: React.PointerEvent) => {
    const s = downRef.current; downRef.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0) tap();          // swipe right → count up
      else decrease();            // swipe left  → count down
    } else if (Math.abs(dx) < 14 && Math.abs(dy) < 14) {
      tap();                      // tap → count up
    }
  };

  const todayCount = (m.dhikrDaily || {})[ymd(new Date())] || 0;

  return (
    <div style={{ padding: '6px 16px 30px' }}>

      {/* ── Top controls: (back to Azkar) + reset + sound ── */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginBottom: 2 }}>
        {custom && !custom.hideBack && (
          <button onClick={custom.onBack} aria-label={A('رجوع إلى الذكر', 'Back to the dhikr')}
            style={{ marginInlineEnd: 'auto', background: 'none', border: 'none', cursor: 'pointer',
              color: 'rgb(var(--acc2))', fontSize: 14, fontWeight: 800, padding: '6px 2px' }}>
            {A('→ رجوع', '← Back')}
          </button>
        )}
        <button onClick={reset} aria-label={A('إعادة الضبط','reset')}
          style={{ background: 'rgba(var(--fg),.06)', border: '1px solid rgba(var(--fg),.12)',
            borderRadius: 10, width: 38, height: 38, cursor: 'pointer', color: 'rgb(var(--fg))', fontSize: 17 }}>
          ↺
        </button>
        <button onClick={toggleMute} aria-label={A('الصوت','sound')}
          style={{ background: 'rgba(var(--fg),.06)', border: '1px solid rgba(var(--fg),.12)',
            borderRadius: 10, width: 38, height: 38, cursor: 'pointer', color: 'rgb(var(--fg))', fontSize: 16 }}>
          {muted ? '🔇' : '🔊'}
        </button>
      </div>

      {/* ── Loop badge ── */}
      <div style={{ textAlign: 'center', color: 'rgba(var(--fg),0.6)', fontSize: 14, fontWeight: 700, marginTop: 2 }}>
        {A('الجولة', 'Loop')} {loop}
      </div>

      {/* ── Big count / target, inside a progress ring ── */}
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6 }}>
        <div style={{ position: 'relative', width: 176, height: 176 }}>
          <svg width={176} height={176} viewBox="0 0 176 176" style={{ transform: 'rotate(-90deg)' }}>
            <circle cx={88} cy={88} r={80} fill="none" stroke="rgba(var(--fg),.08)" strokeWidth={9} />
            <circle cx={88} cy={88} r={80} fill="none" stroke={GREEN} strokeWidth={9} strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 80}
              strokeDashoffset={2 * Math.PI * 80 * (1 - (complete ? 1 : inLoop / safeTarget))}
              style={{ transition: 'stroke-dashoffset .25s ease', filter: pulse ? `drop-shadow(0 0 6px ${GREEN})` : 'none' }} />
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ fontSize: 58, fontWeight: 900, color: 'rgb(var(--acc2))', lineHeight: 1,
              transform: pulse ? 'scale(1.08)' : 'scale(1)', transition: 'transform .12s ease' }}>
              {String(inLoop).padStart(2, '0')}
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'rgba(var(--fg),0.6)', fontSize: 16, fontWeight: 700, marginTop: 2 }}>
              {editing ? (
                <input
                  type="number" min={1} autoFocus value={target}
                  onChange={(e) => setTarget(Math.max(1, Number(e.target.value) || 1))}
                  onBlur={() => setEditing(false)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setEditing(false); }}
                  style={{ width: 54, background: 'rgb(var(--panel))', color: 'rgb(var(--fg))', border: `1px solid ${GREEN}`,
                    borderRadius: 8, padding: '2px 6px', fontSize: 15, textAlign: 'center' }} />
              ) : (
                <span>/ {safeTarget}</span>
              )}
              <button onClick={() => setEditing((v) => !v)} aria-label={A('تعديل الهدف','edit target')}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(var(--fg),0.6)', fontSize: 14, padding: 2 }}>
                ✎
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── Current dhikr text (long azkar get a smaller, scrollable box) ── */}
      {custom ? (
        <div style={{ marginTop: 10 }}>
          <div style={{ textAlign: 'center', color: 'rgba(var(--fg),0.6)', fontSize: 12, fontWeight: 800 }}>{custom.title}</div>
          <div style={{ textAlign: 'center', color: 'rgb(var(--fg))', fontWeight: 700, direction: 'rtl', fontFamily: 'serif',
            fontSize: custom.ar.length > 140 ? 16 : custom.ar.length > 60 ? 19 : 24, lineHeight: 1.9,
            maxHeight: 150, overflowY: 'auto', marginTop: 6, padding: '8px 12px', borderRadius: 14,
            background: 'rgba(var(--acc),.08)', border: '1px solid rgba(var(--acc),.2)' }}>
            {custom.ar}
          </div>
          {custom.translation && (
            <div style={{ textAlign: 'center', color: 'rgba(var(--fg),0.6)', fontSize: 12.5, lineHeight: 1.5, marginTop: 8, padding: '0 6px' }}>
              {custom.translation}
            </div>
          )}
        </div>
      ) : (
        <div style={{ textAlign: 'center', fontSize: 22, color: 'rgb(var(--fg))', fontWeight: 800,
          direction: 'rtl', marginTop: 8, fontFamily: 'serif' }}>
          {preset.ar}
        </div>
      )}

      {/* ── Tap / swipe surface with the bead strand ── */}
      <div
        onPointerDown={onDown}
        onPointerUp={onUp}
        style={{ position: 'relative', marginTop: 14, padding: '18px 0 6px', cursor: 'pointer',
          touchAction: 'none', WebkitTapHighlightColor: 'transparent', userSelect: 'none' }}>
        <BeadStrand skin={skin} count={count} pulse={pulse} />

        {/* One-time swipe-teaching overlay — arrows showing which way to swipe. */}
        {showSwipeTeach && (
          <>
            <style>{`
              @keyframes m360swipehand { 0% { transform: translateX(-34px); opacity: 0; } 18% { opacity: 1; } 82% { opacity: 1; } 100% { transform: translateX(34px); opacity: 0; } }
              @keyframes m360swipearrow { 0%,100% { opacity: .25; } 50% { opacity: 1; } }
            `}</style>
            <div onClick={dismissSwipeTeach} className="on-solid"
              style={{ position: 'absolute', inset: 0, zIndex: 20, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 2,
                background: 'rgba(0,0,0,0.72)', borderRadius: 14, cursor: 'pointer' }}>
              <div dir="ltr" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 30, animation: 'm360swipehand 1.6s ease-in-out infinite' }}>👉</span>
                {[0, 1, 2].map(i => (
                  <span key={i} style={{ color: '#fff', fontSize: 24, fontWeight: 900,
                    animation: `m360swipearrow 1.1s ease-in-out ${i * 0.18}s infinite` }}>›</span>
                ))}
              </div>
              <div style={{ color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 13, marginTop: 8, textShadow: '0 1px 3px #000' }}>
                {A('اسحب لليمين لبدء العدّ', 'Swipe right to start counting')}
              </div>
              <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>
                {A('اضغط للمتابعة', 'tap to continue')}
              </div>
            </div>
          </>
        )}
        <div style={{ textAlign: 'center', color: complete ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.6)',
          fontSize: 13, marginTop: 14, fontWeight: complete ? 800 : 500, lineHeight: 1.5 }}>
          {complete
            ? A('✓ اكتملت الجولة', '✓ Loop complete')
            : (<>
                {A('اضغط أو اسحب لليمين للعدّ', 'Tap or swipe right to count')}<br />
                <span style={{ fontSize: 12, opacity: .8 }}>
                  {A('← اسحب لليسار للإنقاص', 'swipe left to go back →')}
                </span>
              </>)}
        </div>
      </div>

      {/* ── Dhikr preset chips (not when reciting one dhikr from Azkar) ── */}
      {!custom && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 18, marginBottom: 16, justifyContent: 'center' }}>
        {PRESETS.map((p) => (
          <button key={p.id} onClick={() => pickPreset(p)}
            style={{ padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
              border: `1px solid ${p.id === presetId ? GREEN : 'rgba(var(--fg),.12)'}`,
              background: p.id === presetId ? 'rgba(var(--acc),.16)' : 'transparent',
              color: p.id === presetId ? 'rgb(var(--fg))' : 'rgba(var(--fg),.6)' }}>
            {A(p.ar, p.en)}
          </button>
        ))}
      </div>}
      {custom && <div style={{ height: 16 }} />}

      {/* ── Bead skin tray (realistic spheres) ── */}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
        {BEAD_SKINS.map((b) => {
          const active = b.id === skin.id;
          return (
            <button key={b.id} onClick={() => pickSkin(b.id)} aria-label={b.nameEn}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2,
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{ width: 46, height: 46, borderRadius: '50%',
                boxShadow: active ? `0 0 0 2px ${GREEN}, 0 4px 10px rgba(0,0,0,.4)` : '0 3px 8px rgba(0,0,0,.35)' }}>
                <svg width={46} height={46} viewBox="0 0 46 46">
                  <BeadSphere gid={`tray-${b.id}`} skin={b} cx={23} cy={22} r={19} />
                </svg>
              </div>
              <span style={{ fontSize: 12, fontWeight: 700, color: active ? 'rgb(var(--fg))' : 'rgba(var(--fg),.6)' }}>
                {A(b.nameAr, b.nameEn)}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Stats ── */}
      <div style={{ marginTop: 16, textAlign: 'center', color: 'rgba(var(--fg),0.6)', fontSize: 13 }}>
        {A('اليوم', 'Today')}: <b style={{ color: 'rgb(var(--fg))' }}>{todayCount}</b>
        {' · '}
        {A('الإجمالي', 'All-time')}: <b style={{ color: 'rgb(var(--fg))' }}>{m.dhikrTotal || 0}</b>
      </div>
    </div>
  );
};
