/**
 * The order to let changes out in, so that every rule holds at every moment
 * between the first and the last, and on the way back.
 *
 * The start and the end can both be fine while a state between them is not.
 * This looks for an order one change at a time. When there is none it looks for
 * one that splits changes into parts (which is how a compatibility period comes
 * about), and then for changes that have to go out at the same moment.
 */
import { holds, refs, type Get } from './expr';
import { groups } from './check';
import { tryAtom, type Change, type Release } from './model';
import { ZERO, add, cmp, mul, readValue, sub, words, type Rat, type Value } from './value';

export interface Step {
  changes: string[];
  set: Array<{ key: string; from: string; to: string; owner?: string }>;
  /** The rule that breaks if this goes first, so that it has to wait. */
  waitsFor?: string;
  /** How long to wait before the next step, while old values that a later step depends on are still in effect. */
  wait?: string;
}
export interface Plan {
  ok: boolean;
  how: 'one at a time' | 'in parts' | 'some together' | 'none';
  steps: Step[];
  back: {
    /** Whether undoing the steps in reverse keeps every rule. */
    ok: boolean;
    why?: string;
    /** With everything out, the changes that cannot be undone by themselves, and the rule that breaks. */
    notAlone: Array<{ change: string; breaks: string }>;
  };
  /** Where every order gets stuck. */
  stuck: Array<{ done: string[]; next: Array<{ change: string; breaks: string }> }>;
  /** False when the search was cut short, so that there may be an order after all. */
  complete: boolean;
  tries: number;
  /** Rules that could not be checked along the way. */
  unknown: string[];
}
interface Part {
  id: string;
  change: Change;
  set: Map<string, Value>;
  last: boolean;
  after: string[];
}

const MAX = 200_000;
/** Past this many changes that all bear on each other, no order is looked for. */
const MAX_ISLAND = 5000;

export function planOrder(release: Release, limit = MAX): Plan {
  const whole = release.changes.map((c): Part => ({
    id: c.spec.id,
    change: c,
    set: c.set,
    last: true,
    after: c.spec.after ?? [],
  }));
  const one = search(release, whole, 1, limit);
  if (one.ok) return finish(release, one, 'one at a time');
  let complete = one.complete;
  let tries = one.tries;
  if (release.changes.some((c) => c.set.size > 1)) {
    const parts = search(release, inParts(release), 1, limit);
    if (parts.ok) return { ...finish(release, parts, 'in parts'), stuck: one.stuck };
    complete &&= parts.complete;
    tries += parts.tries;
  }
  for (const size of [2, 3]) {
    if (whole.length < size) break;
    const some = search(release, whole, size, limit);
    if (some.ok) return { ...finish(release, some, 'some together'), stuck: one.stuck };
    complete &&= some.complete;
    tries += some.tries;
  }
  return {
    ok: false,
    how: 'none',
    steps: [],
    back: { ok: false, notAlone: [] },
    stuck: one.stuck,
    complete,
    tries,
    unknown: one.unknown,
  };
}

const inParts = (release: Release): Part[] => {
  const ids = new Map<string, string[]>();
  for (const c of release.changes)
    ids.set(
      c.spec.id,
      [...c.set.keys()].map((k) => (c.set.size > 1 ? `${c.spec.id} (${k})` : c.spec.id)),
    );
  return release.changes.flatMap((c) =>
    [...c.set].map(([k, v], i): Part => ({
      id: ids.get(c.spec.id)![i]!,
      change: c,
      set: new Map([[k, v]]),
      // What a change requires is held at every part of it, and what it ensures once the last is out.
      last: i === c.set.size - 1,
      after: (c.spec.after ?? []).flatMap((a) => ids.get(a) ?? []),
    })),
  );
};

interface Found {
  ok: boolean;
  order: Part[][];
  stuck: Plan['stuck'];
  complete: boolean;
  tries: number;
  unknown: string[];
}
type Old = Map<string, Value | undefined>;
interface Frame {
  left: Part[];
  /** What went out to get here, and what it replaced. */
  via: { parts: Part[]; old: Old; sure: boolean } | null;
  options: Generator<{ parts: Part[]; sure: boolean }>;
  /** Why a part cannot go now, and the values that turns on: until one of them changes, it still cannot. */
  blocked: Map<string, Block>;
  key: string;
}
interface Block {
  breaks: string;
  reads: Iterable<string>;
}

