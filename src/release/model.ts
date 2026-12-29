/**
 * A release: the values as they stand, the rules that must hold, and the
 * changes several agents want to make to them.
 *
 * `openRelease` reads one from JSON. It takes nothing on trust: a file from
 * another site, or from an agent, either comes out whole or with every reason
 * it does not.
 */
import { RuleError, holds, parse, refs, slack, type Get, type Linear, type Node } from './expr';
import { isUnit, order, readValue, unitOf, type Value } from './value';

export const FORMAT = 'release/1';
export type Raw = string | number | boolean;

export interface ValueSpec {
  /** Left out when it is not known, such as when the site that owns it does not answer. */
  value?: Raw;
  unit?: string;
  owner?: string;
  service?: string;
  source?: string;
  /** May not be changed by a repair. */
  fixed?: boolean;
  min?: Raw;
  max?: Raw;
  /** Repairs move it in steps of this size. */
  step?: Raw;
  one_of?: Raw[];
  /** How long the old value stays in effect after a change, such as records already written with it. */
  lingers?: string;
}
export interface RuleSpec {
  id: string;
  rule: string;
  owner?: string;
  because?: string;
  source?: string;
  /** The first day it is in force, and the first day it no longer is. */
  from?: string;
  until?: string;
  supersedes?: string[];
  /** Which wording of the decision this is, as its owner counts them. */
  version?: string;
  /** False when an agent read it from prose and no person has agreed to the reading. It can then never stop a release by itself. */
  confirmed?: boolean;
}
export interface ChangeSpec {
  id: string;
  set: Record<string, Raw>;
  by?: string;
  owner?: string;
  why?: string;
  source?: string;
  /** Changes that have to be out first. */
  after?: string[];
  /** Has to hold just before it goes out, and just after. */
  requires?: string;
  ensures?: string;
  /** Its parts reach the running system one by one, not at once. */
  rolling?: boolean;
  /** The developer does not want this one altered. */
  keep?: boolean;
}
export interface ReleaseFile {
  contextcourt: typeof FORMAT;
  name?: string;
  /** The day the rules are read for. */
  on?: string;
  values: Record<string, ValueSpec>;
  rules: RuleSpec[];
  changes: ChangeSpec[];
}

/** One thing that has to hold. A rule that says "a and b" is two. */
export interface Atom {
  id: string;
  rule: RuleSpec;
  text: string;
  node: Node;
  refs: string[];
  /** The slack between its sides, when it is a plain sum. */
  slack: { sum: Linear; strict: boolean } | null;
}
export interface Change {
  spec: ChangeSpec;
  set: Map<string, Value>;
  requires: Node | null;
  ensures: Node | null;
}
export interface Known {
  spec: ValueSpec;
  value: Value | undefined;
  unit: string | undefined;
}
export interface Release {
  file: ReleaseFile;
  known: Map<string, Known>;
  atoms: Atom[];
  changes: Change[];
  /** Which atoms read a value. */
  readers: Map<string, number[]>;
  /** Rules that are not in force on that day, or that another rule replaced. */
  resting: Array<{ rule: string; why: string }>;
  /** Rules that could not be read. They are never counted as held. */
  unread: Array<{ rule: string; why: string }>;
}
export interface Problem {
  at: string;
  why: string;
}

