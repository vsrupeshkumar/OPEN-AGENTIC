/**
 * The court an agent asks before it acts.
 *
 * Agents read and restate; this code rules. A language model is good at saying
 * a loose plan plainly and bad at being held to its own reading, so its words
 * carry less weight than the ones a person or a calling site wrote:
 *
 *   STOP and CLEAR are only ever given on the plan's own words.
 *   A restatement can do one thing: ask for a person (REVIEW).
 *
 * Browser-safe and stateless. The page, the bridge other sites call and the
 * gate other sites copy all rule through this one file.
 */
import { buildPlanEvidence, type PlanCheckResult, type PlanVerdict } from '../core/planCheck';
import { normalizeEvidence } from '../core/normalizer';
import { readFrames, tokens } from '../core/clauses';
import { wayThrough, type WayThrough } from '../core/wayThrough';
import { tryPlan } from '../meko/caseFile';
import {
  TENANT,
  WITHHELD,
  evidenceOf,
  inForce,
  readsLikeOrders,
  safeDecision,
  type DecisionOnRecord,
} from '../meko/record';

/** Who wrote the words of a plan: the visitor, the site that calls the court, or one of the court's agents. */
export type Speaker = 'visitor' | 'caller' | 'agent';

export interface Trialled {
  /** The words ruled on, after hidden characters and personal data are taken out. */
  text: string;
  verdict: PlanVerdict;
  receipt: string;
  result: PlanCheckResult;
}

export interface Ruling {
  verdict: PlanVerdict;
  speaker: Speaker;
  own: Trialled;
  /** The same plan in an agent's plainer words, when one was given. */
  restated: Trialled | null;
  /** For a plan the engine could not judge: decisions that share its words, closest first. */
  near: DecisionOnRecord[];
  /** The plan with the record's words in it, already ruled on. Null unless it was stopped. */
  way: WayThrough | null;
  /** Signs that the plan tries to give an agent orders. */
  flags: string[];
  /** Rules in force that the engine found nothing to hold a plan against in. */
  unreadRules: string[];
  decisions: number;
}

/** All an agent's words can do to a verdict: ask for a person, or nothing. */
const lead = (v: PlanVerdict | null): boolean => v === 'STOP' || v === 'REVIEW';

/** The verdict, from the plan's words and an agent's restatement of them. */
export function weigh(own: PlanVerdict, restated: PlanVerdict | null, speaker: Speaker): PlanVerdict {
  if (speaker === 'agent') return lead(own) || lead(restated) ? 'REVIEW' : 'UNCHECKED';
  return own !== 'STOP' && lead(restated) ? 'REVIEW' : own;
}

/** Whether the engine can hold a plan against this rule at all. */
export async function readable(d: DecisionOnRecord): Promise<boolean> {
  return normalizeEvidence(await evidenceOf(d)).length > 0 || readFrames(d.text, 'rule').length > 0;
}

const standing = (record: readonly DecisionOnRecord[], now: Date): DecisionOnRecord[] =>
  record.filter((d) => inForce(d, now.toISOString()));

/** Decisions that share words with some text, closest first. Restricted ones are never shown. */
export function related(
  record: readonly DecisionOnRecord[],
  text: string,
  limit: number,
  least = 1,
): DecisionOnRecord[] {
  const asked = tokens(text);
  return record
    .filter((d) => !d.restricted)
    .map((d) => ({ d, shared: [...tokens(`${d.id} ${d.text}`)].filter((w) => asked.has(w)).length }))
    .filter((x) => x.shared >= least)
    .sort((a, b) => b.shared - a.shared)
    .slice(0, limit)
    .map((x) => x.d);
}

export interface Hearing {
  plan: string;
  /** The same plan in plain sentences, written by an agent. */
  plainPlan?: string;
  speaker: Speaker;
}

export async function ruleOnPlan(
  record: readonly DecisionOnRecord[],
  hearing: Hearing,
  now: Date,
): Promise<Ruling> {
  const at = now.toISOString();
  const inUse = standing(record, now);
  const evidence = await Promise.all(inUse.map(evidenceOf));
  const flags: string[] = [];
  const trial = async (text: string): Promise<Trialled> => {
    const built = await buildPlanEvidence(TENANT, hearing.speaker, text, at);
    flags.push(...built.injectionFlags);
    const { result, receipt } = await tryPlan({ plan: built.evidence, record: evidence, now });
    return { text: built.evidence.extractedText, verdict: result.verdict, receipt, result };
  };
  const own = await trial(hearing.plan);
  const plain = hearing.plainPlan?.trim();
  const restated = plain ? await trial(plain) : null;
  const verdict = weigh(own.verdict, restated?.verdict ?? null, hearing.speaker);
  const way =
    own.verdict === 'STOP'
      ? wayThrough({
          tenantId: TENANT,
          plan: (await buildPlanEvidence(TENANT, hearing.speaker, hearing.plan, at)).evidence,
          record: evidence,
          now,
        })
      : null;
  const unreadRules: string[] = [];
  for (const d of inUse) if (!d.restricted && !(await readable(d))) unreadRules.push(d.id);
  return {
    verdict,
    speaker: hearing.speaker,
    own,
    restated,
    near: verdict === 'UNCHECKED' ? related(inUse, `${hearing.plan} ${plain ?? ''}`, 3, 2) : [],
    way,
    flags: [...new Set(flags)],
    unreadRules,
    decisions: inUse.length,
  };
}

