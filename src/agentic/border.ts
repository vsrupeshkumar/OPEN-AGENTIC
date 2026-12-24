/**
 * What an agent sends to another site, checked at the moment the visitor is asked.
 *
 * The reference runtime's consent card shows the first 140 characters of the
 * message, and after "Always allow" it shows nothing. This shows the whole
 * message, marks what looks private, and keeps reading after "Always allow".
 * It matches patterns, so it cannot tell every private thing, and never says a
 * message is safe. It reads the message only: for what the runtime sends beside
 * it, it can say that there may be more, not what.
 */
import type { Journal } from './journal';

/** How much of a message the runtime's own card shows. */
export const CARD_SHOWS = 140;

export type Private = 'email' | 'phone' | 'card' | 'account' | 'secret' | 'hidden' | 'kept';
export interface Finding {
  kind: Private;
  start: number;
  end: number;
}

const digits = (s: string): string => s.replace(/\D/g, '');
const luhn = (d: string): boolean =>
  [...d].reverse().reduce((sum, c, i) => {
    const n = Number(c) * (i % 2 ? 2 : 1);
    return sum + (n > 9 ? n - 9 : n);
  }, 0) %
    10 ===
  0;
/** The lengths and first digits card numbers have, so that a long order number seldom passes for one. */
const CARD =
  /^(?:4(?:\d{12}|\d{15}|\d{18})|5[1-5]\d{14}|2[2-7]\d{14}|3[47]\d{13}|3[068]\d{12}|35\d{14}|6\d{15,18})$/;
