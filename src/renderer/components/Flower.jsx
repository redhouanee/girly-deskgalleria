import React from 'react';

/** The five-petal flower from the app icon. */
export default function Flower({ size = 24, className = '', style }) {
  return (
    <svg className={`flower ${className}`} width={size} height={size} viewBox="-50 -50 100 100" style={style} aria-hidden="true">
      {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-27" rx="15.5" ry="22" transform={`rotate(${a + 12})`} />)}
      <circle r="9.5" />
    </svg>
  );
}