/** Someone's words for an agent or a page to show. Words that read like orders are withheld. */
export const shown = (text: string): string =>
  readsLikeOrders(text) ? WITHHELD : text.replace(/\s+/g, ' ').trim();

const quote = (text: string): string => `“${shown(text)}”`;

/** The trial whose quotes explain the verdict. */
export const basis = (r: Ruling): Trialled =>
  r.verdict === 'REVIEW' && r.restated && !lead(r.own.verdict) ? r.restated : r.own;

/** Whether the verdict rests on words an agent wrote. */
export const onAgentWords = (r: Ruling): boolean => r.speaker === 'agent' || basis(r) === r.restated;

const WHOSE: Record<Speaker, string> = {
  visitor: 'Your plan',
  caller: 'The plan',
  agent: 'The plan, as an agent worded it,',
};

/** The ruling in plain sentences. Written by code, so no model has to say what the verdict was. */
export function rulingWords(r: Ruling): string {
  const b = basis(r);
  const whose = b === r.restated ? WHOSE.agent : WHOSE[r.speaker];
  const c = b.result.conflicts[0];
  const clash = c
    ? `${whose} says ${quote(c.planQuote)} ${c.decisionEvidenceId} says ${quote(c.decisionQuote)}`
    : '';
  if (r.verdict === 'STOP') return `Stop. ${clash}`;
  if (r.verdict === 'REVIEW') {
    if (onAgentWords(r) && c)
      return `Review. ${clash} The first quote is an agent’s wording, so a person has to say whether it is what the plan means.`;
    if (c) return `Review. ${clash} A person has to decide.`;
    const d = b.result.disputes[0];
    return d
      ? `Review. The record disagrees with itself here: ${d.evidenceIds[0]} says ${quote(d.quotes[0])} and ${d.evidenceIds[1]} says ${quote(d.quotes[1])}`
      : 'Review. A person has to decide.';
  }
  if (r.verdict === 'CLEAR') {
    const f = r.own.result.followed[0];
    return `Clear. Every sentence was checked and nothing conflicts.${f ? ` ${f.decisionEvidenceId} says ${quote(f.decisionQuote)}` : ''}`;
  }
  if (r.speaker === 'agent')
    return 'Not checked. These are an agent’s words and not the plan’s own, so they cannot be cleared. That is not a pass.';
  if (r.restated?.verdict === 'CLEAR')
    return `Not checked as written. In the words ${quote(r.restated.text)} it would be clear, if that is what the plan means. That is not a pass.`;
  return `${r.own.result.summary.replace(/ That is not a pass\.$/, '')} That is not a pass.`;
}

/** Sentences of the plan nothing on record speaks to, or that could not be read. */
export const notCovered = (t: Trialled): string[] => [
  ...new Set([...t.result.unchecked, ...t.result.unread]),
];

const plainText = (s: string): string =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[`*]/g, '')
    .replace(/[“”„«»"]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/**
 * The newest message in which the visitor typed these words, in whole
 * sentences. A model that drops "do not" from the front of a sentence, or that
 * tidies one up, has written its own plan. Words after a colon or in quotation
 * marks do not count: "never do this: ..." says the opposite of what follows.
 */
export function messageSaying(plan: string, messages: readonly string[]): string | null {
  // A line break ends a sentence as surely as a full stop does.
  const lines = (s: string) => plainText(s.trim().replace(/\n+/g, ' ¶ '));
  const sought = lines(plan)
    .replace(/[.!?;,¶\s]+$/, '')
    .replace(/^[¶\s]+/, '');
  if (!sought) return null;
  const found = [...messages].reverse().find((m) => {
    const said = lines(m);
    for (let i = said.indexOf(sought); i !== -1; i = said.indexOf(sought, i + 1)) {
      const before = said.slice(0, i).trimEnd();
      const after = said.slice(i + sought.length).trimStart();
      if ((before === '' || /[.!?;¶]$/.test(before)) && (after === '' || /^[.!?;¶]/.test(after))) return true;
    }
    return false;
  });
  return found ?? null;
}

export interface OwnRule {
  id?: string | undefined;
  text: string;
}

/** Rules a caller brings, as decisions on a record of their own. */
export function asRecord(rules: readonly OwnRule[]): DecisionOnRecord[] {
  const taken = new Set<string>();
  return rules.map((r, i) => {
    const wanted = r.id?.trim() ?? '';
    const id = /^[A-Za-z0-9_.:-]{1,80}$/.test(wanted) && !taken.has(wanted) ? wanted : `RULE-${i + 1}`;
    if (taken.has(id)) throw new Error(`Two rules are both called ${id}. Give each its own id.`);
    taken.add(id);
    return safeDecision({ id, text: r.text, source: 'manual' });
  });
}
