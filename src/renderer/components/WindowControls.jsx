import React, { useEffect, useState } from 'react';
import { api } from '../util.js';

/** Minimize / maximize / close, drawn by the app so they match the theme. */
export default function WindowControls({ onDark }) {
  const [max, setMax] = useState(false);
  useEffect(() => {
    const check = () => api.isMaximized().then(setMax);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);
  return (
    <div className={`win-controls ${onDark ? 'on-dark' : ''}`}>
      <button type="button" tabIndex={-1} title="Minimize" aria-label="Minimize" onClick={api.minimize}>
        <svg viewBox="0 0 10 10"><path d="M0 5h10" /></svg>
      </button>
      <button type="button" tabIndex={-1} title={max ? 'Restore' : 'Maximize'} aria-label={max ? 'Restore' : 'Maximize'} onClick={api.toggleMaximize}>
        <svg viewBox="0 0 10 10">{max ? <path d="M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2" /> : <path d="M.5.5h9v9h-9z" />}</svg>
      </button>
      <button type="button" tabIndex={-1} className="close" title="Close" aria-label="Close" onClick={api.closeWindow}>
        <svg viewBox="0 0 10 10"><path d="M0 0l10 10M10 0L0 10" /></svg>
      </button>
    </div>
  );
}
