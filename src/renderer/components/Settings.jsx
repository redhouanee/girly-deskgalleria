import React, { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { api, formatBytes } from '../util.js';
import { ACCENTS } from '../theme.js';
import logo from '../logo.png';

export default function Settings({ settings: s, update, addFolders, rescan, showToast, albums }) {
  const [cache, setCache] = useState(null);
  const [info, setInfo] = useState(null);

  const refreshCache = () => api.cacheInfo().then(setCache);
  useEffect(() => { refreshCache(); api.appInfo().then(setInfo); }, []);

  const removeFolder = (f) => update({ folders: s.folders.filter((x) => x !== f) });
  const unhide = (p) => update({ hiddenAlbums: s.hiddenAlbums.filter((x) => x !== p) });

  return (
    <div className="settings">
      <div className="settings-inner">
        {/* ---------------------------------------------------------- Appearance */}
        <Section icon="palette" title="Grid & appearance" desc="Theme, colors and motion">
          <Row label="Theme" desc="Follow Windows or pick a fixed theme">
            <Segmented
              value={s.theme}
              onChange={(v) => update({ theme: v })}
              options={[['system', 'System', 'brightness_auto'], ['light', 'Light', 'light_mode'], ['dark', 'Dark', 'dark_mode']]}
            />
          </Row>
          <Row label="Accent color" desc="Used for highlights, switches and selection">
            <div className="swatches">
              {ACCENTS.map((a) => (
                <button
                  key={a.hex}
                  type="button"
                  className={`swatch ${s.accent.toLowerCase() === a.hex.toLowerCase() ? 'on' : ''}`}
                  style={{ '--c': a.hex }}
                  title={a.name}
                  onClick={() => update({ accent: a.hex })}
                >
                  <Icon name="check" size={18} />
                </button>
              ))}
              <label className="swatch custom" title="Custom color">
                <Icon name="colorize" size={18} />
                <input type="color" value={s.accent} onChange={(e) => update({ accent: e.target.value })} />
              </label>
            </div>
          </Row>
          <Row label="Album tile size" desc="Also: Ctrl + mouse wheel on the grid">
            <Slider min={130} max={360} step={2} value={s.albumSize} onChange={(v) => update({ albumSize: v })} suffix="px" />
          </Row>
          <Row label="Photo tile size" desc="Size of photos and videos inside albums">
            <Slider min={90} max={320} step={2} value={s.itemSize} onChange={(v) => update({ itemSize: v })} suffix="px" />
          </Row>
          <Row label="Animations" desc="Fade transitions, crossfades and entrance motion">
            <Switch on={s.animations} onChange={(v) => update({ animations: v })} />
          </Row>
          <Row label="Animation speed" desc="1× is the default speed" disabled={!s.animations}>
            <Slider min={0.5} max={2} step={0.25} value={s.animSpeed} onChange={(v) => update({ animSpeed: v })} suffix="×" disabled={!s.animations} />
          </Row>
          <Row label="Hover motion on albums" desc="3D tilt and light reflection that follows the mouse" disabled={!s.animations}>
            <Switch on={s.hoverMotion} onChange={(v) => update({ hoverMotion: v })} disabled={!s.animations} />
          </Row>
          <Row label="Show side menu" desc="Toggle anytime with Ctrl + B">
            <Switch on={s.drawerOpen} onChange={(v) => update({ drawerOpen: v })} />
          </Row>
        </Section>

        {/* ---------------------------------------------------------- Folders */}
        <Section icon="folder_managed" title="Folders & sorting" desc="Where Girly DeskGalleria looks for photos and videos">
          <div className="folder-list">
            {s.folders.length === 0 && <div className="muted pad">No folders yet. Add one to start building your albums.</div>}
            {s.folders.map((f) => (
              <div className="folder-row" key={f}>
                <Icon name="folder" fill />
                <span className="folder-path" title={f}>{f}</span>
                <button type="button" className="btn text small" onClick={() => api.showInFolder(f)}>Open</button>
                <button type="button" className="icon-btn" title="Remove folder" onClick={() => removeFolder(f)}><Icon name="close" /></button>
              </div>
            ))}
            <div className="row-actions">
              <button type="button" className="btn tonal" onClick={() => addFolders()}><Icon name="create_new_folder" />Add folder</button>
              <button type="button" className="btn text" onClick={() => { rescan(); showToast('Rescanning folders…'); }}><Icon name="refresh" />Rescan now</button>
            </div>
          </div>
          <Row label="Sort albums by">
            <Select value={s.albumSort} onChange={(v) => update({ albumSort: v })} options={[['date', 'Last modified'], ['name', 'Name'], ['count', 'Number of items']]} />
            <Select value={s.albumSortDir} onChange={(v) => update({ albumSortDir: v })} options={[['desc', 'Descending'], ['asc', 'Ascending']]} />
          </Row>
          <Row label="Sort photos & videos by">
            <Select value={s.itemSort} onChange={(v) => update({ itemSort: v })} options={[['date', 'Date modified'], ['name', 'Name'], ['size', 'File size']]} />
            <Select value={s.itemSortDir} onChange={(v) => update({ itemSortDir: v })} options={[['desc', 'Newest first'], ['asc', 'Oldest first']]} />
          </Row>
          <div className="sub-head">Hidden albums</div>
          {s.hiddenAlbums.length === 0
            ? <div className="muted pad">No hidden albums. Right-click an album and choose “Hide album”.</div>
            : s.hiddenAlbums.map((p) => {
              const a = albums.find((x) => x.path.toLowerCase() === p.toLowerCase());
              return (
                <div className="folder-row" key={p}>
                  <Icon name="visibility_off" />
                  <span className="folder-path" title={p}><b>{a?.name || p.split(/[\\/]/).pop()}</b> <span className="muted">{p}</span></span>
                  <button type="button" className="btn text small" onClick={() => unhide(p)}>Unhide</button>
                </div>
              );
            })}
        </Section>

        {/* ---------------------------------------------------------- Viewer */}
        <Section icon="fullscreen" title="Viewer" desc="Full-screen photo and video viewer">
          <Row label="Slideshow interval" desc="Seconds each photo stays on screen">
            <Slider min={1} max={15} step={1} value={s.slideshowInterval} onChange={(v) => update({ slideshowInterval: v })} suffix="s" />
          </Row>
          <Row label="Mouse wheel" desc="What the wheel does in the viewer (the other action uses Shift / Ctrl)">
            <Segmented value={s.wheelAction} onChange={(v) => update({ wheelAction: v })} options={[['zoom', 'Zoom', 'zoom_in'], ['navigate', 'Next / previous', 'swap_horiz']]} />
          </Row>
          <Row label="Autoplay videos"><Switch on={s.videoAutoplay} onChange={(v) => update({ videoAutoplay: v })} /></Row>
          <Row label="Loop videos"><Switch on={s.videoLoop} onChange={(v) => update({ videoLoop: v })} /></Row>
          <Row label="Start videos muted"><Switch on={s.videoMuted} onChange={(v) => update({ videoMuted: v })} /></Row>
          <Row label="Show details panel by default" desc="File info, resolution and camera EXIF data">
            <Switch on={s.showInfo} onChange={(v) => update({ showInfo: v })} />
          </Row>
          <Row label="Show filmstrip" desc="Thumbnail strip at the bottom of the viewer">
            <Switch on={s.showFilmstrip} onChange={(v) => update({ showFilmstrip: v })} />
          </Row>
        </Section>

        {/* ---------------------------------------------------------- Performance */}
        <Section icon="speed" title="Performance & cache" desc="Thumbnails are generated once and cached on disk for speed">
          <Row label="Thumbnail cache" desc={cache ? `${cache.count.toLocaleString()} thumbnails · ${formatBytes(cache.bytes)}` : 'Calculating…'}>
            <button type="button" className="btn tonal" onClick={async () => { await api.clearCache(); refreshCache(); showToast('Thumbnail cache cleared'); }}>
              <Icon name="delete_sweep" />Clear cache
            </button>
          </Row>
          <Row label="Cache size limit" desc="Oldest thumbnails are removed above this size">
            <Select
              value={String(s.cacheLimitMB)}
              onChange={(v) => update({ cacheLimitMB: Number(v) })}
              options={[['200', '200 MB'], ['500', '500 MB'], ['1000', '1 GB'], ['2000', '2 GB'], ['5000', '5 GB']]}
            />
          </Row>
          <Row label="Show videos" desc="Include video files in albums">
            <Switch on={s.showVideos} onChange={(v) => update({ showVideos: v })} />
          </Row>
          <Row label="Show GIFs" desc="Include animated GIF files">
            <Switch on={s.showGifs} onChange={(v) => update({ showGifs: v })} />
          </Row>
        </Section>

        {/* ---------------------------------------------------------- About */}
        <Section icon="info" title="About" desc="">
          <div className="about">
            <img className="brand-logo big" src={logo} alt="" draggable={false} />
            <div>
              <div className="about-name">Girly DeskGalleria <span className="muted">v{info?.version}</span></div>
              <div className="muted">A fast photo and video gallery for Windows · Rust + Tauri {info?.tauri}</div>
              <div className="muted">Your photos stay on this PC: no account, no ads, no tracking.</div>
              <div className="shortcuts">
                <span><kbd>Ctrl</kbd>+<kbd>B</kbd> menu</span>
                <span><kbd>Ctrl</kbd>+<kbd>F</kbd> search</span>
                <span><kbd>Ctrl</kbd>+wheel grid size</span>
                <span><kbd>F5</kbd> rescan</span>
                <span><kbd>←</kbd><kbd>→</kbd> navigate</span>
                <span><kbd>Space</kbd> slideshow</span>
                <span><kbd>I</kbd> details</span>
                <span><kbd>F</kbd> favorite</span>
              </div>
            </div>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Section({ icon, title, desc, children }) {
  return (
    <section className="s-card">
      <div className="s-head">
        <div className="s-icon"><Icon name={icon} size={18} /></div>
        <div>
          <h2>{title}</h2>
          {desc && <p>{desc}</p>}
        </div>
      </div>
      <div className="s-body">{children}</div>
    </section>
  );
}

function Row({ label, desc, children, disabled }) {
  return (
    <div className={`s-row ${disabled ? 'disabled' : ''}`}>
      <div className="s-text">
        <div className="s-label">{label}</div>
        {desc && <div className="s-desc">{desc}</div>}
      </div>
      <div className="s-control">{children}</div>
    </div>
  );
}

function Switch({ on, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      className={`switch ${on ? 'on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <span className="thumb-knob" />
    </button>
  );
}

function Slider({ min, max, step, value, onChange, suffix, disabled }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const pct = ((v - min) / (max - min)) * 100;
  return (
    <div className="slider">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        disabled={disabled}
        style={{ '--p': `${pct}%` }}
        onChange={(e) => { const n = Number(e.target.value); setV(n); onChange(n); }}
      />
      <span className="slider-val">{v}{suffix}</span>
    </div>
  );
}

function Segmented({ value, onChange, options }) {
  return (
    <div className="segmented">
      {options.map(([id, label, icon]) => (
        <button key={id} type="button" className={value === id ? 'on' : ''} onClick={() => onChange(id)}>
          <Icon name={icon} size={16} />
          {label}
        </button>
      ))}
    </div>
  );
}

function Select({ value, onChange, options }) {
  return (
    <div className="select">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <Icon name="arrow_drop_down" />
    </div>
  );
}