function search(release: Release, parts: Part[], together: number, limit: number): Found {
  const now = new Map<string, Value>();
  const get: Get = (k) => now.get(k) ?? release.known.get(k)?.value;
  const put = (old: Old) => {
    for (const [k, v] of old)
      if (v === undefined) now.delete(k);
      else now.set(k, v);
  };
  // A rule that was broken before any of this is not this release's to mend, but nothing else may break.
  const before = new Set(release.atoms.flatMap((a, i) => (tryAtom(a, get).on === false ? [i] : [])));
  const unknown = new Set<string>();
  let tries = 0;
  let complete = true;
  const stuck: Plan['stuck'] = [];
  const near = (keys: Iterable<string>) => new Set([...keys].flatMap((k) => release.readers.get(k) ?? []));

  /** Let some parts out at once. Says what breaks and leaves things as they were, or leaves them out. */
  const enter = (g: readonly Part[], old: Old): Block | null => {
    tries++;
    for (const p of g) {
      const need = p.change.requires;
      if (need && asked(need, get) !== true)
        return { breaks: `what ${p.change.spec.id} requires`, reads: refs(need) };
    }
    const loose = new Set<string>();
    for (const p of g)
      for (const [k, v] of p.set) {
        if (!old.has(k)) old.set(k, now.get(k));
        if (p.change.spec.rolling || release.known.get(k)!.spec.lingers) loose.add(k);
        now.set(k, v);
      }
    const breaks = (): Block | null => {
      for (const i of near(old.keys())) {
        if (before.has(i)) continue;
        const a = release.atoms[i]!;
        // While a change spreads, each value a rule reads may be the old or the new one.
        const mixed = a.refs.filter((k) => loose.has(k));
        if (mixed.length > 12) unknown.add(a.id);
        const ways = mixed.length > 12 ? 1 : 1 << mixed.length;
        for (let m = 0; m < ways; m++) {
          const at: Get = m
            ? (k) => {
                const j = mixed.indexOf(k);
                return j >= 0 && m & (1 << j) ? (old.get(k) ?? release.known.get(k)?.value) : get(k);
              }
            : get;
          const on = tryAtom(a, at).on;
          if (on === false) return { breaks: a.id, reads: a.refs };
          if (on === undefined) unknown.add(a.id);
        }
      }
      for (const p of g)
        if (p.last && p.change.ensures && asked(p.change.ensures, get) !== true)
          return { breaks: `what ${p.change.spec.id} ensures`, reads: refs(p.change.ensures) };
      return null;
    };
    const b = breaks();
    if (b) put(old);
    return b;
  };

  const orderFound: Part[][] = [];
  let ok = true;
  for (const all of islands(release, parts)) {
    if (all.length > MAX_ISLAND) {
      ok = complete = false;
      continue;
    }
    const mine = new Set(all.map((p) => p.id));
    const done = new Set<string>();
    const dead = new Set<string>();
    const plain = all.every((p) => !p.change.requires && !p.change.ensures);
    const setters = new Map<string, number>();
    for (const p of all) for (const k of p.set.keys()) setters.set(k, (setters.get(k) ?? 0) + 1);
    // Where two changes set one value, what is left does not say what the value is now.
    const shared = [...setters].filter(([, n]) => n > 1).map(([k]) => k);
    /** A part that only adds room to every rule it touches can never be in the way, so it goes at once. */
    const onlyHelps = (p: Part): boolean =>
      plain &&
      [...p.set.keys()].every((k) => setters.get(k) === 1) &&
      [...near(p.set.keys())].every((i) => {
        const s = release.atoms[i]!.slack;
        if (!s) return false;
        let by: Rat = ZERO;
        for (const [k, v] of p.set) {
          const f = s.sum.of.get(k);
          const was = get(k);
          if (!f) continue;
          if (was?.t !== 'amount' || v.t !== 'amount') return false;
          by = add(by, mul(sub(v.q, was.q), f));
        }
        return cmp(by, ZERO) >= 0;
      });
    function* optionsOf(left: Part[], blocked: Frame['blocked']): Frame['options'] {
      const free = (p: Part, with_: readonly Part[] = []) =>
        p.after.every((a) => done.has(a) || !mine.has(a) || with_.some((x) => x.id === a));
      const ready = left.filter((p) => !blocked.has(p.id) && free(p));
      const sure = ready.find(onlyHelps);
      if (sure) yield { parts: [sure], sure: true };
      for (const p of ready) if (p !== sure) yield { parts: [p], sure: false };
      for (let size = 2; size <= together; size++)
        for (const g of groups(left.length, size)) {
          const ps = g.map((i) => left[i]!);
          if (ps.every((p) => free(p, ps))) yield { parts: ps, sure: false };
        }
    }
    const keyOf = (left: Part[]) =>
      [...left.map((p) => p.id), ...shared.map((k) => `${k}=${words(get(k), 'ms')}`)].join('\n');
    const frame = (left: Part[], via: Frame['via'], key: string, blocked: Frame['blocked']): Frame => ({
      left,
      via,
      options: optionsOf(left, blocked),
      blocked,
      key,
    });
    const stack: Frame[] = [frame(all, null, keyOf(all), new Map())];
    let found = false;
    while (stack.length) {
      const f = stack.at(-1)!;
      if (!f.left.length) {
        found = true;
        break;
      }
      if (tries > limit) {
        complete = false;
        break;
      }
      const next = f.options.next();
      if (!next.done) {
        const g = next.value.parts;
        const old: Old = new Map();
        const b = enter(g, old);
        if (b) {
          if (g.length === 1) f.blocked.set(g[0]!.id, b);
          continue;
        }
        const left = f.left.filter((p) => !g.includes(p));
        const key = keyOf(left);
        if (dead.has(key)) {
          put(old);
          // With it out there is no way on, and without it there is even less room.
          if (next.value.sure) f.options.return(undefined);
          continue;
        }
        g.forEach((p) => done.add(p.id));
        const still = [...f.blocked].filter(([, x]) => ![...x.reads].some((k) => old.has(k)));
        stack.push(frame(left, { parts: g, old, sure: next.value.sure }, key, new Map(still)));
        continue;
      }
      // Nothing can follow from here.
      if (dead.size < 100_000) dead.add(f.key);
      const path = stack.flatMap((x) => x.via?.parts.map((p) => p.id) ?? []);
      const waiting = f.left.filter((p) => !p.after.every((a) => done.has(a) || !mine.has(a)));
      if (f.blocked.size + waiting.length >= f.left.length) {
        stuck.push({
          done: path,
          next: [
            ...[...f.blocked].map(([change, { breaks }]) => ({ change, breaks })),
            ...(f.blocked.size ? [] : waiting).slice(0, 5).map((p) => ({
              change: p.id,
              breaks: 'the order asked for: these changes wait for each other',
            })),
          ],
        });
        stuck.sort((a, b) => b.done.length - a.done.length);
        stuck.length = Math.min(stuck.length, 3);
      }
      stack.pop();
      if (f.via) {
        put(f.via.old);
        f.via.parts.forEach((p) => done.delete(p.id));
        if (f.via.sure) stack.at(-1)!.options.return(undefined);
      }
    }
    if (found) orderFound.push(...stack.flatMap((x) => (x.via ? [x.via.parts] : [])));
    else {
      ok = false;
      for (const x of stack.reverse()) if (x.via) put(x.via.old);
    }
  }
  return { ok, order: orderFound, stuck, complete, tries, unknown: [...unknown] };
}
const asked = (n: NonNullable<Change['requires']>, get: Get): boolean | undefined => {
  try {
    return holds(n, get);
  } catch {
    return undefined;
  }
};

