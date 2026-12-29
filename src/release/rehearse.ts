/**
 * Where the next clash is likely to come from, before anybody has written a
 * change. Made-up releases are generated from a release's own values: a few
 * teams each move a setting that a rule reads, by an ordinary step. Each one is
 * then checked like a real one.
 *
 * The same seed always gives the same releases. They say which rules teams can
 * break together without any of them seeing it. They do not say how often that
 * will happen: nobody knows how often a team moves a setting.
 */
import { conflictsOf, workedOut } from './check';
import { stateWith, touched, tryAtom, type Atom, type Change, type Release } from './model';
import {
  ZERO,
  add,
  cmp,
  div,
  mul,
  neg,
  rat,
  readValue,
  toNumber,
  words,
  type Rat,
  type Value,
} from './value';

export interface Room {
  rule: string;
  owner?: string;
  now: 'holds' | 'broken' | 'not known';
  /** Teams, or values where no owner is named, that can each take room away from it. */
  teams: string[];
  /** Least part of its value, in percent, that one alone has to move to break it. Only for a plain sum. */
  alone?: number;
  /** The same when all of them move at once. The gap between the two is what no team can see. */
  together?: number;
  /** For how many instances, when one definition stands for many. These are the figures of the tightest. */
  instances?: number;
}
export interface Trap {
  rule: string;
  owner?: string;
  /** Made-up releases that broke it, and those in which every change passed alone. */
  broken: number;
  unseen: number;
  /** The one with the smallest steps among those nobody could see. */
  example?: { moves: Array<{ key: string; from: string; to: string; team: string }>; worked: string };
}
export interface Rehearsal {
  seed: number;
  releases: number;
  broken: number;
  /** Broken, though every single change in it breaks nothing by itself. */
  unseen: number;
  traps: Trap[];
  /** Rules with the least room first. */
  room: Room[];
  /** Values that no rule in force reads, so a change to them is never checked. */
  unwatched: string[];
}

/** mulberry32: small, and the same everywhere. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** The steps people take: a tenth, a fifth, a quarter, a half, and twice or half as much. */
const STEPS = [
  rat(9n, 10n),
  rat(11n, 10n),
  rat(4n, 5n),
  rat(6n, 5n),
  rat(3n, 4n),
  rat(5n, 4n),
  rat(1n, 2n),
  rat(3n, 2n),
  rat(2n),
];

const teamOf = (r: Release, k: string): string => {
  const s = r.known.get(k)!.spec;
  return s.owner ?? s.service ?? k;
};

/** The room of one rule that is a plain sum, worked out and not sampled. */
function roomOf(release: Release, a: Atom): Room {
  const get = stateWith(release, []);
  const on = tryAtom(a, get).on;
  const movable = a.refs.filter((k) => !release.known.get(k)!.spec.fixed);
  const base: Room = {
    rule: a.id,
    ...(a.rule.owner ? { owner: a.rule.owner } : {}),
    now: on === undefined ? 'not known' : on ? 'holds' : 'broken',
    teams: [...new Set(movable.map((k) => teamOf(release, k)))].sort(),
  };
  if (!a.slack || on !== true) return base;
  let left = a.slack.sum.plus;
  const pull: Rat[] = [];
  const by = new Map<string, Rat>();
  for (const [k, c] of a.slack.sum.of) {
    const v = get(k);
    if (v?.t !== 'amount') return base;
    const part = mul(v.q, c);
    left = add(left, part);
    if (release.known.get(k)!.spec.fixed || part.n === 0n) continue;
    // A tenth more of what is taken away, or a tenth less of what is there: the same tenth of the part.
    const size = part.n < 0n ? neg(part) : part;
    pull.push(size);
    by.set(teamOf(release, k), add(by.get(teamOf(release, k)) ?? ZERO, size));
  }
  if (!pull.length) return base;
  const percent = (x: Rat) => Math.round(toNumber(div(left, x)) * 1000) / 10;
  const most = [...by.values()].reduce((x, y) => (cmp(x, y) > 0 ? x : y));
  return { ...base, teams: [...by.keys()].sort(), alone: percent(most), together: percent(pull.reduce(add)) };
}

/** An ordinary step from one value, or null when there is none to take. */
function step(release: Release, key: string, pick: () => number): { v: Value; size: number } | null {
  const { spec, value, unit } = release.known.get(key)!;
  if (!value || spec.fixed) return null;
  if (spec.one_of?.length) {
    const v = readValue(spec.one_of[Math.floor(pick() * spec.one_of.length)], spec.unit);
    return v && words(v) !== words(value) ? { v, size: 1 } : null;
  }
  if (value.t === 'switch') return { v: { t: 'switch', on: !value.on }, size: 1 };
  if (value.t !== 'amount' || value.q.n === 0n) return null;
  const by = STEPS[Math.floor(pick() * STEPS.length)]!;
  let q = mul(value.q, by);
  // A setting that is a whole number of its unit stays one.
  const one = readValue(1, unit);
  const size = one?.t === 'amount' && one.dim === value.dim ? one.q : rat(1n);
  if (div(value.q, size).d === 1n) {
    const x = div(q, size);
    if (x.d !== 1n) q = mul(rat((x.n * 2n + x.d) / (x.d * 2n)), size);
  }
  for (const [edge, over] of [
    [spec.min, -1],
    [spec.max, 1],
  ] as const) {
    const e = edge === undefined ? null : readValue(edge, spec.unit);
    if (e?.t === 'amount' && Math.sign(cmp(q, e.q)) === over) q = e.q;
  }
  if (cmp(q, value.q) === 0) return null;
  const v: Value = { t: 'amount', q, dim: value.dim };
  return { v, size: Math.abs(toNumber(by) - 1) };
}

