/**
 * The ContextCourt command line.
 *
 * On any git repository, with no account and no network:
 *
 *   scan [dir] [--all] [--json] [--limit n] [--html file]    the rules in AGENTS.md and the like, and which past changes broke them
 *   guard [dir] --base <ref> [--markdown] [--github]    check this branch against the rules at the base; exit 2 on a break
 *   init [dir]                  add the hook and the workflow to a repository; never writes over anything
 *   release <command>           changes that are each fine, held against every rule together: release help
 *   hook                        Claude Code PreToolUse hook (event on stdin): stops an edit or a command that breaks a rule
 *
 * On a shared record. Needs MEKO_MCP_URL and MEKO_TOKEN; the datapack is MEKO_DATAPACK, or contextcourt-decisions.
 *
 *   scan [dir] --record         also put those rules on the shared record, beside the decisions already there
 *   record <file.json>          put decisions on file: [{ "id", "text", "source" }]
 *   check [file] [--author x]   check a plan from a file or stdin; exit 2 on STOP, 3 on REVIEW, 4 on UNCHECKED
 *   pr [diff] --ref x [--author x] [--markdown]    check a change (git diff, from a file or stdin); same exit codes
 *   why [plan|receipt|last]     why it was ruled that way, in plain words, from Meko alone
 *   resume [--now]              finish the checks that died partway, from the trace in Meko
 *   audit                       rebuild every ruling from Meko and try it again; exit 1 if any does not add up
 *   preview add|amend <id> <text>, preview withdraw <id>    which rulings would flip
 *   change  add|amend <id> <text>, change  withdraw <id>    make the change and file the retrials
 *   recall                      try every past plan again on the record as it stands, and file what flipped
 *   hook                        the same hook on ExitPlanMode: checks the plan
 *   mcp                         MCP server on stdio
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { mekoFromEnv } from '../src/meko/client';
import { putOnRecord, readRecord } from '../src/meko/clerk';
import { openDatapack } from '../src/meko/desk';
import { OUTCOME_WORDS, auditDocket, docketTotals, readCourtTurns } from '../src/meko/docket';
import { checkOnePlan, hookReply, openRecord, type GateOptions } from '../src/meko/gate';
import { answerMcp, overdueWords, retrialWords, toAmendment } from '../src/meko/mcpServer';
import { checkPullRequest } from '../src/meko/pullRequest';
import { resumeChecks, unfinished } from '../src/meko/resume';
import { changeRecord } from '../src/meko/retrial';
import { whyCase } from '../src/meko/why';
import { releaseCommand } from '../src/release-cli/command';
import { ACTS, actReply } from '../src/scan/act';
import { init } from '../src/scan/init';
import { REPORT_MARK, reportHtml } from '../src/scan/report';
import { guard, rootOf, rulesAt, scanRepo } from '../src/scan/repo';
import {
  RULE_ID,
  annotations,
  asDecisions,
  guardMarkdown,
  guardWords,
  isStopped,
  many,
  scanWords,
} from '../src/scan/words';

const say = (s: string) => process.stdout.write(`${s}\n`);
const EXIT = { CLEAR: 0, STOP: 2, REVIEW: 3, UNCHECKED: 4 } as const;
const recordFile = z.array(
  z.object({
    id: z.string().regex(/^[A-Za-z0-9_.:-]{1,80}$/),
    text: z.string().min(1),
    source: z.enum(['confluence', 'jira', 'manual']).default('manual'),
    stale: z.boolean().optional(),
    restricted: z.boolean().optional(),
    from: z.string().optional(),
    until: z.string().optional(),
    cite: z.string().optional(),
  }),
);

/** Takes `--flag value` and `--flag` out of the arguments, and refuses what is left over. */
function options(args: string[], values: string[], flags: string[]) {
  const { values: got, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: Object.fromEntries([
      ...values.map((v) => [v, { type: 'string' as const }]),
      ...flags.map((f) => [f, { type: 'boolean' as const }]),
    ]),
  });
  if (positionals.length > 1) throw new Error(`One folder at a time: ${positionals.join(', ')}`);
  return { ...got, dir: positionals[0] ?? '.' } as Record<string, string | boolean | undefined> & {
    dir: string;
  };
}