/** Parts that share no rule and do not wait for each other can be ordered apart. */
function islands(release: Release, parts: Part[]): Part[][] {
  const parent = parts.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const join = (a: number, b: number) => {
    parent[root(a)] = root(b);
  };
  const byAtom = new Map<number, number>();
  const byKey = new Map<string, number>();
  const byId = new Map(parts.map((p, i) => [p.id, i]));
  const byChange = new Map<string, number>();
  const tie = <K>(m: Map<K, number>, k: K, i: number) => {
    const o = m.get(k);
    if (o === undefined) m.set(k, i);
    else join(i, o);
  };
  parts.forEach((p, i) => {
    tie(byChange, p.change.spec.id, i);
    const reads = [p.change.requires, p.change.ensures].flatMap((n) => (n ? [...refs(n)] : []));
    for (const k of [...p.set.keys(), ...reads]) {
      tie(byKey, k, i);
      for (const a of release.readers.get(k) ?? []) tie(byAtom, a, i);
    }
    for (const a of p.after) {
      const o = byId.get(a);
      if (o !== undefined) join(i, o);
    }
  });
  const out = new Map<number, Part[]>();
  parts.forEach((p, i) => {
    const at = out.get(root(i));
    if (at) at.push(p);
    else out.set(root(i), [p]);
  });
  return [...out.values()];
}

