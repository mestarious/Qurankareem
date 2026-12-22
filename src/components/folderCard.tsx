import React from 'react';

/** Themed surface shared by every folder/feature tile. */
export const folderStyle: React.CSSProperties = {
  background: 'linear-gradient(150deg, rgba(var(--acc),.14), rgba(var(--acc),.04)), rgb(var(--card))',
  border: '1px solid rgba(var(--acc),.28)',
  color: 'rgb(var(--fg))',
};

/** The decorative corner bubble on the tiles. */
export const CornerBubble: React.FC = () => (
  <span aria-hidden="true" style={{
    position: 'absolute', bottom: -18, insetInlineEnd: -18, width: 56, height: 56,
    borderRadius: '50%', background: 'rgba(var(--acc),.09)', pointerEvents: 'none',
  }} />
);
