/** Many regions, a rehearsal and a look back, on real git repositories through the built file. */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { History } from '../../src/release-cli/history';
import type { Report } from '../../src/release-cli/report';

const CLI = resolve(import.meta.dirname, '../../cli/contextcourt.mjs');
let day = Date.parse('2026-01-01T12:00:00Z');
const env = () => ({
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'Somebody Real',
  GIT_AUTHOR_EMAIL: 'x@example.invalid',
  GIT_COMMITTER_NAME: 'Somebody Real',
  GIT_COMMITTER_EMAIL: 'x@example.invalid',
  GIT_AUTHOR_DATE: new Date(day).toISOString(),
  GIT_COMMITTER_DATE: new Date(day).toISOString(),
});
const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const FILE = {
  contextcourt: 'release/1',
  each: { region: 'deploy/*/pay.yaml' } as Record<string, unknown>,
  values: {
    'shop.window': { read: 'shop.json#window', owner: 'Checkout' },
    'queue.delay': { read: 'queue.yaml#delay', owner: 'Messages' },
    'pay.{region}.keep': { read: 'deploy/{region}/pay.yaml#keep', owner: 'Payments' },
  } as Record<string, unknown>,
  rules: [{ id: 'KEEP', rule: 'pay.{region}.keep >= shop.window + queue.delay + 10s' }] as unknown[],
};
class Repo {
  dir = mkdtempSync(join(tmpdir(), 'fleet-test-'));
  constructor(file: object = FILE, regions = ['eu', 'us', 'ap']) {
    dirs.push(this.dir);
    this.git('init', '-qb', 'main');
    this.put('shop.json', '{ "window": "30s" }');
    this.put('queue.yaml', 'delay: 10s\n');
    for (const r of regions) this.put(`deploy/${r}/pay.yaml`, 'keep: 120s\n');
    this.put('contextcourt.release.json', JSON.stringify(file));
    this.commit('start');
  }
  git(...a: string[]) {
    return execFileSync('git', a, { cwd: this.dir, env: env(), encoding: 'utf8' }).trim();
  }
  put(path: string, text: string) {
    mkdirSync(dirname(join(this.dir, path)), { recursive: true });
    writeFileSync(join(this.dir, path), text);
  }
  commit(text: string) {
    this.git('add', '-A');
    this.git('commit', '-qm', text);
  }
  branch(name: string, change: () => void) {
    this.git('checkout', '-qb', name, 'main');
    change();
    this.commit(name);
    this.git('checkout', '-q', 'main');
  }
  merge(name: string, ...how: string[]) {
    this.git('merge', '-q', ...(how.length ? how : ['--no-ff']), '-m', `merge ${name}`, name);
  }
  run(...a: string[]) {
    const r = spawnSync('node', [CLI, 'release', ...a], { cwd: this.dir, env: env(), encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  }
  json<T>(...a: string[]) {
    const r = this.run(...a, '--json');
    return { code: r.code, is: JSON.parse(r.out) as T };
  }
}
const window = (r: Repo, s: string) => () => r.put('shop.json', `{ "window": "${s}" }`);
const delay = (r: Repo, s: string) => () => r.put('queue.yaml', `delay: ${s}\n`);

describe('one rule for every region in the repository', () => {
  it('finds the regions, stops in all of them, and tells it once', () => {
    const r = new Repo();
    r.branch('a', window(r, '70s'));
    r.branch('b', delay(r, '45s'));
    expect(r.run('compose', '--base', 'main', 'a').code).toBe(0);
    expect(r.run('compose', '--base', 'main', 'b').code).toBe(0);
    const both = r.run('compose', '--base', 'main', 'a', 'b');
    expect(both.code).toBe(2);
    expect(both.out).toContain('Together they break KEEP in 3 of 3.');
    expect(both.out).toContain('The same in 3 of 3: ap, eu and us.');
    expect(both.out).toContain('set pay.{region}.keep to 125s in ap, eu and us');
    expect(both.out.match(/is false/g)).toHaveLength(1);
    // The full result holds every one of them.
    const { is } = r.json<Report>('compose', '--base', 'main', 'a', 'b');
    expect(is.result.broken.map((x) => x.rule)).toEqual(['KEEP/ap', 'KEEP/eu', 'KEEP/us']);
    const md = r.run('compose', '--base', 'main', 'a', 'b', '--markdown').out;
    expect(md).toContain('The same in 3 of 3');
  });

  it('holds a new region to the rule in the branch that brings it', () => {
    const r = new Repo();
    r.branch('good', () => r.put('deploy/sa/pay.yaml', 'keep: 90s\n'));
    r.branch('bad', () => r.put('deploy/me/pay.yaml', 'keep: 20s\n'));
    r.branch('empty', () => r.put('deploy/af/pay.yaml', 'other: 1\n'));
    const good = r.run('compose', '--base', 'main', 'good');
    expect(good.code).toBe(0);
    expect(good.out).toContain('adds region sa');
    const bad = r.run('compose', '--base', 'main', 'bad');
    expect(bad.code).toBe(2);
    expect(bad.out).toContain('KEEP/me');
    // Nothing there to hold it to, so it is not called clear.
    expect(r.run('compose', '--base', 'main', 'empty').code).toBe(4);
  });

  it('puts a new region together with a change elsewhere, and blames only those with a part in it', () => {
    const r = new Repo();
    r.branch('a', window(r, '70s'));
    r.branch('new', () => r.put('deploy/sa/pay.yaml', 'keep: 85s\n'));
    r.branch('bad', () => r.put('deploy/me/pay.yaml', 'keep: 20s\n'));
    const both = r.run('compose', '--base', 'main', 'a', 'new');
    expect(both.code).toBe(2);
    expect(both.out).toContain('Together they break KEEP/sa');
    // A fault that only another branch has does not hold this one up.
    expect(r.run('compose', '--base', 'main', 'a', 'bad', '--of', 'a').code).toBe(0);
    expect(r.run('compose', '--base', 'main', 'a', 'bad', '--of', 'bad').code).toBe(2);
  });

  it('does not let one folder with a strange name stop the check of the others', () => {
    const r = new Repo();
    r.branch('a', window(r, '31s'));
    r.branch('odd', () => r.put('deploy/my shop/pay.yaml', 'keep: 1s\n'));
    expect(r.run('compose', '--base', 'main', 'a', 'odd', '--of', 'a').code).toBe(0);
    const odd = r.run('compose', '--base', 'main', 'odd');
    expect(odd.code).toBe(4);
    expect(odd.out).toContain('my shop');
  });

  it('does not call it clear when a removed region was part of a rule over all of them', () => {
    const file = {
      ...FILE,
      rules: [...FILE.rules, { id: 'LEAST', rule: 'sum(pay.*.keep) >= 300s' }],
    };
    const own = new Repo();
    const over = new Repo(file);
    for (const r of [own, over])
      r.branch('drop', () => {
        rmSync(join(r.dir, 'deploy/us'), { recursive: true });
        window(r, '31s')();
      });
    expect(own.run('compose', '--base', 'main', 'drop')).toMatchObject({ code: 0 });
    const r = over.run('compose', '--base', 'main', 'drop');
    expect(r.code).toBe(4);
    expect(r.out).toContain('LEAST reads it');
  });

  it('takes names from a list, from file names, and without some', () => {
    const named = (each: object) =>
      new Repo({ ...FILE, each: { region: each } }).run('inspect', '--json').out;
    expect(named(['eu', 'us'])).not.toContain('pay.ap.keep');
    expect(named({ in: 'deploy/*', but: ['us'] })).not.toContain('pay.us.keep');
    const r = new Repo({
      ...FILE,
      each: { region: 'flat/pay-*.yaml' },
      values: { ...FILE.values, 'pay.{region}.keep': { read: 'flat/pay-{region}.yaml#keep' } },
    });
    expect(r.run('inspect').out).toContain('no names');
    r.put('flat/pay-eu.yaml', 'keep: 60s\n');
    r.put('flat/pay-.yaml', 'keep: 1s\n');
    r.commit('flat');
    expect(r.run('check').code).toBe(0);
    for (const bad of ['deploy', 'deploy/*/*', 7, { in: 'a/*', but: 'x' }])
      expect(new Repo({ ...FILE, each: { region: bad } }).run('check')).toMatchObject({ code: 1 });
  });

  it('writes a plain file out as well', () => {
    const r = new Repo();
    r.put(
      'plain.json',
      JSON.stringify({
        contextcourt: 'release/1',
        each: { region: ['eu', 'us'] },
        values: { 'pay.{region}': { value: 5 }, want: { value: 3 } },
        rules: [{ id: 'P', rule: 'pay.{region} >= want' }],
        changes: [{ id: 'x', set: { want: 6 } }],
      }),
    );
    const got = r.run('check', 'plain.json');
    expect(got.code).toBe(2);
    expect(got.out).toContain('P in 2 of 2');
  });
});

describe('the schema of the file', () => {
  it('lets through the names that a definition for many needs, and only those', () => {
    const schema = JSON.parse(
      readFileSync(join(import.meta.dirname, '../../spec/release-1/repository.schema.json'), 'utf8'),
    ) as {
      properties: { each: object; values: { propertyNames: { pattern: string } } };
      definitions: { rule: { properties: { id: { pattern: string } } } };
    };
    expect(schema.properties.each).toBeDefined();
    const key = new RegExp(schema.properties.values.propertyNames.pattern);
    for (const k of Object.keys(FILE.values)) expect(k).toMatch(key);
    for (const k of ['{env}.{region}.cap', 'pay.{region}-x.keep']) expect(k).toMatch(key);
    for (const k of ['pay.{a b}.x', 'pay.{region.x', '.x', 'a b']) expect(k).not.toMatch(key);
    expect('KEEP-{region}').toMatch(new RegExp(schema.definitions.rule.properties.id.pattern));
  });
});

describe('release rehearse', () => {
  it('names the trap, folds the regions, and gives the same answer each time', () => {
    const r = new Repo();
    const a = r.run('rehearse', '--seed', '3');
    expect(a.code).toBe(0);
    expect(a.out).toContain('KEEP/ap (the tightest of 3)');
    expect(a.out).toBe(r.run('rehearse', '--seed', '3').out);
    expect(r.run('rehearse', '--seed', 'x')).toMatchObject({ code: 1 });
  });
  it('does not answer 0 when something is broken or not known', () => {
    const r = new Repo();
    window(r, '300s')();
    r.commit('broken');
    expect(r.run('rehearse').code).toBe(2);
    r.put('shop.json', '{}');
    r.commit('gone');
    expect(r.run('rehearse').code).toBe(4);
  });
});

describe('release history', () => {
  const later = (days: number) => (day += days * 86_400_000);
  it('finds the merge where two good branches met, what it met, and when it was put right', () => {
    const r = new Repo();
    r.branch('a', window(r, '70s'));
    r.branch('b', delay(r, '45s'));
    later(1);
    r.merge('a');
    later(1);
    r.merge('b');
    later(5);
    delay(r, '10s')();
    r.commit('back');
    const { code, is } = r.json<History>('history', '--base', 'main');
    expect(code).toBe(0);
    expect(is.found).toHaveLength(1);
    expect(is.found[0]).toMatchObject({
      rule: 'KEEP',
      in: ['ap', 'eu', 'us'],
      clash: true,
      by: { subject: 'merge b' },
      with: [{ subject: 'merge a' }],
      mended: { subject: 'back', days: 5 },
    });
    expect(is).toMatchObject({ looked: 4, merges: 2, moved: 3 });
    // It names commits, and nobody.
    expect(JSON.stringify(is)).not.toContain('Somebody');
  });

  it('does not call it a clash when the branch was bad alone, or when Git cannot say', () => {
    const r = new Repo();
    r.branch('alone', window(r, '200s'));
    r.merge('alone');
    let { is } = r.json<History>('history', '--base', 'main');
    expect(is.found).toMatchObject([{ clash: false, with: [] }]);
    expect(is.found[0]!.mended).toBeUndefined();
    window(r, '30s')();
    r.commit('back');
    window(r, '210s')();
    r.commit('squashed');
    ({ is } = r.json<History>('history', '--base', 'main'));
    expect(is.found.map((x) => x.clash)).toEqual([false, null]);
    expect(r.run('history', '--base', 'main').out).toContain('Not known for 1');
  });

  it('blames nobody for what was broken before it looks, and says so', () => {
    const r = new Repo();
    window(r, '200s')();
    r.commit('bad');
    delay(r, '11s')();
    r.commit('other');
    const { is } = r.json<History>('history', '--base', 'main', '--last', '1');
    expect(is.found).toEqual([]);
    expect(is.notes.join()).toContain('Broken already before the first commit looked at: KEEP');
  });

  it('gives no clean bill when nothing could be worked out', () => {
    const r = new Repo({
      ...FILE,
      values: { ...FILE.values, 'shop.window': { read: 'shop.json#other' } },
    });
    const got = r.run('history', '--base', 'main');
    expect(got.code).toBe(4);
    expect(got.out).toContain('Could not be worked out');
  });
});