export const LIMITS = { values: 400_000, rules: 200_000, changes: 2000, text: 2000, sets: 10_000 };
const NAME = /^[A-Za-z_]\w*(?:[./-]\w+)*$/;
const ID = /^[\w.:@/#-]{1,120}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isRaw = (x: unknown): x is Raw =>
  typeof x === 'boolean' ||
  (typeof x === 'number' && Number.isFinite(x)) ||
  (typeof x === 'string' && x.length <= 500);
const isText = (x: unknown): x is string => typeof x === 'string' && x.length <= LIMITS.text;
const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isDay = (x: unknown): boolean =>
  typeof x === 'string' && DAY.test(x) && new Date(`${x}T00:00:00Z`).toISOString().startsWith(x);

/** The name most like a misspelt one. */
export function nearest(word: string, among: Iterable<string>): string | null {
  let best: string | null = null;
  let score = Math.max(2, Math.floor(word.length / 4)) + 1;
  let looked = 0;
  for (const w of among) {
    if (++looked > 5000) break;
    if (Math.abs(w.length - word.length) >= score) continue;
    let row = Array.from({ length: w.length + 1 }, (_, i) => i);
    for (let i = 1; i <= word.length; i++) {
      const next = [i];
      for (let j = 1; j <= w.length; j++)
        next.push(Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (word[i - 1] === w[j - 1] ? 0 : 1)));
      row = next;
    }
    if (row[w.length]! < score) [best, score] = [w, row[w.length]!];
  }
  return best;
}

const FIELDS = {
  value: {
    value: isRaw,
    unit: isText,
    owner: isText,
    service: isText,
    source: isText,
    fixed: isBool,
    min: isRaw,
    max: isRaw,
    step: isRaw,
    one_of: isRaws,
    lingers: isText,
  },
  rule: {
    id: isText,
    rule: isText,
    owner: isText,
    because: isText,
    source: isText,
    from: isDay,
    until: isDay,
    supersedes: isTexts,
    version: isText,
    confirmed: isBool,
  },
  change: {
    id: isText,
    set: isObject,
    by: isText,
    owner: isText,
    why: isText,
    source: isText,
    after: isTexts,
    requires: isText,
    ensures: isText,
    rolling: isBool,
    keep: isBool,
  },
} as const;
function isBool(x: unknown): boolean {
  return typeof x === 'boolean';
}
function isRaws(x: unknown): boolean {
  return Array.isArray(x) && x.length <= 200 && x.every(isRaw);
}
function isTexts(x: unknown): boolean {
  return Array.isArray(x) && x.length <= LIMITS.changes && x.every(isText);
}

