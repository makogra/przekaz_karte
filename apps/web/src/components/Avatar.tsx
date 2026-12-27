import type { CSSProperties } from 'react';
import type { ReactElement } from 'react';

const COLORS = ['#e5484d', '#f76b15', '#ffb224', '#46a758', '#0091ff', '#8e4ec6', '#e93d82', '#12a594'];

const SYMBOLS = ['*', '●', '▲', '■', '✦', '♥', '☘', '✚'];

/**
 * Placeholder avatars (docs/ui_description.md): a pastel coloured tile with a
 * single symbol, keyed by the server's avatar key ('a'..'h').
 */
export function Avatar({ avatar, size = 'm' }: { avatar: string; size?: 's' | 'm' | 'l' }): ReactElement {
  const idx = avatar.charCodeAt(0) - 97;
  const color = COLORS[Math.abs(idx) % COLORS.length];
  const symbol = SYMBOLS[Math.abs(idx) % SYMBOLS.length];
  const side = size === 's' ? 28 : size === 'l' ? 72 : 44;
  const style: CSSProperties = {
    width: side,
    height: side,
    borderRadius: '50%',
    display: 'grid',
    placeItems: 'center',
    background: color,
    color: '#fff',
    fontWeight: 700,
    fontSize: side * 0.45,
    lineHeight: 1,
    userSelect: 'none',
  };
  return (
    <span className="avatar" style={style} aria-hidden="true">
      {symbol}
    </span>
  );
}