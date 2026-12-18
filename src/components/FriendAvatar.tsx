import React from 'react';

const PALETTES = [
  { bg: '#ffe3a3', hair: '#2e2540', shirt: '#e07a5f', skin: '#f6d1b1', accessory: 'beanie' },
  { bg: '#d7e8ff', hair: '#4a2c2a', shirt: '#3d5a80', skin: '#e8b48a', accessory: 'glasses' },
  { bg: '#ffd9d2', hair: '#1d243b', shirt: '#e6a13c', skin: '#f2c6a0', accessory: 'scarf' },
  { bg: '#d9f0dc', hair: '#6b3e26', shirt: '#5b7c68', skin: '#c98e62', accessory: 'beret' },
  { bg: '#efe0ff', hair: '#2a2238', shirt: '#b85d79', skin: '#f7d7bc', accessory: 'glasses' },
  { bg: '#fff0bd', hair: '#8a4f2d', shirt: '#496a9e', skin: '#deaa81', accessory: 'scarf' },
  { bg: '#d6f2f0', hair: '#1f2937', shirt: '#d46a4c', skin: '#8d5533', accessory: 'beanie' },
  { bg: '#fde2c4', hair: '#3b241c', shirt: '#6a5b8c', skin: '#f5ccb0', accessory: 'beret' },
  { bg: '#e3ecff', hair: '#573623', shirt: '#c98229', skin: '#b57b52', accessory: 'glasses' },
  { bg: '#ffe6eb', hair: '#242942', shirt: '#4f7d78', skin: '#f3c6a5', accessory: 'scarf' },
  { bg: '#e6f5d5', hair: '#733e24', shirt: '#c75c5c', skin: '#dfa980', accessory: 'beanie' },
  { bg: '#f6e7c8', hair: '#212030', shirt: '#3b648f', skin: '#a36843', accessory: 'glasses' },
] as const;

interface FriendAvatarProps {
  seed?: number;
  name?: string;
  size?: number;
  className?: string;
  holdingNote?: boolean;
}

export const FriendAvatar: React.FC<FriendAvatarProps> = ({
  seed = 0,
  name,
  size = 48,
  className = '',
  holdingNote = false,
}) => {
  const palette = PALETTES[Math.abs(seed) % PALETTES.length];
  const label = name ? `${name} avatar` : 'Friendly companion';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label={label}
      className={className}
    >
      {/* Warm circular portrait backdrop */}
      <circle cx="32" cy="32" r="30" fill={palette.bg} stroke="#141b3c" strokeWidth="2.4" />

      {/* Shoulders / cozy sweater */}
      <path
        d="M14 55C16 45 23 41 32 41C41 41 48 45 50 55"
        fill={palette.shirt}
        stroke="#141b3c"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Optional cozy winter scarf */}
      {palette.accessory === 'scarf' && (
        <path
          d="M22 42.5C26 45.5 38 45.5 42 42.5L44 48C38 50.5 26 50.5 20 48L22 42.5Z"
          fill="#ffc857"
          stroke="#141b3c"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}

      {/* Neck */}
      <rect x="28" y="36" width="8" height="7" rx="3" fill={palette.skin} />

      {/* Hair back */}
      <circle cx="32" cy="26" r="14.5" fill={palette.hair} />

      {/* Face */}
      <circle cx="32" cy="28" r="12.5" fill={palette.skin} stroke="#141b3c" strokeWidth="2.2" />

      {/* Hair bangs */}
      <path
        d="M20 26C21 18 27 14.5 33 15C39 15.5 43.5 19 44 25.5C40 22.5 35 21.5 30 22C25.5 22.5 22.5 24 20 26Z"
        fill={palette.hair}
        stroke="#141b3c"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />

      {/* Cute beanie or beret */}
      {palette.accessory === 'beanie' && (
        <>
          <path
            d="M19 22C20 13 26 9.5 32 9.5C38 9.5 44 13 45 22H19Z"
            fill="#ffc857"
            stroke="#141b3c"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="8.5" r="3.2" fill="#fdf6e3" stroke="#141b3c" strokeWidth="1.8" />
        </>
      )}
      {palette.accessory === 'beret' && (
        <path
          d="M18 20C19 13 28 10 38 12C45 13.5 47 18.5 44 21.5H18V20Z"
          fill="#e07a5f"
          stroke="#141b3c"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}

      {/* Friendly rosy cheeks */}
      <circle cx="24.5" cy="31.5" r="2.2" fill="#f28482" opacity="0.55" />
      <circle cx="39.5" cy="31.5" r="2.2" fill="#f28482" opacity="0.55" />

      {/* Expressive cartoon eyes */}
      <circle cx="27.2" cy="28.2" r="1.9" fill="#141b3c" />
      <circle cx="36.8" cy="28.2" r="1.9" fill="#141b3c" />
      <circle cx="27.8" cy="27.5" r="0.65" fill="#ffffff" />
      <circle cx="37.4" cy="27.5" r="0.65" fill="#ffffff" />

      {/* Optional round glasses */}
      {palette.accessory === 'glasses' && (
        <g stroke="#141b3c" strokeWidth="1.6" fill="none">
          <circle cx="27.2" cy="28.2" r="3.8" />
          <circle cx="36.8" cy="28.2" r="3.8" />
          <line x1="31" y1="28.2" x2="33" y2="28.2" />
        </g>
      )}

      {/* Warm friendly smile */}
      <path
        d="M28 33.2C29.4 35.4 34.6 35.4 36 33.2"
        stroke="#141b3c"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Little folded cream memory note held happily in front */}
      {holdingNote && (
        <g transform="translate(39 40) rotate(-10)">
          <rect
            x="0"
            y="0"
            width="16"
            height="12"
            rx="2.5"
            fill="#fdf6e3"
            stroke="#141b3c"
            strokeWidth="1.8"
          />
          <path d="M1 1.5L8 7L15 1.5" stroke="#cbb98f" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="8" cy="6.8" r="1.8" fill="#ffc857" stroke="#141b3c" strokeWidth="1" />
        </g>
      )}
    </svg>
  );
};
