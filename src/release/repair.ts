/**
 * Ways to mend a release that change as little of it as can be.
 *
 * Whether a rule holds can only flip where the two sides of one of its
 * comparisons meet. So for each value a repair may move, those meeting points
 * are worked out exactly and tried, each against every rule. Nothing is offered
 * that did not come out clear.
 */
import { comparisons, sums, type Get } from './expr';
import { checkRelease, groups, type Verdict } from './check';
import { stateWith, tryAtom, type Change, type Release } from './model';
import {
  ONE,
  ZERO,
  abs,
  add,
  cmp,
  div,
  mul,
  neg,
  order,
  rat,
  rawLike,
  readValue,
  sub,
  toNumber,
  unitOf,
  words,
  type Rat,
  type Value,
} from './value';

export interface Move {
  key: string;
  /** The value now, the one proposed, and the one that would work. */
  was: string;
  proposed: string;
  to: string;
  raw: string | number | boolean;
  change?: string;
  owner?: string;
  service?: string;
}
export interface Repair {
  kind: 'adjust' | 'leave out' | 'ask another team';
  moves: Move[];
  without: string[];
  /** How much of what the developers set out to change is left, from 0 to 1. */
  keeps: number;
  teams: string[];
  /** The result of the same check, run again on the repaired release. */
  verdict: Verdict;
}
export interface Repairs {
  repairs: Repair[];
  /** Whether it is known that no repair moves fewer values. */
  fewest: boolean;
  tries: number;
  complete: boolean;
}

const amountOf = (v: Value | undefined): Rat | null => (v?.t === 'amount' ? v.q : null);

/** Round to a step, up or down. */
export const toStep = (q: Rat, step: Rat, up: boolean): Rat => {
  const n = div(q, step);
  const floor = n.n >= 0n || n.n % n.d === 0n ? n.n / n.d : n.n / n.d - 1n;
  return mul(rat(up && n.n % n.d !== 0n ? floor + 1n : floor), step);
};

