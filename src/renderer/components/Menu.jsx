import React, { useEffect, useRef, useState } from 'react';
import Icon, { IconButton } from './Icon.jsx';

/** Dropdown menu anchored to an icon button. */
export default function MenuButton({ icon, title, sections }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div className="menu-wrap" ref={ref}>
      <IconButton icon={icon} title={title} onClick={() => setOpen((o) => !o)} active={open} />
      {open && (
        <div className="menu" role="menu">
          {sections.map((s, si) => (
            <div key={si} className="menu-section">
              {s.title && <div className="menu-title">{s.title}</div>}
              {s.items.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  className={`menu-item ${it.checked ? 'checked' : ''}`}
                  onClick={() => { it.onSelect(); if (!s.keepOpen) setOpen(false); }}
                  role="menuitemradio"
                  aria-checked={!!it.checked}
                >
                  <Icon name={it.icon || 'check'} className={it.icon ? '' : 'check'} />
                  <span>{it.label}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
