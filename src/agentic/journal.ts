/**
 * What a site's agents did, as a file that can be put on trial later. An action
 * keeps its plan, the rules in force and the receipt, so anyone can work the
 * ruling out again. A message keeps where it went and what kinds of private
 * thing were in it, never its words.
 */
import type { PlanVerdict } from '../core/planCheck';
import { MAX_DECISION, MAX_RULES } from './actions';
import type { OwnRule } from './court';
import { MAX_LINK, pack } from './pack';

export type Answer = 'agreed' | 'declined' | 'refused' | 'not run' | 'passed';
export interface ActionEntry {
  kind: 'action';
  at: string;
  action: string;
  plan: string;
  /** Which of the journal's rule sets was in force. */
  rules: number;
  verdict: PlanVerdict;
  receipt: string;
  answer: Answer;
}
export interface MessageEntry {
  kind: 'message';
  at: string;
  to: string;
  length: number;
  found: string[];
  answer: Answer;
}
export interface JournalFile {
  journal: 1;
  site: string;
  rules: OwnRule[][];
  entries: Array<ActionEntry | MessageEntry>;
  /** How many entries were too long to keep. */
  leftOut: number;
}

export const MAX_ENTRIES = 300;
/** What a journal may hold: the reader refuses more, so the writer leaves it out. */
export const LIMITS = {
  site: 300,
  action: 100,
  plan: 4000,
  ruleId: 80,
  rule: MAX_DECISION * 2,
  rules: MAX_RULES,
};

export class Journal {
  private readonly file: JournalFile;

  constructor(
    site: string,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.file = { journal: 1, site: site.slice(0, LIMITS.site), rules: [], entries: [], leftOut: 0 };
  }

  private add(entry: ActionEntry | MessageEntry): void {
    // The newest are kept: a journal is read for what happened lately.
    if (this.file.entries.length >= MAX_ENTRIES) this.file.entries.shift();
    this.file.entries.push(entry);
  }

  action(rules: readonly OwnRule[], e: Omit<ActionEntry, 'kind' | 'at' | 'rules'>): void {
    const fits =
      e.action.length <= LIMITS.action &&
      e.plan.length <= LIMITS.plan &&
      rules.length <= LIMITS.rules &&
      rules.every((r) => r.text.length <= LIMITS.rule && (r.id?.length ?? 0) <= LIMITS.ruleId);
    if (!fits) {
      this.file.leftOut++;
      return;
    }
    const own = rules.map(({ id, text }) => ({ ...(id ? { id } : {}), text }));
    const key = JSON.stringify(own);
    let at = this.file.rules.findIndex((r) => JSON.stringify(r) === key);
    if (at < 0) at = this.file.rules.push(own) - 1;
    this.add({ kind: 'action', at: this.clock().toISOString(), ...e, rules: at });
  }

  /** Leave out the rule sets that only dropped entries used. */
  private tidy(): void {
    const used = [...new Set(this.file.entries.flatMap((e) => (e.kind === 'action' ? [e.rules] : [])))];
    this.file.rules = used.map((i) => this.file.rules[i]!);
    for (const e of this.file.entries) if (e.kind === 'action') e.rules = used.indexOf(e.rules);
  }

  message(e: Omit<MessageEntry, 'kind' | 'at'>): void {
    this.add({ kind: 'message', at: this.clock().toISOString(), ...e });
  }

  read(): JournalFile {
    this.tidy();
    return structuredClone(this.file);
  }

  /** A link that opens this journal in a court, or null when it is too long for one: save the file instead. */
  link(court: string): string | null {
    const text = pack(JSON.stringify(this.read()));
    return text.length > MAX_LINK ? null : `${court.split('#')[0]}#/app/court?journal=${text}`;
  }
}
