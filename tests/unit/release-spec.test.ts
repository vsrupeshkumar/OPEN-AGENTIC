/** The published formats: the schemas say what the engine takes, and the vectors hold it to the right answers. */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { FORMAT, checkRelease, openRelease, planOrder } from '../../src/release';
import { hello, partOf, consider, type TeamFile } from '../../src/release/exchange';
import { PAYMENTS } from '../../src/release/payments';
import { largeRelease } from '../../src/release/large';

const ROOT = join(import.meta.dirname, '..', '..');
const SPEC = join(ROOT, 'spec', 'release-1');
type Json = Parameters<typeof z.fromJSONSchema>[0];
const read = (f: string) => JSON.parse(readFileSync(f, 'utf8')) as unknown;
const schema = (name: string) => read(join(SPEC, `${name}.schema.json`)) as Record<string, unknown>;
const fits = (s: unknown, x: unknown) => z.fromJSONSchema(s as Json).safeParse(x).success;
const vectors = read(join(SPEC, 'vectors.json')) as Array<{
  name: string;
  release: unknown;
  expect: { verdict: string; broken: Record<string, string[][]>; order?: boolean };
}>;

describe('vectors', () => {
  it.each(vectors.map((v) => [v.name, v] as const))('%s', (_n, v) => {
    const o = openRelease(v.release);
    if (!o.ok) throw new Error(JSON.stringify(o.problems));
    const r = checkRelease(o.release);
    expect(r.verdict).toBe(v.expect.verdict);
    expect(r.broken.map((b) => b.rule).sort()).toEqual(Object.keys(v.expect.broken).sort());
    for (const b of r.broken) {
      expect(b.conflicts.length).toBeGreaterThan(0);
      const right = v.expect.broken[b.rule]!.map((g) => [...g].sort());
      for (const c of b.conflicts) expect(right).toContainEqual([...c.changes].sort());
    }
    if (v.expect.order !== undefined)
      expect(planOrder(o.release).how === 'one at a time').toBe(v.expect.order);
  });
  it('the runner tells a right checker from a wrong one', () => {
    const run = (js: string) =>
      spawnSync('node', [join(SPEC, 'run.mjs'), 'node', '-e', js], { encoding: 'utf8' });
    const always = run(
      `require('readline').createInterface({input:process.stdin}).on('line',()=>console.log('{"verdict":"CLEAR","broken":{},"order":true}'))`,
    );
    expect(always.status).toBe(1);
    expect(always.stdout).toContain('said CLEAR, not UNCHECKED');
    expect(run('').stdout).toContain(`0 of ${vectors.length} vectors agree.`);
  });
});

describe('schemas', () => {
  it('take what the engine takes', () => {
    const s = schema('release');
    for (const v of vectors) expect(fits(s, v.release), v.name).toBe(true);
    expect(fits(s, PAYMENTS)).toBe(true);
    expect(fits(s, largeRelease(100))).toBe(true);
    expect(fits(s, read(join(ROOT, 'examples/field-removal/release.json')))).toBe(true);
  });
  it('refuse what the engine refuses', () => {
    const s = schema('release');
    const good = { contextcourt: FORMAT, values: { a: { value: 1 } }, rules: [], changes: [] };
    for (const bad of [
      { ...good, contextcourt: 'release/2' },
      { ...good, more: 1 },
      { ...good, values: { a: { valeu: 1 } } },
      { ...good, values: { a: { value: null } } },
      { ...good, values: { 'a b': { value: 1 } } },
      { ...good, rules: [{ id: 'R' }] },
      { ...good, rules: [{ id: 'has space', rule: 'a > 1' }] },
      { ...good, rules: [{ id: 'R', rule: 'a > 1', from: 'tomorrow' }] },
      { ...good, changes: [{ id: 'c', set: {} }] },
      { ...good, on: '1 Jan' },
    ]) {
      expect(openRelease(bad).ok, JSON.stringify(bad)).toBe(false);
      expect(fits(s, bad), JSON.stringify(bad)).toBe(false);
    }
  });
  it('fit this repository’s own file and the three team sites', async () => {
    expect(fits(schema('repository'), read(join(ROOT, 'contextcourt.release.json')))).toBe(true);
    const x = schema('exchange');
    for (const site of ['checkout', 'messages', 'payments']) {
      const t = read(join(ROOT, 'sites', site, 'team.json')) as TeamFile;
      const part = await partOf(t);
      const shared = Object.entries(part.values)[0]!;
      const one = (name: string) => ({
        $schema: x.$schema,
        definitions: x.definitions,
        $ref: `#/definitions/${name}`,
      });
      expect(fits(one('describe_release_part'), hello(t))).toBe(true);
      expect(fits(one('read_release_part'), part)).toBe(true);
      expect(fits(one('consider_change'), consider(t, { [shared[0]]: shared[1].value! }))).toBe(true);
      expect(fits(one('read_release_part'), t)).toBe(false);
    }
  });
});
