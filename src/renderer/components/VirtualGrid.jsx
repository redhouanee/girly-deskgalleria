import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

const scrollMemory = new Map();

/**
 * Fast virtualized grid: only the rows in view (+ overscan) are mounted.
 * Tiles are absolutely positioned with transforms, so scrolling never re-lays out the page.
 */
export default function VirtualGrid({
  items, minSize, gap = 10, padding = 20, extraHeight = 0, renderItem, getKey, scrollKey, onZoom, bottomPad = 32,
}) {
  const ref = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [top, setTop] = useState(0);
  const [entering, setEntering] = useState(true);
  const raf = useRef(0);

  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(measure);
    });
    ro.observe(el);
    const saved = scrollKey ? scrollMemory.get(scrollKey) : 0;
    if (saved) { el.scrollTop = saved; setTop(saved); }
    return () => {
      ro.disconnect();
      if (scrollKey) scrollMemory.set(scrollKey, el.scrollTop);
    };
  }, [scrollKey]);

  useEffect(() => {
    const t = setTimeout(() => setEntering(false), 900);
    return () => clearTimeout(t);
  }, []);

  // Ctrl + wheel = change tile size (like pinch-to-zoom on Android)
  useEffect(() => {
    const el = ref.current;
    if (!onZoom) return undefined;
    const h = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      onZoom(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, [onZoom]);

  const onScroll = (e) => {
    const st = e.currentTarget.scrollTop;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => setTop(st));
  };

  const inner = Math.max(0, box.w - padding * 2);
  const cols = Math.max(1, Math.floor((inner + gap) / (minSize + gap)));
  const cell = cols ? (inner - gap * (cols - 1)) / cols : 0;
  const rowH = cell + extraHeight + gap;
  const rows = Math.ceil(items.length / cols);
  const totalH = rows ? padding + rows * rowH - gap + bottomPad : 0;

  const overscan = 2;
  const first = Math.max(0, Math.floor((top - padding) / rowH) - overscan);
  const last = Math.min(rows - 1, Math.ceil((top + box.h - padding) / rowH) + overscan);

  const tiles = [];
  if (box.w > 0 && rowH > 0) {
    for (let r = first; r <= last; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (i >= items.length) break;
        const item = items[i];
        const x = padding + c * (cell + gap);
        const y = padding + r * rowH;
        const visIndex = (r - first) * cols + c;
        tiles.push(
          <div
            key={getKey(item)}
            className="vg-cell"
            style={{ transform: `translate3d(${x}px, ${y}px, 0)`, width: cell, height: cell + extraHeight, '--i': visIndex }}
          >
            {renderItem(item, i, cell)}
          </div>,
        );
      }
    }
  }

  return (
    <div className={`vgrid ${entering ? 'entering' : ''}`} ref={ref} onScroll={onScroll}>
      <div className="vg-inner" style={{ height: totalH }}>{tiles}</div>
    </div>
  );
}
