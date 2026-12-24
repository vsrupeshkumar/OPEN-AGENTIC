/**
 * Try a rule on what agents already did, before it is put in force: which
 * actions would it have stopped, and which of those had a person agreed to?
 */
import type { PlanVerdict } from '../core/planCheck';
import { readsLikeOrders } from '../meko/record';
import { MAX_DECISION } from './actions';
import type { OwnRule } from './court';
import { holdAgainst } from './gate';
import { Journal, LIMITS, MAX_ENTRIES, type ActionEntry, type Answer, type JournalFile } from './journal';
import { MAX_LINK, unpack } from './pack';

const MAX_FILE = 1_000_000;
/**
 * Each rule is compared with each other rule and with the plan, on the page's own
 * thread. One ruling may take about half a second at most, and the page is let
 * go between rulings.
 */
const MAX_ONE = 60_000;
const MAX_ALL = 600_000;
const sentences = (s: string): number => s.split(/[.!?;\n]+/).filter((x) => x.trim()).length;
const effort = (rules: readonly OwnRule[], plan: string): number => {
  const n = rules.reduce((sum, r) => sum + sentences(r.text), 0);
  return n * (n + sentences(plan));
};
const breath = () => new Promise<void>((r) => setTimeout(r));
const VERDICTS: readonly unknown[] = ['STOP', 'REVIEW', 'CLEAR', 'UNCHECKED'];
const ANSWERS: readonly unknown[] = ['agreed', 'declined', 'refused', 'not run', 'passed'];

const words = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;

/** A journal, or null when the text is not one. A journal comes from anyone, so nothing in it is taken on trust. */
export function readJournal(raw: string): JournalFile | null {
  if (raw.length > MAX_FILE) return null;
  try {
    const f = JSON.parse(raw) as JournalFile | null;
    if (
      f?.journal !== 1 ||
      !words(f.site, LIMITS.site) ||
      !Array.isArray(f.rules) ||
      !Array.isArray(f.entries) ||
      !Number.isInteger(f.leftOut)
    )
      return null;
    if (f.entries.length > MAX_ENTRIES || f.rules.length > MAX_ENTRIES) return null;
    const rulesOk = f.rules.every(
      (set) =>
        Array.isArray(set) &&
        set.length <= LIMITS.rules &&
        set.every((r) => words(r?.text, LIMITS.rule) && (r.id === undefined || words(r.id, LIMITS.ruleId))),
    );
    const entriesOk = f.entries.every((e) => {
      if (!e || !words(e.at, 40) || Number.isNaN(Date.parse(e.at)) || !ANSWERS.includes(e.answer))
        return false;
      return e.kind === 'action'
        ? words(e.action, LIMITS.action) &&
            words(e.plan, LIMITS.plan) &&
            words(e.receipt, 100) &&
            VERDICTS.includes(e.verdict) &&
            Number.isInteger(e.rules) &&
            Array.isArray(f.rules[e.rules])
        : e.kind === 'message' &&
            words(e.to, 300) &&
            Number.isInteger(e.length) &&
            Array.isArray(e.found) &&
            e.found.length <= 20 &&
            e.found.every((x) => words(x, 40));
    });
    return rulesOk && entriesOk ? f : null;
  } catch {
    return null;
  }
}

export function journalFromLink(text: string): JournalFile | null {
  if (text.length > MAX_LINK) return null;
  try {
    return readJournal(unpack(text));
  } catch {
    return null;
  }
}

export interface Tried {
  action: string;
  at: string;
  plan: string;
  answer: Answer;
  was: PlanVerdict;
  /** The new ruling in plain sentences, with both quotes. */
  say: string;
}
export interface Backtest {
  ok: true;
  actions: number;
  /** Actions whose ruling comes to another receipt here than the journal says. */
  doubtful: number;
  /** Whether it disagrees with a rule in force. With both on record the court can only ask a person, so less is stopped. */
  clashes: boolean;
  /** Actions that were let through and that the tried rules stop. */
  stopped: Tried[];
  /** Tried rules the engine cannot read. They would stop nothing. */
  unread: string[];
}

export const actionsIn = (f: JournalFile): ActionEntry[] =>
  f.entries.filter((e): e is ActionEntry => e.kind === 'action');

