import React, { useState } from 'react';
import Icon from './Icon.jsx';
import Flower from './Flower.jsx';
import { formatBytes } from '../util.js';
import logo from '../logo.png';

const NAV = [
  { id: 'albums', label: 'Albums', icon: 'photo_library' },
  { id: 'all', label: 'All media', icon: 'image' },
  { id: 'videos', label: 'Videos', icon: 'movie' },
  { id: 'favorites', label: 'Favorites', icon: 'favorite' },
];

const ALBUM_COLORS = ['#d63384', '#b03fbf', '#9a6fe0', '#ec5f6f', '#e8799f', '#e07a4f', '#c2477f', '#7d6be0'];
const colorFor = (id) => ALBUM_COLORS[parseInt(id.slice(0, 6), 16) % ALBUM_COLORS.length];
const MAX_ALBUMS = 12;

export default function Drawer({
  open, view, albumId, counts, albums, onNav, onOpenAlbum, onAddFolder, onSearch, totalBytes, scanning,
}) {
  const [albumsOpen, setAlbumsOpen] = useState(true);
  const tab = open ? 0 : -1;
  const top = [...albums].sort((a, b) => b.count - a.count).slice(0, MAX_ALBUMS);

  return (
    <aside className={`drawer ${open ? 'open' : 'closed'}`} aria-hidden={!open}>
      <div className="drawer-inner">
        <div className="brand drag">
          <img className="brand-logo" src={logo} alt="" draggable={false} />
          <div className="brand-name">Girly DeskGalleria</div>
        </div>

        <div className="drawer-actions">
          <button type="button" className="new-btn" onClick={onAddFolder} tabIndex={tab}>
            <Icon name="create_new_folder" size={18} />
            <span>Add folder</span>
          </button>
          <button type="button" className="square-btn" onClick={onSearch} tabIndex={tab} title="Search (Ctrl+F)">
            <Icon name="search" size={18} />
          </button>
        </div>

        <div className="drawer-scroll">
          <nav className="nav">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`nav-item ${view === n.id && !albumId ? 'active' : ''}`}
                onClick={() => onNav(n.id)}
                tabIndex={tab}
              >
                <Icon name={n.icon} size={18} />
                <span className="nav-label">{n.label}</span>
                {counts[n.id] != null && <span className="nav-count">{counts[n.id].toLocaleString()}</span>}
              </button>
            ))}
            <button
              type="button"
              className={`nav-item ${view === 'settings' ? 'active' : ''}`}
              onClick={() => onNav('settings')}
              tabIndex={tab}
            >
              <Icon name="settings" size={18} />
              <span className="nav-label">Settings</span>
            </button>
          </nav>

          {top.length > 0 && (
            <div className="nav-group">
              <button type="button" className="group-head" onClick={() => setAlbumsOpen((v) => !v)} tabIndex={tab}>
                Your albums
                <Icon name="arrow_drop_down" size={18} className={albumsOpen ? '' : 'rot'} />
              </button>
              {albumsOpen && (
                <div className="group-list">
                  {top.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`nav-item album-link ${albumId === a.id ? 'active' : ''}`}
                      onClick={() => onOpenAlbum(a)}
                      tabIndex={tab}
                      title={a.path}
                    >
                      <span className="album-dot" style={{ '--c': colorFor(a.id) }}>
                        <Icon name="folder" size={14} fill />
                      </span>
                      <span className="nav-label">{a.name}</span>
                      <span className="nav-num">{a.count.toLocaleString()}</span>
                    </button>
                  ))}
                  {albums.length > MAX_ALBUMS && (
                    <button type="button" className="nav-item sub" onClick={() => onNav('albums')} tabIndex={tab}>
                      <span className="nav-label">All {albums.length} albums…</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="drawer-foot">
          <Flower size={26} className={scanning ? 'spin' : ''} />
          <div className="foot-text">
            <div className="foot-title">{scanning ? 'Scanning folders…' : 'Library'}</div>
            <div className="foot-sub">{(counts.all || 0).toLocaleString()} items · {formatBytes(totalBytes)}</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