export function repairsOf(release: Release, limit = 20_000): Repairs {
  const all = release.changes;
  const start = checkRelease(release, all, { explain: false });
  const out: Repair[] = [];
  let tries = 0;
  let complete = true;
  if (start.verdict === 'CLEAR' || !start.broken.length)
    return { repairs: [], fewest: true, tries, complete };

  const bad = new Set(start.broken.map((b) => b.rule));
  const involved = new Set(release.atoms.filter((a) => bad.has(a.id)).flatMap((a) => a.refs));
  const setBy = new Map<string, Change>();
  for (const c of all) for (const k of c.set.keys()) setBy.set(k, c);
  const free = (k: string) => !release.known.get(k)!.spec.fixed && !setBy.get(k)?.spec.keep;
  const mine = [...involved].filter((k) => setBy.has(k) && free(k));
  const others = [...involved].filter((k) => !setBy.has(k) && free(k));

  const clear = (over: Map<string, Value>): boolean => {
    tries++;
    const get = stateWith(release, all, over);
    // Quick: the rules that were broken first, then all that read a moved value.
    for (const a of release.atoms) if (bad.has(a.id) && tryAtom(a, get).on !== true) return false;
    const near = new Set([...over.keys()].flatMap((k) => release.readers.get(k) ?? []));
    for (const i of near) if (tryAtom(release.atoms[i]!, get).on !== true) return false;
    return true;
  };
  const options = (key: string, over: Map<string, Value>): Value[] =>
    optionsFor(release, key, stateWith(release, all, over));
  const offer = (over: Map<string, Value>, kind: Repair['kind']) => {
    // The whole check again, the same one a release goes through.
    const r = checkRelease(release, all, { over, explain: false });
    if (r.broken.length || r.contested.some((c) => !over.has(c.key))) return;
    const moves = [...over].map(([key, v]): Move => {
      const { spec, unit, value } = release.known.get(key)!;
      const c = setBy.get(key);
      return {
        key,
        was: words(value, unit),
        proposed: words(c?.set.get(key) ?? value, unit),
        to: words(v, unit),
        raw: rawLike(v, spec.value, spec.unit),
        ...(c ? { change: c.spec.id } : {}),
        ...(spec.owner ? { owner: spec.owner } : {}),
        ...(spec.service ? { service: spec.service } : {}),
      };
    });
    if (out.some((x) => JSON.stringify(x.moves) === JSON.stringify(moves))) return;
    out.push({
      kind,
      moves,
      without: [],
      keeps: kept(release, over),
      teams: [...new Set(moves.flatMap((m) => m.owner ?? []))].sort(),
      verdict: r.verdict,
    });
  };

  const one = (keys: readonly string[], kind: Repair['kind']) => {
    for (const k of keys) {
      const want = stateWith(release, all)(k);
      const good = options(k, new Map()).filter((v) => clear(new Map([[k, v]])));
      const best = nearestTo(good, want);
      if (best) offer(new Map([[k, best]]), kind);
    }
  };
  one(mine, 'adjust');
  const single = out.length > 0;
  // Every meeting point of a plain sum was tried, so when none works no single move does.
  const exact = release.atoms
    .filter((a) => bad.has(a.id))
    .every((a) => comparisons(a.node).every((c) => sums(c.a).length && sums(c.b).length));
  if (!single) {
    for (const size of [2, 3]) {
      for (const g of groups(mine.length, size)) {
        if (tries > limit || out.length >= 6) {
          complete &&= tries <= limit;
          break;
        }
        search(
          g.map((i) => mine[i]!),
          new Map(),
        );
      }
      if (out.length) break;
    }
  }
  function search(keys: string[], over: Map<string, Value>): boolean {
    if (tries > limit) return false;
    const [k, ...rest] = keys;
    if (!k) return clear(over) && (offer(over, 'adjust'), true);
    const want = stateWith(release, all)(k);
    const was = release.known.get(k)!.value;
    const vs = [...options(k, over), ...(was ? [was] : [])].sort((a, b) => far(a, want) - far(b, want));
    for (const v of vs)
      if (want && order(v, want) !== 0 && search(rest, new Map(over).set(k, v))) return true;
    return false;
  }
  one(others, 'ask another team');

  // Or some of the changes wait for another release.
  const near = all.filter((c) => !c.spec.keep && [...c.set.keys()].some((k) => involved.has(k)));
  let left = 0;
  /** Offer the release without these, when what is left keeps every rule. */
  const leave = (out_: ReadonlySet<Change>): boolean => {
    tries++;
    const on = all.filter((c) => !out_.has(c));
    if (on.some((c) => c.spec.after?.some((a) => [...out_].some((x) => x.spec.id === a)))) return false;
    const get = stateWith(release, on);
    if (release.atoms.some((a) => bad.has(a.id) && tryAtom(a, get).on !== true)) return false;
    const r = checkRelease(release, on, { explain: false });
    if (r.broken.length) return false;
    left++;
    out.push({
      kind: 'leave out',
      moves: [],
      without: [...out_].map((c) => c.spec.id),
      keeps: on.length / all.length,
      teams: [...new Set([...out_].flatMap((c) => c.spec.owner ?? []))].sort(),
      verdict: r.verdict,
    });
    return true;
  };
  for (let size = 1; size <= Math.min(near.length, 3) && !left; size++)
    for (const g of groups(near.length, size)) {
      if (tries > limit * 2 || left >= 4) break;
      leave(new Set(g.map((i) => near[i]!)));
    }
  if (!left && near.length > 3) {
    // More than three have to wait. Hold them all back, then let in each one that still fits.
    const wait = new Set(near);
    const holds = () => {
      const get = stateWith(
        release,
        all.filter((c) => !wait.has(c)),
      );
      return release.atoms.every((a) => !bad.has(a.id) || tryAtom(a, get).on === true);
    };
    for (const c of near) {
      if (++tries > limit * 3) break;
      wait.delete(c);
      if (!holds()) wait.add(c);
    }
    if (wait.size < all.length) leave(wait);
  }
  // Moves of more than three values at once were not tried.
  if (!out.length && mine.length > 3) complete = false;
  const rank = { adjust: 0, 'ask another team': 1, 'leave out': 2 };
  out.sort(
    (a, b) =>
      rank[a.kind] - rank[b.kind] ||
      a.moves.length - b.moves.length ||
      b.keeps - a.keeps ||
      a.teams.length - b.teams.length ||
      (JSON.stringify(a.moves) < JSON.stringify(b.moves) ? -1 : 1),
  );
  return {
    repairs: out,
    fewest: single || (exact && complete && out.some((r) => r.kind === 'adjust' && r.moves.length === 2)),
    tries,
    complete,
  };
}

const far = (v: Value, want: Value | undefined): number => {
  const [a, b] = [amountOf(v), amountOf(want)];
  return a && b ? Math.abs(toNumber(sub(a, b))) : 0;
};
const nearestTo = (vs: Value[], want: Value | undefined): Value | undefined => {
  const w = amountOf(want);
  if (!w) return vs[0];
  return vs.reduce<Value | undefined>((best, v) => {
    const q = amountOf(v);
    if (!q) return best;
    const b = amountOf(best);
    return !b || cmp(abs(sub(q, w)), abs(sub(b, w))) < 0 ? v : best;
  }, undefined);
};

