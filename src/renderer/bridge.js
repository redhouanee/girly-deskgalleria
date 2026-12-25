// The only file that talks to the Rust side.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export const api = {
  getSettings: () => invoke('settings_get'),
  setSettings: (patch) => invoke('settings_set', { patch }),
  getLibrary: () => invoke('library_get'),
  scan: () => invoke('library_scan'),
  onScanProgress: (cb) => {
    const off = listen('scan-progress', (e) => cb(e.payload));
    return () => { off.then((f) => f()); };
  },
  pickFolders: () => invoke('pick_folders'),
  defaultFolders: () => invoke('default_folders'),
  showInFolder: (path) => invoke('show_in_folder', { path }),
  openExternal: (path) => invoke('open_external', { path }),
  trash: (path) => invoke('trash', { path }),
  copyText: (text) => invoke('copy_text', { text }),
  copyImage: (path) => invoke('copy_image', { path }),
  getExif: (path) => invoke('get_exif', { path }),
  cacheInfo: () => invoke('cache_info'),
  clearCache: () => invoke('cache_clear'),
  appInfo: () => invoke('app_info'),
  contextMenu,
  minimize: () => invoke('win_minimize'),
  toggleMaximize: () => invoke('win_toggle_max'),
  isMaximized: () => invoke('win_is_max'),
  closeWindow: () => invoke('win_close'),
};

// ---------------------------------------------------------------- right-click menu
const cursor = { x: 0, y: 0 };
let closeMenu = null;

/** Shows a menu at the mouse and resolves with the chosen id, or null. */
function contextMenu(items) {
  closeMenu?.(null);
  return new Promise((resolve) => {
    const before = document.activeElement;
    const el = document.createElement('div');
    el.className = 'menu context-menu';
    el.setAttribute('role', 'menu');
    for (const it of items) {
      if (it.type === 'separator') { el.append(Object.assign(document.createElement('div'), { className: 'menu-sep' })); continue; }
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'menu-item', textContent: it.label, disabled: it.enabled === false });
      b.setAttribute('role', 'menuitem');
      b.onclick = () => done(it.id);
      el.append(b);
    }
    document.body.append(el);
    el.style.left = `${Math.max(4, Math.min(cursor.x, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(4, Math.min(cursor.y, window.innerHeight - el.offsetHeight - 8))}px`;

    const outside = (e) => { if (!el.contains(e.target)) done(null); };
    const cancel = () => done(null);
    const key = (e) => {
      e.stopPropagation();
      e.preventDefault();
      const all = [...el.querySelectorAll('button:not(:disabled)')];
      const i = all.indexOf(document.activeElement);
      if (e.key === 'Escape') done(null);
      else if (e.key === 'ArrowDown') all[(i + 1) % all.length].focus();
      else if (e.key === 'ArrowUp') all[(i <= 0 ? all.length : i) - 1].focus();
      else if (e.key === 'Enter' && i >= 0) all[i].click();
    };
    function done(id) {
      window.removeEventListener('mousedown', outside, true);
      window.removeEventListener('wheel', cancel, true);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', key, true);
      el.remove();
      closeMenu = null;
      before?.focus?.({ preventScroll: true });
      resolve(id);
    }
    window.addEventListener('mousedown', outside, true);
    window.addEventListener('wheel', cancel, true);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', key, true);
    closeMenu = done;
  });
}

// ---------------------------------------------------------------- behave like an app, not a web page
window.addEventListener('contextmenu', (e) => {
  cursor.x = e.clientX;
  cursor.y = e.clientY;
  if (!e.target.closest?.('input')) e.preventDefault();
}, true);

window.addEventListener('keydown', (e) => {
  // browser shortcuts: reload, print, save, find next, downloads, source
  if (['F5', 'F7', 'F3'].includes(e.key) || (e.ctrlKey && 'rpsgju'.includes(e.key.toLowerCase()))) e.preventDefault();
}, true);

// Drag the window by its top bar; double-click maximizes.
window.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !e.target.closest?.('.drag, .v-topbar') || e.target.closest('button, input, label, .menu-wrap')) return;
  e.preventDefault();
  if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur();
  invoke(e.detail === 2 ? 'win_toggle_max' : 'win_drag');
});
