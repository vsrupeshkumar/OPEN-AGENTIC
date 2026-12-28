/**
 * Everything the release page shows, worked out from one release file. No
 * React and no page in here, so it can be tested on its own.
 */
import { answer } from '../../../examples/field-removal/orders.mjs';
import { runReaders } from '../../../examples/field-removal/readers.mjs';
import { checkRelease, everyGroup, workedOut, type Result, type Verdict } from '../../release/check';
import type { Get } from '../../release/expr';
import { graphOf, type Graph } from '../../release/graph';
import {
  openRelease,
  stateWith,
  tryAtom,
  type Atom,
  type Problem,
  type Raw,
  type Release,
  type ReleaseFile,
} from '../../release/model';
import { planOrder, type Plan } from '../../release/order';
import { applyRepair, repairsOf, type Repair, type Repairs } from '../../release/repair';
import { runPayments, type Happened, type Run } from '../../release/simulate';
import {
  ZERO,
  abs,
  add,
  cmp,
  mul,
  readValue,
  toNumber,
  unitOf,
  words,
  type Rat,
  type Value,
} from '../../release/value';

export interface Group {
  changes: string[];
  verdict: Verdict;
  /** The two lengths of the rule in the picture, with only these changes in. */
  needs?: number;
  has?: number;
}
/** What came of really running something with these values. */
export interface Trial {
  ok: boolean;
  says: string;
  /** The same in a few words, for a table. */
  short: string;
  /** What it does to people, for a sentence that starts with "Together they". */
  harm: string;
  run?: Run;
}
export interface Worked {
  release: Release;
  result: Result;
  repairs: Repairs;
  /** What came of running each repair. */
  tried: Array<Trial | null>;
  plan: Plan | null;
  trial: Trial | null;
  /** Every combination, when there are few enough to show. */
  groups: Group[] | null;
  graph: Graph;
  /** How long each part took in this browser, in ms. */
  ms: { check: number; repairs: number; plan: number; groups: number };
}
/** Up to this many changes, every combination is shown. */
const SHOWN = 5;

export function work(
  file: ReleaseFile,
  off: readonly string[],
  partsMissing = false,
): ({ ok: true } & Worked) | { ok: false; problems: Problem[] } {
  const whole = openRelease(file);
  if (!whole.ok) return whole;
  const some = openRelease(without(file, off));
  if (!some.ok) return some;
  const release = some.release;
  const timed = <T>(f: () => T): [T, number] => {
    const t = performance.now();
    const r = f();
    return [r, performance.now() - t];
  };
  const [result, check] = timed(() => checkRelease(release));
  // With a part missing, nothing broken only means nothing found so far.
  if (partsMissing && result.verdict === 'CLEAR') result.verdict = 'UNCHECKED';
  const [repairs, r] = timed(() => repairsOf(release));
  const [plan, p] = timed(() =>
    release.changes.length && result.verdict === 'CLEAR' ? planOrder(release) : null,
  );
  const [groups, g] = timed(() =>
    file.changes.length > 1 && file.changes.length <= SHOWN ? everyGroup(whole.release) : null,
  );
  const main = whole.release.atoms.find(
    (a) => a.id === (result.broken[0]?.rule ?? firstTouched(whole.release)),
  );
  return {
    ok: true,
    release,
    result,
    repairs,
    tried: repairs.repairs.map((x) => {
      const fixed = openRelease(applyRepair(release, x));
      return fixed.ok ? trialOf(fixed.release) : null;
    }),
    plan,
    trial: trialOf(release),
    groups:
      groups &&
      groups.map(({ changes, verdict }) => {
        const on = whole.release.changes.filter((c) => changes.includes(c.spec.id));
        const b = main && budgetOf(whole.release, main, on);
        const sum = (ts: Term[]) => ts.reduce((n, t) => n + t.size, 0);
        return { changes, verdict, ...(b ? { needs: sum(b.needs), has: sum(b.has) } : {}) };
      }),
    graph: graphOf(release, result),
    ms: { check, repairs: r, plan: p, groups: g },
  };
}
const firstTouched = (release: Release): string | undefined => {
  const keys = new Set(release.changes.flatMap((c) => [...c.set.keys()]));
  return release.atoms.find((a) => a.slack && a.refs.some((k) => keys.has(k)))?.id;
};

/** The file with some of its changes left out. */
export const without = (file: ReleaseFile, off: readonly string[]): ReleaseFile =>
  off.length
    ? {
        ...file,
        changes: file.changes
          .filter((c) => !off.includes(c.id))
          .map((c) => (c.after ? { ...c, after: c.after.filter((a) => !off.includes(a)) } : c)),
      }
    : file;

