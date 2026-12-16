import React, { useState } from 'react';

/** "Ayşe Yılmaz" → "AY", "demo" → "D", "" → "?". */
export function initialsOf(name?: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = Array.from(parts[0])[0] || '';
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] || '' : '';
  return (first + last).toUpperCase();
}

const SIZES = {
  sm: 'w-10 h-10 text-xs rounded-xl',
  md: 'w-12 h-12 text-sm rounded-2xl',
} as const;

interface AvatarProps {
  name?: string;
  src?: string;
  size?: keyof typeof SIZES;
}

/**
 * A photo when there is one that loads; otherwise the person's initials.
 * Never an empty square or a broken-image icon.
 */
const Avatar: React.FC<AvatarProps> = ({ name, src, size = 'md' }) => {
  const [failed, setFailed] = useState(false);
  const cls = `${SIZES[size]} shrink-0 border-2 border-white shadow-sm`;
  if (src && !failed) {
    return <img src={src} alt="" className={`${cls} object-cover`} onError={() => setFailed(true)} />;
  }
  return (
    <div
      role="img"
      aria-label={name || 'User'}
      className={`${cls} flex items-center justify-center bg-emerald-100 font-black text-emerald-800`}
    >
      {initialsOf(name)}
    </div>
  );
};

export default Avatar;
