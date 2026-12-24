/**
 * Whether changes that are each fine are fine together, and if not, which of
 * them it takes to break a rule.
 */
import { comparisons, refs, valueOf, type Get, type Node } from './expr';
import { stateWith, touched, tryAtom, type Atom, type Change, type Release } from './model';
import { ZERO, abs, add, cmp, div, mul, sub, words, type Rat, type Value } from './value';

export type Verdict = 'STOP' | 'REVIEW' | 'CLEAR' | 'UNCHECKED';

export interface Used {
  key: string;
  value: string;
  was: string;
  change?: string;
  owner?: string;
  service?: string;
  source?: string;
}
export interface Conflict {
  /** Together these break the rule. Empty when it was broken before any of them. */
  changes: string[];
  /** Whether no other group with fewer changes breaks it, and how that is known. */
  fewest: boolean;
  /** Whether no smaller part of it breaks the rule. */
  minimal: boolean;
  how: 'sum' | 'every group tried' | 'one at a time';
  /** What the rule comes to with one of them left out. Worked out, not assumed. */
  without: Array<{ change: string; worked: string; holds: boolean }>;
}
export interface Broken {
  rule: string;
  text: string;
  because?: string;
  owner?: string;
  source?: string;
  version?: string;
  /** The two sides worked out, such as "100s >= 115s is false". */
  worked: string;
  /** How far short it falls, when that is an amount. */
  short?: string;
  /** Broken before any of the changes, and whether they leave it further from holding. */
  before: boolean;
  worse: boolean;
  confirmed: boolean;
  /** Another broken rule that asks for more of the same: whatever mends that one mends this one. */
  follows?: string;
  uses: Used[];
  conflicts: Conflict[];
  /** False when there may be more groups that break it than the ones listed. */
  all: boolean;
}
export interface Result {
  verdict: Verdict;
  held: number;
  broken: Broken[];
  unknown: Array<{ rule: string; missing: string[]; why: string }>;
  /** Values that two changes set to different things. */
  contested: Array<{ key: string; changes: string[] }>;
  /** Changed values that no rule speaks about. */
  outside: string[];
  resting: Release['resting'];
  services: string[];
  owners: string[];
  /** What was taken as given. */
  assumes: string[];
}

const SWAP = { '>=': '<', '<=': '>', '>': '<=', '<': '>=', '==': '!=', '!=': '==' } as const;

/** The numbers in a rule, put in: "100s >= 115s is false". */
export function workedOut(release: Release, a: Atom, get: Get): { worked: string; short?: string } {
  const like = a.refs.map((k) => release.known.get(k)!).find((k) => k.unit)?.unit;
  const show = (n: Node): string => {
    try {
      return words(valueOf(n, get), like);
    } catch {
      return 'not known';
    }
  };
  if (a.node.k === 'cmp') {
    let short: string | undefined;
    if (a.slack) {
      const s = slackAt(a, get);
      const v = valueOf(a.node.a, get);
      if (s && v?.t === 'amount' && s.n < 0n) short = words({ ...v, q: { n: -s.n, d: s.d } }, like);
    }
    return {
      worked: `${show(a.node.a)} ${a.node.op} ${show(a.node.b)} is ${tryAtom(a, get).on === undefined ? 'not known' : String(tryAtom(a, get).on)}`,
      ...(short ? { short } : {}),
    };
  }
  // Names and switches are told by themselves below, which reads better than "true == true".
  const amounts = (n: Node) => [...refs(n)].some((k) => get(k)?.t === 'amount');
  const parts = comparisons(a.node)
    .filter(amounts)
    .map((c) => {
      const on = tryAtom({ node: c }, get).on;
      return `${show(c.a)} ${on === false ? SWAP[c.op] : c.op} ${show(c.b)}`;
    });
  const switches = a.refs.filter((k) => get(k)?.t !== 'amount').map((k) => `${k} is ${words(get(k))}`);
  return { worked: [...parts, ...switches].slice(0, 12).join(', ') };
}
const slackAt = (a: Atom, get: Get): Rat | null => {
  let s = a.slack!.sum.plus;
  for (const [k, c] of a.slack!.sum.of) {
    const v = get(k);
    if (v?.t !== 'amount') return null;
    s = add(s, mul(v.q, c));
  }
  return s;
};

/** Which way one change moves a plain sum: below 0 is away from holding. Null when that cannot be worked out. */
export function slackMove(release: Release, a: Atom, c: Change): number | null {
  const [x, y] = [slackAt(a, stateWith(release, [])), slackAt(a, stateWith(release, [c]))];
  return x && y ? cmp(y, x) : null;
}