/** The file with one value set otherwise: in the change that sets it, or as it stands when none does. */
export function withValue(file: ReleaseFile, key: string, raw: Raw): ReleaseFile {
  const out = structuredClone(file);
  const by = out.changes.filter((c) => Object.hasOwn(c.set, key));
  for (const c of by) c.set[key] = raw;
  if (!by.length && Object.hasOwn(out.values, key)) out.values[key]!.value = raw;
  return out;
}
/** What was set otherwise here than in the file the page was given. */
export function changedHere(
  given: ReleaseFile,
  now: ReleaseFile,
): Array<{ key: string; here: string; there: string }> {
  const read = (f: ReleaseFile): Map<string, string> => {
    const out = new Map<string, string>();
    for (const [k, v] of Object.entries(f.values)) if (v.value !== undefined) out.set(k, String(v.value));
    for (const c of f.changes) for (const [k, v] of Object.entries(c.set)) out.set(k, String(v));
    return out;
  };
  const [a, b] = [read(given), read(now)];
  return [...b].flatMap(([key, here]) =>
    a.get(key) === here ? [] : [{ key, here, there: a.get(key) ?? 'nothing' }],
  );
}

const FIELDS = ['api.serves_customer_name', 'api.serves_customer', 'frontend.reads', 'worker.reads'] as const;
const PROGRAM: Record<string, string> = { frontend: 'the order page', worker: 'the invoice job' };

/** Run something with the values as they are at one moment, when this page has something that uses them. */
export function trialAt(release: Release, get: Get): Trial | null {
  const run = runAt(get);
  if (run) {
    const n = run.twice.length;
    return {
      ok: !n,
      says: `${run.payments.toLocaleString('en')} made-up payments, ${n ? n.toLocaleString('en') : 'none'} charged twice.`,
      short: `${n.toLocaleString('en')} of ${run.payments.toLocaleString('en')} charged twice`,
      harm: 'charge customers twice',
      run,
    };
  }
  if (!FIELDS.every((k) => release.known.has(k))) return null;
  const [name, person, page, job] = FIELDS.map((k) => get(k));
  if (name?.t !== 'switch' || person?.t !== 'switch' || page?.t !== 'name' || job?.t !== 'name') return null;
  const broken = runReaders(answer({ customer_name: name.on, customer: person.on }), {
    frontend: page.s,
    worker: job.s,
  });
  const who = broken.map((b) => PROGRAM[b.who] ?? b.who).join(' and ');
  return {
    ok: !broken.length,
    says: broken.length
      ? `${who.charAt(0).toUpperCase()}${who.slice(1)} failed: ${broken[0]!.why}`
      : 'The order page and the invoice job both ran.',
    short: broken.length ? `${who.charAt(0).toUpperCase()}${who.slice(1)} failed` : 'Both programs ran',
    harm: `stop ${who}`,
  };
}
export const trialOf = (release: Release): Trial | null =>
  trialAt(release, stateWith(release, release.changes));

/** The values as they stand after each step, and what a rule or a run says of each. */
export interface Moment {
  name: string;
  values: Map<string, { words: string; changed: boolean }>;
  broken: string[];
  trial: Trial | null;
}
export function moments(release: Release, plan: Plan | null): Moment[] {
  const keys = [
    ...new Set([
      ...release.changes.flatMap((c) => [...c.set.keys()]),
      ...release.atoms
        .filter((a) => a.refs.some((k) => release.changes.some((c) => c.set.has(k))))
        .flatMap((a) => a.refs),
    ]),
  ];
  const now = new Map<string, Value>();
  const get: Get = (k) => now.get(k) ?? release.known.get(k)?.value;
  const at = (name: string, changed: ReadonlySet<string>): Moment => ({
    name,
    values: new Map(
      keys.map((k) => [k, { words: words(get(k), release.known.get(k)!.unit), changed: changed.has(k) }]),
    ),
    broken: release.atoms.flatMap((a) => (tryAtom(a, get).on === false ? [a.id] : [])),
    trial: trialAt(release, get),
  });
  const out = [at('Now', new Set())];
  if (plan?.ok) {
    for (const s of plan.steps) {
      for (const { key, to } of s.set) {
        const k = release.known.get(key)!;
        const v: Value | null =
          k.value?.t === 'switch' ? { t: 'switch', on: to === 'true' } : readValue(to, k.unit);
        if (v) now.set(key, v);
      }
      out.push(at(s.changes.join(' and '), new Set(s.set.map((x) => x.key))));
    }
    return out;
  }
  for (const c of release.changes) for (const [k, v] of c.set) now.set(k, v);
  if (now.size) out.push(at('After this release', new Set(now.keys())));
  return out;
}

