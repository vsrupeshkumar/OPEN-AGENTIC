/**
 * The standalone app's three stages and the one rule between them.
 *
 *   landing ──Sign in──▶ sign-in ──take a seat──▶ app
 *      │
 *      └──Check it yourself──▶ verify   (public: the self-check needs no seat)
 *      ▲                    ▲                      │
 *      └──────Sign out──────┼──────────────────────┘
 *                           └── app link without a seat
 *
 * Routes live in the URL hash (`#/`, `#/sign-in?next=web`, `#/app/web`) so the
 * back button, reload and links work. Only stage and view names go in the
 * URL; never an issue key, a case id or anything a person typed. The one
 * exceptions are the recorded incident, the public pull requests and the release examples, whose names are fixed.
 * A ruling someone sends on purpose (`#/app/court?ruling=...`, or `?journal=...`) is read once and taken out of the
 * address again; what follows the hash is never sent to a server.
 *
 * The guard is the only place that decides whether the dashboard opens: every
 * route the app renders passes through `guard`.
 */
import type { PersonaId } from '../sandbox/personas';

export type Route =
  | { stage: 'landing' }
  | { stage: 'verify' }
  | { stage: 'sign-in'; next: string | null }
  | { stage: 'app'; view: string; item?: string };

/** The Meko Court: "why did the agent do that?" answered first. */
export const DEFAULT_VIEW = 'meko';

/** Views whose fixed, public cases a URL may name, and what those names look like. */
const ITEMS: Readonly<Record<string, RegExp>> = {
  incident: /^\d{2}[a-z]?$/,
  pulls: /^[a-z-]{3,20}$/,
  release: /^[a-z]{3,10}$/,
};

/** Read a hash. Unknown or malformed hashes land on the landing page, unknown views on the default view. */
export function parseHash(hash: string, views: readonly string[]): Route {
  const raw = hash.replace(/^#\/?/, '');
  const [path = '', query = ''] = raw.split('?', 2);
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return { stage: 'landing' };
  if (parts[0] === 'verify' && parts.length === 1) return { stage: 'verify' };
  if (parts[0] === 'sign-in' && parts.length === 1) {
    const next = new URLSearchParams(query).get('next');
    return { stage: 'sign-in', next: next && views.includes(next) ? next : null };
  }
  const items = parts[0] === 'app' && parts.length === 3 ? ITEMS[parts[1]!] : undefined;
  if (items && views.includes(parts[1]!))
    return { stage: 'app', view: parts[1]!, ...(items.test(parts[2]!) ? { item: parts[2]! } : {}) };
  if (parts[0] === 'app' && parts.length <= 2) {
    const view = parts[1];
    return { stage: 'app', view: view && views.includes(view) ? view : DEFAULT_VIEW };
  }
  return { stage: 'landing' };
}

/** Read-only views anyone may open. Everything that acts as someone needs a seat. */
const PUBLIC_VIEWS: readonly string[] = ['court', 'incident', 'meko', 'pulls', 'release', 'study'];

export function toHash(route: Route): string {
  if (route.stage === 'landing') return '#/';
  if (route.stage === 'verify') return '#/verify';
  if (route.stage === 'sign-in')
    return route.next ? `#/sign-in?next=${encodeURIComponent(route.next)}` : '#/sign-in';
  return `#/app/${route.view}${route.item ? `/${route.item}` : ''}`;
}

/** No seat, no dashboard: except for the public views, an app route without a seat goes to sign-in and remembers where it was headed. */
export function guard(route: Route, seated: boolean): Route {
  if (route.stage === 'app' && !seated && !PUBLIC_VIEWS.includes(route.view))
    return { stage: 'sign-in', next: route.view };
  return route;
}

/**
 * Where a seat starts: the view it was headed to, else where its work is.
 * A reviewer with proposals waiting starts on the review queue; the lead, who
 * administers the operating loop, starts on Operate; everyone else in court.
 */
export function entryView(seat: PersonaId, next: string | null, waiting: { pending: number }): string {
  if (next) return next;
  if (seat === 'sandbox-reviewer' && waiting.pending > 0) return 'review';
  if (seat === 'sandbox-lead') return 'operate';
  return DEFAULT_VIEW;
}
