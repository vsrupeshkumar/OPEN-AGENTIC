/**
 * One icon set for the whole app: 24px line icons drawn in currentColor, one
 * distinct shape per concept, so views, drift kinds, loop steps and stats
 * read apart at a glance. Pure SVG, no assets, no dependency.
 */
import type { CSSProperties } from 'react';

const PATHS = {
  // Views
  home: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20',
  courtroom: 'M14.5 4.5l5 5M12 7l5 5M9.5 9.5l-6 6 2.5 2.5 6-6M13 3l8 8M4 21h9',
  handoff: 'M21 3 10 14M21 3l-7 18-4-7-7-4z',
  plan: 'M8.5 3h7L21 8.5v7L15.5 21h-7L3 15.5v-7zM8.5 12.5l2.5 2.5 4.5-5',
  operate: 'M13 2 4 14h7l-1 8 9-12h-7z',
  cases: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  review:
    'M9 4h6v3H9zM9 5.5H6.5A1.5 1.5 0 0 0 5 7v12.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V7a1.5 1.5 0 0 0-1.5-1.5H15M8.5 14l2.5 2.5 4.5-5',
  experiments: 'M9 3h6M10 3v6.5L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9.5V3M7 15h10',
  continuity:
    'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  room: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6',
  proofs: 'M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6zM8.5 12l2.5 2.5 4.5-5',
  audit: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  integrations: 'M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0zM12 17v5',
  web: 'M12 5.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 22.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10.6 4.9 6.4 10.6M13.4 4.9l4.2 5.7M6.8 13.2l4 6.2M17.2 13.2l-4 6.2M7 12h10',
  case: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4',
  meko: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3M20 6v4M4 12v6c0 1.7 3.6 3 8 3M15 17l2 2 4-4.5',
  receipt: 'M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6M9 16h3',
  replay: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M10 9v6l5-3z',
  timeline: 'M3 12h18M6 8v8M12 6v12M18 9v6',

  // Kinds of drift
  contradiction: 'M4 8h11M11 4l4 4-4 4M20 16H9M13 12l-4 4 4 4',
  release:
    'M12 15l-3-3a13 13 0 0 1 9-9c.4 3.5-1.6 6.7-6 12zM9 12H5l2-4h5M12 15v4l4-2v-5M6 18c-1 1-1.5 2.5-1.5 2.5S6 20 7 19',
  ownership: 'M8 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a5 5 0 0 1 10 0M17 8v6M14 11h6',
  incompatible: 'M5 9h14M5 15h14M16 5 8 19',
  supersession: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2',
  'cross-source': 'M8 3h8l4 4v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 7v12a2 2 0 0 0 2 2h10',
  'cross-issue': 'M12 3v5M6 13V9.5h12V13M4 13h4v4H4zM16 13h4v4h-4zM10 3h4',
  quiet: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.5 2.5L16 9.5',

  // The loop
  evidence: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  detect: 'M12 12 19 5M19.4 9A8 8 0 1 1 15 4.6M12 8a4 4 0 1 0 4 4',
  verify: 'M3 5h18l-7 8v6l-4 2v-8z',
  propose: 'M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4zM14 6l3 3',
  approve: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 9.5-4.9M15 18l2 2 4-4.5',
  execute: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 8.5v7l6-3.5z',
  prove: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.5 13.9 7 22l5-3 5 3-1.5-8.1M9.5 9l1.8 1.8L14.5 7.5',

  // Stats and states
  pending: 'M6 3h12M6 21h12M7 3c0 4 5 5 5 9s-5 5-5 9M17 3c0 4-5 5-5 9s5 5 5 9',
  executed: 'M5 12.5 9.5 17 19 7.5',
  verified: 'M2.5 12.5 7 17l9.5-9.5M11 15.5l1.5 1.5L22 7.5',
  precision: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  alarm: 'M12 3 2 20h20zM12 10v4M12 17h.01',
  gate: 'M4 21V5l8-2 8 2v16M4 12h16M9 21v-5h6v5',
  probe: 'M9 3h6M12 3v4M12 21a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 11v3l2 1',

  // Actions
  contrast: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 3v18M15 8h3M15 12h4M15 16h3',
  command:
    'M9 6v12M15 6v12M6 9h12M6 15h12M9 6a3 3 0 1 0-3 3M15 6a3 3 0 1 1 3 3M9 18a3 3 0 1 1-3-3M15 18a3 3 0 1 0 3-3',
  pause: 'M8 5v14M16 5v14',
  signout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3',
  signin: 'M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M14 17l5-5-5-5M19 12H8',
  lock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11M12 15v2',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  play: 'M7 4.5v15l12-7.5z',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  sparkle: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 18,
  className,
  style,
  title,
}: {
  name: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
  /** When set the icon is announced; otherwise it is decorative. */
  title?: string;
}) {
  return (
    <svg
      className={`icon icon-${name}${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      style={style}
    >
      <path d={PATHS[name]} pathLength={1} />
    </svg>
  );
}

/** Icon for a navigation id. */
export const VIEW_ICON: Record<string, IconName> = {
  home: 'home',
  court: 'courtroom',
  release: 'release',
  pulls: 'cross-issue',
  incident: 'contradiction',
  study: 'review',
  meko: 'meko',
  overview: 'courtroom',
  web: 'web',
  handoff: 'handoff',
  plan: 'plan',
  operate: 'operate',
  cases: 'cases',
  review: 'review',
  experiments: 'experiments',
  continuity: 'continuity',
  room: 'room',
  proofs: 'proofs',
  audit: 'audit',
  integrations: 'integrations',
  'case-detail': 'case',
};

/** Icon for a drift kind (the detector cards). */
export const DRIFT_ICON: Record<string, IconName> = {
  'direct contradiction': 'contradiction',
  'release readiness': 'release',
  ownership: 'ownership',
  'incompatible requirements': 'incompatible',
  'decision supersession': 'supersession',
  'cross-source': 'cross-source',
  'cross-issue': 'cross-issue',
  'no conflict': 'quiet',
};

/** Icon for a verdict or state pill. */
export const STATE_ICON: Record<string, IconName> = {
  'verified-contradiction': 'contradiction',
  'potential-contradiction': 'alarm',
  consistent: 'quiet',
  'insufficient-evidence': 'evidence',
  'stale-evidence': 'supersession',
  'access-restricted': 'gate',
  'analysis-failed': 'alarm',
  'verification-verified': 'verified',
  'verification-mismatch': 'incompatible',
  'verification-unverified': 'pending',
  available: 'executed',
  recorded: 'receipt',
  degraded: 'alarm',
  unavailable: 'alarm',
  'not-wired': 'integrations',
  declared: 'integrations',
  'not-installed': 'integrations',
};