/** Groups tried for one rule, for all broken rules of a check together, and the most groups listed for one rule. */
export const MAX_TRIES = 60_000;
const ALL_TRIES = 1_000_000;
const MOST_LISTED = 50;

/**
 * The smallest groups of changes that break a rule by themselves.
 *
 * Only changes that set a value the rule reads can matter, so the rest are
 * dropped first. For a rule that is a plain sum, each change adds its own part
 * to the slack, so taking the worst first gives the fewest, however many there
 * are. Otherwise every group is tried, small ones first, up to a limit; past it,
 * changes are taken out one at a time, and the answer says that it may not be
 * the smallest.
 */
export function conflictsOf(
  release: Release,
  a: Atom,
  on: readonly Change[] = release.changes,
  limit = MAX_TRIES,
): { conflicts: Conflict[]; all: boolean } {
  const reads = new Set(a.refs);
  const near = on.filter((c) => [...c.set.keys()].some((k) => reads.has(k)));
  const breaks = (g: readonly Change[]): boolean => tryAtom(a, stateWith(release, g)).on === false;
  const told = (g: readonly Change[], known: Pick<Conflict, 'fewest' | 'minimal' | 'how'>): Conflict => ({
    changes: g.map((c) => c.spec.id),
    ...known,
    without:
      g.length > 12
        ? []
        : g.map((c) => {
            const get = stateWith(
              release,
              g.filter((x) => x !== c),
            );
            return {
              change: c.spec.id,
              worked: workedOut(release, a, get).worked,
              holds: tryAtom(a, get).on === true,
            };
          }),
  });
  if (breaks([]))
    return {
      conflicts: [told([], { fewest: true, minimal: true, how: 'every group tried' })],
      all: true,
    };

  // With many changes a sum answers at once; the other groups are then not listed.
  const quick = near.length > 24 ? worstFirst(release, a, near) : null;
  if (quick && breaks(quick))
    return { conflicts: [told(quick, { fewest: true, minimal: true, how: 'sum' })], all: false };

  let tries = 0;
  let size = 1;
  let first = 0;
  let full = false;
  const found: number[][] = [];
  // Only as many whole sizes as the limit allows, so that what is said about size stays true.
  while (!full && size <= near.length && tries + choose(near.length, size) <= limit) {
    for (const g of groups(near.length, size)) {
      if (found.some((f) => f.every((i) => g.includes(i)))) continue;
      tries++;
      if (!breaks(g.map((i) => near[i]!))) continue;
      found.push(g);
      first ||= size;
      full = found.length >= MOST_LISTED;
      if (full) break;
    }
    size++;
  }
  if (found.length || size > near.length)
    return {
      conflicts: found.map((g) =>
        told(
          g.map((i) => near[i]!),
          { fewest: g.length === first, minimal: true, how: 'every group tried' },
        ),
      ),
      all: !full && size > near.length,
    };

  const bySum = worstFirst(release, a, near);
  if (bySum && breaks(bySum))
    return { conflicts: [told(bySum, { fewest: true, minimal: true, how: 'sum' })], all: false };
  let left = [...near];
  if (!breaks(left)) return { conflicts: [], all: false };
  for (const c of near) {
    const without = left.filter((x) => x !== c);
    if (breaks(without)) left = without;
  }
  // One more round: taking one out can make another needless when changes undo each other.
  const minimal = left.every((c) => !breaks(left.filter((x) => x !== c)));
  return { conflicts: [told(left, { fewest: false, minimal, how: 'one at a time' })], all: false };
}
function worstFirst(release: Release, a: Atom, near: readonly Change[]): Change[] | null {
  if (!a.slack) return null;
  const seen = new Set<string>();
  const parts: Array<{ c: Change; by: Rat }> = [];
  const base = stateWith(release, []);
  for (const c of near) {
    let by = ZERO;
    for (const [k, v] of c.set) {
      const f = a.slack.sum.of.get(k);
      if (!f) continue;
      const was = base(k);
      // Two changes to one value do not add up.
      if (seen.has(k) || was?.t !== 'amount' || v.t !== 'amount') return null;
      seen.add(k);
      by = add(by, mul(sub(v.q, was.q), f));
    }
    parts.push({ c, by });
  }
  let left = slackAt(a, base);
  if (!left) return null;
  parts.sort((x, y) => cmp(x.by, y.by));
  const out: Change[] = [];
  const broken = () => (a.slack!.strict ? left!.n <= 0n : left!.n < 0n);
  for (const p of parts) {
    if (broken() || p.by.n >= 0n) break;
    left = add(left, p.by);
    out.push(p.c);
  }
  return broken() ? release.changes.filter((c) => out.includes(c)) : null;
}
export const choose = (n: number, k: number): number => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
};
export function* groups(n: number, size: number): Generator<number[]> {
  const g = Array.from({ length: size }, (_, i) => i);
  if (size > n) return;
  for (;;) {
    yield [...g];
    let i = size - 1;
    while (i >= 0 && g[i] === n - size + i) i--;
    if (i < 0) return;
    g[i]!++;
    for (let j = i + 1; j < size; j++) g[j] = g[j - 1]! + 1;
  }
}

