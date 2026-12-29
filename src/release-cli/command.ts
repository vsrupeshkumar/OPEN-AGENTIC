/**
 * `contextcourt release ...`: several changes held against every rule at once,
 * from a release file or from the branches of a repository. No network.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  FORMAT,
  openRelease,
  stateWith,
  tryAtom,
  type Problem,
  type ReleaseFile,
  type RuleSpec,
  type ValueSpec,
} from '../release/model';
import { planOrder } from '../release/order';
import { replay, seal } from '../release/record';
import { repairsOf } from '../release/repair';
import { rehearse } from '../release/rehearse';
import { instantiate, type Each } from '../release/instances';
import { PAYMENTS } from '../release/payments';
import { draftRule, readPolicy } from '../release/policy';
import { clean, many, short } from '../scan/words';
import {
  assemble,
  branchOf,
  candidates,
  findFile,
  parseRelease,
  readsFiles,
  type Assembled,
  type Branch,
  type RepoFile,
} from './repo';
import { lookBack } from './history';
import { historyWords, rehearsalWords } from './told';
import { actOn, headline, planLines, repairLines, reportMarkdown, reportOn, reportWords } from './report';

export const EXIT = { CLEAR: 0, STOP: 2, REVIEW: 3, UNCHECKED: 4 } as const;
export const HELP = `contextcourt release <command>       changes that are each fine, held against every rule together

  init                               start a file: which values, where they are, and what must hold
  inspect [file]                     the values as they are read now, and each rule
  check [file]                       what is not committed yet, or the changes a file lists
  check --base main                  this branch, against main
  compose --base main a b c          several branches together, before any of them is merged
  explain ...                        the same with every number, source and combination
  repair ...                         only the ways to fix it
  plan ...                           only the order to release them in
  rehearse [file]                    made-up changes from your own values: where teams can clash unseen
  history --base main                today's rules over past merges: which would have been stopped
  draft <policy.md>                  the rules read in a document, as drafts, and what to ask about the rest
  verify ... --out result.json       a result that anyone can work out again
  replay result.json                 work it out again; exit 1 when it is not the same

  Any of them:  --file path   --json   --markdown
  --of <branch>   only stop for a clash that this branch has a part in
  --releases <n>  how many to make up for rehearse (2000), and --seed <n> for others
  --last <n>      how many commits history looks at (500)
  --left-out <a>  a change that could not be fetched; with one, nothing is called clear
  Exit: 0 clear, 2 stop, 3 a person has to look, 4 not checked, 1 the command could not run
`;
const COMMANDS = [
  'init',
  'inspect',
  'check',
  'compose',
  'explain',
  'repair',
  'plan',
  'rehearse',
  'history',
  'draft',
  'verify',
  'replay',
];

export interface Io {
  cwd: string;
  say: (s: string) => void;
  warn: (s: string) => void;
}

export async function releaseCommand(args: string[], io: Io): Promise<number> {
  const [command, ...rest] = args;
  if (command === undefined || command === 'help' || command === '--help') {
    io.say(HELP);
    return 0;
  }
  if (!COMMANDS.includes(command)) throw new Error(`There is no "release ${command}".\n\n${HELP}`);
  const { values: o, positionals: at } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      base: { type: 'string' },
      file: { type: 'string' },
      of: { type: 'string' },
      'left-out': { type: 'string', multiple: true },
      out: { type: 'string' },
      releases: { type: 'string' },
      seed: { type: 'string' },
      last: { type: 'string' },
      json: { type: 'boolean' },
      markdown: { type: 'boolean' },
    },
  });
  if (command === 'init') return start(io, o.file);
  if (command === 'draft') return draft(io, at, Boolean(o.json));
  if (command === 'replay') return again(io, at, Boolean(o.json));
  if (command === 'compose' && (!o.base || !at.length))
    throw new Error('Name the base and the branches: release compose --base main one two three');

  const number = (name: 'releases' | 'seed' | 'last'): number | undefined => {
    const s = o[name];
    if (s === undefined) return undefined;
    if (!/^\d{1,9}$/.test(s)) throw new Error(`--${name} takes a whole number.`);
    return Number(s);
  };
  if (command === 'history') {
    if (at.length) throw new Error('Name the branch with --base: release history --base main');
    const last = number('last');
    const h = await lookBack({
      dir: io.cwd,
      base: o.base ?? 'HEAD',
      ...(o.file ? { file: o.file } : {}),
      ...(last === undefined ? {} : { last }),
    });
    if (!h.ok) throw new Error(unreadable(h.problems));
    io.say(o.json ? JSON.stringify(h.history, null, 2) : historyWords(h.history));
    // It tells what was. Only when nothing could be worked out is there no answer.
    return h.history.looked && h.history.rules.some((r) => r.notKnown < h.history.looked)
      ? 0
      : EXIT.UNCHECKED;
  }
  const a = await gather(io.cwd, o.base, at, o.file, o.of);
  if (o['left-out']) a.leftOut = o['left-out'].map((s) => s.slice(0, 120));
  if (command === 'rehearse') {
    const w = openRelease({ ...a.file, changes: [] });
    if (!w.ok) throw new Error(unreadable(w.problems));
    const [releases, seed] = [number('releases'), number('seed')];
    const r = rehearse(w.release, {
      ...(releases === undefined ? {} : { releases }),
      ...(seed === undefined ? {} : { seed }),
      nameOf: (id) => a.from?.rules.get(id.replace(/#\d+$/, ''))?.of ?? id,
    });
    io.say(o.json ? JSON.stringify(r, null, 2) : rehearsalWords(r));
    if (r.room.some((x) => x.now === 'broken')) return EXIT.STOP;
    return !r.releases ||
      a.unread.length ||
      w.release.unread.length ||
      r.room.some((x) => x.now === 'not known')
      ? EXIT.UNCHECKED
      : 0;
  }
  if (command === 'inspect') return inspect(io, a, Boolean(o.json));
  const got = await reportOn(a, o.of);
  if (!got.ok) throw new Error(unreadable(got.problems));
  const { report: r, release } = got;
  const code = EXIT[actOn(r)];
  if (command === 'verify') {
    const s = await seal(a.file);
    if (!s.ok) throw new Error('The release file cannot be read.');
    if (a.unread.length || a.leftOut?.length)
      throw new Error(`${reportWords(r)}\n\nNothing was sealed, because some values could not be read.`);
    const text = JSON.stringify(s.sealed, null, 2);
    if (o.out) {
      const path = resolve(io.cwd, o.out);
      if (existsSync(path) && !readFileSync(path, 'utf8').includes('"release-result/1"'))
        throw new Error(`${o.out} is there already and is not a result, so it was left alone.`);
      writeFileSync(path, `${text}\n`);
      io.say(`${headline(r)}\nReceipt ${s.sealed.receipt}, written to ${o.out}.`);
    } else io.say(text);
    return code;
  }
  if (o.out) throw new Error('--out goes with verify.');
  if (command === 'repair') {
    const rs = r.repairs ?? repairsOf(release);
    if (o.json) io.say(JSON.stringify(rs, null, 2));
    else
      io.say([headline(r), '', ...(r.repairs ? repairLines(rs, true) : ['Nothing to repair.'])].join('\n'));
    return code;
  }
  if (command === 'plan') {
    const p = r.plan ?? (release.changes.length && r.verdict === 'CLEAR' ? planOrder(release) : null);
    if (o.json) io.say(JSON.stringify(p, null, 2));
    else
      io.say(
        [
          headline(r),
          '',
          ...(p
            ? planLines(p)
            : [release.changes.length ? 'No order helps while the end is not clear.' : 'Nothing to order.']),
        ].join('\n'),
      );
    return p && !p.ok ? EXIT.STOP : code;
  }
  if (o.json) io.say(JSON.stringify(r, null, 2));
  else io.say(o.markdown ? reportMarkdown(r) : reportWords(r, command === 'explain'));
  return code;
}

const unreadable = (ps: Problem[]): string =>
  ['The release file cannot be read:', ...ps.map((p) => `  ${p.at}: ${p.why}`)].join('\n');

/** The release to look at: a file by itself, or put together from the repository. */
async function gather(
  cwd: string,
  base: string | undefined,
  at: string[],
  file: string | undefined,
  of: string | undefined,
): Promise<Assembled> {
  // Without a base, a name is a file. With one, it is a branch.
  if (base === undefined) {
    if (at.length > 1) throw new Error('Name one file, or say what to compare with: --base main');
    const path = at[0] ?? file;
    const text = path === undefined ? null : readFileSync(resolve(cwd, path), 'utf8');
    if (path !== undefined && text !== null) {
      const raw = parseRelease(path, text);
      if (!readsFiles(raw)) return outright(raw);
      if (at[0] !== undefined) file = at[0];
    }
    return assemble({
      dir: cwd,
      base: 'HEAD',
      branches: [{ id: 'uncommitted', ref: null }],
      ...(file ? { file } : {}),
    });
  }
  const branches: Branch[] = at.length ? at.map(branchOf) : [{ id: 'this-branch', ref: 'HEAD' }];
  return assemble({ dir: cwd, base, branches, ...(file ? { file } : {}), ...(of ? { of } : {}) });
}

