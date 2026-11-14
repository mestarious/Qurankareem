import React from 'react';

// The gradient "folder" look from the Muslim tab, reused for the Block-tab cards
// (Select apps, Quit Coach, Prayer-time lock, Scheduled lock) so they match.

export const darken = (hex: string, f = 0.42): string => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = Math.round(((n >> 16) & 255) * (1 - f));
  const g = Math.round(((n >> 8) & 255) * (1 - f));
  const b = Math.round((n & 255) * (1 - f));
  return `rgb(${r}, ${g}, ${b})`;
};

/** Gradient background + border + shadow for a folder-style card of this colour. */
export const folderStyle = (color: string): React.CSSProperties => ({
  backgroundImage: `linear-gradient(150deg, ${color}, ${darken(color)})`,
  border: '1px solid rgba(255,255,255,0.15)',
  boxShadow: `0 6px 16px ${darken(color)}55`,
});

/** The decorative corner bubble the Muslim-tab tiles use. */
export const CornerBubble: React.FC = () => (
  <span aria-hidden="true" style={{
    position: 'absolute', bottom: -18, insetInlineEnd: -18, width: 56, height: 56,
    borderRadius: '50%', background: 'rgba(255,255,255,0.13)', pointerEvents: 'none',
  }} />
);

/** The emoji in a tinted rounded square, as on the Muslim folders. */
export const FolderIcon: React.FC<{ emoji: string; size?: number }> = ({ emoji, size = 44 }) => (
  <span style={{
    width: size, height: size, borderRadius: size * 0.3, flexShrink: 0,
    background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.22)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.5,
  }}>{emoji}</span>
);

/** Shared text shadow so white text stays readable on the gradient. */
export const FOLDER_TEXT_SHADOW = '0 1px 3px rgba(0,0,0,0.3)';

/** A compact gradient folder tile (two per row) that opens a window when tapped. */
export const BlockTile: React.FC<{
  emoji: string; color: string; title: string; status: string; onTap: () => void;
}> = ({ emoji, color, title, status, onTap }) => {
  const [pressed, setPressed] = React.useState(false);
  return (
    <button
      onClick={onTap}
      onMouseDown={() => setPressed(true)} onMouseUp={() => setPressed(false)} onMouseLeave={() => setPressed(false)}
      onTouchStart={() => setPressed(true)} onTouchEnd={() => setPressed(false)}
      style={{
        ...folderStyle(color), position: 'relative', overflow: 'hidden', borderRadius: 14,
        padding: '10px 12px 9px', minHeight: 72, cursor: 'pointer', textAlign: 'start',
        display: 'flex', flexDirection: 'column', gap: 4,
        transform: pressed ? 'scale(0.96)' : 'scale(1)', transition: 'transform 0.1s',
      }}
    >
      <CornerBubble />
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <FolderIcon emoji={emoji} size={30} />
        <span style={{ fontSize: 18, color: 'rgba(255,255,255,0.7)' }}>›</span>
      </div>
      <div style={{ position: 'relative', marginTop: 'auto' }}>
        <div style={{ fontSize: 13.5, fontWeight: 900, color: '#fff', lineHeight: 1.2, textShadow: FOLDER_TEXT_SHADOW }}>{title}</div>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.85)', marginTop: 3 }}>{status}</div>
      </div>
    </button>
  );
};

/** A full-screen window (for a tile's settings) with a dark backdrop and a Back bar. */
export const BlockWindow: React.FC<{ onClose: () => void; backLabel: string; children: React.ReactNode }> = ({ onClose, backLabel, children }) => (
  <div style={{ position: 'fixed', inset: 0, zIndex: 9000, background: '#061f13', display: 'flex', flexDirection: 'column' }}>
    <div style={{ flexShrink: 0, padding: '14px 16px 10px' }}>
      <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.7)', fontSize: 14, fontWeight: 800, cursor: 'pointer', padding: '4px 2px' }}>
        {backLabel}
      </button>
    </div>
    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
      {children}
    </div>
  </div>
);
