/**
 * The values a release is made of: amounts with units, switches, names and versions.
 *
 * Amounts are exact fractions, so 0.1 + 0.2 is 0.3 and no verdict turns on rounding.
 */
export interface Rat {
  n: bigint;
  d: bigint;
}
export type Dim = 'number' | 'time' | 'bytes' | 'percent' | `money:${string}`;
export type Value =
  /** `as` is how it was written, when that could also be a version: 3.10 is 3.1 to one reader and after 3.9 to another. */
  | { t: 'amount'; q: Rat; dim: Dim; as?: string }
  | { t: 'switch'; on: boolean }
  | { t: 'name'; s: string }
  | { t: 'version'; p: readonly [number, number, number]; pre: string };

const gcd = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a;
  while (b) [a, b] = [b, a % b];
  return a;
};
export const rat = (n: bigint, d = 1n): Rat => {
  if (d === 1n) return { n, d };
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
};
export const ZERO = rat(0n);
export const ONE = rat(1n);
export const add = (a: Rat, b: Rat): Rat =>
  a.d === 1n && b.d === 1n ? { n: a.n + b.n, d: 1n } : rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const neg = (a: Rat): Rat => ({ n: -a.n, d: a.d });
export const sub = (a: Rat, b: Rat): Rat => add(a, neg(b));
export const mul = (a: Rat, b: Rat): Rat =>
  a.d === 1n && b.d === 1n ? { n: a.n * b.n, d: 1n } : rat(a.n * b.n, a.d * b.d);
export const div = (a: Rat, b: Rat): Rat => rat(a.n * b.d, a.d * b.n);
export const cmp = (a: Rat, b: Rat): number => {
  const l = a.n * b.d;
  const r = b.n * a.d;
  return l < r ? -1 : l > r ? 1 : 0;
};
export const abs = (a: Rat): Rat => (a.n < 0n ? neg(a) : a);
export const toNumber = (a: Rat): number => Number(a.n) / Number(a.d);

