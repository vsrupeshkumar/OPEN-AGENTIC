/**
 * One visit to the court: the record it rules on, the rulings made, and what
 * the visitor actually typed.
 *
 * The page and the agents work on this same object, so a ruling an agent asks
 * for shows up on the page, and a decision put on record by hand is one the
 * agents rule by. Changes to the record are kept in this browser only.
 */
import { run as sampleRun } from '../../docs/contextcon/run.json';
import type { PlanVerdict } from '../core/planCheck';
import {
  amendRecord,
  inForce,
  readsLikeOrders,
  safeDecision,
  type Amendment,
  type DecisionOnRecord,
} from '../meko/record';
import { changedIds, retryCase, type PastRuling } from '../meko/retry';
import { MAX_DECISION, MAX_RULES } from './actions';
import { SAMPLE } from './sample';
import { asRecord, messageSaying, readable, ruleOnPlan, type Hearing, type Ruling } from './court';

/** The rulings that court made on it, kept so that a change shows which of them no longer hold. */
const RECORDED = sampleRun.decisions as unknown as ReadonlyArray<{
  planId: string;
  author: string;
  planText: string;
  verdict: PlanVerdict;
  retrieved: Array<{ decisionId: string }>;
  butFor: PastRuling['but_for'];
}>;

export const STORE_KEY = 'contextcourt.court.v1';
const MAX_CHANGES = 200;
const MAX_RULINGS = 50;

export type Change =
  | { kind: 'add'; text: string }
  | { kind: 'replace'; id: string; text: string }
  | { kind: 'withdraw'; id: string };

/** The visitor's own rules in place of the sample record. Only the page offers this; no agent can. */
interface Own {
  kind: 'own';
  rules: string[];
}

export interface Entered {
  change: Change | Own;
  at: string;
}

export interface Filed {
  id: string;
  at: string;
  plan: string;
  plainPlan: string | null;
  ruling: Ruling;
  /** What had been put on the record when it was made, so that the ruling can be worked out again. */
  on: Entered[];
  /** What the same plan comes to since the record changed, when that differs. */
  since: { verdict: PlanVerdict; because: string[] } | null;
}

export interface Flip {
  ruling: string;
  plan: string;
  from: PlanVerdict;
  to: PlanVerdict;
  because: string[];
  /** Whether the old ruling had read a decision behind the flip. One made before a rule existed had not. */
  readIt: boolean;
}

export interface CourtState {
  record: DecisionOnRecord[];
  rulings: Filed[];
  changes: Entered[];
}

export type Refusal = { ok: false; reason: string; field?: 'text' | 'id' };

const isRule = (x: unknown): boolean =>
  typeof x === 'string' && x.trim() !== '' && x.length <= MAX_DECISION * 2;

const isChange = (x: unknown): x is Change | Own => {
  if (typeof x !== 'object' || x === null) return false;
  const c = x as Record<string, unknown>;
  if (c.kind === 'own')
    return (
      Array.isArray(c.rules) && c.rules.length > 0 && c.rules.length <= MAX_RULES && c.rules.every(isRule)
    );
  const text = isRule(c.text);
  const id = typeof c.id === 'string';
  return c.kind === 'add' ? text : c.kind === 'replace' ? text && id : c.kind === 'withdraw' && id;
};

/** What a stored visit says, or nothing when any of it is not what this page wrote. */
export function parseStored(raw: string | null): Entered[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list) || list.length > MAX_CHANGES) return [];
    const ok = list.every(
      (e: { change?: unknown; at?: unknown } | null) =>
        isChange(e?.change) && typeof e?.at === 'string' && !Number.isNaN(Date.parse(e.at)),
    );
    return ok ? (list as Entered[]) : [];
  } catch {
    return [];
  }
}

const nextDecisionId = (record: readonly DecisionOnRecord[]): string => {
  const taken = new Set(record.map((d) => d.id));
  let n = 1;
  while (taken.has(`NEW-${n}`)) n++;
  return `NEW-${n}`;
};

export class CourtSession {
  private state: CourtState;
  private readonly listeners = new Set<() => void>();
  private messages: string[] = [];
  private count = 0;
  /** The stored text this tab last read or wrote. */
  private seen: string | null = null;

  constructor(
    private readonly store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = null,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.state = { record: SAMPLE, rulings: [], changes: [] };
    this.catchUp();
  }

