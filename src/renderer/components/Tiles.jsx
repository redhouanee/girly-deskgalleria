import React, { memo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { mediaUrl, thumbUrl, thumbBucket, countLabel } from '../util.js';

const markLoaded = (e) => e.currentTarget.classList.add('loaded');

/** Thumbnail with graceful fallbacks: cached shell thumbnail -> original image / first video frame. */
export const Thumb = memo(function Thumb({ item, size }) {
  const [fallback, setFallback] = useState(false);
  const [broken, setBroken] = useState(false);
  if (broken) return <span className="thumb-broken"><Icon name="broken_image" size={30} /></span>;
  if (fallback) {
    if (item.type === 'video') {
      return <video className="thumb loaded" src={`${mediaUrl(item.path)}#t=0.5`} preload="metadata" muted onError={() => setBroken(true)} />;
    }
    return <img className="thumb" src={mediaUrl(item.path)} loading="lazy" decoding="async" onLoad={markLoaded} onError={() => setBroken(true)} alt="" draggable={false} />;
  }
  return (
    <img
      className="thumb"
      src={thumbUrl(item.path, thumbBucket(size), item.mtime)}
      decoding="async"
      onLoad={markLoaded}
      onError={() => setFallback(true)}
      alt=""
      draggable={false}
    />
  );
});

/** Album card with 3D tilt + light sheen that follows the mouse. */
export const AlbumCard = memo(function AlbumCard({ album, size, motion, onOpen, onContext }) {
  const ref = useRef(null);

  const onMove = (e) => {
    if (!motion) return;
    const el = ref.current;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', `${((0.5 - y) * 16).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((x - 0.5) * 16).toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
  };
  const onLeave = () => {
    const el = ref.current;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  return (
    <div
      className={`album-card ${motion ? 'motion' : ''}`}
      onClick={() => onOpen(album)}
      onContextMenu={(e) => { e.preventDefault(); onContext(album); }}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(album)}
      role="button"
      tabIndex={0}
      title={album.path}
    >
      <div className="album-cover" ref={ref} onMouseMove={onMove} onMouseLeave={onLeave}>
        {album.cover && <Thumb item={album.cover} size={size} />}
        <div className="sheen" />
        {album.videos > 0 && album.images === 0 && (
          <span className="badge"><Icon name="play_circle" fill size={16} /></span>
        )}
      </div>
      <div className="album-meta">
        <div className="album-name">{album.name}</div>
        <div className="album-count">{countLabel(album.images, album.videos)}</div>
      </div>
    </div>
  );
});

/** Photo / video tile inside an album. */
export const MediaTile = memo(function MediaTile({ item, size, fav, onOpen, onContext, index }) {
  return (
    <div
      className="media-tile"
      onClick={() => onOpen(index)}
      onContextMenu={(e) => { e.preventDefault(); onContext(item, index); }}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(index)}
      role="button"
      tabIndex={0}
      title={item.name}
    >
      <Thumb item={item} size={size} />
      <div className="tile-shade" />
      {item.type === 'video' && (
        <span className="badge video"><Icon name="play_arrow" fill size={16} /><span>{item.ext.slice(1).toUpperCase()}</span></span>
      )}
      {item.ext === '.gif' && <span className="badge">GIF</span>}
      {fav && <span className="fav-mark"><Icon name="favorite" fill size={18} /></span>}
    </div>
  );
});