/** What would have happened had this step gone first: the rule that it breaks, worked out. */
export function ifFirst(release: Release, step: Plan['steps'][number]): string | null {
  const atom = release.atoms.find((a) => a.id === step.waitsFor);
  if (!atom) return null;
  const set = new Map(step.set.map((s) => [s.key, s.to]));
  const get: Get = (k) => {
    const was = release.known.get(k);
    const to = set.get(k);
    if (to === undefined) return was?.value;
    return was?.value?.t === 'switch'
      ? { t: 'switch', on: to === 'true' }
      : (readValue(to, was?.unit) ?? undefined);
  };
  return workedOut(release, atom, get).worked;
}

/** One side of a rule that is a sum: a value, or a plain number in the rule. */
export interface Term {
  key: string | null;
  /** How much it takes up, in units of the axis. */
  size: number;
  words: string;
  now: string;
  /** The change that sets it. */
  change: string | null;
}
export interface Budget {
  atom: Atom;
  unit: string;
  needs: Term[];
  has: Term[];
  /** has less needs. Below nought, the rule is broken. */
  slack: number;
  slackWords: string;
  held: boolean;
}

/** A rule as two lengths on one axis, when it is a plain sum of amounts of one kind. */
export function budgetOf(release: Release, atom: Atom, on = release.changes): Budget | null {
  if (!atom.slack) return null;
  const get = stateWith(release, on);
  const { of, plus } = atom.slack.sum;
  const spec = [...of.keys()].map((k) => release.known.get(k)!).find((k) => k.unit);
  const unit = spec?.unit ?? '';
  const one = unit ? readValue(1, unit) : null;
  const per = one?.t === 'amount' ? one.q : { n: 1n, d: 1n };
  const dim = one?.t === 'amount' ? one.dim : 'number';
  const inUnits = (q: Rat) => toNumber(q) / toNumber(per);
  const say = (q: Rat) => words({ t: 'amount', q, dim }, unit);
  const needs: Term[] = [];
  const has: Term[] = [];
  let sum = plus;
  for (const [key, f] of of) {
    const v = get(key);
    const was = release.known.get(key)!.value;
    // A value below nought would have to be drawn on the other side.
    if (v?.t !== 'amount' || v.q.n < 0n) return null;
    const part = mul(v.q, f);
    sum = add(sum, part);
    const by = on.filter((c) => c.set.has(key)).at(-1);
    (f.n < 0n ? needs : has).push({
      key,
      size: inUnits(abs(part)),
      words: say(abs(part)),
      now: words(was, unit),
      change: by?.spec.id ?? null,
    });
  }
  if (plus.n !== 0n)
    (plus.n < 0n ? needs : has).push({
      key: null,
      size: inUnits(abs(plus)),
      words: say(abs(plus)),
      now: say(abs(plus)),
      change: null,
    });
  return {
    atom,
    unit,
    needs,
    has,
    slack: inUnits(sum),
    slackWords: say(abs(sum)),
    held: atom.slack.strict ? cmp(sum, ZERO) > 0 : cmp(sum, ZERO) >= 0,
  };
}

/** The rules worth drawing: broken ones first, then those the changes touch. */
export function budgets(w: Worked): Budget[] {
  const touched = new Set(w.release.changes.flatMap((c) => [...c.set.keys()]));
  const broken = new Set(w.result.broken.map((b) => b.rule));
  return w.release.atoms
    .filter((a) => broken.has(a.id) || a.refs.some((k) => touched.has(k)) || w.release.atoms.length === 1)
    .slice(0, 200)
    .flatMap((a) => budgetOf(w.release, a) ?? [])
    .sort((a, b) => Number(a.held) - Number(b.held));
}

/** A round length for an axis and the step between its marks. */
export function axis(longest: number): { end: number; step: number } {
  if (!(longest > 0)) return { end: 1, step: 1 };
  const rough = longest / 5;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 3, 5, 10].map((x) => x * ten).find((x) => x >= rough)!;
  return { end: Math.ceil((longest * 1.04) / step) * step, step };
}

const KEYS = {
  retryWindow: 'checkout.retry_window',
  queueDelay: 'messages.max_queue_delay',
  retention: 'payments.dedup_retention',
} as const;
/** Run the three small services with the values at one moment, if there are such values. */
function runAt(get: Get): Run | null {
  const s = {} as Record<keyof typeof KEYS, number>;
  for (const [k, key] of Object.entries(KEYS) as Array<[keyof typeof KEYS, string]>) {
    const v = get(key);
    if (v?.t !== 'amount' || v.dim !== 'time') return null;
    s[k] = toNumber(v.q) / 1000;
  }
  try {
    return runPayments(s);
  } catch {
    return null;
  }
}
/** One payment's messages, each from when it was sent to when it arrived, and what came of it. */
export function messagesOf(trace: readonly Happened[]): Array<{ sent: number; got: number; what: string }> {
  const sent = trace.filter((e) => e.what === 'sent');
  const got = trace.filter((e) => ['charged', 'repeat refused', 'charged again'].includes(e.what));
  return sent.map((s, i) => ({ sent: s.at, got: got[i]?.at ?? s.at, what: got[i]?.what ?? 'under way' }));
}

