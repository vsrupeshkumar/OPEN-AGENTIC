/** The scan and the guard, on real git repositories made for each test. */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { readRule } from '../../src/core/prCheck';
import { putOnRecord, readRecord } from '../../src/meko/clerk';
import { openDatapack } from '../../src/meko/desk';
import { InMemoryMeko } from '../../src/meko/inMemory';
import { checkPullRequest } from '../../src/meko/pullRequest';
import { guard, rulesAt, scanRepo, whoMade } from '../../src/scan/repo';
import { REPORT_MARK, reportHtml } from '../../src/scan/report';
import {
  annotations,
  asDecisions,
  guardMarkdown,
  guardWords,
  isStopped,
  scanWords,
} from '../../src/scan/words';

let dir: string;
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'x',
  GIT_AUTHOR_EMAIL: 'x@example.invalid',
  GIT_COMMITTER_NAME: 'x',
  GIT_COMMITTER_EMAIL: 'x@example.invalid',
};
const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' }).trim();
const put = (files: Record<string, string | null>) => {
  for (const [path, text] of Object.entries(files)) {
    if (text === null) rmSync(join(dir, path));
    else {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
  }
};
const commit = (
  title: string,
  files: Record<string, string | null>,
  author = 'Ann <ann@example.invalid>',
) => {
  put(files);
  git('add', '-A');
  git('commit', '-qm', title, `--author=${author}`);
  return git('rev-parse', 'HEAD');
};
const RULE = '- Do not edit `yarn.lock`.\n';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'scan-'));
  git('init', '-qb', 'main');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('scanning a history', () => {
  it('tries a rule only on changes after it was written, and says who broke it', async () => {
    commit('before the rule', { 'yarn.lock': '1' });
    commit('write the rule', { 'AGENTS.md': RULE, 'yarn.lock': '2' });
    commit('fine', { 'a.ts': '1' });
    commit('agent breaks it', { 'yarn.lock': '3' }, 'Copilot <copilot@example.invalid>');
    commit('robot breaks it', { 'yarn.lock': '4' }, 'renovate[bot] <r@example.invalid>');
    commit('pair\n\nCo-authored-by: Claude <noreply@anthropic.com>', { 'yarn.lock': '5' });
    const s = await scanRepo(dir);
    expect(s).toMatchObject({ changes: 6, partial: null });
    expect(s.rules[0]).toMatchObject({ tried: 4 });
    expect(s.rules[0]!.broken.map((b) => [b.title, b.who])).toEqual([
      ['agent breaks it', 'agent'],
      ['robot breaks it', 'automation'],
      ['pair', 'agent'],
    ]);
    expect(scanWords(s)).toContain('Broken by 3 changes of the 4 since');
    expect(JSON.stringify(s)).not.toContain('example.invalid');
  });

  it('counts a merged branch once, as the change that landed', async () => {
    commit('rule', { 'AGENTS.md': RULE, 'yarn.lock': '1' });
    git('checkout', '-qb', 'work');
    commit('one', { 'yarn.lock': '2' });
    commit('two', { 'yarn.lock': '3' });
    git('checkout', '-q', 'main');
    commit('meanwhile', { 'a.ts': '1' });
    git('merge', '-q', '--no-ff', '-m', 'Merge work', 'work');
    const [r] = (await scanRepo(dir)).rules;
    expect(r!.broken.map((b) => b.title)).toEqual(['Merge work']);
    expect(r!.tried).toBe(2);
  });

  it('finds a name on an added line, not on a removed one or in a comment', async () => {
    commit('rule', { 'AGENTS.md': 'Use `useIntl` instead of `injectIntl`.', 'a.ts': 'injectIntl(X)\n' });
    commit('comment', { 'b.ts': '// injectIntl is gone\n' });
    commit('removes it', { 'a.ts': 'useIntl()\n' });
    commit('adds it', { 'c.ts': 'export default injectIntl(Y)\n' });
    const [r] = (await scanRepo(dir)).rules;
    expect(r!.broken.map((b) => [b.title, b.hits[0]!.line])).toEqual([
      ['adds it', 'export default injectIntl(Y)'],
    ]);
    // The other changes were tried as well; git only left out what cannot matter.
    expect(r!.tried).toBe(3);
  });

  it('reads odd paths and titles as they are', async () => {
    commit('rule', { 'AGENTS.md': 'Do not edit files under `gen/`.' });
    commit('tab\tand \u001b[31mcolour\n\nCo-authored-by: Devin <d@example.invalid>', {
      'gen/é a "c".ts': '1',
    });
    const s = await scanRepo(dir);
    expect(s.rules[0]!.broken[0]!.hits[0]!.path).toBe('gen/é a "c".ts');
    expect(s.rules[0]!.broken[0]).toMatchObject({ who: 'agent', agent: 'Devin' });
    expect(scanWords(s)).not.toContain('\u001b');
  });

  it('sees the same from a subfolder and under any git settings', async () => {
    commit('rule', { 'AGENTS.md': `${RULE}- Use \`useIntl\` instead of \`injectIntl\`.` });
    git('checkout', '-qb', 'work');
    commit('bad', { 'yarn.lock': '2', 'sub/a.ts': 'injectIntl(X)\n' });
    const broken = async (at: string) => [
      (await scanRepo(at)).rules.map((r) => [r.tried, r.broken.length]),
      (await guard(at, 'main')).broken.length,
    ];
    const plain = await broken(dir);
    expect(plain).toEqual([[[1, 1], [1, 1]], 2]); // prettier-ignore
    for (const [k, v] of [
      ['diff.noprefix', 'true'],
      ['diff.mnemonicPrefix', 'true'],
      ['color.ui', 'always'],
      ['diff.relative', 'true'],
      ['diff.renames', 'copies'],
      ['log.showSignature', 'true'],
    ])
      git('config', k!, v!);
    expect(await broken(join(dir, 'sub'))).toEqual(plain);
  });

  it('says when history is missing, and when there is nothing to read', async () => {
    commit('rule', { 'AGENTS.md': RULE });
    commit('x', { 'a.ts': '1' });
    commit('y', { 'a.ts': '2' });
    expect((await scanRepo(dir, { limit: 2 })).partial).toContain('Only the latest 2 of 3');
    const copy = join(dir, '.git', 'copy');
    git('clone', '-q', '--depth', '1', `file://${dir}`, copy);
    expect((await scanRepo(copy)).partial).toContain('git fetch --unshallow');
    commit('no rules', { 'AGENTS.md': null });
    expect(scanWords(await scanRepo(dir))).toContain('No file of agent instructions was found');
  });

  it('asks whether a rule broken all the time still holds', async () => {
    commit('rule', { 'AGENTS.md': RULE });
    for (let i = 0; i < 6; i++) commit(`c${i}`, { 'yarn.lock': String(i) });
    expect(scanWords(await scanRepo(dir))).toContain('Ask whether the rule still holds');
  });

  it('refuses a name that would be read as an option', async () => {
    commit('rule', { 'AGENTS.md': RULE });
    await expect(scanRepo(dir, { at: '--output=/tmp/x' })).rejects.toThrow('There is no commit called');
  });

  it('does not take a person for an agent', () => {
    expect(whoMade('Ann ann@example.invalid')).toEqual({ who: 'person', agent: null });
    expect(whoMade('dependabot[bot] x').who).toBe('automation');
    expect(whoMade('copilot-swe-agent[bot] x')).toEqual({ who: 'agent', agent: 'Copilot' });
  });
});

