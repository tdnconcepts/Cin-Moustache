/** Petite famille d'icônes maison (traits arrondis), pour éviter toute dépendance et tout pictogramme générique. */
const PATHS: Record<string, React.ReactNode> = {
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  play: <path d="M8 5.5v13l11-6.5z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" />,
  camera: (
    <>
      <path d="M4 8.5h3l1.5-2.5h7L17 8.5h3a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  shield: <path d="M12 3l7 3v5.5c0 4.5-3 7.6-7 9.5-4-1.900-7-5-7-9.500V6z M9 12l2.200 2.200L15.500 10" />,
  eye: (
    <>
      <path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" />
      <circle cx="12" cy="12" r="2.800" />
    </>
  ),
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  share: (
    <>
      <circle cx="6" cy="12" r="2.500" />
      <circle cx="17.500" cy="6" r="2.500" />
      <circle cx="17.500" cy="18" r="2.500" />
      <path d="M8.200 10.800l7-3.600M8.200 13.200l7 3.600" />
    </>
  ),
  copy: (
    <>
      <rect x="8.500" y="8.500" width="11" height="11" rx="2" />
      <path d="M15.500 8.500V6.500a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5.500" width="18" height="13" rx="2" />
      <path d="M3.500 7l8.500 6.500L20.500 7" />
    </>
  ),
  film: (
    <>
      <rect x="3.500" y="4.500" width="17" height="15" rx="2" />
      <path d="M8 4.500v15M16 4.500v15M3.500 9.500H8M3.500 14.500H8M16 9.500h4.500M16 14.500h4.500" />
    </>
  ),
  music: (
    <>
      <path d="M9 17.500V6l10-2v11.500" />
      <circle cx="6.500" cy="17.500" r="2.500" />
      <circle cx="16.500" cy="15.500" r="2.500" />
    </>
  ),
  heart: <path d="M12 20s-7.500-4.500-7.500-10A4.300 4.300 0 0 1 12 7.500 4.300 4.300 0 0 1 19.500 10c0 5.500-7.500 10-7.500 10z" />,
  paw: (
    <g fill="currentColor" stroke="none">
      <ellipse cx="12" cy="15.500" rx="4.600" ry="3.800" />
      <ellipse cx="5.800" cy="11" rx="1.900" ry="2.400" />
      <ellipse cx="9.600" cy="7.200" rx="1.900" ry="2.500" />
      <ellipse cx="14.400" cy="7.200" rx="1.900" ry="2.500" />
      <ellipse cx="18.200" cy="11" rx="1.900" ry="2.400" />
    </g>
  ),
  users: (
    <>
      <circle cx="9" cy="9" r="3.200" />
      <path d="M3 19c.500-3.300 2.800-5 6-5s5.500 1.700 6 5M16 6.200a3 3 0 0 1 0 5.600M18 14.500c1.700.700 2.700 2.200 3 4.500" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.500" />
      <path d="M12 7.500V12l3 2" />
    </>
  ),
  chevron: <path d="M6 9l6 6 6-6" />,
  trash: <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5" />,
  alert: (
    <>
      <path d="M12 4l9 15.500H3z" />
      <path d="M12 10v4.500M12 17v.200" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, className }: { name: string; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}