export const label = (key: string): string => {
  const last = key.split('.').at(-1)!.replaceAll(/[_-]+/g, ' ');
  return last.charAt(0).toUpperCase() + last.slice(1);
};

/** What the page says first. Every form of it follows from the results, never from which example is open. */
export function headline(w: Worked): string {
  const n = w.release.changes.length;
  const { verdict, broken, contested } = w.result;
  if (!n)
    return verdict === 'STOP' ? 'A rule is broken before anything changes.' : 'Nothing is being released.';
  if (verdict === 'CLEAR')
    return n === 1 ? 'This change keeps every rule.' : 'Together, these changes keep every rule.';
  if (verdict === 'UNCHECKED') return 'Nobody can call this release safe yet.';
  if (contested.length) return 'Two changes set the same value to different things.';
  if (verdict === 'REVIEW') return 'A person has to look at this release.';
  const alone = new Set(
    broken.flatMap((b) => b.conflicts.flatMap((c) => (c.changes.length === 1 ? c.changes : []))),
  );
  const harm = w.trial && !w.trial.ok ? w.trial.harm : 'break a rule';
  if (n === 1) return `This change would ${harm}.`;
  if (!alone.size) return `Each change passes. Together they ${harm}.`;
  return alone.size === 1
    ? `One of these changes would ${harm} by itself.`
    : `${alone.size} of these changes would each ${harm}.`;
}

/** How the conflict is made up, in a sentence. */
export function finding(w: Worked): string | null {
  const b = w.result.broken[0];
  const c = b?.conflicts[0];
  if (!b || !c || c.changes.length < 2) return null;
  const all = c.changes.length === w.release.changes.length;
  const who = all ? `all ${c.changes.length} changes` : c.changes.join(' and ');
  const any = c.without.length && c.without.every((x) => x.holds);
  return `It takes ${who} to break ${b.rule}.${any ? ' Leave any one of them out and it holds.' : ''}`;
}

/** A repair in words, such as "Set the retry window to 55s, not 70s". */
export function repairWords(r: Repair, release: Release): string {
  if (r.kind === 'leave out') return `Leave ${r.without.join(' and ')} for another release`;
  return r.moves
    .map((m, i) => {
      const what = label(m.key).toLowerCase();
      const v = release.known.get(m.key)?.value;
      const start = i ? 'and ' : '';
      // An amount has a name people use. For a switch or a name, only the setting itself is clear.
      if (v?.t === 'switch')
        return `${start}${i ? 'keep' : 'Keep'} ${m.key} ${m.raw === true ? 'on' : 'off'}`;
      if (v?.t !== 'amount') return `${start}${i ? 'set' : 'Set'} ${m.key} to ${m.to}, not ${m.proposed}`;
      return `${start}${i ? 'set' : 'Set'} the ${what} to ${m.to}, not ${m.proposed}`;
    })
    .join(' ');
}

/** What to change in each team's own file. Nothing is written anywhere. */
export function patchOf(release: Release, r: Repair): string {
  return r.moves
    .map((m) => {
      const { spec } = release.known.get(m.key)!;
      const by = release.changes.filter((c) => c.set.has(m.key)).at(-1);
      const line = (sign: string, v: unknown) => `${sign} ${JSON.stringify(m.key)}: ${JSON.stringify(v)}`;
      return [
        `# ${spec.source ?? 'no file given'}`,
        line('-', by ? by.spec.set[m.key] : spec.value),
        line('+', m.raw),
      ].join('\n');
    })
    .join('\n');
}

/** A number typed by a person, back as the file writes it: 55 beside "70s" is "55s". */
export function writeLike(
  was: string | number | boolean | undefined,
  n: number,
  unit?: string,
): string | number {
  if (typeof was === 'number') return n;
  const u = unitOf(was, unit) ?? unit;
  return u ? `${n}${u}` : String(n);
}
/** How many of its own unit a value is, for a number field. */
export function numberOf(raw: unknown, unit?: string): number | null {
  const v = readValue(raw, unit);
  if (v?.t !== 'amount') return null;
  const u = unitOf(raw, unit);
  const one = u ? readValue(1, u) : null;
  return toNumber(v.q) / (one?.t === 'amount' ? toNumber(one.q) : 1);
}