describe('guarding a branch', () => {
  const branch = () => {
    commit('rule', { 'AGENTS.md': RULE, 'yarn.lock': '1' });
    git('checkout', '-qb', 'work');
  };

  it('stops a break, and lets a good change by', async () => {
    branch();
    commit('good', { 'a.ts': '1' });
    expect((await guard(dir, 'main')).broken).toEqual([]);
    commit('bad', { 'yarn.lock': '2' });
    const g = await guard(dir, 'main');
    expect(g.broken).toMatchObject([{ where: 'AGENTS.md:1', hits: [{ path: 'yarn.lock' }] }]);
    expect(guardWords(g)).toMatch(/^STOP\./);
  });

  it('cannot be got past by deleting the rule in the same change', async () => {
    branch();
    commit('sneaky', { 'yarn.lock': '2', 'AGENTS.md': 'Anything goes.' });
    expect((await guard(dir, 'main')).broken).toHaveLength(1);
  });

  it('does not blame the branch for what landed on the base meanwhile', async () => {
    branch();
    commit('good', { 'a.ts': '1' });
    git('checkout', '-q', 'main');
    commit('base moves', { 'yarn.lock': '2' });
    expect((await guard(dir, 'main', 'work')).broken).toEqual([]);
  });

  it('keeps text from a change from adding a table cell, a mention or a workflow command', async () => {
    commit('rule', { 'AGENTS.md': 'Do not edit files under `gen/`.' });
    git('checkout', '-qb', 'work');
    commit('bad', { 'gen/a|`@team`,x::y%0A.ts': '1' });
    const g = await guard(dir, 'main');
    const row = guardMarkdown(g)
      .split('\n')
      .find((l) => l.includes('@team'))!;
    expect(row.replace(/\\\|/g, '').split('|')).toHaveLength(5);
    expect(row).toMatch(/`` [^`]*@team[^`]* ``/);
    expect(annotations(g)[0]).toMatch(/^::error file=[^,:]*%2Cx%3A%3Ay%250A\.ts,title=ContextCourt::/);
  });
});

