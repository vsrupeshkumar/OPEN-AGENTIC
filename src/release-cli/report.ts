/** What a release check comes to, as data, as text and as a pull request comment. */
import { checkRelease, everyGroup, type Broken, type Result, type Verdict } from '../release/check';
import type { Problem, Release } from '../release/model';
import { openRelease } from '../release/model';
import { planOrder, type Plan } from '../release/order';
import { seal } from '../release/record';
import { repairsOf, type Repair, type Repairs } from '../release/repair';
import { clean, many, short } from '../scan/words';
import type { Assembled } from './repo';

export interface Report {
  contextcourt: 'release-report/1';
  verdict: Verdict;
  /** With `of`: whether that change has a part in what is wrong. */
  of?: { id: string; involved: boolean };
  changes: string[];
  idle: string[];
  unread: Assembled['unread'];
  notes: string[];
  result: Result;
  /** Each change alone, and all of them. Every combination when there are few. */
  groups: Array<{ changes: string[]; verdict: Verdict }>;
  repairs?: Repairs;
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
  if (verdict === 'CLEAR' && a.unread.length) verdict = 'UNCHECKED';
  const sealed = await seal(a.file);
  if (!sealed.ok) return sealed;
  const groups =
    ids.length <= 5
      ? everyGroup(release).map(({ changes, verdict: v }) => ({ changes, verdict: v }))
      : release.changes.map((c) => ({
          changes: [c.spec.id],
          verdict: checkRelease(release, [c], { explain: false }).verdict,
        }));
  if (of !== undefined && !ids.includes(of) && !a.idle.includes(of))
    throw new Error(`No branch here is called ${of}.`);
  return {
    ok: true,
    release,
    report: {
      contextcourt: 'release-report/1',
      verdict,
      ...(of === undefined ? {} : { of: { id: of, involved: involves(result, a, of) } }),
      changes: ids,
      idle: a.idle,
      unread: a.unread,
      notes: a.notes,
      result,
      groups,
      ...(result.verdict === 'STOP' ? { repairs: repairsOf(release) } : {}),
      ...(verdict === 'CLEAR' && ids.length > 1 ? { plan: planOrder(release) } : {}),
      receipt: sealed.sealed.receipt,
    },
  };
}
const involves = (r: Result, a: Assembled, id: string): boolean =>
  r.broken.some((b) => b.conflicts.some((c) => c.changes.includes(id))) ||
  r.contested.some((c) => c.changes.includes(id)) ||
  // What nobody could check is everybody's doubt, unless this change moves nothing.
  (!a.idle.includes(id) && r.verdict !== 'STOP' && r.verdict !== 'REVIEW') ||
  a.unread.some((u) => u.in === id);

/** The verdict to act on. A clash between two other changes does not hold this one up. */
export const actOn = (r: Report): Verdict => (r.of && !r.of.involved ? 'CLEAR' : r.verdict);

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
    if (!c?.changes.length) return `${word}. ${b.rule} is broken before any change.`;
    return c.changes.length === 1
      ? `${word}. ${c.changes[0]} breaks ${b.rule}.`
      : `${word}. ${list(c.changes)} each pass alone. Together they break ${b.rule}.`;
  }
  if (verdict === 'REVIEW')
    return x.contested.length
      ? `${word}. ${list(x.contested[0]!.changes)} set ${x.contested[0]!.key} to different things.`
      : `${word}.`;
  if (verdict === 'UNCHECKED') return `${word}. Nothing here can be called safe yet.`;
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

export function reportWords(r: Report, all = false): string {
  const x = r.result;
  const out = [headline(r)];
  if (r.of && !r.of.involved && r.verdict !== 'CLEAR') out.push(`${r.of.id} has no part in it.`);
  for (const n of r.notes) out.push(n);
  for (const b of x.broken.filter((y) => all || !y.follows)) out.push('', ...brokenLines(b, all));
  for (const c of x.contested) out.push('', `${c.key}: ${list(c.changes)} set it to different things.`);
  if (r.unread.length || x.unknown.length) {
    out.push('', 'Not known:');
    for (const u of r.unread.slice(0, 20)) out.push(`  ${u.key} in ${u.in}: ${u.why}`);
    for (const u of x.unknown.slice(0, 20)) out.push(`  ${u.rule}: ${u.why}`);
  }
  if (r.repairs) out.push('', ...repairLines(r.repairs, all));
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
  return out.map(clean).join('\n');
}

/** Text from a branch, made safe to put in a comment. */
const md = (s: string) =>
  clean(s)
    .replaceAll(/[\\`*_{}[\]<>|#]/g, '\\$&')
    .replaceAll('@', '@\u200b');
const code = (s: string) => `\`${clean(s).replaceAll('`', '′').replaceAll('|', '\\|')}\``;

export function reportMarkdown(r: Report): string {
  const out = [`### ${md(headline(r))}`, ''];
  if (r.of && !r.of.involved && r.verdict !== 'CLEAR')
    out.push(`This change (${code(r.of.id)}) has no part in it, so it is not held up.`, '');
  for (const b of r.result.broken.filter((y) => !y.follows)) {
    out.push(`**${md(b.rule)}**${b.owner ? ` of ${md(b.owner)}` : ''}: ${code(b.worked)}`, '');
    if (b.because) out.push(md(short(b.because, 300)), '');
    out.push('| Value | With this release | Was | Moved by |', '| --- | --- | --- | --- |');
    for (const u of b.uses)
      out.push(
        `| ${code(u.key)} | ${code(u.value)} | ${u.change ? code(u.was) : ''} | ${u.change ? code(u.change) : 'nobody'} |`,
      );
    out.push('');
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
  if (r.plan && r.plan.steps.some((s) => s.waitsFor || s.wait))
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
