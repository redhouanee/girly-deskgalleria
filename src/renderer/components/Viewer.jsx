import React, { useCallback, useEffect, useRef, useState } from 'react';
import Icon, { IconButton } from './Icon.jsx';
import { api, mediaUrl, thumbUrl, formatBytes, formatDateTime } from '../util.js';

const MIN_Z = 1;
const MAX_Z = 8;
let layerSeq = 0;

export default function Viewer({
  list: initialList, startIndex, startSlideshow, settings, favSet, toggleFav, onDelete, showToast, dialogOpen, onClose,
}) {
  const [list, setList] = useState(initialList);
  const [index, setIndex] = useState(startIndex);
  const [layers, setLayers] = useState(() => [{ id: ++layerSeq, item: initialList[startIndex] }]);
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const [playing, setPlaying] = useState(startSlideshow);
  const [info, setInfo] = useState(settings.showInfo);
  const [chrome, setChrome] = useState(true);
  const [closing, setClosing] = useState(false);
  const [dims, setDims] = useState(null);
  const [exif, setExif] = useState(null);
  const [videoError, setVideoError] = useState(false);
  const stageRef = useRef(null);
  const drag = useRef(null);
  const idleTimer = useRef(0);
  const item = list[index];
  const speed = settings.animations ? 1 / settings.animSpeed : 0;

  const close = useCallback(() => {
    if (!settings.animations) { onClose(); return; }
    setClosing(true);
    setTimeout(onClose, 200 * speed);
  }, [onClose, settings.animations, speed]);

  const goTo = useCallback((i) => {
    if (!list.length) return;
    const n = (i + list.length) % list.length;
    setIndex(n);
  }, [list.length]);
  const next = useCallback(() => goTo(index + 1), [goTo, index]);
  const prev = useCallback(() => goTo(index - 1), [goTo, index]);

  // Cross-fade layers whenever the current item changes
  useEffect(() => {
    if (!item) return undefined;
    setZoom({ s: 1, x: 0, y: 0 });
    setDims(null);
    setExif(null);
    setVideoError(false);
    setLayers((ls) => {
      const top = ls[ls.length - 1];
      if (top && top.item.path === item.path) return ls;
      return [...ls.filter((l) => !l.leaving).slice(-1).map((l) => ({ ...l, leaving: true })), { id: ++layerSeq, item }];
    });
    const t = setTimeout(() => setLayers((ls) => ls.filter((l) => !l.leaving)), 420 * speed + 30);
    // preload neighbours for instant navigation
    for (const d of [1, -1, 2]) {
      const nb = list[(index + d + list.length) % list.length];
      if (nb && nb.type === 'image') { const im = new Image(); im.decoding = 'async'; im.src = mediaUrl(nb.path); }
    }
    return () => clearTimeout(t);
  }, [item?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  // EXIF for the info panel
  useEffect(() => {
    if (!info || !item || item.type !== 'image') return undefined;
    let live = true;
    api.getExif(item.path).then((d) => live && setExif(d));
    return () => { live = false; };
  }, [info, item?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  // Slideshow (videos advance when they end)
  useEffect(() => {
    if (!playing || !item || item.type === 'video') return undefined;
    const t = setTimeout(next, settings.slideshowInterval * 1000);
    return () => clearTimeout(t);
  }, [playing, item, next, settings.slideshowInterval]);

  // Auto-hide controls while idle
  const poke = useCallback(() => {
    setChrome(true);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setChrome(false), playing ? 1800 : 3500);
  }, [playing]);
  useEffect(() => { poke(); return () => clearTimeout(idleTimer.current); }, [poke]);

  // Zoom helpers
  const zoomAt = useCallback((factor, cx = 0, cy = 0) => {
    setZoom((z) => {
      const s = Math.max(MIN_Z, Math.min(MAX_Z, z.s * factor));
      if (s === 1) return { s: 1, x: 0, y: 0 };
      const k = s / z.s;
      return { s, x: cx - (cx - z.x) * k, y: cy - (cy - z.y) * k };
    });
  }, []);
  const centerOffset = (e) => {
    const r = stageRef.current.getBoundingClientRect();
    return [e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)];
  };

  const onWheel = (e) => {
    if (item?.type !== 'image') return;
    const wantZoom = settings.wheelAction === 'zoom' ? !e.shiftKey : e.ctrlKey;
    if (wantZoom) {
      const [cx, cy] = centerOffset(e);
      zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, cx, cy);
    } else if (Math.abs(e.deltaY) > 8) {
      if (e.deltaY > 0) next(); else prev();
    }
  };
  // non-passive wheel listener so ctrl+wheel does not zoom the whole page
  const wheelRef = useRef(onWheel);
  wheelRef.current = onWheel;
  useEffect(() => {
    const el = stageRef.current;
    let lock = 0;
    const h = (e) => {
      e.preventDefault();
      const now = Date.now();
      const navigating = !(settings.wheelAction === 'zoom' ? !e.shiftKey : e.ctrlKey);
      if (navigating && now - lock < 260) return;
      lock = now;
      wheelRef.current(e);
    };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, [settings.wheelAction]);

  const onDoubleClick = (e) => {
    if (item?.type !== 'image') return;
    if (zoom.s > 1) setZoom({ s: 1, x: 0, y: 0 });
    else { const [cx, cy] = centerOffset(e); zoomAt(2.5, cx, cy); }
  };
  const onPointerDown = (e) => {
    if (zoom.s <= 1 || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, ox: zoom.x, oy: zoom.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    poke();
    const d = drag.current;
    if (!d) return;
    setZoom((z) => ({ ...z, x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }));
  };
  const onPointerUp = () => { drag.current = null; };

  const doDelete = useCallback(() => {
    if (!item) return;
    onDelete(item, () => {
      setList((l) => {
        const nl = l.filter((x) => x.path !== item.path);
        if (!nl.length) { onClose(); return l; }
        setIndex((i) => Math.min(i, nl.length - 1));
        return nl;
      });
    });
  }, [item, onDelete, onClose]);

  // Keyboard
  useEffect(() => {
    const k = (e) => {
      if (dialogOpen) return;
      poke();
      switch (e.key) {
        case 'Escape': e.preventDefault(); close(); break;
        case 'ArrowRight': case 'PageDown': next(); break;
        case 'ArrowLeft': case 'PageUp': prev(); break;
        case 'Home': goTo(0); break;
        case 'End': goTo(list.length - 1); break;
        case ' ': if (item?.type !== 'video') { e.preventDefault(); setPlaying((p) => !p); } break;
        case 'i': case 'I': setInfo((v) => !v); break;
        case 'f': case 'F': if (item) toggleFav(item); break;
        case 'Delete': doDelete(); break;
        case '+': case '=': zoomAt(1.25); break;
        case '-': zoomAt(1 / 1.25); break;
        case '0': setZoom({ s: 1, x: 0, y: 0 }); break;
        default:
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [dialogOpen, poke, close, next, prev, goTo, list.length, item, toggleFav, doDelete, zoomAt]);

  if (!item) return null;
  const fav = favSet.has(item.path);

  return (
    <div
      className={`viewer ${closing ? 'closing' : ''} ${chrome ? '' : 'idle'} ${info ? 'with-info' : ''}`}
      onMouseMove={poke}
    >
      <div className="v-main">
        <div className="v-topbar">
          <IconButton icon="arrow_back" title="Close (Esc)" onClick={close} />
          <div className="v-title">
            <div className="v-name">{item.name}</div>
            <div className="v-sub">{index + 1} / {list.length} · {formatDateTime(item.mtime)}</div>
          </div>
          <div className="spacer" />
          <IconButton icon={fav ? 'favorite' : 'favorite_border'} fill={fav} title="Favorite (F)" onClick={() => toggleFav(item)} className={fav ? 'fav-on' : ''} />
          {item.type === 'image' && (
            <IconButton icon={playing ? 'pause_circle' : 'slideshow'} title="Slideshow (Space)" onClick={() => setPlaying((p) => !p)} active={playing} />
          )}
          {item.type === 'image' && <IconButton icon="zoom_in" title="Zoom in (+)" onClick={() => zoomAt(1.4)} />}
          {item.type === 'image' && <IconButton icon="zoom_out" title="Zoom out (−)" onClick={() => zoomAt(1 / 1.4)} disabled={zoom.s <= 1} />}
          <IconButton icon="open_in_new" title="Open with default app" onClick={() => api.openExternal(item.path)} />
          <IconButton icon="folder_open" title="Show in File Explorer" onClick={() => api.showInFolder(item.path)} />
          <IconButton icon="info" title="Info (I)" onClick={() => setInfo((v) => !v)} active={info} />
          <IconButton icon="delete" title="Move to Recycle Bin (Del)" onClick={doDelete} />
        </div>

        <div
          className={`v-stage ${zoom.s > 1 ? 'zoomed' : ''} ${drag.current ? 'dragging' : ''}`}
          ref={stageRef}
          onDoubleClick={onDoubleClick}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {layers.map((l) => {
            const active = !l.leaving && l.item.path === item.path;
            const it = l.item;
            return (
              <div key={l.id} className={`v-layer ${l.leaving ? 'leaving' : 'entering'}`}>
                {it.type === 'image' ? (
                  <div
                    className="v-zoom"
                    style={active ? { transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.s})` } : undefined}
                  >
                    <img className="v-preview" src={thumbUrl(it.path, 640, it.mtime)} alt="" draggable={false} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                    <img
                      className="v-full"
                      src={mediaUrl(it.path)}
                      alt={it.name}
                      draggable={false}
                      decoding="async"
                      onLoad={(e) => {
                        e.currentTarget.classList.add('loaded');
                        if (active) setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
                      }}
                    />
                  </div>
                ) : active && videoError ? (
                  <div className="v-error">
                    <Icon name="movie_off" size={48} />
                    <p>This video format can't be played inside Girly DeskGalleria.</p>
                    <button type="button" className="btn filled" onClick={() => api.openExternal(it.path)}><Icon name="open_in_new" />Open in default player</button>
                  </div>
                ) : (
                  <video
                    className="v-video"
                    src={mediaUrl(it.path)}
                    controls
                    autoPlay={active && (settings.videoAutoplay || playing)}
                    loop={settings.videoLoop && !playing}
                    muted={settings.videoMuted}
                    onEnded={() => playing && next()}
                    onError={() => active && setVideoError(true)}
                    onLoadedMetadata={(e) => active && setDims({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight, d: e.currentTarget.duration })}
                  />
                )}
              </div>
            );
          })}

          {list.length > 1 && (
            <>
              <button type="button" className="v-nav left" onClick={prev} aria-label="Previous"><Icon name="chevron_left" size={28} /></button>
              <button type="button" className="v-nav right" onClick={next} aria-label="Next"><Icon name="chevron_right" size={28} /></button>
            </>
          )}
          {zoom.s > 1 && <div className="zoom-pill">{Math.round(zoom.s * 100)}%</div>}
        </div>

        {settings.showFilmstrip && list.length > 1 && <Filmstrip list={list} index={index} onPick={goTo} />}
      </div>

      <aside className="v-info" aria-hidden={!info}>
        <div className="v-info-head">
          <h3>Details</h3>
          <IconButton icon="close" title="Close details" onClick={() => setInfo(false)} />
        </div>
        <InfoRow icon="image" label="Name" value={item.name} />
        <InfoRow icon="calendar_month" label="Modified" value={formatDateTime(item.mtime)} />
        {exif?.DateTimeOriginal && <InfoRow icon="photo_camera_back" label="Taken" value={formatDateTime(Date.parse(exif.DateTimeOriginal))} />}
        <InfoRow icon="straighten" label="Resolution" value={dims ? `${dims.w} × ${dims.h}${dims.w ? ` · ${((dims.w * dims.h) / 1e6).toFixed(1)} MP` : ''}` : '—'} />
        {dims?.d ? <InfoRow icon="timer" label="Duration" value={formatDuration(dims.d)} /> : null}
        <InfoRow icon="sd_storage" label="Size" value={`${formatBytes(item.size)} · ${item.ext.slice(1).toUpperCase()}`} />
        {exif && (exif.Make || exif.Model) && <InfoRow icon="photo_camera" label="Camera" value={[exif.Make, exif.Model].filter(Boolean).join(' ')} />}
        {exif?.LensModel && <InfoRow icon="camera" label="Lens" value={exif.LensModel} />}
        {exif && (exif.FNumber || exif.ExposureTime || exif.ISO || exif.FocalLength) && (
          <InfoRow
            icon="tune"
            label="Exposure"
            value={[
              exif.FNumber && `ƒ/${exif.FNumber}`,
              exif.ExposureTime && (exif.ExposureTime < 1 ? `1/${Math.round(1 / exif.ExposureTime)}s` : `${exif.ExposureTime}s`),
              exif.ISO && `ISO ${exif.ISO}`,
              exif.FocalLength && `${exif.FocalLength} mm`,
            ].filter(Boolean).join(' · ')}
          />
        )}
        {exif?.latitude != null && (
          <InfoRow icon="location_on" label="Location" value={`${exif.latitude.toFixed(5)}, ${exif.longitude.toFixed(5)}`} />
        )}
        <InfoRow icon="folder" label="Path" value={item.path} small />
        <div className="v-info-actions">
          <button type="button" className="btn tonal" onClick={() => { api.copyText(item.path); showToast('Path copied'); }}><Icon name="content_copy" />Copy path</button>
          {item.type === 'image' && (
            <button type="button" className="btn tonal" onClick={async () => showToast((await api.copyImage(item.path)) ? 'Image copied' : 'This format cannot be copied')}><Icon name="photo_library" />Copy image</button>
          )}
        </div>
      </aside>
    </div>
  );
}

function InfoRow({ icon, label, value, small }) {
  return (
    <div className="info-row">
      <Icon name={icon} />
      <div>
        <div className="info-label">{label}</div>
        <div className={`info-value ${small ? 'small' : ''}`}>{value}</div>
      </div>
    </div>
  );
}

function formatDuration(s) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const h = Math.floor(m / 60);
  return h ? `${h}:${String(m % 60).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

function Filmstrip({ list, index, onPick }) {
  const ref = useRef(null);
  const span = 40;
  const from = Math.max(0, index - span);
  const to = Math.min(list.length, index + span + 1);
  useEffect(() => {
    const el = ref.current?.querySelector('.fs-item.current');
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [index]);
  return (
    <div className="filmstrip" ref={ref}>
      {list.slice(from, to).map((it, k) => {
        const i = from + k;
        return (
          <button type="button" key={it.path} className={`fs-item ${i === index ? 'current' : ''}`} onClick={() => onPick(i)}>
            <img src={thumbUrl(it.path, 256, it.mtime)} alt="" draggable={false} loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
            {it.type === 'video' && <Icon name="play_arrow" fill className="fs-play" />}
          </button>
        );
      })}
    </div>
  );
}