/** A decimal as written, such as "1,250.75". */
export function decimal(s: string): Rat | null {
  const m = /^(-?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/.exec(s);
  if (!m || s.length > 40) return null;
  const frac = m[3] ?? '';
  const n = BigInt(m[2]!.replace(/,/g, '') + frac);
  return rat(m[1] ? -n : n, 10n ** BigInt(frac.length));
}

/** Units, by how many of the smallest one they hold. "m" is minutes and "M" is no unit, so neither is guessed at. */
const UNITS: Readonly<Record<string, readonly [Dim, bigint]>> = {
  ms: ['time', 1n],
  s: ['time', 1000n],
  sec: ['time', 1000n],
  second: ['time', 1000n],
  seconds: ['time', 1000n],
  m: ['time', 60_000n],
  min: ['time', 60_000n],
  minute: ['time', 60_000n],
  minutes: ['time', 60_000n],
  h: ['time', 3_600_000n],
  hour: ['time', 3_600_000n],
  hours: ['time', 3_600_000n],
  d: ['time', 86_400_000n],
  day: ['time', 86_400_000n],
  days: ['time', 86_400_000n],
  week: ['time', 604_800_000n],
  weeks: ['time', 604_800_000n],
  B: ['bytes', 1n],
  kB: ['bytes', 1000n],
  KB: ['bytes', 1000n],
  MB: ['bytes', 1_000_000n],
  GB: ['bytes', 1_000_000_000n],
  TB: ['bytes', 1_000_000_000_000n],
  KiB: ['bytes', 1024n],
  Ki: ['bytes', 1024n],
  MiB: ['bytes', 1024n ** 2n],
  Mi: ['bytes', 1024n ** 2n],
  GiB: ['bytes', 1024n ** 3n],
  Gi: ['bytes', 1024n ** 3n],
  TiB: ['bytes', 1024n ** 4n],
  Ti: ['bytes', 1024n ** 4n],
  '%': ['percent', 1n],
  USD: ['money:USD', 1n],
  EUR: ['money:EUR', 1n],
  GBP: ['money:GBP', 1n],
  INR: ['money:INR', 1n],
};
const SIGNS: Readonly<Record<string, string>> = { $: 'USD', '€': 'EUR', '£': 'GBP', '₹': 'INR' };
export const isUnit = (u: string): boolean => u === 'cpu' || u === 'version' || Object.hasOwn(UNITS, u);

const amount = (n: Rat, unit: string): Value => {
  const [dim, size] = UNITS[unit]!;
  return { t: 'amount', q: mul(n, rat(size)), dim };
};

/** Read a value as people and configuration files write it. `unit` is for a bare number whose file leaves the unit out. */
export function readValue(raw: unknown, unit?: string): Value | null {
  if (unit === 'version') {
    const v = /^v?(\d{1,9})(?:\.(\d{1,9}))?$/.exec(String(raw).trim());
    if (v) return { t: 'version', p: [Number(v[1]), Number(v[2] ?? 0), 0], pre: '' };
    const full = typeof raw === 'string' ? readValue(raw) : null;
    return full?.t === 'version' ? full : null;
  }
  if (typeof raw === 'boolean') return { t: 'switch', on: raw };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    const n = decimal(String(raw));
    if (!n) return null;
    return unit && unit !== 'cpu' ? amount(n, unit) : { t: 'amount', q: n, dim: 'number' };
  }
  if (typeof raw !== 'string' || raw.length > 500) return null;
  const s = raw.trim();
  if (unit === 'cpu') {
    const n = decimal(s.replace(/m$/, ''));
    return n && { t: 'amount', q: s.endsWith('m') ? div(n, rat(1000n)) : n, dim: 'number' };
  }
  const money = /^([$€£₹])\s?([\d,.]+)$/.exec(s);
  if (money) {
    const n = decimal(money[2]!);
    if (n) return amount(n, SIGNS[money[1]!]!);
  }
  const q = /^(-?[\d,]+(?:\.\d+)?)\s*([A-Za-z%]+)?$/.exec(s);
  if (q) {
    const n = decimal(q[1]!);
    const u = q[2] ?? unit;
    if (n && !u) return { t: 'amount', q: n, dim: 'number', ...(/^\d+\.\d*0$/.test(s) ? { as: s } : {}) };
    if (n && Object.hasOwn(UNITS, u!)) return amount(n, u!);
  }
  const v = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:-([0-9A-Za-z.-]{1,60}))?(?:\+[0-9A-Za-z.-]+)?$/.exec(s);
  if (v) return { t: 'version', p: [Number(v[1]), Number(v[2]), Number(v[3])], pre: v[4] ?? '' };
  return { t: 'name', s: raw };
}

const plain = (q: Rat): string => {
  if (q.d === 1n) return q.n.toString();
  let d = q.d;
  for (const p of [2n, 5n]) while (d % p === 0n) d /= p;
  // A fraction that has no last decimal is written as one, never rounded.
  if (d !== 1n) return `${q.n}/${q.d}`;
  let places = 0n;
  while ((q.n * 10n ** places) % q.d !== 0n) places++;
  const digits = ((q.n < 0n ? -q.n : q.n) * 10n ** places) / q.d;
  const s = digits.toString().padStart(Number(places) + 1, '0');
  return `${q.n < 0n ? '-' : ''}${s.slice(0, -Number(places))}.${s.slice(-Number(places))}`;
};