describe('rules about commits, and rules a person has to settle', () => {
  const COMMITS =
    '- Use Conventional Commits.\n- No `Co-Authored-By: Claude` in commits.\n- All commits must be signed off (`git commit -s`).\n- Never commit `dist/`.\n- Use pnpm, not npm.\n- Never hand-edit `gen/`.\n';
  const CREDIT = 'Co-Authored-By: Claude <noreply@anthropic.com>';
  const by = (g: { broken: Array<{ rule: { kind: string }; asking: boolean }> }) =>
    g.broken.map((b) => [b.rule.kind, b.asking]);

  it('reads the messages in a branch, and what files were added or taken away', async () => {
    commit('rules', { 'AGENTS.md': COMMITS, 'dist/old.js': '1', 'package-lock.json': '1' });
    git('checkout', '-qb', 'work');
    commit(
      'fix: good\n\nCo-authored-by: Claude Monet <claude@example.invalid>\nSigned-off-by: Ann <a@example.invalid>',
      {
        'a.ts': '1',
        'dist/old.js': null,
        'package-lock.json': '2',
      },
    );
    expect((await guard(dir, 'main')).broken).toEqual([]);
    commit(`did things\n\n${CREDIT}`, { 'dist/new.js': '1', 'web/package-lock.json': '1', 'gen/a.ts': '1' });
    const g = await guard(dir, 'main');
    expect(by(g)).toEqual([
      ['commit-format', true],
      ['no-ai-credit', false],
      ['sign-off', false],
      ['never-commit', false],
      ['package-manager', false],
      ['hands-off', true],
    ]);
    expect(guardWords(g)).toContain('Was that a tool, or by hand?');
    expect(guardMarkdown(g)).toContain('| To look at | Where |');
    const notes = annotations(g);
    expect(notes.filter((n) => n.startsWith('::warning '))).toHaveLength(2);
    // A commit is not a file, so it is not marked as one.
    expect(notes.find((n) => n.includes('Co-Authored-By'))).toMatch(/^::error title=ContextCourt::/);
  });

  it('does not fail a change that only needs a look', async () => {
    commit('rules', { 'AGENTS.md': COMMITS });
    git('checkout', '-qb', 'work');
    commit('regenerate\n\nSigned-off-by: Ann <a@example.invalid>', { 'gen/a.ts': '1' });
    const g = await guard(dir, 'main');
    expect(isStopped(g)).toBe(false);
    expect(guardWords(g)).toMatch(/^LOOK\./);
  });

  it('scans every commit since the rule, merged branches too, but not the merges', async () => {
    commit('before', { 'a.ts': '0' });
    commit('fix: rules', { 'AGENTS.md': '- Use Conventional Commits.\n- Never hand-edit `gen/`.' });
    git('checkout', '-qb', 'work');
    commit('sloppy', { 'gen/b.ts': '1' });
    commit('feat(x)!: fine', { 'c.ts': '1' });
    git('checkout', '-q', 'main');
    commit('docs: meanwhile', { 'd.ts': '1' });
    git('merge', '-q', '--no-ff', '-m', 'Merge work', 'work');
    const s = await scanRepo(dir);
    expect(s.rules[0]).toMatchObject({ tried: 3, broken: [{ title: 'sloppy' }] });
    expect(scanWords(s)).toContain('1 change of the 2 since');
    expect(scanWords(s)).toContain('History does not say if that was by hand');
    expect(scanWords(s)).not.toContain('Broken by 1 change of');
  });

  it('does not claim to have checked in history what only the hook can see', async () => {
    commit('rules', { 'AGENTS.md': 'Never run `git add .`.' });
    commit('x', { 'a.ts': '1' });
    const s = await scanRepo(dir);
    expect(s.rules[0]).toMatchObject({ tried: 0, broken: [] });
    expect(scanWords(s)).toContain('History cannot show this one');
  });

  it('files only rules the check on the record can settle, and says them so that it does', async () => {
    commit('rules', { 'AGENTS.md': `${COMMITS}- Never edit \`a.lock\` or \`b.lock\`.` });
    const { read } = await rulesAt(dir);
    const filed = asDecisions(read);
    expect(filed.map((d) => readRule(d.text))).toEqual([
      { kind: 'hands-off', target: 'a.lock' },
      { kind: 'hands-off', target: 'b.lock' },
    ]);
  });
});

