/**
 * A second opinion on the release engine, written apart from it.
 *
 * It makes up releases from a seed, and answers every question about them in the
 * slowest and plainest way: whole numbers, JavaScript's own arithmetic, and
 * trying every group and every order. It imports nothing from src/release but
 * the shape of a release file, so a mistake there cannot repeat itself here.
 */
import type { ReleaseFile } from '../../src/release/model';

/** mulberry32: small, seeded, and the same on every machine. */
export function dice(seed: number): (n: number) => number {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}
type State = Record<string, number | boolean>;
export interface Puzzle {
  file: ReleaseFile;
  holds: Array<{ id: string; test: (s: State) => boolean }>;
  start: State;
  sets: Array<{ id: string; set: State }>;
}

/** Make up a release whose rules all hold at the start. `kinds` picks the rules: sums only, or every sort. */
export function makeUp(seed: number, opts: { changes?: number; sumsOnly?: boolean } = {}): Puzzle {
  const d = dice(seed);
  for (;;) {
    const nv = 3 + d(4);
    const nums = Array.from({ length: nv }, (_, i) => `s${i}.n`);
    const flags = ['f0.on', 'f1.on'];
    const start: State = {};
    for (const k of nums) start[k] = 5 + d(60);
    for (const k of flags) start[k] = d(2) === 1;
    const rules: ReleaseFile['rules'] = [];
    const holds: Puzzle['holds'] = [];
    const nr = 1 + d(3);
    for (let i = 0; i < nr; i++) {
      const id = `R${i}`;
      const pick = nums
        .map((k) => [k, d(1000)] as const)
        .sort((x, y) => x[1] - y[1])
        .map(([k]) => k);
      const [a, b, c] = pick as [string, string, string];
      const n = d(30);
      const f = flags[d(2)]!;
      const g = flags[d(2)]!;
      const sort = opts.sumsOnly ? d(3) : d(9);
      const num = (s: State, k: string) => s[k] as number;
      const [text, test]: [string, (s: State) => boolean] = (
        [
          [`${a} >= ${b} + ${c} + ${n}s`, (s: State) => num(s, a) >= num(s, b) + num(s, c) + n],
          [`2 * ${a} + ${b} <= ${n * 5}s`, (s: State) => 2 * num(s, a) + num(s, b) <= n * 5],
          [`sum(s*.n) < ${n * 10}s`, (s: State) => nums.reduce((t, k) => t + num(s, k), 0) < n * 10],
          [`if ${f} then ${a} >= ${n}s`, (s: State) => !s[f] || num(s, a) >= n],
          [`${a} >= ${n}s or ${b} <= ${n}s`, (s: State) => num(s, a) >= n || num(s, b) <= n],
          [`${a} != ${b}`, (s: State) => num(s, a) !== num(s, b)],
          [`${f} == ${g} unless ${a} > ${n}s`, (s: State) => s[f] === s[g] || num(s, a) > n],
          [
            `max(${a}, ${b}) - ${c} <= ${n * 2}s`,
            (s: State) => Math.max(num(s, a), num(s, b)) - num(s, c) <= n * 2,
          ],
          [`not (${f} and ${a} < ${n}s)`, (s: State) => !(s[f] && num(s, a) < n)],
        ] as Array<[string, (s: State) => boolean]>
      )[sort]!;
      rules.push({ id, rule: text });
      holds.push({ id, test });
    }
    if (!holds.every((h) => h.test(start))) continue;
    const nc = opts.changes ?? 2 + d(4);
    const sets: Puzzle['sets'] = [];
    // Each value is set by one change at most, so the result does not turn on who comes last.
    const left = [...nums, ...flags];
    for (let i = 0; i < nc && left.length; i++) {
      const set: State = {};
      for (let j = 0; j < 1 + d(2) && left.length; j++) {
        const [k] = left.splice(d(left.length), 1) as [string];
        set[k] = typeof start[k] === 'boolean' ? !start[k] : 1 + d(80);
      }
      sets.push({ id: `C${i}`, set });
    }
    const raw = (v: number | boolean) => (typeof v === 'number' ? `${v}s` : v);
    const file: ReleaseFile = {
      contextcourt: 'release/1',
      on: '2026-12-24',
      values: Object.fromEntries(Object.entries(start).map(([k, v]) => [k, { value: raw(v) }])),
      rules,
      changes: sets.map((c) => ({
        id: c.id,
        set: Object.fromEntries(Object.entries(c.set).map(([k, v]) => [k, raw(v)])),
      })),
    };
    return { file, holds, start, sets };
  }
}

export const stateOf = (p: Puzzle, on: readonly number[], over: State = {}): State =>
  Object.assign({}, p.start, ...on.map((i) => p.sets[i]!.set), over) as State;
export const brokenIn = (p: Puzzle, s: State): string[] => p.holds.filter((h) => !h.test(s)).map((h) => h.id);
export const everySubset = (n: number): number[][] =>
  Array.from({ length: 1 << n }, (_, m) =>
    Array.from({ length: n }, (_, i) => i).filter((i) => m & (1 << i)),
  );

/** Every group that breaks a rule and holds no smaller one that does. */
export function smallestGroups(p: Puzzle, rule: string): string[][] {
  const test = p.holds.find((h) => h.id === rule)!.test;
  const bad = everySubset(p.sets.length).filter((g) => !test(stateOf(p, g)));
  return bad
    .filter((g) => !bad.some((h) => h.length < g.length && h.every((i) => g.includes(i))))
    .map((g) => g.map((i) => p.sets[i]!.id));
}
/** Whether changes can go out one at a time with every rule kept, by trying every order. */
export function anyOrder(p: Puzzle): boolean {
  const go = (done: number[]): boolean =>
    !brokenIn(p, stateOf(p, done)).length &&
    (done.length === p.sets.length || p.sets.some((_, i) => !done.includes(i) && go([...done, i])));
  return go([]);
}
export const keepsAll = (p: Puzzle, order: readonly string[]): boolean =>
  order.every((_, n) => {
    const on = order.slice(0, n + 1).map((id) => p.sets.findIndex((c) => c.id === id));
    return !brokenIn(p, stateOf(p, on)).length;
  });
/** Whether moving one changed number to any whole number of seconds from 0 to 400 mends everything, and the least such move. */
export function bestSingle(p: Puzzle): Map<string, number> {
  const all = p.sets.map((_, i) => i);
  const end = stateOf(p, all);
  const out = new Map<string, number>();
  for (const k of p.sets.flatMap((c) => Object.keys(c.set))) {
    if (typeof end[k] !== 'number') continue;
    for (let far = 0; far <= 400 && !out.has(k); far++)
      for (const v of [end[k] - far, end[k] + far])
        if (v >= 0 && !brokenIn(p, stateOf(p, all, { [k]: v })).length) {
          out.set(k, far);
          break;
        }
  }
  return out;
}
