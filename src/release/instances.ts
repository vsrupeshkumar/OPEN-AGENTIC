/**
 * One definition, many instances. A file that says `payments.{region}.keep`
 * and lists its regions becomes one value and one rule for each of them, in the
 * plain release/1 the engine reads.
 *
 * Nothing here decides anything. It only writes out what the file says, so a
 * result is worked out, sealed and replayed on the whole, written-out release.
 */
import {
  LIMITS,
  stateWith,
  tryAtom,
  type ChangeSpec,
  type Problem,
  type Raw,
  type Release,
  type ReleaseFile,
  type RuleSpec,
} from './model';
import { checkRelease } from './check';
import { toStep } from './repair';
import { add, cmp, div, mul, neg, rawLike, readValue, type Rat, type Value } from './value';

/** The names of a placeholder: `{ "region": ["eu", "us"] }`. */
export type Each = Record<string, readonly string[]>;
/** Which definition something was written out from, and for which names. */
export interface From {
  of: string;
  in: string;
  at: Readonly<Record<string, string>>;
}
export interface Written<V> {
  file: Omit<ReleaseFile, 'values' | 'changes'> & { values: Record<string, V>; changes?: ChangeSpec[] };
  rules: Map<string, From>;
  values: Map<string, From>;
}
interface Source<V> {
  contextcourt?: ReleaseFile['contextcourt'];
  values: Record<string, V>;
  rules: RuleSpec[];
  changes?: ChangeSpec[];
  each?: unknown;
}

export const PLACEHOLDER = /^[A-Za-z]\w*$/;
const INSTANCE = /^\w+(?:-\w+)*$/;
export const isInstance = (x: unknown): x is string =>
  typeof x === 'string' && x.length <= 80 && INSTANCE.test(x);

/** Write a file out. One without `each` comes back as it is. */
export function instantiate<V extends object>(
  raw: Source<V>,
  each: Each = {},
  most: { values: number; rules: number } = LIMITS,
): { ok: true; written: Written<V> } | { ok: false; problems: Problem[] } {
  const problems: Problem[] = [];
  const bad = (at: string, why: string) => {
    if (problems.length < 50) problems.push({ at, why });
  };
  const rest = { ...raw };
  delete rest.each;
  const names = Object.keys(each);
  for (const [k, list] of Object.entries(each)) {
    if (!PLACEHOLDER.test(k)) bad(`each.${k}`, 'A placeholder is one word, such as region.');
    if (!list.length) bad(`each.${k}`, 'It has no names, so nothing would be checked.');
    const odd = list.find((x) => !isInstance(x));
    if (odd !== undefined)
      bad(`each.${k}`, `${String(odd).slice(0, 80)} is not a name. Use letters, digits, _ and -.`);
    if (new Set(list).size !== list.length) bad(`each.${k}`, 'A name is in it twice.');
  }
  const values: Record<string, V> = {};
  const out: Written<V> = {
    file: { ...(rest as object), values, rules: [] } as unknown as Written<V>['file'],
    rules: new Map(),
    values: new Map(),
  };
  if (!names.length)
    return problems.length
      ? { ok: false, problems }
      : { ok: true, written: { ...out, file: rest as unknown as Written<V>['file'] } };
  if (problems.length) return { ok: false, problems };

  const holes = new RegExp(`\\{(${names.join('|')})\\}`, 'g');
  const used = (s: string): string[] => names.filter((n) => s.includes(`{${n}}`));
  const fill = (s: string, at: Record<string, string>) =>
    s.replace(holes, (whole, n: string) => at[n] ?? whole);
  const deep = <T>(x: T, at: Record<string, string>): T =>
    typeof x === 'string'
      ? (fill(x, at) as T)
      : Array.isArray(x)
        ? (x.map((y: unknown) => deep(y, at)) as T)
        : typeof x === 'object' && x !== null
          ? (Object.fromEntries(
              Object.entries(x).map(([k, v]) => [fill(k, at), deep(v as unknown, at)]),
            ) as T)
          : x;
  /** Every way to fill these placeholders, in the order the names are listed. */
  const ways = (ns: readonly string[]): Array<Record<string, string>> =>
    ns.reduce<Array<Record<string, string>>>(
      (acc, n) => acc.flatMap((a) => each[n]!.map((v) => ({ ...a, [n]: v }))),
      [{}],
    );
  const count = (ns: readonly string[]) => ns.reduce((n, k) => n * each[k]!.length, 1);
  /** Too many is said before any of them is written. */
  let [nv, nr] = [0, 0];
  for (const k of Object.keys(raw.values)) nv += count(used(k));
  for (const r of raw.rules) nr += count(used(`${r.id} ${r.rule}`));
  if (nv > most.values) bad('values', `That makes ${nv} values. At most ${most.values}.`);
  if (nr > most.rules) bad('rules', `That makes ${nr} rules. At most ${most.rules}.`);
  if (problems.length) return { ok: false, problems };

  // One written for a single instance stands in place of the general one there.
  const own = new Set(Object.keys(raw.values).filter((k) => !used(k).length));
  for (const [key, v] of Object.entries(raw.values)) {
    const ns = used(key);
    const astray = used(JSON.stringify(v)).find((n) => !ns.includes(n));
    if (astray)
      bad(`values.${key}`, `It uses {${astray}}, and its name does not. They would all have one name.`);
    else if (!ns.length) values[key] = v;
    else
      for (const at of ways(ns)) {
        const k = fill(key, at);
        if (own.has(k)) continue;
        if (Object.hasOwn(values, k)) bad(`values.${key}`, `${k} is written by two definitions.`);
        values[k] = deep(v, at);
        out.values.set(k, { of: key, in: Object.values(at).join(', '), at });
      }
  }
  const kept = new Set(raw.rules.filter((r) => !used(`${r.id} ${r.rule}`).length).map((r) => r.id));
  for (const [i, r] of raw.rules.entries()) {
    const ns = used(`${r.id} ${r.rule}`);
    const astray = used(JSON.stringify(r)).find((n) => !ns.includes(n));
    if (astray) bad(`rules[${i}]`, `It uses {${astray}}, and what must hold does not.`);
    else if (!ns.length) out.file.rules.push(r);
    else
      for (const at of ways(ns)) {
        const loose = ns.filter((n) => !r.id.includes(`{${n}}`)).map((n) => at[n]!);
        const id = [fill(r.id, at), ...loose].join('/');
        if (kept.has(id)) continue;
        if (out.rules.has(id)) bad(`rules[${i}].id`, `${id} is written by two definitions.`);
        out.file.rules.push({ ...deep(r, at), id });
        out.rules.set(id, { of: r.id, in: Object.values(at).join(', '), at });
      }
  }
  if (raw.changes)
    out.file.changes = raw.changes.map((c, i) => {
      if (used(c.id).length) bad(`changes[${i}].id`, 'A change is one change, for all the names it sets.');
      const set: Record<string, Raw> = {};
      for (const [k, v] of Object.entries(c.set ?? {}))
        for (const at of ways(used(k)))
          if (!(used(k).length && Object.hasOwn(c.set, fill(k, at))))
            set[fill(k, at)] = typeof v === 'string' ? fill(v, at) : v;
      return { ...c, set };
    });
  return problems.length ? { ok: false, problems } : { ok: true, written: out };
}