async function onRepo(command: string, args: string[]): Promise<number> {
  if (command === 'guard') {
    const o = options(args, ['base', 'head'], ['markdown', 'github']);
    if (!o.base) throw new Error('Name what to compare with: --base origin/main');
    const g = await guard(o.dir, String(o.base), String(o.head ?? 'HEAD'));
    say(o.markdown ? guardMarkdown(g) : guardWords(g));
    // On stderr, so the page the output goes to does not carry them.
    if (o.github) for (const line of annotations(g)) process.stderr.write(`${line}\n`);
    return isStopped(g) ? EXIT.STOP : EXIT.CLEAR;
  }
  if (command === 'init') return start(options(args, [], []).dir);
  const o = options(args, ['limit', 'html'], ['all', 'json', 'record']);
  const limit = o.limit === undefined ? undefined : Number(o.limit);
  if (limit !== undefined && !(Number.isInteger(limit) && limit > 0))
    throw new Error('--limit takes a whole number.');
  if (o.record) return recordRules(o.dir);
  const page = o.html === undefined ? null : String(o.html);
  if (page !== null && existsSync(page) && !readFileSync(page, 'utf8').startsWith(REPORT_MARK))
    throw new Error(`${page} is there already and is not a report, so it was left alone.`);
  const s = await scanRepo(o.dir, limit ? { limit } : {});
  if (page !== null) {
    writeFileSync(page, reportHtml(s, basename(await rootOf(o.dir)) || 'This repository'));
    process.stderr.write(`Report written to ${page}. It holds titles and paths from this repository.\n`);
  }
  say(o.json ? JSON.stringify(s, null, 2) : scanWords(s, Boolean(o.all)));
  return 0;
}

const DID = { made: 'Added  ', changed: 'Changed', kept: 'As it was' } as const;
async function start(dir: string): Promise<number> {
  const self = fileURLToPath(import.meta.url);
  if (!self.endsWith('contextcourt.mjs'))
    throw new Error('Run the built file: node cli/contextcourt.mjs init');
  const root = await rootOf(dir);
  for (const s of init(root, self)) say(`${DID[s.what]}  ${s.path}`);
  let count = 0;
  try {
    count = (await rulesAt(root)).read.length;
  } catch {
    // No commit yet, so no rule in force.
  }
  say(
    `\n${many(count, 'rule')} in force here. The hook reads them as committed, and tells Claude Code before it breaks one.\n` +
      'The workflow only reports for now: set mode to block when you trust it.\n' +
      'Nothing was committed. Look at the change, then commit it.',
  );
  return 0;
}

/** Files the repository's rules beside the decisions already on record, and takes off the rules it no longer has. */
async function recordRules(dir: string): Promise<number> {
  const meko = mekoFromEnv();
  if (!meko) throw new Error('--record needs MEKO_MCP_URL and MEKO_TOKEN. Without it, scan needs neither.');
  const { read } = await rulesAt(dir);
  const rules = asDecisions(read);
  if (!rules.length) throw new Error('There is no rule here to put on record.');
  const { id } = await openDatapack(meko, process.env.MEKO_DATAPACK?.trim() || 'contextcourt-decisions');
  const others = ((await readRecord(meko, id))?.decisions ?? []).filter((d) => !RULE_ID.test(d.id));
  const r = await putOnRecord(meko, id, [...others, ...rules], new Date());
  say(
    r.alreadyOnFile
      ? `Already on file: version ${r.number}.`
      : `Version ${r.number} filed: ${r.added.length} added, ${r.changed.length} changed, ${r.removed.length} taken off.`,
  );
  if (rules.length < read.length)
    say(
      `${read.length - rules.length} left out: each speaks for one folder only, or is a kind the check on the record cannot settle.`,
    );
  return 0;
}