/**
 * Of broken rules that weigh the same values the same way, all but the one that
 * asks for the most: mending that one mends them.
 */
function implied(broken: readonly Atom[]): Map<string, string> {
  const shape = (a: Atom): { id: string; plus: Rat } | null => {
    const keys = [...(a.slack?.sum.of.keys() ?? [])].sort();
    if (!keys.length) return null;
    const of = a.slack!.sum.of;
    const size = abs(of.get(keys[0]!)!);
    const id = keys
      .map((k) => {
        const f = div(of.get(k)!, size);
        return `${k} ${f.n}/${f.d}`;
      })
      .join('\n');
    return { id, plus: div(a.slack!.sum.plus, size) };
  };
  const most = new Map<string, { a: Atom; plus: Rat }>();
  for (const a of broken) {
    const s = shape(a);
    if (!s) continue;
    const m = most.get(s.id);
    const c = m ? cmp(s.plus, m.plus) : -1;
    if (c < 0 || (c === 0 && a.slack!.strict && !m!.a.slack!.strict)) most.set(s.id, { a, plus: s.plus });
  }
  const out = new Map<string, string>();
  for (const a of broken) {
    const s = shape(a);
    const m = s && most.get(s.id)!.a;
    if (m && m !== a) out.set(a.id, m.id);
  }
  return out;
}

const some = (xs: readonly string[]): string =>
  xs.length > 4 ? `${xs.slice(0, 4).join(', ')} and ${xs.length - 4} more` : xs.join(', ');

/** What a result takes as given, for whoever acts on it. */
function assumptions(release: Release, on: readonly Change[]): string[] {
  const sourced = new Set(on.flatMap((c) => (c.spec.source ? [...c.set.keys()] : [])));
  const atoms = touched(
    release,
    on.flatMap((c) => [...c.set.keys()]),
  ).map((i) => release.atoms[i]!);
  const bare = [...new Set(atoms.flatMap((a) => a.refs))].filter(
    (k) => !sourced.has(k) && !release.known.get(k)!.spec.source,
  );
  const read = [...new Set(atoms.filter((a) => a.rule.confirmed === false).map((a) => a.rule.id))];
  return [
    'Each value is what its file or site says. Whether the running systems have it was not looked at.',
    ...(bare.length ? [`No source is given for ${some(bare)}.`] : []),
    ...(read.length ? [`No person has agreed to how ${some(read)} was read from prose.`] : []),
  ];
}