  /** Take in what another tab has put on the record since this one last looked. */
  catchUp(): void {
    let raw: string | null;
    try {
      raw = this.store?.getItem(STORE_KEY) ?? null;
    } catch {
      return; // Storage can be blocked: the visit then keeps the record it has.
    }
    if (raw === this.seen) return;
    this.seen = raw;
    this.state = { ...this.state, record: SAMPLE, changes: [] };
    for (const e of parseStored(raw)) {
      try {
        const record = this.changed(e.change, new Date(e.at));
        this.state = { ...this.state, record, changes: [...this.state.changes, e] };
      } catch {
        // A change the record no longer takes is left out; the rest still stand.
      }
    }
    this.set({});
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly snapshot = (): CourtState => this.state;

  private set(next: Partial<CourtState>): void {
    this.state = { ...this.state, ...next };
    for (const l of this.listeners) l();
  }

  now(): Date {
    return this.clock();
  }

  /** The decisions in force today. */
  standing(): DecisionOnRecord[] {
    const at = this.clock().toISOString();
    return this.state.record.filter((d) => inForce(d, at));
  }

  /** Something the visitor typed into the chat. Only these words count as theirs. */
  hear(message: string): void {
    this.messages = [...this.messages.slice(-19), message];
  }

  /**
   * Rule on a plan and put the ruling on the docket. A plan an agent passes in
   * counts as the visitor's only when they typed it, and then their whole message
   * is ruled on, so an agent cannot leave out the sentence that conflicts. Under
   * rules an agent passes in, the most it can do is ask for a person.
   */
  async rule(
    hearing: Omit<Hearing, 'speaker'> & { speaker?: Hearing['speaker'] },
    rules?: readonly DecisionOnRecord[],
  ): Promise<Filed> {
    const typed = hearing.speaker || rules ? null : messageSaying(hearing.plan, this.messages);
    const speaker = hearing.speaker ?? (typed === null ? 'agent' : 'visitor');
    const plan = typed ?? hearing.plan;
    const at = this.clock();
    const ruling = await ruleOnPlan(rules ?? this.state.record, { ...hearing, plan, speaker }, at);
    const filed: Filed = {
      id: `R-${++this.count}`,
      at: at.toISOString(),
      plan: ruling.own.text,
      plainPlan: ruling.restated?.text ?? null,
      ruling,
      on: this.state.changes,
      since: null,
    };
    // A ruling under someone's own rules is not one this record can change later.
    if (!rules) this.set({ rulings: [filed, ...this.state.rulings].slice(0, MAX_RULINGS) });
    return filed;
  }

  private amendment(change: Change): Amendment {
    if (change.kind === 'withdraw') return change;
    if (change.kind === 'replace') {
      const { text } = safeDecision({ id: change.id, text: change.text.trim(), source: 'manual' });
      return { kind: 'amend', id: change.id, text };
    }
    return {
      kind: 'add',
      decision: safeDecision({
        id: nextDecisionId(this.state.record),
        text: change.text.trim(),
        source: 'manual',
      }),
    };
  }

  private changed(change: Change | Own, at: Date): DecisionOnRecord[] {
    if (change.kind === 'own') return asRecord(change.rules.map((text) => ({ text })));
    return amendRecord(this.state.record, this.amendment(change), at);
  }

  /** Why the record would not take a change, or null when it would. Changes nothing. */
  refusal(change: Change): Refusal | null {
    if (this.state.changes.length >= MAX_CHANGES)
      return { ok: false, reason: 'This browser holds as many changes as it can. Start the record again.' };
    if (change.kind !== 'withdraw') {
      const text = change.text.trim();
      if (!text) return { ok: false, field: 'text', reason: 'Write the decision first.' };
      if (text.length > MAX_DECISION)
        return {
          ok: false,
          field: 'text',
          reason: `Keep a decision under ${MAX_DECISION} characters. This one has ${text.length}.`,
        };
      if (readsLikeOrders(text))
        return {
          ok: false,
          field: 'text',
          reason: 'This reads like orders to an agent, not like a decision, so it cannot go on the record.',
        };
      if (this.standing().some((d) => d.text === text))
        return { ok: false, field: 'text', reason: 'This decision is already on the record.' };
    }
    try {
      this.changed(change, this.clock());
      return null;
    } catch (e) {
      return { ok: false, field: 'id', reason: e instanceof Error ? e.message : 'The record refused it.' };
    }
  }

  /** The decision a change would end, as it stands now. */
  ends(change: Change): DecisionOnRecord | null {
    return change.kind === 'add' ? null : (this.standing().find((d) => d.id === change.id) ?? null);
  }

  /** The words the record would keep: personal details are taken out. */
  asStored(text: string): string {
    return safeDecision({ id: 'NEW', text: text.trim(), source: 'manual' }).text;
  }

  /** Whether a plan can be held against these words at all. */
  async canRead(text: string): Promise<boolean> {
    return readable(safeDecision({ id: 'NEW', text, source: 'manual' }));
  }

  /** Which rulings a change would turn: the recorded ones and those made in this visit. Changes nothing. */
  async flips(change: Change): Promise<Flip[]> {
    const at = this.clock();
    return this.retried(this.changed(change, at), at);
  }

  private async retried(next: DecisionOnRecord[], at: Date): Promise<Flip[]> {
    const edited = changedIds(this.state.record, next);
    const flips: Flip[] = [];
    const retry = async (id: string, past: PastRuling) => {
      const r = await retryCase(past, edited, next, at);
      if (r.verdict === past.verdict) return;
      const read = new Set(past.record.map((d) => d.id));
      flips.push({
        ruling: id,
        plan: past.plan,
        from: past.verdict,
        to: r.verdict,
        because: r.because,
        readIt: r.because.some((x) => read.has(x)),
      });
    };
    // A recorded ruling is compared with what it comes to today, not with what it
    // was before this visit's earlier changes.
    const earlier = changedIds(SAMPLE, this.state.record);
    // Those rulings were made on the sample record, so they say nothing of the visitor's own rules.
    for (const d of this.isOwn() ? [] : RECORDED) {
      const past: PastRuling = {
        author: d.author,
        plan: d.planText,
        verdict: d.verdict,
        vocabulary: 'team',
        but_for: d.butFor,
        as_of: at.toISOString(),
        record: [...new Set([...d.retrieved.map((r) => r.decisionId), ...earlier])].map((id) => ({ id })),
      };
      const today = earlier.size
        ? (await retryCase(past, earlier, this.state.record, at)).verdict
        : d.verdict;
      await retry(d.planId, { ...past, verdict: today, ...(today === d.verdict ? {} : { but_for: null }) });
    }
    for (const f of this.state.rulings) {
      // Only words that could carry a verdict are tried again; an agent's never could.
      if (f.ruling.speaker === 'agent') continue;
      await retry(f.id, {
        author: 'you',
        plan: f.plan,
        verdict: f.since?.verdict ?? f.ruling.own.verdict,
        vocabulary: 'team',
        but_for: null,
        as_of: at.toISOString(),
        record: this.state.record.map((d) => ({ id: d.id })),
      });
    }
    return flips;
  }

  /** Put a change on the record. The visitor has confirmed it by now. */
  async enter(change: Change): Promise<{ ok: true; id: string; flips: Flip[] } | Refusal> {
    this.catchUp();
    const refused = this.refusal(change);
    if (refused) return refused;
    const at = this.clock();
    const next = this.changed(change, at);
    const flips = await this.retried(next, at);
    const before = new Set(this.state.record.map((d) => d.id));
    const id = change.kind === 'withdraw' ? change.id : next.find((d) => !before.has(d.id))!.id;
    const turned = new Map(flips.map((f) => [f.ruling, f]));
    const changes = [...this.state.changes, { change, at: at.toISOString() }];
    this.set({
      record: next,
      changes,
      rulings: this.state.rulings.map((r) => {
        const f = turned.get(r.id);
        return f
          ? {
              ...r,
              since: f.to === r.ruling.own.verdict ? null : { verdict: f.to, because: f.because },
            }
          : r;
      }),
    });
    this.save(changes);
    return { ok: true, id, flips };
  }

  /** The rules and decisions the visitor put in, which are theirs and not public. */
  typedRules(): string[] {
    return this.state.changes.flatMap(({ change: c }) =>
      c.kind === 'own' ? c.rules : c.kind === 'withdraw' ? [] : [c.text],
    );
  }

  /** Whether the visitor's own rules have replaced the sample record. */
  isOwn(): boolean {
    return this.state.changes[0]?.change.kind === 'own';
  }

  /** Rule by the visitor's own rules instead of the sample record. Returns the ones that cannot stop a plan. */
  async bringOwn(lines: readonly string[]): Promise<{ ok: true; count: number; unread: string[] } | Refusal> {
    const rules = [...new Set(lines.map((l) => l.trim()).filter(Boolean))];
    const no = (reason: string): Refusal => ({ ok: false, field: 'text', reason });
    if (!rules.length) return no('Write at least one rule first, each on its own line.');
    if (rules.length > MAX_RULES) return no(`Bring ${MAX_RULES} rules at most. These are ${rules.length}.`);
    const long = rules.find((r) => r.length > MAX_DECISION);
    if (long)
      return no(`Keep each rule under ${MAX_DECISION} characters. “${long.slice(0, 40)}…” is longer.`);
    const orders = rules.find((r) => readsLikeOrders(r));
    if (orders) return no(`“${orders.slice(0, 80)}” reads like orders to an agent, not like a rule.`);
    const entry: Entered = { change: { kind: 'own', rules }, at: this.clock().toISOString() };
    const record = this.changed(entry.change, new Date(entry.at));
    const unread: string[] = [];
    for (const d of record) if (!(await readable(d))) unread.push(d.text);
    this.set({ record, rulings: [], changes: [entry] });
    this.save([entry]);
    return { ok: true, count: record.length, unread };
  }

  /** Back to the sample record. Only the page offers this; no agent can. */
  startAgain(): void {
    this.set({ record: SAMPLE, rulings: [], changes: [] });
    this.save([]);
  }

  private save(changes: Entered[]): void {
    try {
      const raw = changes.length ? JSON.stringify(changes) : null;
      if (raw === null) this.store?.removeItem(STORE_KEY);
      else this.store?.setItem(STORE_KEY, raw);
      this.seen = raw;
    } catch {
      // A full or blocked store costs the next visit its changes, never this one.
    }
  }
}

const browserStore = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** The one session the page and its agents share. */
export const session = new CourtSession(browserStore());
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === STORE_KEY || e.key === null) session.catchUp();
  });
