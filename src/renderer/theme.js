// Blossom theme: pastel pink surfaces with plum text, and a plum dark mode.
const hexToRgb = (h) => {
  const s = h.replace('#', '');
  const n = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbToHex = (r) => `#${r.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, t) => {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
};
const luminance = (h) => {
  const [r, g, b] = hexToRgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Plum or white, whichever reads better on this color. */
const textOn = (h) => (luminance(h) > 0.24 ? '#3d1029' : '#ffffff');

export const ACCENTS = [
  { name: 'Rose', hex: '#d63384' },
  { name: 'Bubblegum', hex: '#ff7ac0' },
  { name: 'Orchid', hex: '#b03fbf' },
  { name: 'Lavender', hex: '#9a6fe0' },
  { name: 'Berry', hex: '#a81e5b' },
  { name: 'Coral', hex: '#ec5f6f' },
  { name: 'Peach', hex: '#ff9a76' },
  { name: 'Mint', hex: '#2f9e8a' },
];

export function buildPalette(accent, dark) {
  if (dark) {
    const bg = '#24141f';
    const primary = mix(accent, '#ffffff', 0.3);
    return {
      '--bg': bg,
      '--sidebar': '#2b1825',
      '--surface-1': '#2f1b29',
      '--surface-2': '#3a2233',
      '--surface-3': '#4a2b41',
      '--surface-4': '#5d3852',
      '--on-surface': '#fde8f3',
      '--on-surface-var': '#cf9fba',
      '--on-surface-soft': '#f0cde0',
      '--outline': '#633c57',
      '--outline-var': '#432939',
      '--primary': primary,
      '--on-primary': textOn(primary),
      '--accent-text': mix(accent, '#ffffff', 0.45),
      '--primary-container': mix(bg, accent, 0.32),
      '--petal': mix(accent, '#ffffff', 0.55),
      '--petal-heart': mix(accent, '#ffffff', 0.1),
      '--scrim': 'rgba(20,6,15,.62)',
      '--shadow': 'rgba(10,0,7,.6)',
      '--placeholder': '#38212f',
    };
  }
  const bg = '#fff6fa';
  return {
    '--bg': bg,
    '--sidebar': '#ffe9f3',
    '--surface-1': '#ffffff',
    '--surface-2': '#fff0f7',
    '--surface-3': '#ffdcec',
    '--surface-4': '#f9c6dd',
    '--on-surface': '#4a1a35',
    '--on-surface-var': '#94587a',
    '--on-surface-soft': '#6b2f50',
    '--outline': '#f3b8d3',
    '--outline-var': '#fbd6e6',
    '--primary': accent,
    '--on-primary': textOn(accent),
    '--accent-text': mix(accent, '#4a1a35', luminance(accent) > 0.24 ? 0.5 : 0.12),
    '--primary-container': mix('#ffffff', accent, 0.17),
    '--petal': mix('#ffffff', accent, 0.34),
    '--petal-heart': accent,
    '--scrim': 'rgba(94,28,64,.32)',
    '--shadow': 'rgba(190,50,120,.3)',
    '--placeholder': '#ffe1ee',
  };
}
