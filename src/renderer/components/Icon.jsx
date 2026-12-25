import React from 'react';

export default function Icon({ name, fill = false, size, className = '', style }) {
  return (
    <span
      className={`material-symbols-rounded icon ${fill ? 'fill' : ''} ${className}`}
      style={size ? { fontSize: size, ...style } : style}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}

export function IconButton({ icon, title, onClick, active, fill, className = '', disabled }) {
  return (
    <button
      type="button"
      className={`icon-btn ${active ? 'active' : ''} ${className}`}
      title={title}
      aria-label={title}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} fill={fill || active} />
    </button>
  );
}