async function main(): Promise<number> {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'scan' || command === 'guard' || command === 'init') return onRepo(command, args);
  if (command === 'release')
    return releaseCommand(args, {
      cwd: process.cwd(),
      say,
      warn: (s) => void process.stderr.write(`${s}\n`),
    });
  let event: unknown;
  if (command === 'hook') {
    try {
      event = JSON.parse(readFileSync(0, 'utf8'));
    } catch {
      return 0;
    }
    const tool = (event as { tool_name?: unknown } | null)?.tool_name;
    if (typeof tool === 'string' && ACTS.split('|').includes(tool)) {
      try {
        const r = await actReply(event);
        if (r) say(JSON.stringify(r));
      } catch (e) {
        // The hook must never break the session it runs in, and must not pass for a check it did not do.
        say(
          JSON.stringify({
            systemMessage: `ContextCourt: this step was NOT CHECKED. ${(e as Error).message}`,
          }),
        );
      }
      return 0;
    }
  }
  const meko = mekoFromEnv();
  const datapack = process.env.MEKO_DATAPACK?.trim() || 'contextcourt-decisions';
  if (!meko) {
    const why = 'Set MEKO_MCP_URL and MEKO_TOKEN.';
    // The hook must never break the session it runs in.
    if (command === 'hook') say(JSON.stringify({ systemMessage: `ContextCourt: plan NOT CHECKED. ${why}` }));
    else process.stderr.write(`${why}\n`);
    return command === 'hook' ? 0 : 1;
  }
  const o: GateOptions = { meko, datapack };
  switch (command) {
    case 'record': {
      const decisions = recordFile.parse(JSON.parse(readFileSync(args[0] ?? 0, 'utf8')));
      const { id } = await openDatapack(meko, datapack);
      const r = await putOnRecord(meko, id, decisions as Parameters<typeof putOnRecord>[2], new Date());
      say(
        r.alreadyOnFile
          ? `Already on file: version ${r.number}.`
          : `Version ${r.number} filed: ${r.added.length} added, ${r.changed.length} changed, ${r.removed.length} taken off.`,
      );
      if (!r.alreadyOnFile && r.number > 1)
        say('Past plans were not tried again. To do that: contextcourt recall');
      return 0;
    }
    case 'check': {
      const at = args.indexOf('--author');
      const author = at >= 0 ? (args.splice(at, 2)[1] ?? 'cli') : 'cli';
      const r = await checkOnePlan(o, { text: readFileSync(args[0] ?? 0, 'utf8'), author });
      say(r.message);
      return EXIT[r.verdict];
    }
    case 'pr': {
      const take = (flag: string) => {
        const at = args.indexOf(flag);
        return at >= 0 ? args.splice(at, 2)[1] : undefined;
      };
      const ref = take('--ref');
      const author = take('--author') ?? 'cli';
      const markdown = args.includes('--markdown');
      const from = args.find((a) => !a.startsWith('--'));
      if (!ref) throw new Error('Name the pull request: --ref acme/app#12');
      const r = await checkPullRequest(o, { diff: readFileSync(from ?? 0, 'utf8'), author, ref });
      say(markdown ? r.markdown : r.message);
      return EXIT[r.verdict];
    }
    case 'audit': {
      const { datapackId } = await openRecord(o);
      const a = await auditDocket(meko, datapackId);
      if (a.record) say(`Record version ${a.record.number}: ${a.record.decisions} decisions.`);
      for (const c of a.cases) {
        say(`${c.planId.padEnd(18)} ${c.verdict.padEnd(9)} ${OUTCOME_WORDS[c.outcome]}`);
        for (const f of c.findings) say(`    ${f}`);
      }
      for (const p of a.problems) say(`! ${p}`);
      if (unfinished(await readCourtTurns(meko, datapackId)).length)
        say('Some checks died before they were done. To finish them: contextcourt resume');
      for (const line of overdueWords(await changeRecord(meko, datapackId, null, { record: false })))
        say(line);
      const bad = a.cases.filter((c) => c.outcome === 'does-not-add-up').length;
      const same = a.cases.filter((c) => c.outcome === 'reproduced' || c.outcome === 'record-changed').length;
      say(`${same} of ${a.cases.length} rulings reproduced from Meko alone; ${bad} do not add up.`);
      const t = docketTotals(a);
      say(
        `${t.complete} of ${t.rulings} have every handoff on file; ${t.resumed} were finished after the check died.`,
      );
      say(
        `About ${t.tokensRead} tokens read, ${t.tokensWhole} for the whole record each time; no model was called` +
          (t.medianMs === null
            ? '.'
            : `; from plan to filed case ${t.medianMs} ms median, ${t.slowestMs} ms slowest.`),
      );
      return bad || a.problems.length ? 1 : 0;
    }
    case 'why': {
      const { datapackId } = await openRecord(o);
      say(await whyCase(await auditDocket(meko, datapackId), args[0] ?? 'last'));
      return 0;
    }
    case 'resume': {
      let young = 0;
      const done = await resumeChecks(o, {
        ...(args.includes('--now') ? { idleMs: 0 } : {}),
        waiting: (n) => (young = n),
      });
      for (const d of done)
        say(
          `${d.planId} (${d.author}), ${d.from} when it died: ` +
            (d.problem ? `not finished, ${d.problem}` : `${d.verdict}. ${d.sentence}`),
        );
      const failed = done.filter((d) => d.problem).length;
      say(`${done.length - failed} finished${failed ? `; ${failed} could not be` : ''}.`);
      if (young)
        say(
          `${young} began less than two minutes ago and may still be running. To finish them anyway: contextcourt resume --now`,
        );
      return failed ? 1 : 0;
    }
    case 'preview':
    case 'change': {
      const [kind = '', id = '', ...words] = args;
      if (!['add', 'amend', 'withdraw'].includes(kind) || !id)
        throw new Error(`Use: ${command} add|amend <id> <text>, or ${command} withdraw <id>`);
      const change = toAmendment({ kind, id, text: words.join(' ') });
      const { datapackId } = await openRecord(o);
      say(retrialWords(await changeRecord(meko, datapackId, change, { record: command === 'change' })));
      return 0;
    }
    case 'recall': {
      const { datapackId } = await openRecord(o);
      say(retrialWords(await changeRecord(meko, datapackId, null, { record: true })));
      return 0;
    }
    case 'hook': {
      const r = await hookReply(o, event);
      // Leave at once: a call Meko never answered would keep the process past the hook's own limit.
      await new Promise<void>((done) =>
        process.stdout.write(r ? `${JSON.stringify(r)}\n` : '', () => done()),
      );
      return process.exit(0);
    }
    case 'mcp': {
      // One at a time: two checks of one plan must not race to file it.
      for await (const line of createInterface({ input: process.stdin })) {
        if (!line.trim()) continue;
        let r: unknown;
        try {
          r = await answerMcp(o, JSON.parse(line));
        } catch {
          r = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Not JSON' } };
        }
        if (r) say(JSON.stringify(r));
      }
      return 0;
    }
    default:
      process.stderr.write(
        'On any git repository, with nothing to set up:\n' +
          '  contextcourt scan [dir]                 which of your written rules past changes broke\n' +
          '  contextcourt guard [dir] --base <ref>   check this branch against them; exit 2 on a break\n' +
          '  contextcourt init [dir]                 hold Claude Code and pull requests to them from now on\n' +
          '  contextcourt release compose --base <ref> <branches>   check several branches together\n' +
          '  contextcourt release help               the rest of the release commands\n' +
          'On a shared record in Meko: record, check, pr, why, resume, audit, preview, change, recall, hook, mcp.\n',
      );
      return command === undefined || command === 'help' || command === '--help' ? 0 : 1;
  }
}

main().then(
  (code) => (process.exitCode = code),
  (e: unknown) => {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  },
);
