export { api } from './bridge.js';

export const mediaUrl = (p) => `http://dg.localhost/media?p=${encodeURIComponent(p)}`;
export const thumbUrl = (p, size, mtime) =>
  `http://dg.localhost/thumb?p=${encodeURIComponent(p)}&s=${size}&m=${mtime || 0}`;

/** Pick a cached thumbnail size bucket for a tile of `px` CSS pixels. */
export function thumbBucket(px) {
  const need = px * (window.devicePixelRatio || 1);
  if (need <= 256) return 256;
  if (need <= 400) return 400;
  return 640;
}

export function formatBytes(b) {
  if (!b) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  return `${(b / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${u[i]}`;
}

export const formatDate = (ms) =>
  new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export const formatDateTime = (ms) =>
  new Date(ms).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function sortItems(items, by, dir) {
  const k = dir === 'asc' ? 1 : -1;
  const arr = items.slice();
  if (by === 'name') arr.sort((a, b) => k * collator.compare(a.name, b.name));
  else if (by === 'size') arr.sort((a, b) => k * (a.size - b.size));
  else arr.sort((a, b) => k * (a.mtime - b.mtime));
  return arr;
}

export function sortAlbums(albums, by, dir) {
  const k = dir === 'asc' ? 1 : -1;
  const arr = albums.slice();
  if (by === 'name') arr.sort((a, b) => k * collator.compare(a.name, b.name));
  else if (by === 'count') arr.sort((a, b) => k * (a.count - b.count));
  else arr.sort((a, b) => k * (a.latest - b.latest));
  return arr;
}

export function plural(n, word) {
  return `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
}

export function countLabel(images, videos) {
  const parts = [];
  if (images) parts.push(plural(images, 'photo'));
  if (videos) parts.push(plural(videos, 'video'));
  return parts.join(' · ') || 'Empty';
}