/** A file that holds its values itself. Where it is written for many names, they are written out. */
function outright(raw: unknown): Assembled {
  const f = raw as (ReleaseFile & { each?: Each }) | null;
  const none = { idle: [], unread: [], notes: [] };
  if (f?.each === undefined || !f.values || !Array.isArray(f.rules))
    return { file: raw as ReleaseFile, ...none };
  if (typeof f.each !== 'object' || !Object.values(f.each).every(Array.isArray))
    throw new Error('each: In a file that reads no others, list the names: { "region": ["eu", "us"] }.');
  const w = instantiate(f, f.each);
  if (!w.ok) throw new Error(unreadable(w.problems));
  return {
    file: { ...w.written.file, changes: w.written.file.changes ?? [] },
    ...none,
    from: { rules: w.written.rules, values: w.written.values },
  };
}

/** The sentences of a document, one to a line or a list item, with a line that carries on put back to the one before. */
function sentencesIn(text: string): Array<{ line: number; text: string; table?: true }> {
  const out: Array<{ line: number; text: string; table?: true }> = [];
  let fenced = false;
  let open = false;
  text.split(/\r?\n/).forEach((whole, i) => {
    const raw = whole.replace(/^\s*(?:>\s?)+/, '');
    if (/^\s*(?:```|~~~)/.test(raw)) {
      fenced = !fenced;
      open = false;
      return;
    }
    // Headings and code are not sentences of policy.
    if (fenced || !raw.trim() || /^\s*(?:#|<)/.test(raw)) {
      open = false;
      return;
    }
    if (/^\s*\|/.test(raw)) {
      open = false;
      if (/[a-z]/i.test(raw)) out.push({ line: i + 1, text: raw.trim(), table: true });
      return;
    }
    const item = /^\s*(?:[-*+]|\d+[.)])\s+/.test(raw);
    const said = raw
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
      .replaceAll(/\*\*|__|`/g, '')
      .trim();
    const last = out.at(-1);
    if (open && !item && last && /^[a-z(]/.test(said)) last.text += ` ${said}`;
    else if (/[a-z].*\s\S/i.test(said)) out.push({ line: i + 1, text: said });
    else {
      open = false;
      return;
    }
    open = !/[.!?;:]$/.test(said);
  });
  return out;
}

/** The rules read in a document, as drafts. */
function draft(io: Io, at: string[], json: boolean): number {
  if (at.length !== 1) throw new Error('Name one document: release draft policy.md');
  const path = at[0]!;
  const values: Record<string, ValueSpec> = {};
  const rules: RuleSpec[] = [];
  const ask: Array<{ line: number; text: string; ask: string }> = [];
  const unused = new Map<string, string[]>();
  const passed: Array<{ line: number; text: string }> = [];
  for (const { line, text, table } of sentencesIn(readFileSync(resolve(io.cwd, path), 'utf8'))) {
    if (table) {
      passed.push({ line, text });
      continue;
    }
    const r = readPolicy(text);
    if (!r.ok) {
      ask.push({ line, text, ask: r.ask });
      continue;
    }
    const d = draftRule(`DRAFT-${rules.length + 1}`, r.policy, `${path}:${line}`);
    rules.push({ ...d.rule, because: text });
    Object.assign(values, d.values);
    if (r.policy.unused.length) unused.set(d.rule.id, r.policy.unused);
  }
  if (json)
    io.say(
      JSON.stringify({ values, rules, ask, notRead: passed, notUsed: Object.fromEntries(unused) }, null, 2),
    );
  else {
    io.say(
      rules.length
        ? `${many(rules.length, 'draft')}. Each needs a person to agree to it. Until then it can ask for a look, and never stop a release.`
        : 'No rule could be read here.',
    );
    for (const r of rules) {
      const left = unused.get(r.id);
      io.say(
        `\n  ${r.source}  ${clean(r.because!)}\n    ${r.rule}${left ? `\n    Not used: ${left.map(clean).join(', ')}` : ''}`,
      );
    }
    if (ask.length) io.say(`\nTo ask about, ${ask.length}:`);
    for (const a of ask) io.say(`  ${path}:${a.line}  ${short(a.text, 80)}\n    ${clean(a.ask)}`);
    if (passed.length) io.say(`\nIn a table, so not read, ${passed.length}:`);
    for (const p of passed) io.say(`  ${path}:${p.line}  ${short(clean(p.text), 80)}`);
  }
  // What nobody could read is not passed over.
  return ask.length || passed.length || !rules.length ? EXIT.UNCHECKED : 0;
}

async function again(io: Io, at: string[], json: boolean): Promise<number> {
  if (at.length !== 1) throw new Error('Name one result: release replay result.json');
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(resolve(io.cwd, at[0]!), 'utf8'));
  } catch (e) {
    throw new Error(`${at[0]} cannot be read: ${(e as Error).message}`, { cause: e });
  }
  const r = await replay(raw);
  io.say(
    json
      ? JSON.stringify({ same: r.same, why: r.why })
      : r.same
        ? r.why
        : `This is not what it was. ${r.why}`,
  );
  return r.same ? 0 : 1;
}