/** Hold every action in the journal against the rules it had, against the tried ones, and against both. */
export async function tryRules(
  file: JournalFile,
  lines: readonly string[],
): Promise<Backtest | { ok: false; reason: string }> {
  const no = (reason: string) => ({ ok: false as const, reason });
  const tried = [...new Set(lines.map((l) => l.trim()).filter(Boolean))];
  if (!tried.length) return no('Write a rule to try first.');
  if (tried.length > 5) return no('Try 5 rules at most in one go.');
  if (tried.some((t) => t.length > MAX_DECISION))
    return no(`Keep each rule under ${MAX_DECISION} characters.`);
  if (tried.some((t) => readsLikeOrders(t)))
    return no('That reads like orders to an agent, not like a rule.');
  const actions = actionsIn(file);
  const TRIED = 'TRIED-';
  const added: OwnRule[] = tried.map((text, i) => ({ id: `${TRIED}${i + 1}`, text }));
  const costs = actions.map((a) => effort([...file.rules[a.rules]!, ...added], a.plan));
  if (costs.some((c) => c > MAX_ONE) || costs.reduce((a, b) => a + b, 0) > MAX_ALL)
    return no('This journal has too many long rules to try one on it here.');
  // Agents repeat themselves, and the same plan under the same rules is the same ruling.
  const done = new Map<string, Awaited<ReturnType<typeof holdAgainst>>>();
  const hold = async (set: string, rules: readonly OwnRule[], plan: string) => {
    const key = `${set} ${plan}`;
    let r = done.get(key);
    if (!r) {
      await breath();
      done.set(key, (r = await holdAgainst(rules, plan)));
    }
    return r;
  };
  const stopped: Tried[] = [];
  let doubtful = 0;
  let clashes = false;
  for (const a of actions) {
    // The journal's own ids are numbered again, so none can pass for a tried rule.
    const had = file.rules[a.rules]!;
    const was = await hold(`had ${a.rules}`, had, a.plan);
    if (was.receipt !== a.receipt || was.verdict !== a.verdict) doubtful++;
    const alone = await hold('tried', added, a.plan);
    if (alone.verdict === 'STOP' && was.verdict !== 'STOP')
      stopped.push({
        action: a.action,
        at: a.at,
        plan: a.plan,
        answer: a.answer,
        was: was.verdict,
        say: alone.say,
      });
    if (alone.verdict !== 'STOP' && was.verdict !== 'STOP') continue;
    const plain = had.map((r) => (r.id?.startsWith(TRIED) ? { text: r.text } : r));
    if ((await hold(`both ${a.rules}`, [...plain, ...added], a.plan)).verdict !== 'STOP') clashes = true;
  }
  const { unreadRules } = await holdAgainst(added, 'Nothing.');
  return {
    ok: true,
    actions: actions.length,
    doubtful,
    clashes,
    stopped,
    unread: added.filter((r) => unreadRules.includes(r.id!)).map((r) => r.text),
  };
}

const DAY: ReadonlyArray<[number, Answer]> = [
  [35, 'agreed'],
  [180, 'agreed'],
  [2400, 'refused'],
  [320, 'agreed'],
  [90, 'agreed'],
  [640, 'declined'],
  [450, 'agreed'],
  [15, 'agreed'],
];

/** A made-up day at the demo shop, for a visitor with no journal of their own. The rulings are really made. */
export async function madeUpDay(): Promise<JournalFile> {
  const rules: OwnRule[] = [{ text: 'Orders over $1,000 require approval from finance.' }];
  let minute = 0;
  const j = new Journal('a made-up shop', () => new Date(Date.UTC(2026, 11, 1, 9, (minute += 40))));
  for (const [total, answer] of DAY) {
    const plan = `This order of $${total} does not require approval.`;
    const r = await holdAgainst(rules, plan);
    j.action(rules, { action: 'place_order', plan, verdict: r.verdict, receipt: r.receipt, answer });
  }
  return j.read();
}

/** The journal open on the page. The visitor opens one; the agents can only try rules on it. */
export interface Open {
  file: JournalFile | null;
  /** Why the last one could not be opened. */
  problem: string;
}
let open: Open = { file: null, problem: '' };
const listeners = new Set<() => void>();
export const openJournal = {
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  snapshot: () => open,
  /** Open a journal, or go back to the made-up day with null. */
  set: (file: JournalFile | null) => {
    open = { file, problem: '' };
    for (const l of listeners) l();
  },
  /** Say what went wrong and leave the open one open. */
  fail: (problem: string) => {
    open = { ...open, problem };
    for (const l of listeners) l();
  },
};
