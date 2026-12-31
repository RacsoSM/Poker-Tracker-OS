import type { ReactNode } from 'react';

const PATHS = {
  chart: <path d="M4 19V5M4 19h16M8 15l4-5 3 3 5-7" />,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  cards: <><rect x="4" y="6" width="10" height="14" rx="2" /><path d="M9 3h9a2 2 0 0 1 2 2v11" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 20c1-4 4-6 8-6s7 2 8 6" /></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  'well-played': <path d="M5 13l4 4L19 7" />,
  'bad-play': <path d="M7 7l10 10M17 7L7 17" />,
  flip: <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" /></>,
  cooler: <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />,
  'bad-beat': <path d="M13 3L6 13h5l-1 8 7-10h-5z" />,
  'study-mark': <path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13C17 4 14 4.5 12 6zM12 6v13" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

/** Icono decorativo: el nombre lo pone el elemento que lo lleva. */
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  );
}
