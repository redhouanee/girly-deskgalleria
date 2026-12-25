import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Drawer from './components/Drawer.jsx';
import VirtualGrid from './components/VirtualGrid.jsx';
import { AlbumCard, MediaTile } from './components/Tiles.jsx';
import Icon, { IconButton } from './components/Icon.jsx';
import MenuButton from './components/Menu.jsx';
import Viewer from './components/Viewer.jsx';
import Settings from './components/Settings.jsx';
import { api, sortAlbums, sortItems, countLabel, formatBytes } from './util.js';
import { buildPalette } from './theme.js';
import Flower from './components/Flower.jsx';
import WindowControls from './components/WindowControls.jsx';

const TITLES = { albums: 'Albums', all: 'All media', videos: 'Videos', favorites: 'Favorites', settings: 'Settings' };
const TITLE_ICONS = { albums: 'photo_library', album: 'folder', all: 'image', videos: 'movie', favorites: 'favorite', settings: 'settings' };

function useSystemDark() {
  const mq = useMemo(() => window.matchMedia('(prefers-color-scheme: dark)'), []);
  const [dark, setDark] = useState(mq.matches);
  useEffect(() => {
    const h = () => setDark(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [mq]);
  return dark;
}

export default function App() {
  const [settings, setSettings] = useState(null);
  const [lib, setLib] = useState({ albums: [], items: [] });
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [route, setRoute] = useState({ view: 'albums' });
  const history = useRef([]);
  const [query, setQuery] = useState('');
  const [viewer, setViewer] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState(null);
  const searchRef = useRef(null);
  const systemDark = useSystemDark();

  // ------------------------------------------------------------------ boot
  const rescan = useCallback(async () => {
    setScanning(true);
    try {
      const fresh = await api.scan();
      setLib(fresh);
    } finally {
      setScanning(false);
      setProgress(null);
    }
  }, []);

  useEffect(() => {
    const off = api.onScanProgress(setProgress);
    (async () => {
      const s = await api.getSettings();
      setSettings(s);
      const cached = await api.getLibrary();
      if (cached) setLib(cached); // instant start from the last scan
      if (s.folders.length) rescan();
    })();
    return off;
  }, [rescan]);

  const update = useCallback((patch) => {
    setSettings((s) => ({ ...s, ...patch }));
    api.setSettings(patch);
    if (patch.folders) setTimeout(() => rescan(), 0);
  }, [rescan]);

  const showToast = useCallback((text) => {
    setToast({ text, id: Date.now() });
  }, []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // ------------------------------------------------------------------ theme
  const dark = settings ? (settings.theme === 'dark' || (settings.theme === 'system' && systemDark)) : systemDark;
  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement;
    const pal = buildPalette(settings.accent, dark);
    for (const [k, v] of Object.entries(pal)) root.style.setProperty(k, v);
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.anim = settings.animations ? 'on' : 'off';
    root.style.setProperty('--speed', String(1 / settings.animSpeed));
  }, [settings, dark]);

  // ------------------------------------------------------------------ derived library
  const favSet = useMemo(() => new Set(settings?.favorites || []), [settings?.favorites]);
  const hiddenSet = useMemo(() => new Set((settings?.hiddenAlbums || []).map((p) => p.toLowerCase())), [settings?.hiddenAlbums]);

  const albumById = useMemo(() => {
    const m = new Map();
    for (const a of lib.albums) m.set(a.id, a);
    return m;
  }, [lib.albums]);

  const visibleItems = useMemo(() => {
    if (!settings) return [];
    return lib.items.filter((it) => {
      if (!settings.showVideos && it.type === 'video') return false;
      if (!settings.showGifs && it.ext === '.gif') return false;
      const a = albumById.get(it.album);
      return !(a && hiddenSet.has(a.path.toLowerCase()));
    });
  }, [lib.items, settings, albumById, hiddenSet]);

  const albums = useMemo(() => {
    const stats = new Map();
    for (const it of visibleItems) {
      let s = stats.get(it.album);
      if (!s) { s = { images: 0, videos: 0, size: 0, latest: 0, cover: null }; stats.set(it.album, s); }
      if (it.type === 'video') s.videos++; else s.images++;
      s.size += it.size;
      if (it.mtime >= s.latest) { s.latest = it.mtime; s.cover = it; }
    }
    const out = [];
    for (const [id, s] of stats) {
      const a = albumById.get(id);
      if (a) out.push({ ...a, ...s, count: s.images + s.videos });
    }
    return out;
  }, [visibleItems, albumById]);

  const totalBytes = useMemo(() => visibleItems.reduce((n, it) => n + it.size, 0), [visibleItems]);
  const counts = useMemo(() => ({
    albums: albums.length,
    all: visibleItems.length,
    videos: visibleItems.filter((i) => i.type === 'video').length,
    favorites: visibleItems.filter((i) => favSet.has(i.path)).length,
  }), [albums, visibleItems, favSet]);

  const currentAlbum = route.view === 'album' ? albums.find((a) => a.id === route.albumId) : null;

  const q = query.trim().toLowerCase();
  const shownAlbums = useMemo(() => {
    if (!settings) return [];
    const list = q ? albums.filter((a) => a.name.toLowerCase().includes(q)) : albums;
    return sortAlbums(list, settings.albumSort, settings.albumSortDir);
  }, [albums, q, settings?.albumSort, settings?.albumSortDir]);

  const shownItems = useMemo(() => {
    if (!settings) return [];
    let list;
    switch (route.view) {
      case 'album': list = visibleItems.filter((i) => i.album === route.albumId); break;
      case 'all': list = visibleItems; break;
      case 'videos': list = visibleItems.filter((i) => i.type === 'video'); break;
      case 'favorites': list = visibleItems.filter((i) => favSet.has(i.path)); break;
      default: return [];
    }
    if (q) list = list.filter((i) => i.name.toLowerCase().includes(q));
    return sortItems(list, settings.itemSort, settings.itemSortDir);
  }, [route, visibleItems, favSet, q, settings?.itemSort, settings?.itemSortDir]);

  // ------------------------------------------------------------------ navigation
  const go = useCallback((next) => {
    setRoute((cur) => {
      if (cur.view === next.view && cur.albumId === next.albumId) return cur;
      history.current.push(cur);
      return next;
    });
    setQuery('');
  }, []);
  const back = useCallback(() => {
    const prev = history.current.pop();
    if (prev) { setRoute(prev); setQuery(''); }
  }, []);

  const openViewer = useCallback((list, index, slideshow = false) => {
    if (list.length) setViewer({ list, index, slideshow });
  }, []);

  // ------------------------------------------------------------------ actions
  const toggleFav = useCallback((item) => {
    setSettings((s) => {
      const has = s.favorites.includes(item.path);
      const favorites = has ? s.favorites.filter((p) => p !== item.path) : [...s.favorites, item.path];
      api.setSettings({ favorites });
      return { ...s, favorites };
    });
  }, []);

  const removeItem = useCallback((item) => {
    setLib((l) => ({ ...l, items: l.items.filter((i) => i.path !== item.path) }));
  }, []);

  const askDelete = useCallback((item, after) => {
    setDialog({
      icon: 'delete',
      title: 'Move to Recycle Bin?',
      text: `"${item.name}" will be moved to the Windows Recycle Bin. You can restore it from there.`,
      confirm: 'Move to Recycle Bin',
      onConfirm: async () => {
        const ok = await api.trash(item.path);
        if (ok) { removeItem(item); showToast('Moved to Recycle Bin'); after?.(); } else showToast('Windows did not allow deleting this file');
      },
    });
  }, [removeItem, showToast]);

  const hideAlbum = useCallback((album) => {
    update({ hiddenAlbums: [...settings.hiddenAlbums, album.path] });
    showToast(`"${album.name}" hidden — restore it in Settings`);
  }, [settings, update, showToast]);

  const albumMenu = useCallback(async (album) => {
    const id = await api.contextMenu([
      { id: 'open', label: 'Open album' },
      { id: 'slide', label: 'Play slideshow' },
      { type: 'separator' },
      { id: 'explorer', label: 'Show in File Explorer' },
      { id: 'copy', label: 'Copy folder path' },
      { type: 'separator' },
      { id: 'hide', label: 'Hide album' },
    ]);
    if (id === 'open') go({ view: 'album', albumId: album.id });
    if (id === 'slide') {
      const list = sortItems(visibleItems.filter((i) => i.album === album.id), settings.itemSort, settings.itemSortDir);
      openViewer(list, 0, true);
    }
    if (id === 'explorer') api.showInFolder(album.cover?.path || album.path);
    if (id === 'copy') { api.copyText(album.path); showToast('Path copied'); }
    if (id === 'hide') hideAlbum(album);
  }, [go, visibleItems, settings, openViewer, hideAlbum, showToast]);

  const itemMenu = useCallback(async (item, index) => {
    const fav = favSet.has(item.path);
    const id = await api.contextMenu([
      { id: 'open', label: 'Open' },
      { id: 'fav', label: fav ? 'Remove from favorites' : 'Add to favorites' },
      { type: 'separator' },
      { id: 'external', label: 'Open with default app' },
      { id: 'explorer', label: 'Show in File Explorer' },
      { id: 'copyimg', label: 'Copy image', enabled: item.type === 'image' },
      { id: 'copy', label: 'Copy file path' },
      { type: 'separator' },
      { id: 'delete', label: 'Move to Recycle Bin' },
    ]);
    if (id === 'open') openViewer(shownItems, index);
    if (id === 'fav') toggleFav(item);
    if (id === 'external') api.openExternal(item.path);
    if (id === 'explorer') api.showInFolder(item.path);
    if (id === 'copyimg') showToast((await api.copyImage(item.path)) ? 'Image copied' : 'This format cannot be copied');
    if (id === 'copy') { api.copyText(item.path); showToast('Path copied'); }
    if (id === 'delete') askDelete(item);
  }, [favSet, openViewer, shownItems, toggleFav, askDelete, showToast]);

  const addFolders = useCallback(async (paths) => {
    const picked = paths || (await api.pickFolders());
    if (!picked?.length) return;
    const have = new Set(settings.folders.map((f) => f.toLowerCase()));
    const add = picked.filter((p) => !have.has(p.toLowerCase()));
    if (add.length) { update({ folders: [...settings.folders, ...add] }); showToast(`Added ${add.length} folder${add.length > 1 ? 's' : ''} — scanning…`); }
  }, [settings, update, showToast]);

  const zoomGrid = useCallback((dir) => {
    setSettings((s) => {
      if (!s) return s;
      const key = route.view === 'albums' ? 'albumSize' : 'itemSize';
      const [min, max, step] = key === 'albumSize' ? [130, 360, 24] : [90, 320, 20];
      const v = Math.max(min, Math.min(max, s[key] + dir * step));
      if (v === s[key]) return s;
      api.setSettings({ [key]: v });
      return { ...s, [key]: v };
    });
  }, [route.view]);

  // ------------------------------------------------------------------ keyboard / mouse shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if (viewer || dialog) return;
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
      if (e.ctrlKey && e.key.toLowerCase() === 'b') { e.preventDefault(); update({ drawerOpen: !settings.drawerOpen }); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); searchRef.current?.focus(); }
      else if (e.key === 'F5') { e.preventDefault(); rescan(); }
      else if ((e.altKey && e.key === 'ArrowLeft') || (e.key === 'Backspace' && !typing)) { e.preventDefault(); back(); }
      else if (e.key === 'Escape' && typing) { setQuery(''); document.activeElement.blur(); }
      else if (e.ctrlKey && (e.key === '=' || e.key === '+')) { e.preventDefault(); zoomGrid(1); }
      else if (e.ctrlKey && e.key === '-') { e.preventDefault(); zoomGrid(-1); }
    };
    const onMouse = (e) => { if (e.button === 3 && !viewer) { e.preventDefault(); back(); } };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mouseup', onMouse); };
  }, [viewer, dialog, settings, update, rescan, back, zoomGrid]);

  if (!settings) return <div className="boot" />;

  // ------------------------------------------------------------------ render helpers
  const isItems = ['album', 'all', 'videos', 'favorites'].includes(route.view);
  const title = route.view === 'album' ? (currentAlbum?.name || 'Album') : TITLES[route.view];
  const subtitle = route.view === 'album' && currentAlbum
    ? `${countLabel(currentAlbum.images, currentAlbum.videos)} · ${formatBytes(currentAlbum.size)}`
    : route.view === 'albums' ? `${albums.length} albums` : isItems ? `${shownItems.length.toLocaleString()} items` : '';

  const sortSections = route.view === 'albums'
    ? [
      { title: 'Sort albums by', items: [['date', 'Last modified'], ['name', 'Name'], ['count', 'Number of items']].map(([id, label]) => ({ id, label, checked: settings.albumSort === id, onSelect: () => update({ albumSort: id }) })) },
      { title: 'Order', items: [['desc', 'Descending'], ['asc', 'Ascending']].map(([id, label]) => ({ id, label, checked: settings.albumSortDir === id, onSelect: () => update({ albumSortDir: id }) })) },
    ]
    : [
      { title: 'Sort by', items: [['date', 'Date modified'], ['name', 'Name'], ['size', 'File size']].map(([id, label]) => ({ id, label, checked: settings.itemSort === id, onSelect: () => update({ itemSort: id }) })) },
      { title: 'Order', items: [['desc', 'Newest / largest first'], ['asc', 'Oldest / smallest first']].map(([id, label]) => ({ id, label, checked: settings.itemSortDir === id, onSelect: () => update({ itemSortDir: id }) })) },
    ];

  let content;
  if (route.view === 'settings') {
    content = <Settings settings={settings} update={update} addFolders={addFolders} rescan={rescan} showToast={showToast} albums={lib.albums} />;
  } else if (!settings.folders.length) {
    content = <Welcome onPick={() => addFolders()} onDefaults={async () => addFolders(await api.defaultFolders())} />;
  } else if (route.view === 'albums') {
    content = shownAlbums.length ? (
      <VirtualGrid
        items={shownAlbums}
        minSize={settings.albumSize}
        gap={16}
        extraHeight={50}
        getKey={(a) => a.id}
        scrollKey="albums"
        onZoom={zoomGrid}
        renderItem={(a, i, size) => (
          <AlbumCard album={a} size={size} motion={settings.hoverMotion && settings.animations} onOpen={(al) => go({ view: 'album', albumId: al.id })} onContext={albumMenu} />
        )}
      />
    ) : scanning ? <Skeleton size={settings.albumSize} album /> : <Empty icon={q ? 'search_off' : 'photo_library'} text={q ? 'No albums match your search' : 'No photos or videos found in your folders yet'} />;
  } else {
    content = shownItems.length ? (
      <VirtualGrid
        items={shownItems}
        minSize={settings.itemSize}
        gap={2}
        padding={16}
        getKey={(i) => i.path}
        scrollKey={`${route.view}:${route.albumId || ''}`}
        onZoom={zoomGrid}
        renderItem={(it, i, size) => (
          <MediaTile item={it} index={i} size={size} fav={favSet.has(it.path)} onOpen={(idx) => openViewer(shownItems, idx)} onContext={itemMenu} />
        )}
      />
    ) : scanning ? <Skeleton size={settings.itemSize} /> : (
      <Empty
        icon={q ? 'search_off' : route.view === 'favorites' ? 'favorite' : route.view === 'videos' ? 'videocam_off' : 'image'}
        text={q ? 'Nothing matches your search' : route.view === 'favorites' ? 'Tap the heart on a photo to add it to Favorites' : 'Nothing here yet'}
      />
    );
  }

  return (
    <div className="app">
      <Drawer
        open={settings.drawerOpen}
        view={route.view === 'album' ? 'albums' : route.view}
        albumId={route.view === 'album' ? route.albumId : null}
        albums={albums}
        onOpenAlbum={(al) => { history.current = []; setRoute({ view: 'album', albumId: al.id }); setQuery(''); }}
        onAddFolder={() => addFolders()}
        onSearch={() => searchRef.current?.focus()}
        counts={counts}
        totalBytes={totalBytes}
        scanning={scanning}
        onNav={(v) => { history.current = []; setRoute({ view: v }); setQuery(''); }}
      />

      <main className="main">
        <header className="topbar drag">
          <IconButton icon={settings.drawerOpen ? 'menu_open' : 'menu'} title="Toggle menu (Ctrl+B)" onClick={() => update({ drawerOpen: !settings.drawerOpen })} />
          {route.view === 'album' && <IconButton icon="arrow_back" title="Back (Alt+←)" onClick={back} />}
          <div className="title-block" key={title}>
            <span className="title-icon"><Icon name={TITLE_ICONS[route.view]} size={16} /></span>
            <h1>{title}</h1>
            {subtitle && <span className="subtitle">{subtitle}</span>}
          </div>
          <div className="spacer" />
          {route.view !== 'settings' && settings.folders.length > 0 && (
            <>
              <label className={`search ${query ? 'has-text' : ''}`}>
                <Icon name="search" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={route.view === 'albums' ? 'Search albums' : 'Search in this view'}
                  spellCheck={false}
                />
                {query && <button type="button" className="clear" onClick={() => setQuery('')} aria-label="Clear"><Icon name="close" size={18} /></button>}
              </label>
              {isItems && shownItems.length > 0 && (
                <IconButton icon="slideshow" title="Play slideshow" onClick={() => openViewer(shownItems, 0, true)} />
              )}
              <MenuButton icon="sort" title="Sort" sections={sortSections} />
              <IconButton icon="refresh" title="Rescan folders (F5)" onClick={rescan} className={scanning ? 'spinning' : ''} />
              {!settings.drawerOpen && <IconButton icon="create_new_folder" title="Add folder" onClick={() => addFolders()} className="boxed" />}
            </>
          )}
        </header>
        <div className={`progress ${scanning ? 'on' : ''}`}><div className="bar" /></div>
        {scanning && progress && (
          <div className="scan-chip">Scanning · {progress.files.toLocaleString()} files in {progress.dirs.toLocaleString()} folders</div>
        )}

        <section className="page" key={`${route.view}:${route.albumId || ''}`}>
          {content}
        </section>

      </main>

      {viewer && (
        <Viewer
          list={viewer.list}
          startIndex={viewer.index}
          startSlideshow={viewer.slideshow}
          settings={settings}
          favSet={favSet}
          toggleFav={toggleFav}
          onDelete={askDelete}
          showToast={showToast}
          dialogOpen={!!dialog}
          onClose={() => setViewer(null)}
        />
      )}

      <WindowControls onDark={!!viewer} />

      {dialog && <ConfirmDialog {...dialog} onClose={() => setDialog(null)} />}
      {toast && <div className="snackbar" key={toast.id}>{toast.text}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ small components
function Welcome({ onPick, onDefaults }) {
  return (
    <div className="welcome">
      <div className="petals" aria-hidden="true">
        {[[6, 26, 0], [19, 16, 5], [33, 20, 9], [52, 14, 3], [68, 24, 7], [82, 17, 1], [93, 22, 10]].map(([x, s, d]) => (
          <Flower key={x} size={s} style={{ left: `${x}%`, animationDelay: `calc(${-d * 1.4}s * var(--speed))` }} />
        ))}
      </div>
      <div className="welcome-art">
        <div className="wa wa1"><Icon name="landscape" size={26} /></div>
        <div className="wa wa2"><Icon name="photo_camera" size={30} /></div>
        <div className="wa wa3"><Icon name="movie" size={26} /></div>
        <Flower size={52} className="wa-flower" />
      </div>
      <h2>Welcome to Girly DeskGalleria</h2>
      <p>Choose the folders that hold your photos and videos. Every folder with media becomes an album — just like the gallery on your phone.</p>
      <div className="welcome-actions">
        <button type="button" className="btn filled" onClick={onDefaults}><Icon name="auto_awesome" />Use Pictures &amp; Videos</button>
        <button type="button" className="btn outline" onClick={onPick}><Icon name="create_new_folder" />Choose folders…</button>
      </div>
    </div>
  );
}

function Empty({ icon, text }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={26} /><Flower size={26} /></div>
      <p>{text}</p>
    </div>
  );
}

function Skeleton({ size, album }) {
  const n = 18;
  return (
    <div className="skeleton" style={{ '--min': `${size}px`, gap: album ? 16 : 2 }}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="sk-cell">
          <div className="sk-box shimmer" style={{ animationDelay: `${i * 40}ms` }} />
          {album && <><div className="sk-line shimmer" /><div className="sk-line short shimmer" /></>}
        </div>
      ))}
    </div>
  );
}

function ConfirmDialog({ icon, title, text, confirm, onConfirm, onClose }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  return (
    <div className="dialog-scrim" onMouseDown={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <Icon name={icon} className="dialog-icon" />
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="dialog-actions">
          <button type="button" className="btn text" onClick={onClose}>Cancel</button>
          <button type="button" className="btn filled danger" autoFocus onClick={() => { onClose(); onConfirm(); }}>{confirm}</button>
        </div>
      </div>
    </div>
  );
}
