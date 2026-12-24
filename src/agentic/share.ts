/**
 * A ruling as a link. The link carries the plan and what was on the record, not
 * a verdict to be believed: the browser that opens it works the ruling out again
 * and compares the receipts.
 */
import { SAMPLE } from './sample';
import { CourtSession, STORE_KEY, parseStored, type Filed } from './session';

/** Longer links get cut off by mail and chat programs. */
const MAX_LINK = 6000;

interface Sent {
  plan: string;
  plain?: string;
  on: string;
  at: string;
  receipt: string;
}

const pack = (s: string): string =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const unpack = (s: string): string =>
  new TextDecoder('utf-8', { fatal: true }).decode(
    Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
  );

/** The text to put after `?ruling=`, or null when a ruling cannot be sent. */
export function rulingToText(filed: Filed): string | null {
  // An agent's wording is not a plan anyone stated, so there is nothing to vouch for.
  if (filed.ruling.speaker === 'agent') return null;
  const sent: Sent = {
    plan: filed.plan,
    ...(filed.plainPlan ? { plain: filed.plainPlan } : {}),
    on: JSON.stringify(filed.on),
    at: filed.at,
    receipt: filed.ruling.own.receipt,
  };
  const text = pack(JSON.stringify(sent));
  return text.length > MAX_LINK ? null : text;
}

export interface Reopened {
  filed: Filed;
  /** Whether this browser came to the receipt the link names. */
  same: boolean;
  /** The rules in the link, when they are not the sample record. */
  rules: Array<{ id: string; text: string }> | null;
}

/** Work a sent ruling out again. Null when the text is not a ruling this page wrote. */
export async function rulingFromText(text: string): Promise<Reopened | null> {
  if (text.length > MAX_LINK) return null;
  try {
    const s = JSON.parse(unpack(text)) as Partial<Sent> | null;
    if (!s || typeof s.plan !== 'string' || !s.plan.trim() || s.plan.length > MAX_LINK) return null;
    if (typeof s.on !== 'string' || typeof s.receipt !== 'string' || typeof s.at !== 'string') return null;
    if (s.plain !== undefined && typeof s.plain !== 'string') return null;
    const at = new Date(s.at);
    if (Number.isNaN(at.getTime())) return null;
    const on = parseStored(s.on);
    if (on.length === 0 && s.on !== '[]') return null;
    // A court of its own: opening a link touches nothing of this visitor's.
    const held = { getItem: (k: string) => (k === STORE_KEY ? s.on! : null), setItem() {}, removeItem() {} };
    const court = new CourtSession(held, () => at);
    const filed = await court.rule({
      plan: s.plan,
      ...(s.plain ? { plainPlan: s.plain } : {}),
      speaker: 'caller',
    });
    const known = new Set(SAMPLE.map((d) => d.id));
    return {
      filed,
      same: filed.ruling.own.receipt === s.receipt,
      rules: on.length ? court.standing().filter((d) => court.isOwn() || !known.has(d.id)) : null,
    };
  } catch {
    return null;
  }
}

/** The shared ruling in an address such as `#/app/court?ruling=...`. */
export const rulingInHash = (hash: string): string | null =>
  hash.startsWith('#/app/court?') ? new URLSearchParams(hash.slice(hash.indexOf('?'))).get('ruling') : null;