/** Write the order out, and walk it again from the start, forward and back, with every rule. */
function finish(release: Release, f: Found, how: Plan['how']): Plan {
  const now = new Map<string, Value>();
  const get: Get = (k) => now.get(k) ?? release.known.get(k)?.value;
  const before = new Set(release.atoms.flatMap((a) => (tryAtom(a, get).on === false ? [a.id] : [])));
  const near = (keys: Iterable<string>) =>
    [...new Set([...keys].flatMap((k) => release.readers.get(k) ?? []))].map((i) => release.atoms[i]!);
  // Every rule at every state, when that is not too many; else those that read what changed.
  const every = release.atoms.length * f.order.length < 2_000_000;
  const breaks = (keys: Iterable<string>, at: Get = get): string | undefined =>
    (every && at === get ? release.atoms : near(keys)).find(
      (a) => !before.has(a.id) && tryAtom(a, at).on === false,
    )?.id;

  const steps: Step[] = [];
  const states: Old[] = [];
  // Of the rules each step touches, those that a later step touches as well.
  const rules = f.order.map((g) => near(g.flatMap((p) => [...p.set.keys()])).map((a) => a.id));
  const later = new Set<string>();
  const again = rules.map(() => new Set<string>());
  for (let i = rules.length - 1; i >= 0; i--) {
    again[i] = new Set(rules[i]!.filter((r) => later.has(r)));
    for (const r of rules[i]!) later.add(r);
  }
  let wrong: string | undefined;
  for (const [i, g] of f.order.entries()) {
    const set: Step['set'] = [];
    const old: Old = new Map();
    let wait: { q: Rat; s: string } | null = null;
    for (const p of g)
      for (const [key, v] of p.set) {
        const { spec, unit } = release.known.get(key)!;
        set.push({
          key,
          from: words(get(key), unit),
          to: words(v, unit),
          ...(spec.owner ? { owner: spec.owner } : {}),
        });
        if (!old.has(key)) old.set(key, now.get(key));
        const l = spec.lingers ? readValue(spec.lingers) : null;
        if (
          l?.t === 'amount' &&
          near([key]).some((a) => again[i]!.has(a.id)) &&
          (!wait || cmp(l.q, wait.q) > 0)
        )
          wait = { q: l.q, s: spec.lingers! };
      }
    const first = new Map(g.flatMap((p) => [...p.set]));
    const why = i > 0 ? breaks(first.keys(), (k) => first.get(k) ?? release.known.get(k)?.value) : undefined;
    for (const [k, v] of first) now.set(k, v);
    wrong ??= breaks(old.keys());
    states.push(old);
    steps.push({
      changes: g.map((p) => p.id),
      set,
      ...(why ? { waitsFor: why } : {}),
      ...(wait ? { wait: wait.s } : {}),
    });
  }
  if (wrong) throw new Error(`The order found does not keep ${wrong}. This is a fault in the planner.`);

  // With everything out: what happens when one change alone has to be undone.
  const end = new Map(now);
  const setters = new Map<string, Change[]>();
  for (const c of release.changes)
    for (const k of c.set.keys()) setters.set(k, [...(setters.get(k) ?? []), c]);
  const notAlone = release.changes.flatMap((c) => {
    const at: Get = (k) => {
      if (!c.set.has(k)) return end.get(k) ?? release.known.get(k)?.value;
      return (
        setters
          .get(k)!
          .filter((x) => x !== c)
          .at(-1)
          ?.set.get(k) ?? release.known.get(k)?.value
      );
    };
    const b = release.changes.length > 1 ? breaks(c.set.keys(), at) : undefined;
    return b ? [{ change: c.spec.id, breaks: b }] : [];
  });
  let back: string | undefined;
  for (const old of [...states].reverse()) {
    for (const [k, v] of old)
      if (v === undefined) now.delete(k);
      else now.set(k, v);
    back ??= breaks(old.keys());
  }
  const conditions = release.changes.some((c) => c.requires || c.ensures);
  return {
    ok: true,
    how,
    steps,
    back: {
      ok: !back,
      ...(back
        ? { why: `Going back breaks ${back}.` }
        : conditions
          ? {
              why: 'What the changes require and ensure is about going forward, so it was not held on the way back.',
            }
          : {}),
      notAlone,
    },
    stuck: [],
    complete: true,
    tries: f.tries,
    unknown: f.unknown,
  };
}
