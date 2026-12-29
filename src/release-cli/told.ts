/** What a rehearsal and a look back come to, as text. */
import type { Rehearsal } from '../release/rehearse';
import { clean, many, short } from '../scan/words';
import type { History, Landed } from './history';

const out = (lines: string[]) => lines.map((s) => clean(s).replaceAll('##[', '# #[')).join('\n');
const list = (xs: readonly string[], most = 8) =>
  xs.length <= most
    ? xs.length < 2
      ? xs.join('')
      : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`
    : `${xs.slice(0, most).join(', ')} and ${xs.length - most} more`;

export function rehearsalWords(r: Rehearsal): string {
  if (!r.releases) return 'Nothing to rehearse: no rule here holds and can be worked out.';
  const n = (x: number) => x.toLocaleString('en-US');
  const lines = [
    `${n(r.releases)} made-up releases from your own values. ${n(r.broken)} broke a rule, ${n(r.unseen)} of them with every change passing alone.`,
    'They show what can happen, not how often it will.',
  ];
  const traps = r.traps.filter((t) => t.unseen);
  if (traps.length) lines.push('', 'Where teams can clash without seeing it:');
  for (const t of traps.slice(0, 8)) {
    lines.push(
      `  ${t.rule}${t.owner ? ` (${t.owner})` : ''}: ${n(t.unseen)} of the ${n(t.broken)} that broke it`,
    );
    for (const m of t.example?.moves ?? []) lines.push(`    ${m.team}: ${m.key} from ${m.from} to ${m.to}`);
    if (t.example) lines.push(`    then ${t.example.worked}`);
  }
  if (traps.length > 8) lines.push(`  And ${many(traps.length - 8, 'more rule')}.`);
  const room = r.room.filter((x) => x.together !== undefined);
  if (room.length)
    lines.push('', 'Least room first. How far values may move the wrong way before the rule breaks:');
  for (const x of room.slice(0, 8))
    lines.push(
      `  ${x.rule}${x.instances ? ` (the tightest of ${x.instances})` : ''}: ${x.alone}% by one team${x.teams.length > 1 ? `, ${x.together}% if ${list(x.teams)} all move` : ''}`,
    );
  if (room.length > 8) lines.push(`  And ${many(room.length - 8, 'more rule')}.`);
  const bad = r.room.filter((x) => x.now !== 'holds');
  for (const x of bad.slice(0, 8))
    lines.push(`${x.rule} is ${x.now === 'broken' ? 'broken' : 'not known'} already.`);
  if (r.unwatched.length)
    lines.push('', `No rule reads ${list(r.unwatched)}. A change there is not checked.`);
  lines.push('', `Seed ${r.seed}. The same seed gives the same releases.`);
  return out(lines);
}

const told = (l: Landed) => `${l.commit} ${l.on} ${short(l.subject, 90)}`;
export function historyWords(h: History): string {
  if (!h.looked) return `No commit on ${h.base} touched a file the values are read from.`;
  const clashes = h.found.filter((p) => p.clash).length;
  const single = h.found.filter((p) => p.clash === null).length;
  const lines = [
    `${many(h.looked, 'commit')} on ${h.base} since ${h.from} touched these files. ${h.moved} moved a value that a rule reads.`,
    h.found.length
      ? `Today's rules would have stopped ${h.found.length}. Clashes, where both sides were fine until they met: ${clashes}.${single ? ` Not known for ${single}, because a single commit does not say what its branch was.` : ''}`
      : `None of them broke one of today's rules.`,
  ];
  for (const p of h.found.slice(-20)) {
    lines.push('', `${p.rule}${p.in ? ` in ${list(p.in)}` : ''}: ${p.worked}`, `  by ${told(p.by)}`);
    if (p.clash)
      lines.push(
        p.with.length
          ? '  Its branch was fine, and so was the base. It met:'
          : '  Its branch was fine, and so was the base.',
        ...p.with.slice(0, 5).map((x) => `    ${told(x)}`),
      );
    lines.push(
      p.mended
        ? `  Put right after ${many(p.mended.days, 'day')} by ${told(p.mended)}`
        : '  Not put right since.',
    );
  }
  if (h.found.length > 20) lines.push('', `Only the last 20 are shown. All ${h.found.length} are in --json.`);
  const dark = h.rules.filter((r) => r.notKnown);
  if (dark.length)
    lines.push(
      '',
      `Could not be worked out at every commit: ${list(dark.map((r) => r.rule))}. Nothing is said about those.`,
    );
  const quiet = h.rules.filter((r) => !r.moved);
  if (quiet.length) lines.push('', `Nothing moved a value of ${list(quiet.map((r) => r.rule))}.`);
  for (const n of h.notes) lines.push(n);
  return out(lines);
}