/** Hold a release, or some of its changes, against every rule in force. */
export function checkRelease(
  release: Release,
  on: readonly Change[] = release.changes,
  opts: { over?: ReadonlyMap<string, Value>; explain?: boolean; tries?: number } = {},
): Result {
  const get = stateWith(release, on, opts.over);
  const base = stateWith(release, []);
  const setBy = new Map<string, Change[]>();
  for (const c of on) for (const k of c.set.keys()) setBy.set(k, [...(setBy.get(k) ?? []), c]);
  const use = (k: string): Used => {
    const { spec, unit } = release.known.get(k)!;
    const by = setBy.get(k)?.at(-1);
    const source = by?.spec.source ?? spec.source;
    return {
      key: k,
      value: words(get(k), unit),
      was: words(base(k), unit),
      ...(by ? { change: by.spec.id } : {}),
      ...(spec.owner ? { owner: spec.owner } : {}),
      ...(spec.service ? { service: spec.service } : {}),
      ...(source ? { source } : {}),
    };
  };
  const before = (a: Atom): boolean => tryAtom(a, base).on === false;
  const worse = (a: Atom, now: Get): boolean => {
    const [x, y] = a.slack ? [slackAt(a, base), slackAt(a, now)] : [null, null];
    return x !== null && y !== null && cmp(y, x) < 0;
  };
  /** A rule that was already broken is not this release's doing, unless it makes it worse. */
  const counts = (a: Atom, now: Get): boolean =>
    a.rule.confirmed !== false && (!on.length || !before(a) || worse(a, now));

  const failed: Atom[] = [];
  const unknown: Result['unknown'] = release.unread.map((u) => ({ rule: u.rule, missing: [], why: u.why }));
  let held = 0;
  for (const a of release.atoms) {
    const r = tryAtom(a, get);
    if (r.on === true) held++;
    else if (r.on === false) failed.push(a);
    else {
      const missing = a.refs.filter((k) => get(k) === undefined);
      unknown.push({ rule: a.id, missing, why: r.why ?? `Not known: ${some(missing)}.` });
    }
  }
  const explain = opts.explain !== false && !opts.over?.size;
  const tries =
    opts.tries ?? Math.max(2000, Math.min(MAX_TRIES, Math.floor(ALL_TRIES / (failed.length || 1))));
  const follows = explain ? implied(failed) : new Map<string, string>();
  const broken = failed.map((a): Broken => {
    const { because, owner, source, version } = a.rule;
    return {
      rule: a.id,
      text: a.text,
      ...(because ? { because } : {}),
      ...(owner ? { owner } : {}),
      ...(source ? { source } : {}),
      ...(version ? { version } : {}),
      ...workedOut(release, a, get),
      before: before(a),
      worse: before(a) && worse(a, get),
      confirmed: a.rule.confirmed !== false,
      ...(follows.has(a.id) ? { follows: follows.get(a.id)! } : {}),
      uses: a.refs.slice(0, 200).map(use),
      ...(explain ? conflictsOf(release, a, on, tries) : { conflicts: [], all: false }),
    };
  });

  const contested = [...setBy]
    .filter(([k, cs]) => new Set(cs.map((c) => words(c.set.get(k), 'ms'))).size > 1)
    .map(([key, cs]) => ({ key, changes: cs.map((c) => c.spec.id) }));
  const outside = [...setBy.keys()].filter((k) => !release.readers.get(k)?.length);
  /** Whether a rule is broken whichever of the rival values wins. Tried for up to 64 outcomes; past that, a person looks. */
  const eitherWay = (): boolean => {
    let outcomes: Array<Map<string, Value>> = [new Map()];
    for (const c of contested) {
      const rivals = on.filter((x) => c.changes.includes(x.spec.id)).map((x) => x.set.get(c.key)!);
      if (outcomes.length * rivals.length > 64) return false;
      outcomes = outcomes.flatMap((o) => rivals.map((v) => new Map(o).set(c.key, v)));
    }
    return outcomes.every((o) => {
      const now = stateWith(release, on, o);
      return release.atoms.some((a) => tryAtom(a, now).on === false && counts(a, now));
    });
  };
  let verdict: Verdict;
  // Two changes to one value: which wins depends on the order, so a person settles that first.
  if (contested.length && !opts.over?.size) verdict = eitherWay() ? 'STOP' : 'REVIEW';
  else if (failed.some((a) => counts(a, get))) verdict = 'STOP';
  else if (failed.length || contested.some((c) => !opts.over?.has(c.key))) verdict = 'REVIEW';
  // Where nothing was held against a rule, nothing was checked.
  else if (unknown.length || !release.atoms.length || (setBy.size > 0 && outside.length === setBy.size))
    verdict = 'UNCHECKED';
  else verdict = 'CLEAR';
  const part = [...setBy.keys(), ...broken.flatMap((b) => b.uses.map((u) => u.key))].map(
    (k) => release.known.get(k)!.spec,
  );
  return {
    verdict,
    held,
    broken,
    unknown,
    contested,
    outside,
    resting: release.resting,
    services: distinct(part.map((s) => s.service)),
    owners: distinct([...part.map((s) => s.owner), ...broken.map((b) => b.owner)]),
    assumes: assumptions(release, on),
  };
}
const distinct = (xs: Array<string | undefined>): string[] =>
  [...new Set(xs.filter((x) => x !== undefined))].sort();

/** Every group of changes and how it comes out. For up to 12 changes. */
export function everyGroup(
  release: Release,
): Array<{ changes: string[]; verdict: Verdict; broken: string[] }> {
  if (release.changes.length > 12)
    throw new RangeError('Every group is only worked out for up to 12 changes.');
  const out = [];
  for (let size = 0; size <= release.changes.length; size++)
    for (const g of groups(release.changes.length, size)) {
      const on = g.map((i) => release.changes[i]!);
      const r = checkRelease(release, on, { explain: false });
      out.push({
        changes: on.map((c) => c.spec.id),
        verdict: r.verdict,
        broken: r.broken.map((b) => b.rule),
      });
    }
  return out;
}