function inspect(io: Io, a: Assembled, json: boolean): number {
  const o = openRelease({ ...a.file, changes: [] });
  if (!o.ok)
    throw new Error(
      ['The release file cannot be read:', ...o.problems.map((p) => `  ${p.at}: ${p.why}`)].join('\n'),
    );
  const get = stateWith(o.release, []);
  const rules = o.release.atoms.map((x) => {
    const t = tryAtom(x, get);
    return { rule: x.id, now: t.on === undefined ? 'not known' : t.on ? 'holds' : 'broken', text: x.text };
  });
  if (json) {
    io.say(JSON.stringify({ values: a.file.values, rules, unread: a.unread }, null, 2));
  } else {
    const wide = Math.min(48, Math.max(0, ...Object.keys(a.file.values).map((k) => k.length)));
    io.say(`${many(Object.keys(a.file.values).length, 'value')}:`);
    for (const [k, v] of Object.entries(a.file.values))
      io.say(
        `  ${k.padEnd(wide)}  ${String(v.value ?? 'not known').padEnd(10)}  ${[v.owner, v.source].filter(Boolean).join(', ')}`,
      );
    io.say(`\n${many(rules.length, 'rule')}:`);
    for (const r of rules) io.say(`  ${r.rule}  ${r.now}\n    ${r.text}`);
    for (const r of [...o.release.unread, ...o.release.resting]) io.say(`  ${r.rule}  not used: ${r.why}`);
    if (a.unread.length) io.say('\nNot known:');
    for (const u of a.unread) io.say(`  ${u.key}: ${u.why}`);
  }
  return rules.some((r) => r.now === 'broken')
    ? EXIT.STOP
    : a.unread.length || o.release.unread.length || !rules.length || rules.some((r) => r.now === 'not known')
      ? EXIT.UNCHECKED
      : 0;
}

async function start(io: Io, wanted = 'contextcourt.release.json'): Promise<number> {
  const path = resolve(io.cwd, wanted);
  const there = await findFile(io.cwd, undefined, [null]).catch(() => null);
  if (existsSync(path) || there)
    throw new Error(`${there?.path ?? wanted} is there already, so it was left alone.`);
  const found = await candidates(io.cwd);
  const n = Object.keys(found).length;
  // With nothing found, a file that works is a better start than an empty one.
  const file: RepoFile | ReleaseFile = n
    ? { contextcourt: FORMAT, name: 'Settings that depend on each other', values: found, rules: [] }
    : PAYMENTS;
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
  io.say(
    n
      ? `Added ${wanted} with ${many(n, 'setting')} that may depend on each other. Keep the ones that do, then write what must hold:\n\n` +
          `  "rules": [{ "id": "R-1", "rule": "${Object.keys(found)[0]} <= ...", "owner": "...", "because": "..." }]\n\n` +
          'See what it reads:  contextcourt release inspect'
      : `Added ${wanted}. No settings were found here, so it holds an example. Try:  contextcourt release explain ${wanted}`,
  );
  return 0;
}