/** The values worth trying for one key: both sides of every point where a rule that reads it could flip. */
function optionsFor(release: Release, key: string, get: Get): Value[] {
  const { spec, value } = release.known.get(key)!;
  const now = get(key) ?? value;
  const proposed = now;
  if (!now) return [];
  if (now.t === 'switch') return [{ t: 'switch', on: !now.on }];
  if (now.t !== 'amount')
    return (spec.one_of ?? [])
      .flatMap((x) => readValue(x, spec.unit) ?? [])
      .filter((v) => v.t === now.t && words(v) !== words(now));
  const dim = now.dim;
  const read = (x: unknown) => (x === undefined ? null : amountOf(readValue(x, spec.unit) ?? undefined));
  // Without a step of its own, a value moves in whole numbers of the unit it is written in, or a hundredth part when it is not whole.
  const unit = unitOf(spec.value, spec.unit);
  const size = amountOf(readValue(1, unit === 'cpu' ? undefined : unit) ?? undefined) ?? ONE;
  const whole = (q: Rat | null) => !q || div(q, size).d === 1n;
  const step =
    read(spec.step) ??
    (whole(amountOf(proposed)) && whole(amountOf(value)) ? size : mul(size, rat(1n, 100n)));
  const [min, max] = [read(spec.min), read(spec.max)];
  const points = new Map<string, Rat>();
  const put = (q: Rat) => {
    if ((min && cmp(q, min) < 0) || (max && cmp(q, max) > 0)) return;
    // Without a stated minimum nothing is taken below nought.
    if (!min && q.n < 0n) return;
    points.set(`${q.n}/${q.d}`, q);
  };
  if (min) put(min);
  if (max) put(max);
  if (value) put((value as Value & { t: 'amount' }).q);
  for (const x of spec.one_of ?? []) {
    const q = read(x);
    if (q) put(q);
  }
  for (const i of release.readers.get(key) ?? [])
    for (const c of comparisons(release.atoms[i]!.node))
      for (const a of sums(c.a))
        for (const b of sums(c.b)) {
          const by = sub(a.of.get(key) ?? ZERO, b.of.get(key) ?? ZERO);
          if (by.n === 0n) continue;
          let rest: Rat | null = sub(a.plus, b.plus);
          for (const [side, sign] of [
            [a, ONE],
            [b, neg(ONE)],
          ] as const)
            for (const [k, f] of side.of) {
              if (k === key) continue;
              const v = amountOf(get(k));
              rest = rest && v && add(rest, mul(mul(v, f), sign));
            }
          if (!rest) continue;
          const meet = div(neg(rest), by);
          for (const up of [false, true]) {
            const q = toStep(meet, step, up);
            put(q);
            put(up ? add(q, step) : sub(q, step));
          }
        }
  const one = spec.one_of?.map((x) => read(x));
  return [...points.values()]
    .filter((q) => !one || one.some((x) => x && cmp(x, q) === 0))
    .map((q): Value => ({ t: 'amount', q, dim }));
}

/** How much of the intended change is left, over all the values the changes set. */
function kept(release: Release, over: ReadonlyMap<string, Value>): number {
  let sum = 0;
  let n = 0;
  for (const c of release.changes)
    for (const [k, v] of c.set) {
      n++;
      const to = over.get(k);
      if (!to) {
        sum++;
        continue;
      }
      const [want, was, got] = [amountOf(v), amountOf(release.known.get(k)!.value), amountOf(to)];
      if (!want || !was || !got || cmp(want, was) === 0) continue;
      sum += Math.max(0, Math.min(1, toNumber(div(sub(got, was), sub(want, was)))));
    }
  return n ? sum / n : 1;
}

/** The release with a repair written into it, ready to be checked, planned or saved. */
export function applyRepair(release: Release, r: Repair): Release['file'] {
  const file = structuredClone(release.file);
  file.changes = file.changes.filter((c) => !r.without.includes(c.id));
  const extra: Record<string, string | number | boolean> = {};
  for (const m of r.moves) {
    const by = file.changes.filter((c) => Object.hasOwn(c.set, m.key));
    if (!by.length) extra[m.key] = m.raw;
    for (const c of by) c.set[m.key] = m.raw;
  }
  if (Object.keys(extra).length) {
    let id = 'repair';
    while (file.changes.some((c) => c.id === id) || file.rules.some((x) => x.id === id)) id += '-1';
    file.changes.push({
      id,
      set: extra,
      why: 'Added to make the release fit together. Its owner has not agreed to it.',
    });
  }
  return file;
}