/** Of the instances of one definition that stand alike, the one with the least room. */
function tightest(all: readonly Room[], nameOf: (rule: string) => string): Room[] {
  const out = new Map<string, Room>();
  for (const r of all) {
    const name = nameOf(r.rule);
    if (name === r.rule) {
      out.set(r.rule, r);
      continue;
    }
    const key = `${name} ${r.now}`;
    const was = out.get(key);
    const n = (was?.instances ?? 0) + 1;
    out.set(
      key,
      was && (was.together ?? Infinity) <= (r.together ?? Infinity)
        ? { ...was, instances: n }
        : { ...r, instances: n },
    );
  }
  return [...out.values()];
}

export function rehearse(
  release: Release,
  o: {
    releases?: number;
    seed?: number;
    /** What a rule is counted under, for rules written out from one definition. */
    nameOf?: (rule: string) => string;
  } = {},
): Rehearsal {
  const nameOf = o.nameOf ?? ((s: string) => s);
  const seed = o.seed ?? 1;
  const runs = Math.max(0, Math.min(100_000, Math.floor(o.releases ?? 2000)));
  const pick = random(seed);
  const base = stateWith(release, []);
  const live = release.atoms.filter((a) => a.refs.length && tryAtom(a, base).on === true);
  const traps = new Map<string, Trap & { size: number }>();
  let [broken, unseen] = [0, 0];
  for (let i = 0; i < runs && live.length; i++) {
    // A rule brings its teams together. Each of them moves one of the values it reads.
    const a = live[Math.floor(pick() * live.length)]!;
    const keys = [...a.refs];
    const moved = new Map<string, { key: string; v: Value; size: number }>();
    const want = 2 + Math.floor(pick() * 3);
    while (keys.length && moved.size < want) {
      const [key] = keys.splice(Math.floor(pick() * keys.length), 1);
      const team = teamOf(release, key!);
      if (moved.has(team)) continue;
      const s = step(release, key!, pick);
      if (s) moved.set(team, { key: key!, ...s });
    }
    const changes = [...moved].map(([team, m]): Change => ({
      spec: { id: team, set: {} },
      set: new Map([[m.key, m.v]]),
      requires: null,
      ensures: null,
    }));
    const get = stateWith(release, changes);
    const near = touched(
      release,
      changes.flatMap((c) => [...c.set.keys()]),
    ).map((n) => release.atoms[n]!);
    const fails = near.filter((x) => tryAtom(x, base).on === true && tryAtom(x, get).on === false);
    if (!fails.length) continue;
    broken++;
    // What each team's own check would have said, with every rule in it.
    const seen = changes.some((c) => {
      const alone = stateWith(release, [c]);
      return near.some((x) => tryAtom(x, base).on === true && tryAtom(x, alone).on === false);
    });
    if (!seen) unseen++;
    const size = Math.max(...[...moved.values()].map((m) => m.size)) + changes.length / 100;
    for (const f of new Map(fails.map((x) => [nameOf(x.id), x])).values()) {
      const name = nameOf(f.id);
      const t = traps.get(name) ?? {
        rule: name,
        ...(f.rule.owner ? { owner: f.rule.owner } : {}),
        broken: 0,
        unseen: 0,
        size: Infinity,
      };
      t.broken++;
      if (!seen) {
        t.unseen++;
        if (size < t.size) {
          const [c] = conflictsOf(release, f, changes, 2000).conflicts;
          const part = c?.changes.length ? changes.filter((x) => c.changes.includes(x.spec.id)) : changes;
          t.size = size;
          t.example = {
            moves: part.map((x) => {
              const m = moved.get(x.spec.id)!;
              const { unit } = release.known.get(m.key)!;
              return { key: m.key, from: words(base(m.key), unit), to: words(m.v, unit), team: x.spec.id };
            }),
            worked: workedOut(release, f, stateWith(release, part)).worked,
          };
        }
      }
      traps.set(name, t);
    }
  }
  return {
    seed,
    releases: live.length ? runs : 0,
    broken,
    unseen,
    traps: [...traps.values()]
      .sort((x, y) => y.unseen - x.unseen || y.broken - x.broken || (x.rule < y.rule ? -1 : 1))
      .map(({ size: _, ...t }) => t),
    room: tightest(
      release.atoms.map((a) => roomOf(release, a)),
      nameOf,
    ).sort((x, y) => (x.together ?? Infinity) - (y.together ?? Infinity)),
    unwatched: [...release.known.keys()].filter((k) => !release.readers.get(k)?.length),
  };
}
