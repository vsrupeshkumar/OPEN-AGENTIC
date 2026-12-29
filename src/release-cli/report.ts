/** What a release check comes to, as data, as text and as a pull request comment. */
import {
  checkRelease,
  everyGroup,
  slackMove,
  type Broken,
  type Result,
  type Verdict,
} from '../release/check';
import type { Change, Problem, Release } from '../release/model';
import { openRelease } from '../release/model';
import { planOrder, type Plan } from '../release/order';
import { seal } from '../release/record';
import { repairsOf, type Repair, type Repairs } from '../release/repair';
import { clean, many, short } from '../scan/words';
import { mendEverywhere, type Everywhere } from '../release/instances';
import type { Assembled } from './repo';

export interface Report {
  contextcourt: 'release-report/1';
  verdict: Verdict;
  /** With `of`: what this comes to for that change alone, and whether it has a part in what is wrong. */
  of?: { id: string; involved: boolean; verdict: Verdict };
  /** Rules that were broken before, and the changes that leave them further from holding. */
  worsened: Array<{ rule: string; by: string[] }>;
  changes: string[];
  idle: string[];
  /** Changes that were meant to be in and could not be read at all. */
  leftOut?: string[];
  unread: Assembled['unread'];
  notes: string[];
  result: Result;
  /** Each change alone, and all of them. Every combination when there are few. */
  groups: Array<{ changes: string[]; verdict: Verdict }>;
  repairs?: Repairs;
  /** One move for all instances of a value, that mends every one of them. */
  everywhere?: Everywhere[];
  /** Broken rules written out from one definition and broken by the same changes. `shown` stands for all of them. */
  alike?: Array<{ rule: string; shown: string; in: string[]; of: number; broken: string[] }>;
  plan?: Plan;
  receipt: string;
}