/** The unit a value was written in, to write others beside it the same way. */
export function unitOf(raw: unknown, unit?: string): string | undefined {
  if (unit) return unit;
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (SIGNS[s[0] ?? '']) return SIGNS[s[0]!];
  const u = /[A-Za-z%]+$/.exec(s)?.[0];
  return u && Object.hasOwn(UNITS, u) ? u : undefined;
}
const BEST: Readonly<Record<string, readonly string[]>> = {
  time: ['s', 'ms'],
  bytes: ['GiB', 'MiB', 'GB', 'MB', 'KB', 'B'],
};
/** Write an amount, in the unit asked for when it fits exactly enough to read. */
export function words(v: Value | null | undefined, like?: string): string {
  if (!v) return 'not known';
  if (v.t === 'switch') return v.on ? 'true' : 'false';
  if (v.t === 'name') return v.s;
  if (v.t === 'version') return v.p.join('.') + (v.pre ? `-${v.pre}` : '');
  if (v.dim === 'number') return plain(v.q);
  if (v.dim === 'percent') return `${plain(v.q)}%`;
  if (v.dim.startsWith('money:')) {
    const code = v.dim.slice(6);
    const sign = Object.entries(SIGNS).find(([, c]) => c === code)?.[0];
    return sign ? `${v.q.n < 0n ? '-' : ''}${sign}${plain(abs(v.q))}` : `${plain(v.q)} ${code}`;
  }
  const units = [...(like && UNITS[like]?.[0] === v.dim ? [like] : []), ...BEST[v.dim]!];
  const u = units.find((x) => div(v.q, rat(UNITS[x]![1])).d === 1n) ?? units[units.length - 1]!;
  return `${plain(div(v.q, rat(UNITS[u]![1])))}${u.length > 3 ? ' ' : ''}${u}`;
}
/** A value as it goes back into a configuration file: like the one that was there. */
export function rawLike(v: Value, was: unknown, unit?: string): string | number | boolean {
  if (v.t === 'switch') return v.on;
  if (v.t === 'amount' && typeof was === 'number') {
    const size = unit && unit !== 'cpu' ? UNITS[unit]![1] : 1n;
    return toNumber(div(v.q, rat(size)));
  }
  return words(v, unitOf(was, unit));
}

/** -1, 0 or 1; null when the two cannot be put in order. */
export function order(a: Value, b: Value): number | null {
  if (a.t === 'amount' && b.t === 'amount') {
    if (a.dim !== b.dim) return null;
    const c = cmp(a.q, b.q);
    return (a.as || b.as) && asVersions(a, b) !== c ? null : c;
  }
  if (a.t === 'version' && b.t === 'version') {
    for (let i = 0; i < 3; i++) if (a.p[i] !== b.p[i]) return a.p[i]! < b.p[i]! ? -1 : 1;
    return a.pre === b.pre ? 0 : !a.pre ? 1 : !b.pre ? -1 : prerelease(a.pre, b.pre);
  }
  return null;
}
/** How two numbers compare when they are read as versions. A number that cannot be one compares as itself. */
function asVersions(a: Value & { t: 'amount' }, b: Value & { t: 'amount' }): number {
  const [x, y] = [a, b].map((v) => /^(\d+)(?:\.(\d+))?$/.exec(v.as ?? plain(v.q)));
  if (!x || !y) return cmp(a.q, b.q);
  for (const i of [1, 2]) {
    const [p, q] = [BigInt(x[i] ?? 0), BigInt(y[i] ?? 0)];
    if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}
/** Whether two values differ only by whether they are numbers or versions. */
export const inDoubt = (a: Value, b: Value): boolean =>
  a.t === 'amount' && b.t === 'amount' && a.dim === b.dim && order(a, b) === null;
/** Semantic Versioning 2.0.0, rule 11.4. */
function prerelease(a: string, b: string): number {
  const x = a.split('.');
  const y = b.split('.');
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const [p, q] = [x[i], y[i]];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const [np, nq] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (np && nq) return Number(p) < Number(q) ? -1 : 1;
    if (np !== nq) return np ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}
export const same = (a: Value, b: Value): boolean | null =>
  a.t !== b.t
    ? null
    : a.t === 'switch'
      ? a.on === (b as typeof a).on
      : a.t === 'name'
        ? a.s === (b as typeof a).s
        : (order(a, b) ?? null) === null
          ? null
          : order(a, b) === 0;