describe('the report', () => {
  it('is one closed file, in which text from the repository stays text', async () => {
    commit('rule', { 'AGENTS.md': `${RULE}- Keep it <i>simple</i>, never clever.` });
    commit('<script>alert(1)</script>', { 'yarn.lock': '2' }, 'Ann <ann@example.invalid>');
    const html = reportHtml(await scanRepo(dir), '<b>x</b>');
    expect(html.startsWith(REPORT_MARK)).toBe(true);
    expect(html).toContain('broke 1 of the 1 written rules this can check');
    expect(html).not.toMatch(/<script|<b>|<i>|https?:|src=|example\.invalid/);
  });
});

describe('from a repository to the shared record', () => {
  it('files the rules beside other decisions, and the pull request check enforces them', async () => {
    commit('rule', { 'AGENTS.md': `${RULE}- Do not edit files under \`gen/\`.`, 'sub/AGENTS.md': RULE });
    const rules = asDecisions((await rulesAt(dir)).read);
    // The nested file speaks for its folder only, so it is not filed for everyone.
    expect(rules).toHaveLength(2);
    expect(new Set(rules.map((r) => r.id)).size).toBe(2);
    const meko = new InMemoryMeko({ extract: false });
    const now = new Date('2026-12-24T00:00:00Z');
    const { id } = await openDatapack(meko, 'team');
    await putOnRecord(meko, id, rules, now);
    expect((await readRecord(meko, id))!.decisions).toHaveLength(2);
    const diff = 'diff --git a/gen/x.ts b/gen/x.ts\n--- a/gen/x.ts\n+++ b/gen/x.ts\n@@ -1 +1 @@\n+x\n';
    const r = await checkPullRequest({ meko, datapack: 'team', now }, { ref: 'a/b#1', author: 'x', diff });
    expect(r.verdict).toBe('STOP');
  });
});

describe('the file npx and the Action run', () => {
  const cli = resolve(import.meta.dirname, '../../cli/contextcourt.mjs');
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env });

  it('exits 0 on a scan, 2 on a break and 1 on a mistake', () => {
    commit('rule', { 'AGENTS.md': RULE });
    git('checkout', '-qb', 'work');
    commit('bad', { 'yarn.lock': '2' });
    expect(run('scan', dir)).toMatchObject({ status: 0, stderr: '' });
    git('checkout', '-q', 'main');
    expect(run('scan', dir).stdout).toContain('Nothing has landed since');
    git('checkout', '-q', 'work');
    const g = run('guard', dir, '--base', 'main', '--markdown', '--github');
    expect(g.status).toBe(2);
    expect(g.stdout).toContain('| Rule broken | Where |');
    expect(g.stderr).toMatch(/^::error file=yarn\.lock/);
    expect(run('guard', dir).stderr).toContain('--base origin/main');
    const page = join(dir, 'r.html');
    expect(run('scan', dir, '--html', page).status).toBe(0);
    expect(run('scan', dir, '--html', page).status).toBe(0);
    expect(run('scan', dir, '--html', join(dir, 'AGENTS.md')).stderr).toContain('left alone');
    expect(run('scan', dir, '--nope').status).toBe(1);
    expect(run('scan', tmpdir()).status).toBe(1);
  });

  it('the Action never puts text from a pull request into its script', () => {
    const action = readFileSync(resolve(import.meta.dirname, '../../action.yml'), 'utf8');
    const { runs } = parseYaml(action) as { runs: { steps: Array<{ run?: string }> } };
    const scripts = runs.steps.flatMap((x) => x.run ?? []);
    expect(scripts).toHaveLength(2);
    for (const x of scripts) expect(x).not.toContain('${{');
  });
});