export async function reportOn(
  a: Assembled,
  of?: string,
): Promise<{ ok: true; report: Report; release: Release } | { ok: false; problems: Problem[] }> {
  const o = openRelease(a.file);
  if (!o.ok) return o;
  const release = o.release;
  const result = checkRelease(release);
  const ids = release.changes.map((c) => c.spec.id);
  // Nothing moved and every rule holds: there is nothing to be unsure about.
  let verdict = result.verdict;
  // A value that cannot be read could be the one that breaks a rule.
  if (verdict === 'CLEAR' && (a.unread.length || a.leftOut?.length)) verdict = 'UNCHECKED';
  const plan = verdict === 'CLEAR' && ids.length ? planOrder(release) : undefined;
  // Fine at the end, and not on the way there: a person has to see to it.
  if (plan && !plan.ok) verdict = 'REVIEW';
  const sealed = await seal(a.file);
  if (!sealed.ok) return sealed;
  const groups =
    ids.length <= 5
      ? everyGroup(release).map(({ changes, verdict: v }) => ({ changes, verdict: v }))
      : release.changes.map((c) => ({
          changes: [c.spec.id],
          verdict: checkRelease(release, [c], { explain: false }).verdict,
        }));
  if (of !== undefined && !ids.includes(of) && !a.idle.includes(of) && !a.unread.some((u) => u.in === of))
    throw new Error(`No branch here is called ${of}.`);
  const alike = alikeIn(result, a);
  const everywhere =
    a.from && alike.length && result.verdict === 'STOP' ? mendEverywhere(release, a.from.values) : [];
  const mine = of === undefined ? undefined : verdictOf(release, result, a, plan, of);
  return {
    ok: true,
    release,
    report: {
      contextcourt: 'release-report/1',
      verdict,
      ...(mine ? { of: { id: of!, involved: mine !== 'CLEAR', verdict: mine } } : {}),
      worsened: result.broken
        .filter((b) => b.before && b.worse)
        .map((b) => ({
          rule: b.rule,
          by: release.changes.filter((c) => harms(release, b.rule, c)).map((c) => c.spec.id),
        })),
      changes: ids,
      idle: a.idle,
      ...(a.leftOut?.length ? { leftOut: a.leftOut } : {}),
      unread: a.unread,
      notes: a.notes,
      result,
      groups,
      ...(result.verdict === 'STOP' ? { repairs: repairsOf(release) } : {}),
      ...(everywhere.length ? { everywhere } : {}),
      ...(alike.length ? { alike } : {}),
      ...(plan && (ids.length > 1 || !plan.ok || plan.steps.some((s) => s.wait)) ? { plan } : {}),
      receipt: sealed.sealed.receipt,
    },
  };
}
/** The part of a rule's name that its definition gave it, without the number of its half. */
const plainId = (rule: string) => rule.replace(/#\d+$/, '');
function alikeIn(r: Result, a: Assembled): NonNullable<Report['alike']> {
  if (!a.from) return [];
  const total = new Map<string, number>();
  for (const f of a.from.rules.values()) total.set(f.of, (total.get(f.of) ?? 0) + 1);
  const out = new Map<string, NonNullable<Report['alike']>[number]>();
  for (const b of r.broken) {
    const f = a.from.rules.get(plainId(b.rule));
    if (!f) continue;
    const half = b.rule.slice(plainId(b.rule).length);
    const key = JSON.stringify([f.of, half, b.before, b.worse, b.conflicts.map((c) => c.changes)]);
    const g = out.get(key);
    if (g) {
      g.in.push(f.in);
      g.broken.push(b.rule);
    } else
      out.set(key, { rule: f.of + half, shown: b.rule, in: [f.in], of: total.get(f.of)!, broken: [b.rule] });
  }
  return [...out.values()].filter((g) => g.in.length > 1);
}
/** What to show of the broken rules: one of each that is broken in the same way. */
const shownIn = (r: Report, all: boolean): Broken[] => {
  const hidden = new Set(r.alike?.flatMap((g) => g.broken.filter((x) => x !== g.shown)));
  return r.result.broken.filter((b) => (all || !b.follows) && !hidden.has(b.rule));
};
const some = (xs: readonly string[], most = 8) =>
  xs.length <= most ? list(xs) : `${xs.slice(0, most).join(', ')} and ${xs.length - most} more`;
const alikeLine = (r: Report, rule: string): string | null => {
  const g = r.alike?.find((x) => x.shown === rule);
  return g ? `The same in ${g.in.length} of ${g.of}: ${some(g.in)}.` : null;
};
/** Whether a change on its own moves a rule away from holding. Where that cannot be told, it is taken to. */
function harms(release: Release, rule: string, c: Change): boolean {
  const a = release.atoms.find((x) => x.id === rule);
  if (!a || !a.refs.some((k) => c.set.has(k))) return false;
  if (!a.slack) return true;
  const by = slackMove(release, a, c);
  return by === null || by < 0;
}

/**
 * What the release comes to for one change. A clash between others does not hold
 * it up, but that has to be shown: a rule that reads a value it moves and is
 * broken, contested or not known counts against it, whatever else is wrong.
 */
function verdictOf(release: Release, r: Result, a: Assembled, plan: Plan | undefined, id: string): Verdict {
  const c = release.changes.find((x) => x.spec.id === id);
  const reads = (rule: string): boolean =>
    release.atoms.find((x) => x.id === rule)?.refs.some((k) => c!.set.has(k)) ?? false;
  const found: Verdict[] = [];
  // Whoever brings a rule in answers for whether it holds.
  if (a.rulesFrom === id && r.verdict !== 'CLEAR') found.push(r.verdict);
  if (c) {
    for (const b of r.broken) {
      const part = b.before
        ? b.worse
          ? harms(release, b.rule, c)
          : // Where nobody can tell whether it got better or worse, a person looks.
            reads(b.rule) && !release.atoms.find((x) => x.id === b.rule)!.slack
        : b.conflicts.some((x) => x.changes.includes(id)) || (!b.all && harms(release, b.rule, c));
      if (part) found.push(b.confirmed && (!b.before || b.worse) ? 'STOP' : 'REVIEW');
    }
    if (r.contested.some((x) => x.changes.includes(id))) found.push('REVIEW');
    if (plan && !plan.ok) found.push('REVIEW');
    // A rule nobody can read may be about this change as well.
    if (r.unknown.some((u) => reads(u.rule) || !release.atoms.some((x) => x.id === u.rule)))
      found.push('UNCHECKED');
    // No rule speaks of anything it moves, so nothing about it was checked.
    if ([...c.set.keys()].every((k) => r.outside.includes(k))) found.push('UNCHECKED');
  }
  // A value that cannot be read on the base could have been moved by anyone, seen or not.
  if (a.leftOut?.length || a.unread.some((u) => u.in === id || u.atBase) || !release.atoms.length)
    found.push('UNCHECKED');
  return (['STOP', 'REVIEW', 'UNCHECKED'] as const).find((v) => found.includes(v)) ?? 'CLEAR';
}

/** The verdict to act on. */
export const actOn = (r: Report): Verdict => r.of?.verdict ?? r.verdict;

const WORD: Record<Verdict, string> = {
  STOP: 'Stop',
  REVIEW: 'A person has to look',
  CLEAR: 'Clear',
  UNCHECKED: 'Not checked',
};
const list = (xs: readonly string[]) =>
  xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

export function headline(r: Report): string {
  const { result: x, verdict } = r;
  const word = WORD[verdict];
  if (verdict === 'STOP') {
    const b = x.broken.find((b2) => !b2.follows) ?? x.broken[0];
    const c = b?.conflicts[0];
    if (!b) return `${word}.`;
    const g = r.alike?.find((y) => y.shown === b.rule);
    const name = g ? `${g.rule} in ${g.in.length} of ${g.of}` : b.rule;
    const by = r.worsened.find((w) => w.rule === b.rule)?.by ?? [];
    if (!c?.changes.length)
      return by.length
        ? `${word}. ${name} was broken before, and ${list(by)} ${by.length > 1 ? 'make' : 'makes'} it worse.`
        : `${word}. ${name} is broken before any change.`;
    return c.changes.length === 1
      ? `${word}. ${c.changes[0]} breaks ${name}.`
      : `${word}. ${list(c.changes)} each pass alone. Together they break ${name}.`;
  }
  if (verdict === 'REVIEW')
    return x.contested.length
      ? `${word}. ${list(x.contested[0]!.changes)} set ${x.contested[0]!.key} to different things.`
      : r.plan && !r.plan.ok
        ? `${word}. Every rule holds in the end, but no safe order to get there was found.`
        : `${word}.`;
  if (verdict === 'UNCHECKED')
    return r.leftOut?.length
      ? `${word}. ${list(r.leftOut)} could not be read, so nothing here can be called safe yet.`
      : `${word}. Nothing here can be called safe yet.`;
  if (!r.changes.length)
    return `${word}. No rule is broken, and ${r.idle.length ? `${list(r.idle)} ${r.idle.length > 1 ? 'move' : 'moves'}` : 'nothing here moves'} none of the values.`;
  return `${word}. ${many(x.held, 'rule')} ${x.held === 1 ? 'holds' : 'hold'} with ${list(r.changes)} in.`;
}

export const repairLine = (p: Repair): string =>
  p.kind === 'leave out' && !p.moves.length
    ? `Leave ${list(p.without)} for another release`
    : [
        ...p.moves.map((m) => `Set ${m.key} to ${m.to}, not ${m.proposed}`),
        ...(p.without.length ? [`Leave out ${list(p.without)}`] : []),
      ].join('. ');

function brokenLines(b: Broken, all: boolean): string[] {
  const out = [
    `${b.rule}${b.owner ? ` (${b.owner})` : ''}: ${b.worked}${b.short ? `, ${b.short} short` : ''}`,
    `  ${b.text}`,
  ];
  if (b.because) out.push(`  Why it matters: ${short(b.because, 300)}`);
  if (b.source && all) out.push(`  Written in ${b.source}${b.version ? `, version ${b.version}` : ''}`);
  for (const u of b.uses)
    out.push(
      `  ${u.key} = ${u.value}${u.change ? `, from ${u.change}, was ${u.was}` : ''}${u.source ? `  (${u.source})` : ''}`,
    );
  for (const c of b.conflicts.slice(0, all ? 20 : 2)) {
    if (!c.changes.length) {
      out.push('  It is broken before any of these changes.');
      continue;
    }
    out.push(
      `  It takes ${list(c.changes)}.${c.fewest ? ' No fewer changes break it.' : c.minimal ? ' None of them can be left out. A smaller group of others was not ruled out.' : ' The search was cut short, so fewer may do it.'}`,
    );
    if (all || c.changes.length > 1)
      for (const x of c.without) out.push(`    Without ${x.change}: ${x.worked}`);
  }
  if (!b.all) out.push('  There may be more groups that break it than the ones listed.');
  return out;
}

export const repairLines = (rs: Repairs, all = false): string[] => {
  if (!rs.repairs.length)
    return [
      rs.complete
        ? 'No one, two or three values can be moved so that every rule holds.'
        : 'No repair was found before the search was cut short.',
    ];
  const shown = rs.repairs.slice(0, all ? 50 : 5);
  return [
    'What would work, each checked again with every rule:',
    ...shown.map(
      (p, i) => `  ${i + 1}. ${repairLine(p)}.${p.teams.length ? ` Needs a yes from ${list(p.teams)}.` : ''}`,
    ),
    ...(rs.repairs.length > shown.length ? [`  And ${rs.repairs.length - shown.length} more.`] : []),
  ];
};

export const everywhereLine = (e: Everywhere): string =>
  `Or the same everywhere: set ${e.value} to ${e.to} in ${some(e.in)}.${e.teams.length ? ` Needs a yes from ${some(e.teams)}.` : ''}`;

export function planLines(p: Plan): string[] {
  if (!p.ok)
    return [
      p.complete ? 'There is no safe order.' : 'No safe order was found before the search was cut short.',
      ...(p.stuck[0]?.next.slice(0, 8).map((x) => `  ${x.change} next breaks ${x.breaks}`) ?? []),
    ];
  return [
    p.how === 'in parts'
      ? 'A safe order, with changes split into parts:'
      : p.how === 'some together'
        ? 'A safe order. What is on one line has to go out at the same moment:'
        : 'A safe order:',
    ...p.steps.flatMap((s, i) => [
      `  ${i + 1}. ${list(s.changes)}: ${s.set.map((x) => `${x.key} ${x.from} to ${x.to}`).join(', ')}${s.waitsFor ? `  (not first: it would break ${s.waitsFor})` : ''}`,
      ...(s.wait ? [`     Then wait ${s.wait}, while the old value is still in use.`] : []),
    ]),
    p.back.ok
      ? 'To go back, undo the steps from the last to the first.'
      : `Going back is not safe in the same way. ${p.back.why ?? ''}`.trim(),
    ...p.back.notAlone.map((x) => `Do not undo ${x.change} alone: ${x.breaks} would break.`),
  ];
}

/** What it means for the change that was asked about, when that is not what the headline says. */
const ofLine = (r: Report): string | null =>
  !r.of || (r.of.verdict === r.verdict && r.of.verdict !== 'CLEAR')
    ? null
    : !r.of.involved
      ? r.verdict === 'CLEAR'
        ? null
        : `${r.of.id} has no part in it, so it is not held up.`
      : `For ${r.of.id} by itself: ${WORD[r.of.verdict].toLowerCase()}.`;

export function reportWords(r: Report, all = false): string {
  const x = r.result;
  const out = [headline(r)];
  const own = ofLine(r);
  if (own) out.push(own);
  for (const n of r.notes) out.push(n);
  for (const b of shownIn(r, all)) {
    out.push('', ...brokenLines(b, all));
    const same = alikeLine(r, b.rule);
    if (same) out.push(`  ${same}`);
  }
  for (const c of x.contested) out.push('', `${c.key}: ${list(c.changes)} set it to different things.`);
  if (r.unread.length || x.unknown.length) {
    out.push('', 'Not known:');
    for (const u of r.unread.slice(0, 20)) out.push(`  ${u.key} in ${u.in}: ${u.why}`);
    for (const u of x.unknown.slice(0, 20)) out.push(`  ${u.rule}: ${u.why}`);
  }
  if (r.repairs) out.push('', ...repairLines(r.repairs, all));
  for (const e of r.everywhere ?? []) out.push(everywhereLine(e));
  if (r.plan) out.push('', ...planLines(r.plan));
  if (r.idle.length && r.changes.length) out.push('', `${list(r.idle)} moved none of the values.`);
  if (x.outside.length) out.push('', `No rule speaks about ${x.outside.slice(0, 8).join(', ')}.`);
  if (all) {
    if (r.groups.length > 1) {
      out.push('', 'Each way to release them:');
      for (const g of r.groups) out.push(`  ${g.verdict.padEnd(9)}  ${g.changes.join(' + ') || 'none'}`);
    }
    for (const s of x.resting) out.push(`${s.rule} was not used: ${s.why}.`);
    out.push('', 'Taken as given:', ...x.assumes.map((s) => `  ${s}`));
  }
  out.push('', `Receipt ${r.receipt}`);
  // A job log takes "##[" for a command, wherever it stands in a line.
  return out.map((s) => clean(s).replaceAll('##[', '# #[')).join('\n');
}

/** Text from a branch, made safe to put in a comment. */
const md = (s: string) =>
  clean(s)
    .replaceAll(/[\\`*_{}[\]<>|#]/g, '\\$&')
    .replaceAll('@', '@\u200b');
const code = (s: string) => `\`${clean(s).replaceAll('`', '′').replaceAll('|', '\\|')}\``;

export function reportMarkdown(r: Report): string {
  const out = [`### ${md(headline(r))}`, ''];
  const own = ofLine(r);
  if (own) out.push(md(own), '');
  for (const b of shownIn(r, false)) {
    out.push(`**${md(b.rule)}**${b.owner ? ` of ${md(b.owner)}` : ''}: ${code(b.worked)}`, '');
    if (b.because) out.push(md(short(b.because, 300)), '');
    out.push('| Value | With this release | Was | Moved by |', '| --- | --- | --- | --- |');
    for (const u of b.uses)
      out.push(
        `| ${code(u.key)} | ${code(u.value)} | ${u.change ? code(u.was) : ''} | ${u.change ? code(u.change) : 'nobody'} |`,
      );
    out.push('');
    const same = alikeLine(r, b.rule);
    if (same) out.push(md(same), '');
    const c = b.conflicts[0];
    if (c && c.changes.length > 1)
      out.push(...c.without.map((w) => `- Without ${code(w.change)}: ${code(w.worked)}`), '');
  }
  for (const c of r.result.contested)
    out.push(`${code(c.key)} is set to different things by ${c.changes.map(code).join(', ')}.`, '');
  for (const u of r.unread.slice(0, 20)) out.push(`- ${code(u.key)} in ${code(u.in)}: ${md(u.why)}`);
  for (const u of r.result.unknown.slice(0, 20)) out.push(`- ${md(u.rule)}: ${md(u.why)}`);
  if (r.repairs?.repairs.length) {
    out.push('**What would work**, each checked again with every rule:', '');
    for (const p of r.repairs.repairs.slice(0, 5))
      out.push(`- ${md(repairLine(p))}${p.teams.length ? `. Needs a yes from ${md(list(p.teams))}` : ''}`);
    out.push('');
  }
  for (const e of r.everywhere ?? []) out.push(md(everywhereLine(e)), '');
  if (r.plan && !r.plan.ok) out.push(...planLines(r.plan).map(md), '');
  if (r.plan?.steps.some((s) => s.waitsFor || s.wait))
    out.push(
      '**Release them in this order**',
      '',
      '```',
      ...planLines(r.plan).slice(1).map(clean),
      '```',
      '',
    );
  for (const n of r.notes) out.push(`_${md(n)}_`, '');
  out.push(`Receipt ${code(r.receipt)}`);
  return out.join('\n');
}
