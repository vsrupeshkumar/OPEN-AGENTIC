/**
 * A sentence of policy, read into the parts of a rule: what it is about, the
 * amount, what it asks for, when, except when, and from and until which day.
 *
 * No model. It reads the ways such sentences are usually put, and asks about
 * everything else: a vague amount, a mixed "and" and "or", a word that points at
 * something not named. A reading is a draft. It never stops a release until a
 * person has agreed to it (`confirmed` in the rule).
 */
import type { RuleSpec, ValueSpec } from './model';

export type LimitUnit = 'USD' | 'EUR' | 'GBP' | 'ms' | 'bytes' | '%' | 'count';
export interface Limit {
  op: '>' | '>=' | '<' | '<=';
  amount: number;
  unit: LimitUnit;
}
export interface Span {
  part: 'subject' | 'limit' | 'demand' | 'when' | 'unless' | 'from' | 'until';
  text: string;
  /** Where it stands in the sentence, when it stands there word for word. */
  start: number;
  end: number;
}
export interface Policy {
  subject: string;
  /** For something that sets a rule off, the side that sets it off. For a bound, the side that is allowed. */
  limit: Limit | null;
  demand: { kind: 'approval' | 'bound' | 'forbidden' | 'required' | 'none'; who?: string };
  when: string[];
  unless: string[];
  /** How the exceptions are joined or, without any, the conditions. */
  join: 'and' | 'or' | null;
  /** The first day it holds, and the day it is said to last until. */
  from: string | null;
  until: string | null;
  spans: Span[];
  /** Words of the sentence that the rule does not use, for whoever agrees to it. */
  unused: string[];
}
export type Reading = { ok: true; policy: Policy } | { ok: false; ask: string };

class Ask extends Error {}

const WORDS: Record<string, number> = Object.fromEntries(
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'
    .split(' ')
    .map((w, i) => [w, i]),
);
Object.assign(WORDS, { thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90 });
const NUM = String.raw`(?:\d[\d,]*(?:\.\d+)?|${Object.keys(WORDS).join('|')})`;
const TIME: Record<string, number> = {
  ms: 1,
  millisecond: 1,
  s: 1000,
  sec: 1000,
  second: 1000,
  min: 60_000,
  minute: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
};
const SIZE: Record<string, number> = {
  b: 1,
  byte: 1,
  kb: 1000,
  kilobyte: 1000,
  mb: 1e6,
  megabyte: 1e6,
  gb: 1e9,
  gigabyte: 1e9,
  tb: 1e12,
  terabyte: 1e12,
  kib: 1024,
  mib: 1024 ** 2,
  gib: 1024 ** 3,
  tib: 1024 ** 4,
};
const MONEY: Record<string, LimitUnit> = {
  $: 'USD',
  usd: 'USD',
  dollar: 'USD',
  '€': 'EUR',
  eur: 'EUR',
  euro: 'EUR',
  '£': 'GBP',
  gbp: 'GBP',
  pound: 'GBP',
};
const TIMES: Record<string, number> = {
  k: 1000,
  thousand: 1000,
  m: 1e6,
  million: 1e6,
  bn: 1e9,
  billion: 1e9,
};
const QUANTITY = String.raw`(?:(?:US)?[$€£]\s?|(?:USD|EUR|GBP)\s)?${NUM}(?:\s?(?:k|m|bn|thousand|million|billion)\b(?!\w))?(?:\s?(?:%|percent\b|per\s?cent\b)|[\s-]?(?:calendar\s)?[A-Za-z]+\b)?`;

/** An amount and how many characters of the text it took. */
function quantity(s: string): { amount: number; unit: LimitUnit; length: number; noun?: string } | null {
  const m = new RegExp(
    String.raw`^((?:US)?[$€£]|(?:USD|EUR|GBP)\s)?\s?(${NUM})(?:\s?(k|m|bn|thousand|million|billion)\b)?(\s?(?:%|percent\b|per\s?cent\b)|[\s-]?(?:calendar\s)?[A-Za-z]+\b)?`,
    'i',
  ).exec(s);
  if (!m) return null;
  const n = WORDS[m[2]!.toLowerCase()] ?? Number(m[2]!.replaceAll(',', ''));
  if (!Number.isFinite(n)) return null;
  const sign = m[1]
    ?.trim()
    .replace(/^US(?=\$)/i, '')
    .toLowerCase();
  const word = (m[4] ?? '').replace(/^[\s-]+|calendar\s/gi, '').toLowerCase();
  const one = word.length > 2 ? word.replace(/s$/, '') : word;
  // "5m" is five million with a currency, and five minutes nowhere: it is not guessed at.
  const times = m[3]?.toLowerCase();
  const isMoney = sign ?? MONEY[one];
  if (times === 'm' && !isMoney) throw new Ask(`Does ${m[2]}${m[3]} mean minutes or millions?`);
  const amount = (factor: number) => Number((n * (TIMES[times ?? ''] ?? 1) * factor).toPrecision(15));
  const bare = m[0].length - (m[4]?.length ?? 0);
  if (sign) return { amount: amount(1), unit: MONEY[sign]!, length: MONEY[one] ? m[0].length : bare };
  if (MONEY[one]) return { amount: amount(1), unit: MONEY[one], length: m[0].length };
  if (/^(?:%|per ?cent)$/.test(word)) return { amount: amount(1), unit: '%', length: m[0].length };
  if (Object.hasOwn(TIME, one)) return { amount: amount(TIME[one]!), unit: 'ms', length: m[0].length };
  if (Object.hasOwn(SIZE, one)) return { amount: amount(SIZE[one]!), unit: 'bytes', length: m[0].length };
  if (/^(?:month|quarter|year)$/.test(one)) throw new Ask(`How many days is ${m[0].trim()}?`);
  if (/^(?:business|working|weekday)$/.test(one)) throw new Ask('Which days count as business days?');
  if (!Number.isInteger(amount(1))) throw new Ask(`What is ${m[2]!.trim()} counted in?`);
  return { amount: amount(1), unit: 'count', length: bare, ...(word ? { noun: word } : {}) };
}