/** Read a release. Either the release, or everything that is wrong with it. */
export function openRelease(
  raw: unknown,
): { ok: true; release: Release } | { ok: false; problems: Problem[] } {
  const problems: Problem[] = [];
  const bad = (at: string, why: string) => {
    if (problems.length < 50) problems.push({ at, why });
  };
  const fields = (at: string, o: Record<string, unknown>, kind: keyof typeof FIELDS) => {
    const known = FIELDS[kind] as Record<string, (x: unknown) => boolean>;
    for (const [k, v] of Object.entries(o)) {
      if (v === undefined) continue;
      if (!Object.hasOwn(known, k)) {
        const near = nearest(k, Object.keys(known));
        bad(`${at}.${k}`, `There is no such field.${near ? ` Did you mean ${near}?` : ''}`);
      } else if (!known[k]!(v)) bad(`${at}.${k}`, 'This is not the kind of thing that goes here.');
    }
  };
  if (!isObject(raw)) return { ok: false, problems: [{ at: '', why: 'A release is a JSON object.' }] };
  if (raw.contextcourt !== FORMAT)
    return { ok: false, problems: [{ at: 'contextcourt', why: `This reads "${FORMAT}" and nothing else.` }] };
  if (!isObject(raw.values)) bad('values', 'This has to be an object of values.');
  if (!Array.isArray(raw.rules)) bad('rules', 'This has to be a list of rules.');
  if (!Array.isArray(raw.changes)) bad('changes', 'This has to be a list of changes.');
  if (raw.name !== undefined && !isText(raw.name)) bad('name', 'This has to be text.');
  if (raw.on !== undefined && !isDay(raw.on)) bad('on', 'Write the day as 2027-01-31.');
  for (const k of Object.keys(raw))
    if (!['contextcourt', 'name', 'on', 'values', 'rules', 'changes'].includes(k))
      bad(k, 'There is no such field.');
  if (problems.length) return { ok: false, problems };
  const file = raw as unknown as ReleaseFile;
  const names = Object.keys(file.values);
  for (const [what, n] of [
    ['values', names.length],
    ['rules', file.rules.length],
    ['changes', file.changes.length],
  ] as const)
    if (n > LIMITS[what]) return { ok: false, problems: [{ at: what, why: `At most ${LIMITS[what]}.` }] };

  const known = new Map<string, Known>();
  for (const [key, spec] of Object.entries(file.values) as Array<[string, ValueSpec]>) {
    const at = `values.${key}`;
    if (!NAME.test(key) || key.length > 200)
      bad(at, 'A name has letters, digits, _ and dots, such as checkout.retry_window.');
    if (typeof spec !== 'object' || spec === null || Array.isArray(spec)) {
      bad(at, 'Write it as { "value": ... }.');
      continue;
    }
    fields(at, { ...spec }, 'value');
    if (spec.unit !== undefined && !isUnit(String(spec.unit))) bad(`${at}.unit`, 'This unit is not known.');
    if (problems.length) continue;
    const value = spec.value === undefined ? undefined : (readValue(spec.value, spec.unit) ?? undefined);
    if (spec.value !== undefined && !value) bad(`${at}.value`, 'This value cannot be read.');
    if (value)
      for (const f of ['min', 'max'] as const)
        if (
          spec[f] !== undefined &&
          order(value, readValue(spec[f], spec.unit) ?? { t: 'name', s: '' }) === null
        )
          bad(`${at}.${f}`, 'This is not the same kind of value.');
    if (spec.lingers !== undefined) {
      const v = readValue(spec.lingers);
      if (v?.t !== 'amount' || v.dim !== 'time' || v.q.n < 0n)
        bad(`${at}.lingers`, 'Write a time, such as "70s".');
    }
    known.set(key, { spec, value, unit: unitOf(spec.value, spec.unit) });
  }

  const ids = new Set<string>();
  const changes: Change[] = [];
  const once = (at: string, id: unknown) => {
    if (typeof id !== 'string' || !ID.test(id)) bad(`${at}.id`, 'It needs a short id without spaces.');
    else if (ids.has(id)) bad(`${at}.id`, `${id} is used twice.`);
    else ids.add(id);
  };
  const phrase = (at: string, s: unknown): Node | null => {
    if (typeof s !== 'string') return null;
    try {
      const n = parse(s, names);
      for (const k of refs(n)) if (!known.has(k)) bad(at, `There is no value called ${k}.`);
      return n;
    } catch (e) {
      bad(at, (e as Error).message);
      return null;
    }
  };
  file.changes.forEach((c, i) => {
    const at = `changes[${i}]`;
    if (!isObject(c)) return bad(at, 'This is not a change.');
    fields(at, c, 'change');
    once(at, c.id);
    if (!isObject(c.set) || !Object.keys(c.set).length || Object.keys(c.set).length > LIMITS.sets)
      return bad(`${at}.set`, 'A change sets at least one value.');
    const set = new Map<string, Value>();
    for (const [key, raw] of Object.entries(c.set)) {
      const k = known.get(key);
      if (!k) {
        const near = nearest(key, names);
        bad(`${at}.set.${key}`, `There is no value called ${key}.${near ? ` Did you mean ${near}?` : ''}`);
        continue;
      }
      const v = isRaw(raw) ? readValue(raw, k.spec.unit) : null;
      if (!v) bad(`${at}.set.${key}`, 'This value cannot be read.');
      else if (
        k.value &&
        (k.value.t !== v.t || (v.t === 'amount' && k.value.t === 'amount' && v.dim !== k.value.dim))
      )
        bad(
          `${at}.set.${key}`,
          `It is ${String(k.spec.value)} now, and ${String(raw)} is another kind of value.`,
        );
      else set.set(key, v);
    }
    changes.push({
      spec: c,
      set,
      requires: phrase(`${at}.requires`, c.requires),
      ensures: phrase(`${at}.ensures`, c.ensures),
    });
  });
  file.changes.forEach((c, i) => {
    if (!isObject(c) || !Array.isArray(c.after)) return;
    for (const a of c.after)
      if (!file.changes.some((x) => x.id === a) || a === c.id)
        bad(`changes[${i}].after`, `There is no other change called ${a}.`);
  });

  const day = file.on ?? new Date().toISOString().slice(0, 10);
  const superseded = new Map<string, string>();
  file.rules.forEach((r, i) => {
    if (!isObject(r)) return bad(`rules[${i}]`, 'This is not a rule.');
    fields(`rules[${i}]`, r, 'rule');
    once(`rules[${i}]`, r.id);
    if (!isText(r.rule)) bad(`rules[${i}].rule`, 'It has to say what must hold.');
  });
  if (problems.length) return { ok: false, problems };
  const inForce = (r: RuleSpec) => !(r.from && r.from > day) && !(r.until && r.until <= day);
  // Only a rule in force, and that a person agreed to, can put another out of force.
  for (const r of file.rules)
    if (inForce(r) && r.confirmed !== false)
      for (const s of r.supersedes ?? []) if (s !== r.id) superseded.set(s, r.id);

  const release: Release = { file, known, atoms: [], changes, readers: new Map(), resting: [], unread: [] };
  for (const r of file.rules) {
    if (!inForce(r)) {
      release.resting.push({
        rule: r.id,
        why: r.from && r.from > day ? `in force from ${r.from}` : `ended ${r.until}`,
      });
      continue;
    }
    const by = superseded.get(r.id);
    if (by) {
      release.resting.push({ rule: r.id, why: `replaced by ${by}` });
      continue;
    }
    try {
      const whole = parse(r.rule, names);
      const parts = whole.k === 'and' ? whole.items : [whole];
      const made = parts.map((node, i): Atom => {
        const reads = [...refs(node)];
        for (const k of reads)
          if (!known.has(k)) {
            const near = nearest(k, names);
            throw new RuleError(`There is no value called ${k}.${near ? ` Did you mean ${near}?` : ''}`);
          }
        return {
          id: parts.length > 1 ? `${r.id}#${i + 1}` : r.id,
          rule: r,
          text: r.rule,
          node,
          refs: reads,
          slack: slack(node),
        };
      });
      for (const a of made) {
        const at = release.atoms.push(a) - 1;
        for (const k of a.refs) {
          const l = release.readers.get(k);
          if (l) l.push(at);
          else release.readers.set(k, [at]);
        }
      }
    } catch (e) {
      release.unread.push({ rule: r.id, why: (e as Error).message });
    }
  }
  return { ok: true, release };
}

/** The values with some of the changes in. A later change wins over an earlier one. */
export function stateWith(release: Release, on: Iterable<Change>, over?: ReadonlyMap<string, Value>): Get {
  const set = new Map<string, Value>();
  for (const c of on) for (const [k, v] of c.set) set.set(k, v);
  if (over) for (const [k, v] of over) set.set(k, v);
  return (key) => set.get(key) ?? release.known.get(key)?.value;
}

/** How one atom comes out: true, false, or not known and why. */
export function tryAtom(a: { node: Node }, get: Get): { on: boolean | undefined; why?: string } {
  try {
    return { on: holds(a.node, get) };
  } catch (e) {
    if (e instanceof RuleError) return { on: undefined, why: e.message };
    throw e;
  }
}
/** The atoms that read any of these values. */
export function touched(release: Release, keys: Iterable<string>): number[] {
  const hit = new Set<number>();
  for (const k of keys) for (const i of release.readers.get(k) ?? []) hit.add(i);
  return [...hit].sort((a, b) => a - b);
}
