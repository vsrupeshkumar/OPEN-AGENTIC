/** `contextcourt release` on real git repositories, through the built file, the way a person or the Action runs it. */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Report } from '../../src/release-cli/report';

const CLI = resolve(import.meta.dirname, '../../cli/contextcourt.mjs');
const GATE = resolve(import.meta.dirname, '../../scripts/release-gate.sh');
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'x',
  GIT_AUTHOR_EMAIL: 'x@example.invalid',
  GIT_COMMITTER_NAME: 'x',
  GIT_COMMITTER_EMAIL: 'x@example.invalid',
};
const dirs: string[] = [];
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), 'release-'));
  dirs.push(d);
  return d;
};
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' }).trim();
const put = (dir: string, path: string, text: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const run = (dir: string, ...args: string[]) => {
  const r = spawnSync('node', [CLI, 'release', ...args], { cwd: dir, env, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

const FILES = {
  'checkout/config.json': '{ "retry": { "window": "30s" } }',
  'messages/queue.yaml': 'queue:\n  max_delay: 10s\n',
  'payments/deploy.yaml':
    'apiVersion: v1\nkind: Service\nmetadata: { name: api }\n---\nkind: Deployment\nmetadata: { name: api }\nspec:\n  containers:\n    - name: api\n      env:\n        - { name: DEDUP_RETENTION, value: 120s }\n',
};
const RELEASE = {
  contextcourt: 'release/1',
  name: 'Payments',
  values: {
    'checkout.retry_window': { read: 'checkout/config.json#retry.window', owner: 'Checkout' },
    'messages.max_delay': { read: 'messages/queue.yaml#queue.max_delay', owner: 'Messages' },
    'payments.retention': {
      read: 'payments/deploy.yaml#Deployment/api:spec.containers[name=api].env[name=DEDUP_RETENTION].value',
      owner: 'Payments',
    },
  },
  rules: [
    {
      id: 'PAY-7',
      rule: 'payments.retention >= checkout.retry_window + messages.max_delay + 10s',
      owner: 'Payments',
    },
  ],
};
const branch = (dir: string, name: string, path: string, from: string, to: string) => {
  git(dir, 'checkout', '-qb', name, 'main');
  put(dir, path, readFileSync(join(dir, path), 'utf8').replace(from, to));
  git(dir, 'commit', '-qam', `change ${path}`);
  git(dir, 'checkout', '-q', 'main');
};

let repo: string;
beforeAll(() => {
  repo = temp();
  git(repo, 'init', '-qb', 'main');
  for (const [p, t] of Object.entries(FILES)) put(repo, p, t);
  put(repo, 'contextcourt.release.json', JSON.stringify(RELEASE));
  put(repo, 'README.md', 'a');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'start');
  branch(repo, 'a', 'checkout/config.json', '30s', '70s');
  branch(repo, 'b', 'messages/queue.yaml', '10s', '35s');
  branch(repo, 'c', 'payments/deploy.yaml', '120s', '100s');
  branch(repo, 'docs', 'README.md', 'a', 'b');
  branch(repo, 'broken', 'messages/queue.yaml', 'max_delay: 10s', 'max_delay: [');
  // Tries to loosen the rule it is held against, in the branch that breaks it.
  branch(repo, 'loose', 'contextcourt.release.json', '+ 10s', '- 100s');
  git(repo, 'checkout', '-q', 'loose');
  put(repo, 'payments/deploy.yaml', FILES['payments/deploy.yaml'].replace('120s', '5s'));
  git(repo, 'commit', '-qam', 'less');
  git(repo, 'checkout', '-q', 'main');
});

describe('contextcourt release', () => {
  it('lets each branch through and stops the three together', () => {
    for (const b of ['a', 'b', 'c']) expect(run(repo, 'check', '--base', 'main', b).code).toBe(0);
    for (const two of [
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'c'],
    ])
      expect(run(repo, 'compose', '--base', 'main', ...two).code).toBe(0);
    const r = run(repo, 'compose', '--base', 'main', 'a', 'b', 'c', '--json');
    expect(r.code).toBe(2);
    const report = JSON.parse(r.out) as Report;
    expect(report.result.broken[0]).toMatchObject({
      rule: 'PAY-7',
      worked: '100s >= 115s is false',
      short: '15s',
    });
    expect(report.result.broken[0]!.conflicts[0]).toMatchObject({ changes: ['a', 'b', 'c'], fewest: true });
    expect(report.groups).toHaveLength(8);
    expect(report.repairs!.repairs.every((p) => p.verdict === 'CLEAR')).toBe(true);
  });

  it('does not hold up a branch that has no part in the clash', () => {
    const args = ['compose', '--base', 'main', 'a', 'b', 'c', 'docs', '--of'];
    const other = run(repo, ...args, 'docs');
    expect(other.code).toBe(0);
    expect(other.out).toContain('docs has no part in it');
    expect(run(repo, ...args, 'a').code).toBe(2);
    expect(run(repo, ...args, 'nobody')).toMatchObject({
      code: 1,
      err: 'No branch here is called nobody.\n',
    });
  });

  it('holds a branch to the rules on the base, not to its own', () => {
    const r = run(repo, 'check', '--base', 'main', 'loose');
    expect(r.code).toBe(2);
    expect(r.out).toContain('5s >= 50s is false');
  });

  it('never calls a value it cannot read clear', () => {
    const r = run(repo, 'compose', '--base', 'main', 'a', 'broken');
    expect(r.code).toBe(4);
    expect(r.out).toContain('Not checked.');
    expect(r.out).toContain('messages.max_delay in broken');
  });

  it('does not count what the base moved since as the branch’s doing', () => {
    const d = temp();
    git(d, 'clone', '-q', repo, '.');
    for (const b of ['a', 'b', 'c']) git(d, 'branch', '-q', b, `origin/${b}`);
    put(d, 'messages/queue.yaml', FILES['messages/queue.yaml'].replace('10s', '12s'));
    git(d, 'commit', '-qam', 'main moves on');
    const report = JSON.parse(run(d, 'check', '--base', 'main', 'a', '--json').out) as Report;
    expect(report.changes).toEqual(['a']);
    expect(report.result.verdict).toBe('CLEAR');
  });

  it('checks what is not committed yet', () => {
    const d = temp();
    git(d, 'clone', '-q', repo, '.');
    expect(run(d, 'check')).toMatchObject({ code: 0 });
    put(d, 'payments/deploy.yaml', FILES['payments/deploy.yaml'].replace('120s', '45s'));
    const r = run(d, 'check');
    expect(r.code).toBe(2);
    expect(r.out).toContain('uncommitted breaks PAY-7');
  });

  it('shows the values and rules, and the ways to fix it', () => {
    const seen = run(repo, 'inspect');
    expect(seen.code).toBe(0);
    expect(seen.out).toMatch(/payments\.retention\s+120s/);
    expect(seen.out).toContain('PAY-7  holds');
    expect(run(repo, 'repair', '--base', 'main', 'a', 'b', 'c').out).toContain(
      'Set checkout.retry_window to 55s, not 70s',
    );
    const full = run(repo, 'explain', '--base', 'main', 'a', 'b', 'c').out;
    expect(full).toContain('STOP       a + b + c');
    expect(run(repo, 'compose', '--base', 'main', 'a', 'b', 'c', '--markdown').out).toContain(
      '| `payments.retention` | `100s` | `120s` | `c` |',
    );
  });

  it('says which goes first', () => {
    const d = temp();
    put(
      d,
      'r.json',
      JSON.stringify({
        contextcourt: 'release/1',
        values: { retry: { value: '30s' }, queue: { value: '10s' }, keep: { value: '60s' } },
        rules: [{ id: 'R', rule: 'keep >= retry + queue + 10s' }],
        changes: [
          { id: 'retry-up', set: { retry: '70s' } },
          { id: 'keep-up', set: { keep: '100s' } },
        ],
      }),
    );
    const r = run(d, 'plan', 'r.json');
    expect(r.code).toBe(0);
    expect(r.out.indexOf('1. keep-up')).toBeGreaterThan(0);
    expect(r.out.indexOf('2. retry-up')).toBeGreaterThan(r.out.indexOf('1. keep-up'));
  });

  it('seals a result that is worked out again, and notices a changed one', () => {
    const d = temp();
    git(d, 'clone', '-q', repo, '.');
    for (const b of ['a', 'b', 'c']) git(d, 'branch', '-q', b, `origin/${b}`);
    expect(run(d, 'verify', '--base', 'main', 'a', 'b', 'c', '--out', 'r.json').code).toBe(2);
    expect(run(d, 'replay', 'r.json')).toMatchObject({ code: 0 });
    put(d, 'r.json', readFileSync(join(d, 'r.json'), 'utf8').replace('"70s"', '"60s"'));
    expect(run(d, 'replay', 'r.json').code).toBe(1);
    // It writes over a result, and over nothing else.
    const r = run(d, 'verify', '--base', 'main', 'a', '--out', 'README.md');
    expect(r.code).toBe(1);
    expect(readFileSync(join(d, 'README.md'), 'utf8')).toBe('a');
  });

  it('starts a file from the settings it finds, and never writes over one', () => {
    const d = temp();
    git(d, 'init', '-qb', 'main');
    for (const [p, t] of Object.entries(FILES)) put(d, p, t);
    git(d, 'add', '-A');
    expect(run(d, 'init').code).toBe(0);
    const made = JSON.parse(readFileSync(join(d, 'contextcourt.release.json'), 'utf8')) as { values: object };
    expect(Object.values(made.values)).toContainEqual({ read: 'checkout/config.json#retry.window' });
    expect(run(d, 'init')).toMatchObject({ code: 1 });
  });

  it('drafts rules from a policy document, and asks about the rest', () => {
    const d = temp();
    put(
      d,
      'policy.md',
      '# Payments\n\n- Payments above $5,000 require **finance** approval.\n- Large refunds need care.\n\n```\nUploads must not exceed 5 MB.\n```\n',
    );
    const r = run(d, 'draft', 'policy.md', '--json');
    expect(r.code).toBe(4);
    const got = JSON.parse(r.out) as { rules: object[]; ask: object[]; values: object };
    expect(got.rules).toMatchObject([
      {
        rule: 'if payment.amount > $5000 then payment.approved_by_finance',
        confirmed: false,
        source: 'policy.md:3',
      },
    ]);
    expect(got.ask).toMatchObject([{ line: 4 }]);
    expect(run(d, 'draft', 'policy.md').out).toContain('policy.md:4  Large refunds need care.');
  });

  it('says what is wrong when it cannot run', () => {
    expect(run(repo, 'check', '--base', 'nowhere')).toMatchObject({
      code: 1,
      err: 'Git knows no nowhere here. Fetch it first.\n',
    });
    expect(run(repo, 'compose', '--base', 'main')).toMatchObject({ code: 1 });
    expect(run(repo, 'compose', '--base', 'main', '--upload-pack=x').code).toBe(1);
    expect(run(repo, 'nothing').code).toBe(1);
    expect(run(repo, 'help').code).toBe(0);
    const d = temp();
    git(d, 'init', '-qb', 'main');
    git(d, 'commit', '-q', '--allow-empty', '-m', 'x');
    expect(run(d, 'check').err).toContain('Start one with: contextcourt release init');
  });
});

/** A repository with three settings and one rule, and a branch for each way of changing them. */
function small(
  base: { config?: string; file?: object | null; notes?: string },
  branches: Record<string, (d: string) => void>,
): string {
  const d = temp();
  git(d, 'init', '-qb', 'main');
  put(d, 'c.json', base.config ?? '{"keep":"100s","retry":"30s","delay":"50s"}');
  if (base.notes) put(d, 'n.txt', base.notes);
  if (base.file !== null) put(d, 'contextcourt.release.json', JSON.stringify(base.file ?? KEEPS()));
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'base');
  for (const [name, change] of Object.entries(branches)) {
    git(d, 'checkout', '-qb', name, 'main');
    change(d);
    git(d, 'add', '-A');
    git(d, 'commit', '-qm', name);
    git(d, 'checkout', '-q', 'main');
  }
  return d;
}
const KEEPS = (rule = 'keep >= retry + delay', more: object = {}) => ({
  contextcourt: 'release/1',
  values: {
    keep: { read: 'c.json#keep' },
    retry: { read: 'c.json#retry' },
    delay: { read: 'c.json#delay' },
    ...more,
  },
  rules: [{ id: 'R1', rule }],
});
const swap = (path: string, from: string, to: string) => (d: string) =>
  put(d, path, readFileSync(join(d, path), 'utf8').replace(from, to));

describe('one pull request is never excused without a reason', () => {
  const of = (d: string, id: string, ...others: string[]) =>
    run(d, 'compose', '--base', 'main', id, ...others, '--of', id);

  it('when it makes a rule worse that was broken before', () => {
    const d = small(
      { config: '{"keep":"60s","retry":"30s","delay":"50s"}' },
      { worse: swap('c.json', '60s', '10s'), better: swap('c.json', '60s', '70s') },
    );
    expect(of(d, 'worse')).toMatchObject({ code: 2 });
    expect(of(d, 'worse').out).toContain('R1 was broken before, and worse makes it worse.');
    // One that helps, and does not get all the way, is not held up for what was there.
    expect(of(d, 'better')).toMatchObject({ code: 0 });
  });
  it('when only one of many clashing groups was listed', () => {
    const n = 30;
    const names = Array.from({ length: n }, (_, i) => `v${i}`);
    const d = small(
      {
        config: JSON.stringify(Object.fromEntries(names.map((v) => [v, 10])), null, 1),
        file: {
          contextcourt: 'release/1',
          values: Object.fromEntries(names.map((v) => [`m.${v}`, { read: `c.json#${v}` }])),
          rules: [{ id: 'MEM', rule: 'sum(m.*) <= 320' }],
        },
      },
      Object.fromEntries(
        names.map((v, i) => [`p${i}`, swap('c.json', `"${v}": 10`, `"${v}": ${i ? (i % 2 ? 16 : 11) : 20}`)]),
      ),
    );
    const r = of(d, 'p29', ...names.slice(0, 29).map((_, i) => `p${i}`));
    expect(r.code).toBe(2);
    expect(r.out).not.toContain('no part');
  }, 60_000);
  it('when its own rule cannot be worked out and another one is broken by somebody else', () => {
    const file = KEEPS('keep >= retry + delay', { m: { read: 'c.json#m' }, n: { read: 'c.json#n' } });
    file.rules.push({ id: 'R2', rule: 'm <= n' });
    const d = small(
      { config: '{"keep":"100s","retry":"30s","delay":"50s","m":"5","n":"x"}', file },
      { mine: swap('c.json', '"5"', '"500"'), theirs: swap('c.json', '"30s"', '"90s"') },
    );
    expect(of(d, 'mine').code).toBe(4);
    expect(of(d, 'mine', 'theirs')).toMatchObject({ code: 4 });
    expect(of(d, 'mine', 'theirs').out).toContain('For mine by itself: not checked.');
    expect(of(d, 'theirs', 'mine').code).toBe(2);
  });
  it('when the release file looks in the wrong place', () => {
    const file = KEEPS('keep >= retry + delay', { keep: { read: 'cfg.json#keep' } });
    const d = small({ file }, { one: swap('c.json', '100s', '1s') });
    expect(of(d, 'one').code).toBe(4);
  });
  it('when the value stands in the release file itself', () => {
    const file = KEEPS('keep >= retry + delay', { keep: { value: '100s' } });
    const d = small({ file }, { one: swap('contextcourt.release.json', '100s', '1s') });
    expect(of(d, 'one').code).toBe(2);
  });
  it('when it brings in the rule that does not hold, and never by the rules of another', () => {
    const d = small(
      { file: null },
      {
        brings: (x) => put(x, 'contextcourt.release.json', JSON.stringify(KEEPS('keep >= 500s'))),
        other: (x) => put(x, 'x', 'x'),
      },
    );
    expect(of(d, 'brings').code).toBe(2);
    expect(of(d, 'other', 'brings')).toMatchObject({ code: 1 });
  });
});

describe('what a branch or a file can and cannot do to the check', () => {
  it('one branch with a value nobody can use does not stop the others from being checked', () => {
    const d = small({}, { good: swap('c.json', '100s', '110s'), odd: swap('c.json', '30s', 'soon') });
    const r = run(d, 'compose', '--base', 'main', 'good', 'odd', '--of', 'good');
    expect(r.code).toBe(0);
    expect(r.out).toContain('retry in odd: It is 30s on main, and soon is another kind of value.');
    expect(run(d, 'compose', '--base', 'main', 'good', 'odd', '--of', 'odd').code).toBe(4);
  });
  it('a pattern that would never end is stopped', () => {
    const file = KEEPS('keep >= retry', {
      odd: { read: 'n.txt', match: '^y((?:\\w+\\s?)*)$', as: 'present' },
    });
    const d = small({ file, notes: 'none' }, { slow: (x) => put(x, 'n.txt', `y${'a'.repeat(40)}!\n`) });
    const from = Date.now();
    const r = run(d, 'compose', '--base', 'main', 'slow');
    expect(r.code).toBe(4);
    expect(r.out).toContain('takes too long');
    expect(Date.now() - from).toBeLessThan(15_000);
  }, 30_000);
  it('says when a branch changes the rules it is held to', () => {
    const d = small({}, { loose: swap('contextcourt.release.json', 'retry + delay', 'retry') });
    expect(run(d, 'compose', '--base', 'main', 'loose').out).toContain('loose also changes the rules');
  });
  it('uses the rules as they are being written, in one’s own working copy', () => {
    const d = small({}, {});
    swap('contextcourt.release.json', 'retry + delay', 'retry + delay + 1000s')(d);
    expect(run(d, 'check').code).toBe(2);
    expect(run(d, 'check', 'contextcourt.release.json').code).toBe(2);
    expect(run(d, 'inspect').out).toContain('+ 1000s');
  });
  it('does not take 3.9 for later than 3.10, or lose the end of a long number', () => {
    const file = (rule: string, unit?: string) => ({
      contextcourt: 'release/1',
      values: {
        has: { read: 'v.yaml#has', ...(unit ? { unit } : {}) },
        needs: { read: 'v.yaml#needs', ...(unit ? { unit } : {}) },
      },
      rules: [{ id: 'V', rule }],
    });
    const at = (f: object, yaml: string) => {
      const d = small({ file: f }, {});
      put(d, 'v.yaml', yaml);
      git(d, 'add', '-A');
      git(d, 'commit', '-qm', 'v');
      return run(d, 'inspect').code;
    };
    expect(at(file('has >= needs'), 'has: 3.9\nneeds: 3.10\n')).toBe(4);
    expect(at(file('has >= needs', 'version'), 'has: 3.9\nneeds: 3.10\n')).toBe(2);
    expect(at(file('has >= needs', 'version'), 'has: 3.11\nneeds: 3.10\n')).toBe(0);
    expect(at(file('has >= needs'), 'has: 1.50\nneeds: 1.25\n')).toBe(0);
    expect(at(file('has <= needs'), 'has: 9007199254740993\nneeds: 9007199254740992\n')).toBe(2);
  });
  it('does not call it clear when there is no safe way there', () => {
    const file = {
      contextcourt: 'release/1',
      values: Object.fromEntries(['a', 'b', 'c', 'd'].map((k) => [k, { read: `c.json#${k}` }])),
      rules: [{ id: 'EQ', rule: 'a == b and b == c and c == d' }],
    };
    const d = small(
      { config: '{"a":1,"b":1,"c":1,"d":1}', file },
      Object.fromEntries(['a', 'b', 'c', 'd'].map((k) => [`p${k}`, swap('c.json', `"${k}":1`, `"${k}":2`)])),
    );
    const r = run(d, 'compose', '--base', 'main', 'pa', 'pb', 'pc', 'pd', '--markdown');
    expect(r.code).toBe(3);
    expect(r.out).toContain('There is no safe order.');
  });
  it('reads quotes and sentences over two lines, and names the tables it passed over', () => {
    const d = temp();
    put(
      d,
      'p.md',
      '| Rule |\n| --- |\n| Refunds over $500 must be approved by finance. |\n\n> Payments over $10,000 must be approved by the CFO\n> unless the customer is internal.\n',
    );
    const r = run(d, 'draft', 'p.md');
    expect(r.code).toBe(4);
    expect(r.out).toContain('approved_by_cfo unless payment.the_customer_is_internal');
    expect(r.out).toContain('p.md:3  | Refunds over $500');
    put(d, 'none.md', '# Nothing\n');
    expect(run(d, 'draft', 'none.md').code).toBe(4);
  });
  it('keeps a value from giving orders to the job log', () => {
    const d = small({ file: KEEPS('retry in {"30s"}') }, { odd: swap('c.json', '100s', '1s') });
    put(d, 'c.json', '{"keep":"x ##[error]no","retry":"30s","delay":"50s"}');
    expect(run(d, 'check').out).not.toContain('##[');
  });
});

describe('the Action’s release step', () => {
  /** The real script against a real remote. Only the list of open pull requests is stood in for. */
  const gate = (number: string, open: string[], mode = 'block') => {
    const d = temp();
    const bin = temp();
    git(d, 'clone', '-q', repo, '.');
    writeFileSync(join(bin, 'gh'), `#!/bin/sh\nprintf '%s\\n' ${open.join(' ')}\n`);
    chmodSync(join(bin, 'gh'), 0o755);
    const summary = join(bin, 'summary.md');
    const r = spawnSync('bash', [GATE], {
      cwd: d,
      encoding: 'utf8',
      env: {
        ...env,
        PATH: `${bin}:${process.env.PATH}`,
        CLI,
        BASE_REF: 'main',
        NUMBER: number,
        MODE: mode,
        GH_TOKEN: 'none',
        GITHUB_REPOSITORY: 'x/y',
        GITHUB_STEP_SUMMARY: summary,
      },
    });
    return { code: r.status, out: r.stdout, page: existsSync(summary) ? readFileSync(summary, 'utf8') : '' };
  };
  beforeAll(() => {
    for (const [n, b] of [
      ['1', 'a'],
      ['2', 'b'],
      ['3', 'c'],
      ['4', 'docs'],
    ] as const)
      git(repo, 'update-ref', `refs/pull/${n}/head`, b);
  });

  it('stops a pull request that clashes with two others that are open', () => {
    const r = gate('3', ['1', '2', '3', '4']);
    expect(r.code).toBe(2);
    expect(r.page).toContain('Together they break PAY-7');
    expect(r.page).toContain('`pr-1`');
  });
  it('lets through one with no part in it, and any while there is no clash', () => {
    expect(gate('4', ['1', '2', '3', '4']).code).toBe(0);
    expect(gate('3', ['3', '1', '4']).code).toBe(0);
    expect(gate('3', ['3']).code).toBe(0);
  });
  it('only reports when asked to', () => {
    const r = gate('1', ['1', '2', '3'], 'report');
    expect(r.code).toBe(0);
    expect(r.page).toContain('Together they break PAY-7');
  });
  it('says which pull request it had to leave out', () => {
    const r = gate('1', ['1', '9']);
    expect(r.code).toBe(4);
    expect(r.page).toContain('Not checked. pr-9 could not be read');
  });
});
