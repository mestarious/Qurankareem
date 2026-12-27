import React from 'react';
import { Icon } from './Icons';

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

/** The tile's icon on a tinted square. */
export const FolderIcon: React.FC<{ name: string; size?: number }> = ({ name, size = 48 }) => (
  <span style={{ position: 'relative', flexShrink: 0, width: size, height: size, borderRadius: size * .32, display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(var(--acc2),.15)' }}>
    <Icon name={name} sz={size * .54} col="rgb(var(--acc2))" />
  </span>
);