/** The same move in every instance, for when one value at a time is not enough. */
export interface Everywhere {
  value: string;
  to: string;
  in: string[];
  teams: string[];
}
/**
 * One amount for all instances of a value that mends every broken rule at once.
 * For a plain sum the amount each instance needs is exact, so the strictest of
 * them is the least that works. It is offered only when every rule then holds.
 */
export function mendEverywhere(release: Release, values: ReadonlyMap<string, From>): Everywhere[] {
  const get = stateWith(release, release.changes);
  const bad = release.atoms.filter((a) => tryAtom(a, get).on === false);
  if (!bad.length || bad.some((a) => !a.slack)) return [];
  const families = new Map<string, Map<string, { v: Rat; up: boolean; dim: Value }>>();
  for (const a of bad) {
    let s = a.slack!.sum.plus;
    for (const [k, c] of a.slack!.sum.of) {
      const v = get(k);
      if (v?.t !== 'amount') return [];
      s = add(s, mul(v.q, c));
    }
    for (const [k, c] of a.slack!.sum.of) {
      const f = values.get(k);
      const known = release.known.get(k)!;
      const v = get(k)!;
      if (!f || known.spec.fixed || a.slack!.strict || v.t !== 'amount') continue;
      const need = add(v.q, neg(div(s, c)));
      const family = families.get(f.of) ?? new Map<string, { v: Rat; up: boolean; dim: Value }>();
      const was = family.get(k);
      const up = c.n > 0n;
      if (!was || (up ? cmp(need, was.v) > 0 : cmp(need, was.v) < 0)) family.set(k, { v: need, up, dim: v });
      families.set(f.of, family);
    }
  }
  const out: Everywhere[] = [];
  for (const [value, needs] of families) {
    if (needs.size < 2) continue;
    const list = [...needs.values()];
    if (list.some((x) => x.up !== list[0]!.up)) continue;
    const up = list[0]!.up;
    let q = list.map((x) => x.v).reduce((a, b) => (up === cmp(a, b) > 0 ? a : b));
    const specs = [...needs.keys()].map((k) => release.known.get(k)!);
    const limit = (k: (typeof specs)[number], x: 'min' | 'max' | 'step'): Rat | null => {
      const v = readValue(k.spec[x], k.unit);
      return v?.t === 'amount' ? v.q : null;
    };
    const step = specs.map((k) => limit(k, 'step')).find((x) => x);
    if (step && step.n > 0n) q = toStep(q, step, up);
    if (specs.some((k) => k.spec.one_of)) continue;
    const outside = (k: (typeof specs)[number]): boolean => {
      const [min, max] = [limit(k, 'min'), limit(k, 'max')];
      return min ? cmp(q, min) < 0 || (!!max && cmp(q, max) > 0) : q.n < 0n || (!!max && cmp(q, max) > 0);
    };
    if (specs.some(outside)) continue;
    const to: Value = { ...(list[0]!.dim as Value & { t: 'amount' }), q };
    delete (to as { as?: string }).as;
    const over = new Map([...needs.keys()].map((k) => [k, to]));
    if (checkRelease(release, release.changes, { over, explain: false }).verdict !== 'CLEAR') continue;
    const first = release.known.get([...needs.keys()][0]!)!;
    out.push({
      value,
      to: String(rawLike(to, first.spec.value, first.unit)),
      in: [...needs.keys()].map((k) => values.get(k)!.in),
      teams: [...new Set([...needs.keys()].flatMap((k) => release.known.get(k)!.spec.owner ?? []))].sort(),
    });
  }
  return out;
}