/** Ways to say which side of an amount. The longest come first. */
const SIDES: Array<[Limit['op'], string]> = [
  [
    '<=',
    String.raw`(?:no|not) (?:more|longer|greater|larger|higher|later|older|bigger) than|at (?:most|maximum)|up to|a maximum of|maximum of|not exceed(?:ing)?|never exceed|(?:not|never) (?:go|be|run|rise|grow) (?:above|over|beyond)|capped at|limited to|within`,
  ],
  [
    '>=',
    String.raw`(?:no|not) (?:less|fewer|shorter|lower|smaller) than|at least|a minimum of|minimum of|not (?:fall|drop|go|be) (?:below|under)|never (?:fall|drop|go|be) (?:below|under)`,
  ],
  [
    '>',
    String.raw`(?:more|greater|larger|higher|longer|bigger|older) than|in excess of|exceed(?:s|ing)?|above|over|beyond|past`,
  ],
  ['<', String.raw`(?:less|fewer|smaller|lower|shorter|younger) than|below|under`],
];
const AFTER: Array<[Limit['op'], RegExp]> = [
  [
    '>=',
    /^,?\s*(?:or (?:more|above|over|higher|greater|longer|larger)|and (?:above|over|up|more)|upwards?|minimum|at (?:the )?(?:least|minimum))\b/i,
  ],
  [
    '<=',
    /^,?\s*(?:or (?:less|below|under|lower|fewer|shorter|smaller)|and (?:below|under|less)|at (?:the )?most|maximum|max|tops)\b/i,
  ],
];
interface Found extends Limit {
  text: string;
  index: number;
  noun?: string;
}
function limitsIn(s: string): Found[] {
  const out: Found[] = [];
  const taken: Array<[number, number]> = [];
  const free = (a: number, b: number) => taken.every(([x, y]) => b <= x || a >= y);
  for (const [op, words] of SIDES)
    for (const m of s.matchAll(
      new RegExp(String.raw`\b(?:${words})\s+(?:a (?:total|value) of\s+)?(?=${QUANTITY})`, 'gi'),
    )) {
      const q = quantity(s.slice(m.index + m[0].length));
      const end = m.index + m[0].length + (q?.length ?? 0);
      if (!q || !free(m.index, end)) continue;
      taken.push([m.index, end]);
      out.push({
        op,
        amount: q.amount,
        unit: q.unit,
        text: s.slice(m.index, end),
        index: m.index,
        ...(q.noun ? { noun: q.noun } : {}),
      });
    }
  for (const m of s.matchAll(new RegExp(String.raw`(?<![\w$€£.,-])(?=${QUANTITY})`, 'gi'))) {
    const at = m.index;
    if (!/^(?:US[$]|USD|EUR|GBP|[$€£\d]|[a-z]+)/i.test(s.slice(at))) continue;
    const q = quantity(s.slice(at));
    if (!q || !free(at, at + q.length)) continue;
    const side = AFTER.map(([op, re]) => [op, re.exec(s.slice(at + q.length))] as const).find(([, x]) => x);
    // "of $10,000 or more" takes its "of" along.
    const lead = /\b(?:of|worth|for|from)\s+$/i.exec(s.slice(0, at))?.[0] ?? '';
    if (side) {
      const end = at + q.length + side[1]![0].length;
      taken.push([at, end]);
      out.push({
        op: side[0],
        amount: q.amount,
        unit: q.unit,
        text: s.slice(at - lead.length, end),
        index: at - lead.length,
      });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

const MONTHS = 'january february march april may june july august september october november december'.split(
  ' ',
);
const MONTH = `(?:${MONTHS.map((m) => `${m.slice(0, 3)}(?:${m.slice(3)})?`).join('|')}|sept)`;
const DATE = String.raw`(?:\d{4}-\d{2}-\d{2}|(?:the )?\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH}\.?,? \d{4}|${MONTH}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4})`;
function dateOf(s: string): string {
  const iso = /^\d{4}-\d{2}-\d{2}$/.exec(s)?.[0];
  const month = MONTHS.findIndex((m) => new RegExp(`\\b${m.slice(0, 3)}`, 'i').test(s)) + 1;
  const [year, day] = [/\b\d{4}\b/.exec(s)?.[0], /\b(\d{1,2})(?:st|nd|rd|th)?\b(?!\d)/.exec(s)?.[1]];
  const out = iso ?? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const t = new Date(`${out}T00:00:00Z`);
  if (Number.isNaN(t.getTime()) || !t.toISOString().startsWith(out))
    throw new Ask(`There is no such day as ${s}.`);
  return out;
}

const VAGUE =
  /\b(?:usually|normally|generally|typically|ideally|probably|often|sometimes|occasionally|preferabl[ey]|reasonabl[ey]|appropriate(?:ly)?|adequate(?:ly)?|sufficient(?:ly)?|excessive(?:ly)?|significant(?:ly)?|substantial(?:ly)?|large|big|huge|small|tiny|high-value|low-value|low-risk|high-risk|expensive|cheap|soon|quick(?:ly)?|prompt(?:ly)?|timely|regular(?:ly)?|periodic(?:ally)?|frequent(?:ly)?|a (?:while|few|couple|lot)|several|many|around|roughly|approximately|about (?=[$€£\d])|or so|as (?:needed|required|necessary)|(?:if|when|where|whenever|wherever) (?:possible|needed|necessary|appropriate|practical|feasible|relevant|applicable|required)|try to|aim to|as (?:much|soon|far|little) as|some ?one|somebody|(?:a )?certain|senior|important|unusual|sensible|careful(?:ly)?|too)\b/i;
const OPINION =
  /\b(?:I (?:think|believe|guess|feel|wonder|hope|would|wish)|we (?:think|believe|might|could|may want|discussed|talked|are (?:thinking|considering|planning))|maybe|perhaps|let's|in my (?:view|opinion)|seems?|apparently|would be (?:nice|good|great|better)|could be (?:nice|good|worth)|propos(?:e|es|ed|al)|suggest(?:s|ed)?|consider(?:ing)?|should we|thanks|thank you|please note)\b/i;
const PAST =
  /\b(?:last (?:week|month|quarter|year|night|sprint)|yesterday|ago|previously|formerly|used to|in the past|at the time|back then)\b/i;

const ROLE_END = String.raw`(?=$|[,.;:]|\s+(?:before|for|when|if|unless|on(?!-)|in|to|and then|prior|by|first|within|as)\b)`;
const APPROVAL = String.raw`(?:(?:prior |written |explicit |formal )?(?:approval|sign-?off|sign off|authori[sz]ation|permission|consent|review|clearance|blessing|go-ahead))s?`;
const APPROVED = String.raw`(?:pre-?)?(?:approved|signed off(?: on)?|authori[sz]ed|reviewed|cleared|okayed|green-?lit)`;
const APPROVE = String.raw`(?:approve|sign off on|sign off|authori[sz]e|review|clear|okay|green-?light)`;
const MUST = String.raw`(?:must(?: always)?|has to|have to|needs? to|shall|should(?: always)?|(?:is|are) (?:required|obliged) to)`;
const CANNOT = String.raw`(?:must not|must never|mustn't|may not|may never|cannot|can not|can't|can never|shall not|shall never|should not|shouldn't|should never|(?:is|are) not (?:allowed|permitted) to|(?:is|are) never (?:allowed |permitted )?to|(?:is|are) (?:forbidden|prohibited) (?:from|to)|never)`;

/** The parts of a list of conditions, and how they are joined. */
function conditions(s: string): { items: string[]; join: 'and' | 'or' | null } {
  const text = s.replace(/^[\s,]+|[\s,.;]+$/g, '').replace(/^(?:either|both)\s+/i, '');
  if (!text) return { items: [], join: null };
  const cuts = [
    ...text.matchAll(/\s*(?:,\s*(?:(and|or)\s+)?|\s(and|or)\s+)(?:(?:if|when|where|that|unless)\s+)?/gi),
  ];
  const parts: string[] = [];
  const joins = new Set<string>();
  let from = 0;
  let open = '';
  for (const c of cuts) {
    const [left, right] = [text.slice(from, c.index), text.slice(c.index + c[0].length)];
    // "finance and legal" is one thing with two names. "it is new and it ships" is two conditions.
    if (!clause(left) || !(clause(right.split(/,|\s(?:and|or)\s/i)[0]!) || tailOf(right))) {
      if (!(listed(text) && c[1] === undefined && c[2] === undefined) && !listed(text)) {
        open = c[0];
        continue;
      }
    }
    parts.push(left);
    const j = (c[1] ?? c[2])?.toLowerCase();
    if (j) joins.add(j);
    from = c.index + c[0].length;
  }
  void open;
  parts.push(text.slice(from));
  if (joins.size > 1) throw new Ask('It mixes “and” with “or”. Which belong together?');
  const items = parts.map((p) => p.trim()).filter(Boolean);
  return { items, join: items.length > 1 ? (([...joins][0] as 'and' | 'or' | undefined) ?? 'and') : null };
}
const VERB =
  /\b(?:is|are|was|were|has|have|had|does|do|did|can|will|must|contains?|includes?|touch(?:es)?|changes?|comes?|came|belongs?|exceeds?|needs?|requires?|uses?|runs?|ships?|drops?|adds?|removes?|affects?|fails?|passes|exists?|holds?|goes|leaves?|arrived?|involves?|handles?|stores?|carries|covers?|lives?|fix(?:es)?|modif(?:y|ies)|crosses|expires?|applies|agrees?|stays?|remains?|sits?|falls?|makes?|sends?|receives?|\w{3,}ed)\b/i;
const clause = (s: string): boolean => VERB.test(s) && /\S\s+\S/.test(s);
/** "… is new and under review": the second half leans on the first one's subject. */
const tailOf = (s: string): boolean =>
  /^(?:not|no longer|outside|under|above|over|below|within|in|on|from)\b/i.test(s);
/** A list of nouns, such as "refunds, credits and chargebacks": every one is an exception of its own. */
const listed = (s: string): boolean =>
  !VERB.test(s) && /,.*\b(?:and|or)\b|^\w+(?: \w+)? (?:and|or) \w+(?: \w+)?$/i.test(s);

const ARTICLE =
  /^(?:(?:all|any|every|each|the|an?|our|your|their|its|of|both|no|new and existing|such|these|those|only)\s+)+/i;
const PREPOSITION =
  /\s+(?:above|over|below|under|exceeding|of|for|to|from|in|on|at|with|without|by|into|through|during|between|that|which|who|whose|using|containing|worth|within|via|against|across|outside|inside|made|before|after|because|per|as)\b.*$/i;
const KEEP =
  /(?:ss|us|is|news|data|access|series|status|https|dns|aws|sms|gps|css|ios|kubernetes|analytics)$/i;
export function singular(s: string): string {
  const words = s.split(' ');
  const w = words.pop()!;
  const one = KEEP.test(w)
    ? w
    : /[^aeiou]ies$/.test(w)
      ? w.replace(/ies$/, 'y')
      : /(?:ch|sh|x|ss|zz|bonus|virus|campus|status)es$/.test(w)
        ? w.replace(/es$/, '')
        : /[a-z]s$/.test(w)
          ? w.replace(/s$/, '')
          : w;
  return [...words, one].join(' ');
}
/** The thing a sentence is about, out of the words before its verb or after "for". */
function subjectOf(s: string): string {
  let t = s
    .replace(/^[\s,]+|[\s,.;:]+$/g, '')
    // "Hiring a contractor" is about the contractor.
    .replace(/^\w+ing (?=(?:an?|the|any|all|every|each|new)\b)/i, '')
    .replace(ARTICLE, '')
    .replace(/^(?:directly )?(?:to|into|on|from|in|with) /i, '')
    .replace(ARTICLE, '');
  // "The length of a session" is about the length. "A maximum of" is not about anything.
  t = t.replace(PREPOSITION, '').replace(/,.*$/, '').trim().toLowerCase();
  if (!t) throw new Ask('What is this rule about?');
  if (
    /^(?:it|this|that|they|these|those|there|he|she|we|you|i|he or she|one|everything|anything|things?|stuff)$/.test(
      t,
    )
  )
    throw new Ask(`What does “${t}” stand for?`);
  if (t.split(' ').length > 6) throw new Ask('What is this rule about?');
  return singular(t);
}
function whoIs(s: string): string {
  const t = s
    .replace(/^[\s,]+|[\s,.;:]+$/g, '')
    .replace(ARTICLE, '')
    .trim()
    .toLowerCase();
  if (!t || t.split(' ').length > 6) throw new Ask('Who has to approve it?');
  if (/\bIT\b/.test(s) && t === 'it') return t;
  if (/^(?:extra|additional|further|another|separate|special|second|double|full|proper|final)$/.test(t))
    throw new Ask('Who has to approve it?');
  if (/^(?:it|them|us|him|her|me|someone|anyone|person|people|a person)$/.test(t))
    throw new Ask('Who has to approve it?');
  if (/\b(?:and|or)\b/.test(t) && /\band\b/.test(t) && /\bor\b/.test(t))
    throw new Ask('It mixes “and” with “or”. Who has to approve it?');
  return t;
}

type Demand = Policy['demand'];
interface Main {
  subject: string;
  demand: Demand;
  /** The words that ask for it. */
  words: string;
}
type Try = [RegExp, (m: RegExpExecArray) => Main | null];
const g = (m: RegExpExecArray, k: string): string => m.groups?.[k] ?? '';
const main = (s: string, demand: Demand, words: string): Main => ({ subject: subjectOf(s), demand, words });
const approval = (s: string, who: string, words: string): Main =>
  main(s, { kind: 'approval', who: whoIs(who) }, words);
const re = (s: string) => new RegExp(s, 'i');

/** Each way of putting it, the most particular first. `s` is the sentence with its amount, dates and conditions out. */
const WAYS: Try[] = [
  // Not without approval.
  [
    re(
      String.raw`^no (?<s>.+?) (?<w>(?:may|can|must|shall|should|will|is|are|gets?|goes)\b.*?\b(?:without|until|before)) (?<q>.+)$`,
    ),
    (m) => without(m),
  ],
  [re(String.raw`^(?<s>.+?) (?<w>${CANNOT}\b.*?\b(?:without|until|before)) (?<q>.+)$`), (m) => without(m)],
  [
    re(String.raw`^(?<w>(?:do not|don't|never) (?<v>\w+)) (?<s>.+?) (?:without|until|before) (?<q>.+)$`),
    (m) => without(m),
  ],
  // No approval needed.
  [
    re(
      String.raw`^(?<s>.+?) (?<w>(?:do|does|will) (?:not|no longer) (?:need|require)|(?:don't|doesn't|won't) (?:need|require)|no longer (?:needs?|requires?)|never (?:needs?|requires?)|(?:needs?|requires?) no)(?: \S+){0,6}? ${APPROVAL}\b`,
    ),
    (m) => main(g(m, 's'), { kind: 'none' }, g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<w>no (?:\S+ ){0,4}?${APPROVAL} (?:is|are) (?:needed|required|necessary)) (?:for|to|on|before) (?<s>.+)$`,
    ),
    (m) => main(object(g(m, 's')), { kind: 'none' }, g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?:\S+ ){0,4}?${APPROVAL}(?: (?:from|by|of) \S+(?: \S+){0,3}?)? (?<w>(?:is|are) (?:not|no longer) (?:needed|required|necessary)) (?:for|to|on|before) (?<s>.+)$`,
    ),
    (m) => main(object(g(m, 's')), { kind: 'none' }, g(m, 'w')),
  ],
  [
    re(String.raw`^(?<s>.+?) (?<w>(?:is|are) exempt from (?:\S+ ){0,4}?${APPROVAL})`),
    (m) => main(g(m, 's'), { kind: 'none' }, g(m, 'w')),
  ],
  [
    re(String.raw`^(?<s>.+?) (?<w>(?:can|may) (?:\S+ ){1,6}?without (?:\S+ ){0,4}?${APPROVAL})`),
    (m) => main(g(m, 's'), { kind: 'none' }, g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<s>.+?) (?<w>(?:is|are|can be|may be) (?:automatically approved|auto-?approved|pre-?approved|approved automatically))\b`,
    ),
    (m) => main(g(m, 's'), { kind: 'none' }, g(m, 'w')),
  ],
  [
    re(
      String.raw`^there is (?<w>no need) (?:for|to get|of) (?:\S+ ){0,4}?${APPROVAL} (?:for|on|to|before) (?<s>.+)$`,
    ),
    (m) => main(object(g(m, 's')), { kind: 'none' }, g(m, 'w')),
  ],
  // Who approves what.
  [
    re(
      String.raw`^(?<s>.+?) (?<w>(?:${MUST} (?:first )?be|(?:is|are) to be|(?:needs?|requires?) being) ${APPROVED} by) (?<q>.+?)${ROLE_END}`,
    ),
    (m) => approval(g(m, 's'), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<s>.+?) (?<w>(?:(?:must|shall|should|has to|have to|need to|needs to) (?:first )?(?:have|get|obtain|receive|carry)|needs?|requires?) (?:an? |the )?${APPROVAL} (?:from|by|of)) (?<q>.+?)${ROLE_END}`,
    ),
    (m) => approval(g(m, 's'), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<s>.+?) (?<w>(?:(?:must|shall|should|has to|have to|need to|needs to) (?:first )?(?:have|get|obtain|receive|carry)|needs?|requires?)) (?<q>(?:\S+ ){1,6}?)${APPROVAL}(?=$|[ ,.;])`,
    ),
    (m) =>
      /^(?:(?:an?|the|\S*(?:prior|written|explicit|formal))\s*)+$/i.test(g(m, 'q'))
        ? null
        : NUMBERED.test(g(m, 'q'))
          ? null
          : approval(g(m, 's'), g(m, 'q').replace(/(?:'s|’s|s’|s')\s*$/, ''), g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<s>.+?) (?<w>(?:goes|go|(?:must|has to|have to|needs? to|should) (?:go|be sent|be escalated|be submitted)|(?:is|are) (?:sent|escalated|submitted)) to) (?<q>.+?) for ${APPROVAL}`,
    ),
    (m) => approval(g(m, 's'), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?:the )?${APPROVAL} (?:of|from|by) (?<q>.+?) (?<w>(?:is|are) (?:needed|required|mandatory|necessary)) (?:for|to|on|before) (?<s>.+)$`,
    ),
    (m) => approval(object(g(m, 's')), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<q>.+?) ${APPROVAL} (?<w>(?:is|are) (?:needed|required|mandatory|necessary)) (?:for|to|on|before) (?<s>.+)$`,
    ),
    (m) => approval(object(g(m, 's')), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<w>(?:get|obtain|seek|ask for|request)) (?:the )?${APPROVAL} (?:of|from|by) (?<q>.+?) (?:before|for|prior to|on) (?<s>.+)$`,
    ),
    (m) => approval(object(g(m, 's')), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<w>(?:get|obtain|seek|ask for|request)) (?<q>.+?) ${APPROVAL} (?:before|for|prior to|on) (?<s>.+)$`,
    ),
    (m) => approval(object(g(m, 's')), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(String.raw`^only (?<q>.+?) (?<w>(?:may|can) ${APPROVE}) (?<s>.+)$`),
    (m) => approval(g(m, 's'), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(String.raw`^(?<q>.+?) (?<w>${MUST} (?:first )?${APPROVE}) (?<s>.+)$`),
    (m) => approval(g(m, 's'), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<s>.+?) (?<w>(?:is|are) subject to (?:the )?${APPROVAL} (?:by|from|of)) (?<q>.+?)${ROLE_END}`,
    ),
    (m) => approval(g(m, 's'), g(m, 'q'), g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<q>(?:the )?\S+(?: \S+){0,3}?) (?<w>approves|signs off on|authori[sz]es) (?<s>(?:all|every|each|any|new)\b.+)$`,
    ),
    (m) => approval(g(m, 's'), g(m, 'q'), g(m, 'w')),
  ],
  // Approval, but nobody named.
  [
    re(
      String.raw`(?:needs?|requires?|get|obtain|must have) (?:an? |the )?${APPROVAL}\b|must be (?:approved|signed off|authori[sz]ed)\b|${APPROVAL} (?:is|are) (?:needed|required)`,
    ),
    () => {
      throw new Ask('Who has to approve it?');
    },
  ],
  // Not allowed.
  [
    re(
      String.raw`^(?:it is |it's )?(?<w>(?:forbidden|prohibited|not (?:allowed|permitted))) to (?<v>\w+) (?<s>.+)$`,
    ),
    (m) => main(g(m, 's'), { kind: 'forbidden' }, g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<s>.+?) (?<w>(?:is|are) (?:strictly )?(?:forbidden|prohibited|banned|disallowed|not (?:allowed|permitted)|never (?:allowed|permitted))|(?:is|are) off[- ]limits)(?=$|[ ,.;])(?! (?:to|from)\b)`,
    ),
    (m) => main(g(m, 's'), { kind: 'forbidden' }, g(m, 'w')),
  ],
  [
    re(String.raw`^no (?<s>.+?) (?<w>(?:may|can|must|shall|should|(?:is|are) (?:allowed|permitted))\b)`),
    (m) => main(g(m, 's'), { kind: 'forbidden' }, `no … ${g(m, 'w')}`),
  ],
  [
    re(String.raw`^(?<w>(?:do not|don't|never)) (?:ever )?(?<v>\w+) (?<s>.+)$`),
    (m) => main(g(m, 's'), { kind: 'forbidden' }, g(m, 'w')),
  ],
  [re(String.raw`^(?<s>.+?) (?<w>${CANNOT})\b`), (m) => main(g(m, 's'), { kind: 'forbidden' }, g(m, 'w'))],
  [
    re(String.raw`^(?:no one|nobody) (?<w>(?:may|can|must|should|is allowed to)) (?<v>\w+) (?<s>.+)$`),
    (m) => main(g(m, 's'), { kind: 'forbidden' }, `nobody ${g(m, 'w')}`),
  ],
  // Has to be.
  [
    re(
      String.raw`^(?:it is |it's )?(?<w>(?:mandatory|required|obligatory|compulsory)) (?:for|that) (?<s>.+?) (?:to|must|be|is|are|uses?|has|have)\b`,
    ),
    (m) => main(g(m, 's'), { kind: 'required' }, g(m, 'w')),
  ],
  [
    re(String.raw`^(?<s>.+?) (?<w>(?:is|are) (?:mandatory|required|obligatory|compulsory))\b`),
    (m) => main(g(m, 's'), { kind: 'required' }, g(m, 'w')),
  ],
  [
    re(String.raw`^(?<s>.+?) (?<w>${MUST}|requires?|needs?)\b`),
    (m) => main(g(m, 's'), { kind: 'required' }, g(m, 'w')),
  ],
  [
    re(
      String.raw`^(?<w>(?:always|make sure(?: that)?|ensure(?: that)?)) (?<s>.+?)(?: (?:is|are|has|have)\b.*)?$`,
    ),
    (m) => main(/^always/i.test(m[0]) ? object(g(m, 's')) : g(m, 's'), { kind: 'required' }, g(m, 'w')),
  ],
];
const NUMBERED = new RegExp(String.raw`^(?:at least )?(?:an? )?${NUM}\b`, 'i');
/** "merging a release" is about the release, and "production access" about itself. */
function object(s: string): string {
  const m =
    /^(?:\w+ing|(?:open|close|merge|deploy|change|create|delete|publish|release|run|send|sign|grant|use|access|export|share|make|start|ship|push|install|buy|hire)) (?:(?:to|on|with|for) )?(?=(?:an?|the|any|all|every|each|new|our)\b|\w+s\b)(.+)$/i.exec(
      s.trim(),
    );
  return m ? m[1]! : s;
}
function without(m: RegExpExecArray): Main | null {
  const q = g(m, 'q');
  const words = g(m, 'w');
  const s = g(m, 's');
  const who =
    re(String.raw`^(?:an? |the |any )?${APPROVAL} (?:of|from|by) (?<q>.+?)${ROLE_END}`).exec(q) ??
    re(String.raw`^(?<q>.+?) (?:has|have) ${APPROVED}\b`).exec(q) ??
    re(String.raw`^(?<q>.+?) (?:approves|signs off|reviews|authori[sz]es)\b`).exec(q) ??
    re(String.raw`^(?:it|they) (?:is|are|has been|have been) ${APPROVED} by (?<q>.+?)${ROLE_END}`).exec(q) ??
    re(String.raw`^(?:being )?${APPROVED} by (?<q>.+?)${ROLE_END}`).exec(q) ??
    re(String.raw`^(?<q>(?:\S+ ){1,6}?)${APPROVAL}${ROLE_END}`).exec(q);
  if (who) {
    const name = g(who, 'q').replace(/(?:'s|’s|s’|s')\s*$/, '');
    if (/^(?:an?|the|any|prior|written|explicit)?\s*$/i.test(name)) throw new Ask('Who has to approve it?');
    return approval(s, name, words);
  }
  if (re(String.raw`^(?:an? |the |any )?${APPROVAL}(?=$|[ ,.;])`).test(q))
    throw new Ask('Who has to approve it?');
  // "may not ship without tests": what it lacks is what is required.
  return / without$/i.test(words) ? main(s, { kind: 'required' }, words) : null;
}

/** Sentences in which the amount itself is the rule. */
function boundIn(s: string, limit: Found): Main | null {
  const before = s.slice(0, limit.index).trim();
  const after = s.slice(limit.index + limit.text.length).trim();
  const m =
    // "must not exceed", "is limited to", "may take no more than", "has to stay below"
    re(
      String.raw`^(?<s>.+?) (?<w>(?:${MUST}|${CANNOT}|may|can|will|(?:is|are)(?: (?:allowed|permitted))?|needs?|requires?|expires?|lasts?|(?:is|are) kept(?: for)?)(?: [a-z-]+){0,5})$`,
    ).exec(before) ??
    re(String.raw`^(?<s>.+?) (?<w>must|may|can|cannot|shall|should|needs?|requires?|is|are)$`).exec(before);
  const keep = re(
    String.raw`^(?:always )?(?<w>keep|limit|cap|hold|restrict|retain|store) (?<s>.+?)(?: to| at| for)?$`,
  ).exec(before);
  if (keep && !after.match(re(MUST))) return main(g(keep, 's'), { kind: 'bound' }, g(keep, 'w'));
  if (!m) return null;
  const words = g(m, 'w');
  // What the amount is of has to be the thing itself, not something it acts on.
  if (re(String.raw`\b(?:${APPROVE}|any|an?|the|every|each|all)\b`).test(words)) return null;
  if (
    /\b(?:needed|required|necessary|anyone|anybody|someone|people|persons?|customers?|users?)\b/i.test(words)
  )
    return null;
  // What comes after an amount can be a second thing that is asked for.
  if (/^(?:and|or|but|plus)\b/i.test(after) && re(`${VERB.source}|${APPROVED}|${APPROVAL}`).test(after))
    throw new Ask('It asks for two things. Say it as two rules.');
  if (re(APPROVED).test(words) || re(`^${APPROVAL}`).test(after)) {
    if (limit.unit !== 'count') return null;
  }
  if (/^there is\b/i.test(before)) return null;
  const no = /^no /i.test(before);
  return { ...main(g(m, 's').replace(/^no /i, ''), { kind: 'bound' }, no ? `no … ${words}` : words) };
}

const FRONT =
  /^(?<w>if|when(?:ever)?|where(?:ver)?|while|during|once|as long as|provided(?: that)?|in case)\s+(?<c>.+)$/i;
const EXCEPT = String.raw`(?:unless|except(?:\s+(?:when|where|if|for|that|in|on|during|from|to|by|with))?|excluding|other than|apart from|aside from|with the exception of|but not(?: for| when| if)?|save for)`;

/** Read one sentence of policy. A second one may only add an exception to it. */
export function readPolicy(raw: string): Reading {
  try {
    return { ok: true, policy: read(raw) };
  } catch (e) {
    if (e instanceof Ask) return { ok: false, ask: e.message };
    throw e;
  }
}

function read(raw: string): Policy {
  if (raw.length > 600) throw new Ask('Give one sentence at a time.');
  const text = raw
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')
    .replaceAll('’', "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[a-z]/i.test(text)) throw new Ask('There is no sentence here.');
  if (/^(?:not (?:every|all|each|any)|neither|none|hardly|few)\b/i.test(text))
    throw new Ask('It says what does not hold for all of them. What has to hold, and for which?');
  if (/\?/.test(text)) throw new Ask('This is a question, not a rule.');
  if (OPINION.test(text)) throw new Ask('This reads as an opinion or a proposal. What was decided?');
  if (PAST.test(text)) throw new Ask('This tells what was so. Is it a rule now?');
  const vague = VAGUE.exec(text);
  if (vague) throw new Ask(`What exactly does “${vague[0].trim()}” mean here?`);

  const unless: string[] = [];
  let unlessJoin: 'and' | 'or' | null = null;
  const addUnless = (s: string) => {
    const c = conditions(s);
    unless.push(...c.items);
    unlessJoin = c.join ?? unlessJoin;
  };
  const sentences = text.split(/(?<=[.;!])\s+(?=[A-Z])/);
  // "By finance and by legal" is two who approve, said with one word more.
  let s = sentences
    .shift()!
    .replace(/[.;!]+$/, '')
    .replace(/\b(by|from) ([^,]+?) (and|or) \1 /i, '$1 $2 $3 ');
  for (const more of sentences) {
    const m =
      /^(?:this|the rule|it|that) (?:does not|doesn't) apply (?:to|when|if|for|in|on|during|where) (.+?)[.;!]*$/i.exec(
        more,
      ) ??
      /^(?:exceptions?(?: are| is)?:?|except(?: for| when| if)?) (.+?)[.;!]*$/i.exec(more) ??
      /^(.+?) (?:is|are) (?:exempt|excluded|excepted)[.;!]*$/i.exec(more);
    if (!m) throw new Ask('Give one rule at a time.');
    addUnless(m[1]!);
  }

  // Days.
  let from: string | null = null;
  let until: string | null = null;
  const said: Array<[Span['part'], string]> = [];
  const take = (r: RegExp, to: (m: RegExpExecArray) => void) => {
    const m = r.exec(s);
    if (!m) return;
    to(m);
    s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`
      .replace(/\s+/g, ' ')
      .replace(/^[\s,]+/, '')
      .replace(/\s+,/g, ',')
      .trim();
  };
  take(
    re(String.raw`,?\s*\b(?:between|from)\s+(${DATE})\s+(?:and|to|until|through|till)\s+(${DATE})\b`),
    (m) => {
      [from, until] = [dateOf(m[1]!), dateOf(m[2]!)];
      said.push(['from', m[1]!], ['until', m[2]!]);
    },
  );
  take(
    re(
      String.raw`,?\s*\b(?:(?:effective|starting|beginning|as)\s+(?:from|on|of)|effective|starting|beginning|from|since|after)\s+(${DATE})(?:\s+(?:on|onwards?))?\b`,
    ),
    (m) => {
      from = dateOf(m[1]!);
      if (/^,?\s*after/i.test(m[0]))
        from = new Date(Date.parse(from) + 86_400_000).toISOString().slice(0, 10);
      said.push(['from', m[1]!]);
    },
  );
  take(
    re(
      String.raw`,?\s*\b(?:up )?(?:until|till|through|to|ending(?: on)?|up to and including|no later than|valid until|by)\s+(?:the end of\s+)?(${DATE})\b`,
    ),
    (m) => {
      if (/\bby\b|no later than/i.test(m[0]))
        throw new Ask('Is that a deadline, or the last day of the rule?');
      until = dateOf(m[1]!);
      said.push(['until', m[1]!]);
    },
  );
  if (
    re(
      String.raw`\b(?:until|from|starting|effective|as of|after|before|by) (?:the )?(?:(?:end|start|beginning) of |next |mid-?)?(?:${MONTH}|Q[1-4]|(?:19|20)\d\d|\d{1,2} ${MONTH}|year|quarter|month|week|today|tomorrow|now)\b`,
    ).test(s)
  )
    throw new Ask('Which day exactly, with the year?');

  // Exceptions, then conditions. Each is taken out, so that what is left is the rule itself.
  const lead = re(String.raw`^(${EXCEPT})\s+(.+?),\s+(.+)$`).exec(s);
  if (lead) {
    addUnless(lead[2]!);
    s = lead[3]!;
  }
  const mid = re(String.raw`,\s*(${EXCEPT})\s+([^,]+),\s+(.+)$`).exec(s);
  if (mid) {
    addUnless(mid[2]!);
    s = `${s.slice(0, mid.index)} ${mid[3]!}`;
  } else {
    const end = re(String.raw`,?\s+(${EXCEPT})\s+(.+)$`).exec(s);
    if (end) {
      if (
        re(String.raw`\b${EXCEPT}\b`).test(end[2]!.replace(re(EXCEPT), '')) &&
        /\bunless\b.*\b(?:unless|except)\b/i.test(end[0])
      )
        throw new Ask('An exception to an exception. Say it as two rules.');
      addUnless(end[2]!);
      s = s.slice(0, end.index);
    }
  }
  const when: string[] = [];
  let whenJoin: 'and' | 'or' | null = null;
  let limit: Found | null = null;
  let named = '';
  const addWhen = (c: string) => {
    const got = conditions(c.replace(/\s+then$/i, ''));
    for (const item of got.items) {
      const [q, second] = limitsIn(item);
      if (second) throw new Ask('There are two amounts. Say it as two rules.');
      // "if a refund exceeds $500" is the rule's own amount, said first.
      if (q && !limit) {
        limit = q;
        const rest = item
          .slice(0, q.index)
          .replace(
            /\s+(?:is|are|costs?|has|have|totals?|comes to|amounts to|goes|worth|takes?|lasts?|of|that|a|value|amount)*\s*$/i,
            '',
          )
          .trim();
        named = rest;
      } else when.push(item);
    }
    whenJoin = got.join;
    if (limit && got.join === 'or' && got.items.length > 1)
      throw new Ask('It holds above the amount, or in another case. Say it as two rules.');
    // "If a pull request touches billing, it …": what "it" stands for is what the condition is about.
    const about = got.items[0] && new RegExp(String.raw`^(.+?)\s+(?:${VERB.source})`, 'i').exec(got.items[0]);
    if (!named && about) named = about[1]!;
  };
  const front = FRONT.exec(s);
  if (front) {
    const c = front.groups!.c!;
    // The comma before the rule itself is the last one after which it still reads as a rule.
    const cuts = [...c.matchAll(/,\s+(?:then\s+)?|\s+then\s+/gi)];
    const cut = cuts.find(
      (x) =>
        /\b(?:must|need|needs|require|requires|may|can|cannot|shall|should|has to|have to|is|are|do not|don't|never|get|obtain|goes?|no|keep)\b/i.test(
          c.slice(x.index + x[0].length),
        ) && !/^(?:and|or)\b/i.test(c.slice(x.index + x[0].length)),
    );
    if (!cut) throw new Ask('What has to happen then?');
    addWhen(c.slice(0, cut.index));
    s = c.slice(cut.index + cut[0].length);
  }
  const back =
    /,?\s+(only\s+)?(if|when(?:ever)?|where(?:ver)?|while|once|during|as long as|provided(?: that)?|in case)\s+(.+)$/i.exec(
      s,
    );
  if (back && !/^\s*$/.test(s.slice(0, back.index))) {
    const [had, j] = [when.length, whenJoin];
    addWhen(back[3]!);
    if (had && when.length > had) whenJoin = whenJoin && j && whenJoin !== j ? mixed() : 'and';
    s = s.slice(0, back.index);
  }
  s = s.replace(/^[\s,]+|[\s,]+$/g, '').replace(/^(?:then|please)\s+/i, '');

  const own = limitsIn(s);
  if (own.length + (limit ? 1 : 0) > 1) throw new Ask('There are two amounts. Say it as two rules.');
  let found: Main | null = null;
  if (own[0]) {
    limit = own[0];
    found = boundIn(s, limit);
    if (!found)
      s = `${s.slice(0, limit.index)} ${s.slice(limit.index + limit.text.length)}`
        .replace(/\s+/g, ' ')
        .replace(/\s+,/g, ',')
        .trim();
    else limit = allowed(limit, found.words);
  } else if (!limit) {
    // "The maximum retry window is 90 seconds." "Pull requests need two approvals."
    const m =
      re(
        String.raw`^(?:the )?(?<side>maximum|minimum|max|min)(?:imum)?\.? (?:allowed |permitted )?(?<s>.+?) (?<w>is|are|must be|for .+? is) (?=${QUANTITY})`,
      ).exec(s) ??
      re(String.raw`^(?<s>.+?) (?<w>${MUST}(?: (?:have|get|be \w+ by))?|needs?|requires?) (?=${NUM}\b)`).exec(
        s,
      ) ??
      re(
        String.raw`^(?:the |an? )?(?<s>.+? (?<side>limit|cap|ceiling|maximum|minimum|floor|threshold)) (?:for .+? )?(?<w>is|are|must be) (?=${QUANTITY})`,
      ).exec(s);
    const q = m && quantity(s.slice(m[0].length));
    if (m && q) {
      const side = m.groups!.side?.toLowerCase();
      if (side === 'threshold') throw new Ask('A threshold for what: what happens above it?');
      limit = {
        op: !side || /^(?:min|floor)/.test(side) ? '>=' : '<=',
        amount: q.amount,
        unit: q.unit,
        text: s.slice(m[0].length, m[0].length + q.length),
        index: m[0].length,
      };
      found = main(g(m, 's'), { kind: 'bound' }, `${side ?? ''} ${g(m, 'w')}`.trim());
    }
  }
  if (!limit) {
    const m =
      re(
        String.raw`^(?<s>.+?) (?<w>${MUST} be (?<least>kept|held|retained|stored|preserved|archived|available)) for (?=${NUM}\b)`,
      ).exec(s) ??
      re(
        String.raw`^(?<s>.+?) (?<w>(?:(?:${MUST} |shall |will )?(?:expire|end|time out|lapse)s?|${MUST} be (?:closed|ended|deleted|purged|removed|revoked|terminated|erased))) after (?=${NUM}\b)`,
      ).exec(s);
    const q = m && quantity(s.slice(m[0].length));
    if (m && q?.unit === 'ms') {
      const text = s.slice(m[0].length, m[0].length + q.length);
      limit = { op: m.groups!.least ? '>=' : '<=', amount: q.amount, unit: 'ms', text, index: m[0].length };
      found = main(g(m, 's'), { kind: 'bound' }, g(m, 'w'));
    }
  }
  if (
    !limit &&
    new RegExp(
      String.raw`(?:[$€£]\s?|\b(?:USD|EUR|GBP)\s)\d|\b\d[\d,.]*\s?(?:%|percent|seconds?|minutes?|hours?|days?|[KMG]i?B)\b`,
      'i',
    ).test(s)
  )
    throw new Ask('Is that amount the least or the most?');
  if (!found)
    for (const [r, make] of WAYS) {
      const m = r.exec(s);
      found = m && make(pronoun(m, named));
      if (found) break;
    }
  if (found) check(s, found, own[0]);
  // "Deployments on Fridays are not allowed" does not forbid all of them.
  const part =
    found?.demand.kind === 'forbidden' &&
    /^\S+(?: \S+){0,3}? ((?:on|during|at|before|after|outside|between) .+?) (?:is|are|may|must|can|cannot|shall|should)\b/i.exec(
      s,
    );
  if (part && !own[0]) when.push(part[1]!);
  // "At least two reviewers must approve it" is about how many approvals it has.
  if (found?.demand.kind === 'approval' && own[0]?.unit === 'count' && own[0].index < 4)
    found = { ...found, demand: { kind: 'bound' } };
  if (!found) throw new Ask('This does not say what must, may not or need not happen.');
  const at = (part: Span['part'], t: string): Span => {
    const start = text.toLowerCase().indexOf(t.toLowerCase());
    return { part, text: t, start, end: start < 0 ? -1 : start + t.length };
  };
  const out = limit as Found | null;
  const spans = [
    at('subject', found.subject),
    ...(out ? [at('limit', out.text)] : []),
    at('demand', found.words),
    ...when.map((w) => at('when', w)),
    ...unless.map((w) => at('unless', w)),
    ...said.map(([p, t]) => at(p, t)),
  ];
  return {
    subject: found.subject,
    limit: out ? { op: out.op, amount: out.amount, unit: out.unit } : null,
    demand: found.demand,
    when,
    unless,
    join: unless.length ? unlessJoin : whenJoin && when.length > 1 ? whenJoin : null,
    from,
    until,
    spans,
    unused: unusedIn(
      text,
      spans,
      `${found.subject} ${found.demand.kind === 'approval' ? found.demand.who : ''}`,
    ),
  };
}
const NOT = /\b(?:not|no|nor|neither|none|never|nobody|cannot|without)\b|n't\b/i;
/** The readings that would turn a sentence around or lose half of it. Those are asked about. */
function check(s: string, m: Main, own: Found | undefined): void {
  const who = (m.demand.kind === 'approval' && m.demand.who) || '';
  if (NOT.test(m.subject) || NOT.test(who))
    throw new Ask('Is something required here, or is it only said that it need not be?');
  if (/(?:^| )(?:and|or|the)$/.test(who)) throw new Ask('Who has to approve it?');
  if (m.demand.kind === 'forbidden' && re(String.raw`\b(?:${APPROVE}|${APPROVED})\b`).test(s))
    throw new Ask('It says who may not approve it. Who has to?');
  if (
    own?.unit === 'count' &&
    /\b(?:anyone|anybody|someone|people|persons?|customers?|users?)$/i.test(s.slice(0, own.index).trim())
  )
    throw new Ask(`What is ${own.amount} counted in?`);
  if (m.demand.kind === 'approval' && own && /^within\b/i.test(own.text))
    throw new Ask('Is the time a limit for the approval, or does the rule only hold that long?');
}
const SMALL =
  /^(?:a|an|the|all|any|every|each|and|or|of|to|for|by|with|be|is|are|been|being|has|have|had|it|its|they|their|our|your|we|that|which|this|these|those|than|then|must|may|can|shall|should|will|always|first|if|when|unless|except|only|before|at|as|more|less|least|most|up|value|amount|amounts|new|no|after|until|use)$/i;
/** What of a sentence no part of the rule stands for. */
function unusedIn(text: string, spans: readonly Span[], used: string): string[] {
  const held = used.toLowerCase();
  const out: string[] = [];
  let run: string[] = [];
  const close = () => {
    while (run.length && SMALL.test(run[0]!)) run.shift();
    while (run.length && SMALL.test(run.at(-1)!)) run.pop();
    if (run.length) out.push(run.join(' '));
    run = [];
  };
  for (const w of text.matchAll(/[^\s,.;:!()]+(?:[.,]\d+)*/g)) {
    const word = w[0].toLowerCase();
    const inside = spans.some((x) => x.start >= 0 && w.index >= x.start && w.index < x.end);
    const known = held.split(/[^\p{L}\p{N}'-]+/u).some((h) => h === word || h === singular(word));
    if (inside || (known && !SMALL.test(word)) || re(`^(?:${APPROVED}|${APPROVAL}|${APPROVE})$`).test(word))
      close();
    else run.push(w[0]);
  }
  close();
  return out;
}
const mixed = (): never => {
  throw new Ask('It mixes “and” with “or”. Which belong together?');
};
/** "it needs approval" after "if a refund exceeds $500" is about the refund. */
function pronoun(m: RegExpExecArray, named: string): RegExpExecArray {
  if (named && m.groups?.s !== undefined && /^(?:it|this|that|they|these|those)$/i.test(m.groups.s.trim()))
    m.groups.s = named;
  return m;
}
/** For a bound, the side that is allowed: "must not go over 5" allows up to 5. */
function allowed(l: Found, words: string): Found {
  // "Not within 30 days" is not before they are over.
  if (re(CANNOT).test(words) && l.op === '<=' && /^within\b/i.test(l.text)) return { ...l, op: '>=' };
  const no = re(`(?:${CANNOT}|^no …)`).test(words) && !/\b(?:less|fewer|more|longer) than$/i.test(words);
  const flip = { '>': '<=', '>=': '<', '<': '>=', '<=': '>' } as const;
  return no && (l.op === '>' || l.op === '<') ? { ...l, op: flip[l.op] } : l;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(?=\d)/, 'n')
    .slice(0, 60) || 'x';
const LIKE: Record<LimitUnit, (n: number) => string> = {
  USD: (n) => `$${n}`,
  EUR: (n) => `€${n}`,
  GBP: (n) => `£${n}`,
  ms: (n) => `${n}ms`,
  bytes: (n) => `${n}B`,
  '%': (n) => `${n}%`,
  count: String,
};
/**
 * The same as a rule a release can be held to, and the values it needs. The
 * conditions become switches named after their words. Nobody has agreed to the
 * reading yet, so it can ask for a person and not stop a release.
 */
export function draftRule(
  id: string,
  p: Policy,
  source?: string,
): { rule: RuleSpec; values: Record<string, ValueSpec> } {
  const about = slug(p.subject);
  const values: Record<string, ValueSpec> = {};
  const name = (s: string, spec: ValueSpec = {}): string => {
    const key = `${about}.${slug(s)}`;
    values[key] = { ...spec, ...(source ? { source } : {}) };
    return key;
  };
  const size = p.limit
    ? name(
        p.limit.unit === 'ms'
          ? 'time'
          : p.limit.unit === 'bytes'
            ? 'size'
            : p.limit.unit === '%'
              ? 'percent'
              : p.limit.unit === 'count'
                ? 'count'
                : 'amount',
      )
    : '';
  const bound = p.limit ? `${size} ${p.limit.op} ${LIKE[p.limit.unit](p.limit.amount)}` : '';
  const all = (xs: string[], join: 'and' | 'or') => (xs.length > 1 ? `(${xs.join(` ${join} `)})` : xs[0]!);
  const must =
    p.demand.kind === 'bound'
      ? bound
      : p.demand.kind === 'approval'
        ? name(`approved by ${p.demand.who}`)
        : p.demand.kind === 'forbidden'
          ? `not ${name('happens')}`
          : p.demand.kind === 'required'
            ? name('in place')
            : // Nothing is asked for, so there is nothing to hold a release to.
              'true == true';
  const sets = [
    ...(p.limit && p.demand.kind !== 'bound' ? [bound] : []),
    ...(p.when.length
      ? [
          all(
            p.when.map((w) => name(w)),
            p.unless.length ? 'and' : (p.join ?? 'and'),
          ),
        ]
      : []),
  ];
  const text = `${sets.length ? `if ${all(sets, 'and')} then ` : ''}${must}${
    p.unless.length
      ? ` unless ${all(
          p.unless.map((w) => name(w)),
          p.join ?? 'and',
        )}`
      : ''
  }`;
  return {
    rule: {
      id,
      rule: text,
      confirmed: false,
      ...(source ? { source } : {}),
      ...(p.from ? { from: p.from } : {}),
      // The engine counts to the first day it no longer holds. "Until the 31st" is read as still holding on the 31st.
      ...(p.until ? { until: new Date(Date.parse(p.until) + 86_400_000).toISOString().slice(0, 10) } : {}),
    },
    values,
  };
}