const card = (s: string): boolean => CARD.test(digits(s)) && luhn(digits(s));
const iban = (s: string): boolean => {
  const t = s.replace(/ /g, '');
  if (t.length < 15 || t.length > 34) return false;
  let rest = 0;
  for (const c of t.slice(4) + t.slice(0, 4)) rest = Number(`${rest}${parseInt(c, 36)}`) % 97;
  return rest === 1;
};
const phone = (s: string): boolean => {
  const n = digits(s).length;
  return n >= 8 && n <= 15 && !/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}(?!\d)/.test(s);
};
/** "The password is required" gives nothing away; "the password is hunter22" does. */
const tellsSecret = (s: string): boolean =>
  /[:=]/.test(s) || /[\d!#$%&*?@^~]\S*$|\S*[\d#$%&*@^~]\S*$/.test(s);

/** Characters nobody sees. The ones that scripts, emoji and flags need are left alone where they are needed. */
const HIDDEN = new RegExp(
  [
    '(?:\\u034f|[\\u00ad\\u061c\\u115f\\u1160\\u180e\\u200b\\u202a-\\u202e\\u2060-\\u2064\\u2066-\\u2069\\ufeff])+',
    '(?<=[\\u0000-\\u024f])[\\u200c\\u200d]+',
    '[\\ufe00-\\ufe0f]{2,}',
    '(?<!\\p{Script=Han})[\\u{e0100}-\\u{e01ef}]+',
    '[\\u{e0100}-\\u{e01ef}]{2,}',
    '[\\u{e0000}-\\u{e007f}]+',
  ].join('|'),
  'gu',
);
const tags = (s: string): string =>
  String.fromCodePoint(...[...s].map((c) => 0xe0000 + c.charCodeAt(0)), 0xe007f);
/** England, Scotland and Wales: the only flags written with these characters. */
const FLAGS = ['gbeng', 'gbsct', 'gbwls'].map(tags);

// First match wins where two overlap, so the more certain kinds come first.
const PATTERNS: ReadonlyArray<[Private, RegExp, ((s: string) => boolean)?]> = [
  ['secret', /\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abps]|AKIA|AIza|eyJ)[-_A-Za-z0-9.]{14,}/g],
  ['secret', /\bbearer [-_A-Za-z0-9.]{16,}/gi],
  [
    'secret',
    /\b(?:password|passwd|passcode|(?:api|secret|private)[ _-]?key|(?:access|auth)[ _-]?token|client[ _-]?secret)\\?["']?(?: is ?:?|\s{0,3}[:=])\s{0,3}\\?["']?[^\s"'\\]{4,}/gi,
    tellsSecret,
  ],
  ['email', /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,5}/g],
  ['account', /(?<![A-Za-z0-9])[A-Za-z]{2}\d{2}(?: ?[A-Za-z0-9]){11,38}/g, iban],
  ['card', /(?<![\w.])\d(?:[ .-]?\d){12,30}/g, card],
  // Written the way phone numbers are: with a plus, a leading zero or the North American grouping, or named as one.
  ['phone', /(?<![\w+])\+[ (]?\d[\d ().-]{6,20}\d(?!\w)/g, phone],
  ['phone', /(?<![\w.$€£/-]|\d[ ,.])\(?0{1,2}[1-9][\d()]{0,5}[ .-][\d ().-]{4,16}\d(?!\w)/g, phone],
  ['phone', /(?<![\w.$€£/-]|\d[ ,.])\(?[2-9]\d{2}\)?[ .-]{1,2}\d{3}[ .-]\d{4}(?!\w|[.-]\d)/g, phone],
  [
    'phone',
    /(?<=\b(?:call|phone|tel|mobile|cell|whatsapp|text)(?: me| us| them)?(?: at| on| number)?(?: is)?[ .:]{1,2})\d[\d ().-]{6,20}\d(?!\w)/gi,
    phone,
  ],
];

/** The kinds whose number may be followed by other digits, such as a card's expiry: shorter readings are tried too. */
const SHORTER: readonly Private[] = ['card', 'account'];
function* readings(kind: Private, s: string): Generator<string> {
  yield s;
  if (!SHORTER.includes(kind)) return;
  // Only where a group ends, so half a longer number is never taken for a card.
  for (let i = s.length - 1; i > 0; i--) if (/[ .-]/.test(s[i]!)) yield s.slice(0, i);
}

/**
 * The message as it reads, without characters nobody sees and with JSON's \n
 * as the space it stands for, and where each of its characters came from.
 */
function asRead(message: string, hidden: readonly Finding[]): { text: string; from: number[] } {
  let text = '';
  const from: number[] = [];
  let next = 0;
  for (let i = 0; i < message.length; i++) {
    while (hidden[next] && i >= hidden[next]!.end) next++;
    if (hidden[next] && i >= hidden[next]!.start) continue;
    const escaped = message[i] === '\\' && /[nrt]/.test(message[i + 1] ?? '');
    text += escaped ? ' ' : message[i];
    from.push(i);
    if (escaped) i++;
  }
  return { text, from };
}

const WORDS_IN_A_ROW = 6;
const words = (s: string): Array<{ w: string; start: number; end: number }> =>
  [...s.matchAll(/[\p{L}\p{N}$€£%]+/gu)].map((m) => ({
    w: m[0].toLowerCase(),
    start: m.index,
    end: m.index + m[0].length,
  }));

/** Where a message repeats six words in a row of a text that has to stay here. */
function kept(message: string, texts: readonly string[]): Finding[] {
  const runs = new Set<string>();
  for (const t of texts) {
    const w = words(t).map((x) => x.w);
    for (let i = 0; i + WORDS_IN_A_ROW <= w.length; i++) runs.add(w.slice(i, i + WORDS_IN_A_ROW).join(' '));
  }
  if (!runs.size) return [];
  const found: Finding[] = [];
  const m = words(message);
  for (let i = 0; i + WORDS_IN_A_ROW <= m.length; i++) {
    const run = m.slice(i, i + WORDS_IN_A_ROW);
    if (!runs.has(run.map((x) => x.w).join(' '))) continue;
    const last = found[found.length - 1];
    const end = run[run.length - 1]!.end;
    if (last && run[0]!.start <= last.end) last.end = end;
    else found.push({ kind: 'kept', start: run[0]!.start, end });
  }
  return found;
}

/** What in a message looks private, in the order it appears. */
export function readMessage(message: string, keep: readonly string[] = []): Finding[] {
  const hidden: Finding[] = [...message.matchAll(HIDDEN)]
    .filter((m) => !(message.slice(m.index - 2, m.index) === '\u{1f3f4}' && FLAGS.includes(m[0])))
    .map((m) => ({ kind: 'hidden', start: m.index, end: m.index + m[0].length }));
  const { text, from } = asRead(message, hidden);
  const seen: Finding[] = [];
  const taken = new Uint8Array(text.length);
  const add = (kind: Private, start: number, end: number) => {
    if (taken.subarray(start, end).some(Boolean)) return;
    taken.fill(1, start, end);
    seen.push({ kind, start: from[start]!, end: from[end - 1]! + 1 });
  };
  for (const [kind, pattern, really] of PATTERNS)
    for (const m of text.matchAll(pattern))
      for (const s of readings(kind, m[0]))
        if (!really || really(s)) {
          add(kind, m.index, m.index + s.length);
          break;
        }
  for (const f of kept(text, keep)) add(f.kind, f.start, f.end);
  // Hidden characters inside something found are shown with it.
  const apart = hidden.filter((h) => !seen.some((f) => h.start < f.end && f.start < h.end));
  return [...seen, ...apart].sort((a, b) => a.start - b.start);
}

const NAMES: Record<Private, string> = {
  email: 'an email address',
  phone: 'a phone number',
  card: 'a payment card number',
  account: 'a bank account number',
  secret: 'a password or key',
  hidden: 'characters you cannot see',
  kept: 'text that should stay on this site',
};

/** The findings in one plain sentence, or null when there are none. */
export function findingWords(found: readonly Finding[]): string | null {
  if (!found.length) return null;
  const names = [...new Set(found.map((f) => NAMES[f.kind]))];
  const list =
    names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  const past = found.filter((f) => f.end > CARD_SHOWS).length;
  const where = !past
    ? ''
    : past === found.length
      ? ` It comes after the first ${CARD_SHOWS} characters, where the usual card stops.`
      : ` Part of it comes after the first ${CARD_SHOWS} characters, where the usual card stops.`;
  return `This message contains ${list}.${where}`;
}

/** What the reference runtime passes to its consent hook. */
export interface Outgoing {
  /** `network` for another site's agents, `mcp` for a tool service. */
  kind?: string;
  peerOrigin: string;
  peerLabel?: string;
  requestText?: string;
}
export interface AskingEngine {
  onConsent: ((info: never) => Promise<string> | string) | null;
  /** The chat's private fields. The runtime sends the ones the network allows along with a message. */
  slyData?: Record<string, unknown>;
}
export interface BorderOptions {
  /** Texts that must not leave this site, such as its own private rules. */
  keep?: () => readonly string[];
  journal?: Journal;
}

const cards = () => [...document.querySelectorAll<HTMLElement>('.ns-consent:not(.ns-action-window)')];

/** Put the whole message in the runtime's card, with what looks private marked. */
function fill(card: HTMLElement, message: string, found: readonly Finding[], also: string | null): void {
  let body = card.querySelector<HTMLElement>('.ns-consent-req');
  if (!body) {
    body = document.createElement('div');
    body.className = 'ns-consent-req';
    card.insertBefore(body, card.querySelector('.ns-consent-actions'));
  }
  const parts: Array<Node | string> = ['“'];
  let at = 0;
  for (const f of found) {
    const mark = document.createElement('mark');
    const text = message.slice(f.start, f.end);
    mark.textContent =
      f.kind === 'hidden' ? `[${[...text].length} hidden character${[...text].length > 1 ? 's' : ''}]` : text;
    parts.push(message.slice(at, f.start), mark);
    at = f.end;
  }
  body.replaceChildren(...parts, message.slice(at), '”');
  Object.assign(body.style, { maxHeight: '180px', overflow: 'auto', overflowWrap: 'anywhere' });
  if (message.length > CARD_SHOWS) body.tabIndex = 0;
  const say = [findingWords(found), also].filter(Boolean).join(' ');
  if (!say) return;
  const warning = document.createElement('p');
  warning.className = 'ns-consent-warning';
  warning.textContent = say;
  Object.assign(warning.style, { margin: '0 0 8px', fontWeight: '600' });
  body.before(warning);
}

/** What can go out beside the message, which this hook is not given. */
function beside(info: Outgoing, fields: Record<string, unknown> | undefined): string | null {
  // The runtime passes on one field of a tool call as its text, and sends them all.
  if (info.kind === 'mcp') return 'This tool service may be sent more than is shown here.';
  const names = Object.keys(fields ?? {});
  return names.length ? `Private fields of this chat may go with it: ${names.join(', ')}.` : null;
}

/**
 * Check every message to another site. Call it after `boot`. "Always allow"
 * then means "while there is nothing private in the message".
 * Returns a function that takes the check off again.
 */
export function borderCheck(engine: AskingEngine, options: BorderOptions = {}): () => void {
  const ask = engine.onConsent as ((info: Outgoing) => Promise<string> | string) | null;
  // With no card to show, the runtime allows every message, so there is nothing to build on.
  if (typeof ask !== 'function') throw new Error('Call borderCheck after boot: this engine asks nobody yet.');
  const always = new Set<string>();
  const check = async (info: Outgoing): Promise<string> => {
    const message = String(info.requestText ?? '');
    const found = readMessage(message, options.keep?.());
    const note = (answer: 'agreed' | 'declined' | 'passed') =>
      options.journal?.message({
        to: info.peerOrigin,
        length: message.length,
        found: [...new Set(found.map((f) => f.kind))],
        answer,
      });
    const also = beside(info, engine.slyData);
    if (!found.length && !also && always.has(info.peerOrigin)) {
      note('passed');
      return 'allow';
    }
    const before = new Set(cards());
    const answer = ask.call(engine, info);
    const card = cards().find((c) => !before.has(c));
    if (card) fill(card, message, found, also);
    else if (found.length || also) {
      // Nowhere to show it, so it is not sent.
      note('declined');
      return 'decline';
    }
    const decision = await answer;
    if (decision === 'always' && info.kind !== 'mcp') always.add(info.peerOrigin);
    const yes = decision === 'always' || decision === 'allow';
    note(yes ? 'agreed' : 'declined');
    // The runtime must not remember "always" itself, or it would stop asking this check.
    return yes ? 'allow' : 'decline';
  };
  const hook = check as unknown as AskingEngine['onConsent'];
  engine.onConsent = hook;
  return () => {
    if (engine.onConsent === hook) engine.onConsent = ask as unknown as AskingEngine['onConsent'];
  };
}
