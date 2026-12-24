import { describe, expect, it } from 'vitest';
import {
  applyRepair,
  checkRelease,
  conflictsOf,
  everyGroup,
  graphOf,
  Live,
  openRelease,
  PastResults,
  pathTo,
  planOrder,
  repairsOf,
  replay,
  seal,
  type Release,
  type ReleaseFile,
} from '../../src/release';
import { holds, parse, valueOf } from '../../src/release/expr';
import { largeRelease } from '../../src/release/large';
import { PAYMENTS, RETENTION } from '../../src/release/payments';
import { readValue, words } from '../../src/release/value';
import {
  anyOrder,
  bestSingle,
  brokenIn,
  everySubset,
  keepsAll,
  makeUp,
  smallestGroups,
  stateOf,
} from '../../benchmarks/release/reference';

const open = (f: unknown): Release => {
  const o = openRelease(f);
  if (!o.ok) throw new Error(JSON.stringify(o.problems));
  return o.release;
};
const file = (
  values: ReleaseFile['values'],
  rules: string[],
  sets: Array<ReleaseFile['changes'][number]['set']> = [],
): ReleaseFile => ({
  contextcourt: 'release/1',
  on: '2026-12-24',
  values,
  rules: rules.map((rule, i) => ({ id: `R${i}`, rule })),
  changes: sets.map((set, i) => ({ id: `C${i}`, set })),
});
const say = (rule: string, values: Record<string, unknown> = {}) => {
  const get = (k: string) => (k in values ? readValue(values[k])! : undefined);
  return holds(parse(rule, Object.keys(values)), get);
};

describe('values', () => {
  it.each([
    ['30s', '30s'],
    ['1.5 min', '90s'],
    ['0.5ms', '0.5ms'],
    ['2h', '7200s'],
    ['$5,000', '$5000'],
    ['1Gi', '1GiB'],
    ['1500 MB', '1500MB'],
    ['v2.10.0', '2.10.0'],
    ['blue', 'blue'],
    [true, 'true'],
    ['12%', '12%'],
  ])('reads %s', (raw, out) => expect(words(readValue(raw))).toBe(out));
  it('reads a bare number in the unit its file leaves out', () => {
    expect(words(readValue(30, 's'))).toBe('30s');
    expect(words(readValue('250m', 'cpu'))).toBe('0.25');
  });
  it('is exact where floating point is not', () => {
    expect(0.1 + 0.2 <= 0.3).toBe(false);
    expect(say('0.1 + 0.2 <= 0.3')).toBe(true);
    expect(say('a / 3 * 3 == a', { a: 10 })).toBe(true);
  });
});

describe('the rule language', () => {
  it.each([
    ['a >= b + c + 10s', { a: '100s', b: '70s', c: '20s' }, true],
    ['a >= b + c + 10s', { a: '100s', b: '70s', c: '21s' }, false],
    ['if on then n >= 3', { on: false, n: 1 }, true],
    ['on implies n >= 3', { on: true, n: 1 }, false],
    ['n <= 5 unless frozen', { n: 9, frozen: true }, true],
    ["color in {'blue', 'green'}", { color: 'red' }, false],
    ["v satisfies '^2.1.0'", { v: '2.9.3' }, true],
    ["v satisfies '^2.1.0'", { v: '3.0.0' }, false],
    ["v satisfies '^0.3.0'", { v: '0.4.0' }, false],
    ["v satisfies '~2.1.0'", { v: '2.2.0' }, false],
    ["v satisfies '^2.1.0'", { v: '2.2.0-beta.1' }, false],
    ['v >= 2.10.0', { v: '2.9.0' }, false],
    ['a == 1min', { a: '60s' }, true],
    ['sum(m.*) <= 2GiB', { 'm.a': '1GiB', 'm.b': '1025MiB' }, false],
    ['max(a, b) < 10', { a: 3, b: 9 }, true],
    ['a - b >= -2', { a: 1, b: 3 }, true],
    ['not (a > 1 and b > 1)', { a: 2, b: 1 }, true],
    ['a is not b', { a: 'x', b: 'y' }, true],
  ])('%s with %j is %s', (rule, values, out) => expect(say(rule, values)).toBe(out));

  it('does not call a rule held when what it needs is not known', () => {
    expect(say('a > 1')).toBeUndefined();
    expect(say('a > 1 and b > 1', { b: 0 })).toBe(false);
    expect(say('a > 1 or b > 1', { b: 2 })).toBe(true);
    expect(say('if a then b > 1', { b: 0 })).toBeUndefined();
  });
  it.each([
    ['a >= 10s', { a: 5 }, /Cannot compare a number with a time/],
    ['a + b > 1s', { a: '1s', b: '1GiB' }, /Cannot put/],
    ['a / b > 1', { a: 1, b: 0 }, /nought/],
    ['a', { a: 5 }, /Expected true or false/],
    ['a * b > 1s', { a: '1s', b: '1s' }, /Cannot multiply/],
  ])('refuses %s with %j', (rule, values, why) => expect(() => say(rule, values)).toThrow(why));
  it.each([
    ['a >= ', /too early/],
    ['a <= b <= c', /two sides at a time/],
    ['a >= 10 parsecs', /unit/],
    ['if a', /then/],
    ['a # b', /Cannot read/],
    ['memory.* > 1', /inside sum/],
    ['sum(nothing.*) > 1', /No value fits/],
    ['('.repeat(100), /nested|early/],
    ['a >= '.padEnd(3000, 'x'), /characters/],
  ])('says what is wrong with “%s”', (rule, why) => expect(() => parse(rule, ['a'])).toThrow(why));
  it('keeps numbers and words apart', () => {
    expect(say('a > 10 and b > 1', { a: 11, b: 2 })).toBe(true);
    expect(words(valueOf(parse('10 s'), () => undefined))).toBe('10s');
  });
});

describe('three agents, one rule', () => {
  const r = open(PAYMENTS);
  it('finds each change fine, each pair fine, and all three not', () => {
    const got = Object.fromEntries(everyGroup(r).map((g) => [g.changes.join('') || 'none', g.verdict]));
    expect(got).toEqual({
      none: 'CLEAR',
      A: 'CLEAR',
      B: 'CLEAR',
      C: 'CLEAR',
      AB: 'CLEAR',
      AC: 'CLEAR',
      BC: 'CLEAR',
      ABC: 'STOP',
    });
  });
  it('says which changes, which values, whose they are and by how much', () => {
    const [b] = checkRelease(r).broken;
    expect(b).toMatchObject({
      rule: 'DEDUP-1',
      worked: '100s >= 115s is false',
      short: '15s',
      before: false,
    });
    expect(b!.conflicts).toEqual([
      {
        changes: ['A', 'B', 'C'],
        fewest: true,
        minimal: true,
        how: 'every group tried',
        without: [
          { change: 'A', worked: '100s >= 75s is true', holds: true },
          { change: 'B', worked: '100s >= 90s is true', holds: true },
          { change: 'C', worked: '120s >= 115s is true', holds: true },
        ],
      },
    ]);
    expect(b!.uses.map((u) => [u.key, u.value, u.change, u.owner])).toContainEqual([
      'messages.max_queue_delay',
      '35s',
      'B',
      'Message Infrastructure',
    ]);
  });
  it('offers the three smallest single corrections, each clear when checked again', () => {
    const { repairs, fewest } = repairsOf(r);
    const one = repairs.filter((x) => x.kind === 'adjust');
    expect(Object.fromEntries(one.map((x) => [x.moves[0]!.key, x.moves[0]!.raw]))).toEqual({
      'checkout.retry_window': '55s',
      'messages.max_queue_delay': '20s',
      'payments.dedup_retention': '115s',
    });
    expect(fewest).toBe(true);
    for (const x of repairs) expect(checkRelease(open(applyRepair(r, x))).verdict).toBe('CLEAR');
  });
  it('never offers to move a fixed value, or one its developer keeps', () => {
    const kept = structuredClone(PAYMENTS);
    kept.changes[0]!.keep = true;
    const keys = repairsOf(open(kept)).repairs.flatMap((x) => [...x.moves.map((m) => m.key), ...x.without]);
    expect(keys).not.toContain('payments.safety_margin');
    expect(keys).not.toContain('checkout.retry_window');
    expect(keys).not.toContain('A');
  });
  it('puts the retention first when only one order is safe', () => {
    const q = open(RETENTION);
    expect(checkRelease(q).verdict).toBe('CLEAR');
    const p = planOrder(q);
    expect(p.steps.map((s) => s.changes)).toEqual([['retention'], ['retry']]);
    expect(p.steps[1]!.waitsFor).toBe('DEDUP-1');
    expect(p.back.ok).toBe(true);
  });
});

describe('against the reference', () => {
  const seeds = Array.from({ length: 400 }, (_, i) => i + 1);
  it('gives every group the same outcome', () => {
    for (const s of seeds) {
      const p = makeUp(s);
      const r = open(p.file);
      for (const g of everySubset(p.sets.length)) {
        const got = checkRelease(
          r,
          g.map((i) => r.changes[i]!),
          { explain: false },
        ).broken.map((b) => b.rule);
        expect({ s, g, got }).toEqual({ s, g, got: brokenIn(p, stateOf(p, g)) });
      }
    }
  });
  it('finds exactly the smallest groups that break a rule', () => {
    for (const s of seeds) {
      const p = makeUp(s);
      for (const b of checkRelease(open(p.file)).broken) {
        const got = b.conflicts.map((c) => c.changes).sort();
        expect({ s, got }).toEqual({ s, got: smallestGroups(p, b.rule).sort() });
        expect(b.all).toBe(true);
      }
    }
  });
  it('finds a group with the fewest changes for sums without trying them all', () => {
    for (const s of seeds) {
      const p = makeUp(s, { sumsOnly: true, changes: 6 });
      const r = open(p.file);
      for (const b of checkRelease(r, r.changes, { explain: false }).broken) {
        const { conflicts, all } = conflictsOf(
          r,
          r.atoms.find((a) => a.id === b.rule)!,
          r.changes,
          0,
        );
        const least = Math.min(...smallestGroups(p, b.rule).map((g) => g.length));
        expect({ s, n: conflicts[0]!.changes.length, how: conflicts[0]!.how }).toEqual({
          s,
          n: least,
          how: 'sum',
        });
        expect(all).toBe(false);
      }
    }
  });
  it('only says a group cannot be smaller when that is so', () => {
    for (const s of seeds) {
      const p = makeUp(s, { changes: 6 });
      const r = open(p.file);
      for (const b of checkRelease(r, r.changes, { explain: false }).broken) {
        const least = Math.min(...smallestGroups(p, b.rule).map((g) => g.length));
        for (const tries of [0, 6, 21])
          for (const c of conflictsOf(
            r,
            r.atoms.find((a) => a.id === b.rule)!,
            r.changes,
            tries,
          ).conflicts) {
            if (c.fewest) expect({ s, n: c.changes.length }).toEqual({ s, n: least });
            if (c.minimal && c.how !== 'sum')
              for (const x of c.changes) {
                const on = p.sets.flatMap((q, i) => (c.changes.includes(q.id) && q.id !== x ? [i] : []));
                expect(brokenIn(p, stateOf(p, on))).not.toContain(b.rule);
              }
          }
      }
    }
  });
  it('finds an order whenever there is one, and only orders that keep every rule', () => {
    let some = 0;
    let none = 0;
    for (const s of seeds) {
      const p = makeUp(s);
      if (
        brokenIn(
          p,
          stateOf(
            p,
            p.sets.map((_, i) => i),
          ),
        ).length
      )
        continue;
      const plan = planOrder(open(p.file));
      const can = anyOrder(p);
      expect({ s, can: plan.ok && plan.how === 'one at a time' }).toEqual({ s, can });
      if (can) {
        some++;
        expect(
          keepsAll(
            p,
            plan.steps.flatMap((x) => x.changes),
          ),
        ).toBe(true);
      } else none++;
    }
    expect(some).toBeGreaterThan(50);
    expect(none).toBeGreaterThan(0);
  });
  it('mends with one value whenever that can be done, and never moves it further than it must', () => {
    let mended = 0;
    for (const s of seeds) {
      const p = makeUp(s);
      const r = open(p.file);
      if (checkRelease(r).verdict !== 'STOP') continue;
      const { repairs } = repairsOf(r);
      const end = stateOf(
        p,
        p.sets.map((_, i) => i),
      );
      const got = new Map(
        repairs
          .filter(
            (x) => x.kind === 'adjust' && x.moves.length === 1 && typeof end[x.moves[0]!.key] === 'number',
          )
          .map((x) => [
            x.moves[0]!.key,
            Math.abs(Number.parseFloat(String(x.moves[0]!.raw)) - (end[x.moves[0]!.key] as number)),
          ]),
      );
      expect({ s, got: [...got].sort() }).toEqual({ s, got: [...bestSingle(p)].sort() });
      for (const x of repairs) {
        mended++;
        expect(checkRelease(open(applyRepair(r, x))).broken).toEqual([]);
      }
    }
    expect(mended).toBeGreaterThan(100);
  });
  it('comes to the same outcomes when it works out only what changed', () => {
    for (const s of seeds) {
      const p = makeUp(s);
      const r = open(p.file);
      const live = new Live(r);
      for (const [i, c] of r.changes.entries()) {
        live.set(c.set);
        expect(live.broken()).toEqual(
          brokenIn(
            p,
            stateOf(
              p,
              Array.from({ length: i + 1 }, (_, j) => j),
            ),
          ),
        );
      }
    }
  });
});

describe('what counts as checked', () => {
  const v = { a: { value: 1 }, b: { value: 2 }, c: {} };
  const verdict = (rules: string[], set: Record<string, number>) =>
    checkRelease(open(file(v, rules, [set]))).verdict;
  it('is never clear when something was not known or no rule was looked at', () => {
    expect(verdict(['a < c'], { a: 2 })).toBe('UNCHECKED');
    expect(verdict([], { a: 2 })).toBe('UNCHECKED');
    expect(verdict(['b < 9'], { a: 2 })).toBe('UNCHECKED');
    expect(verdict(['a < nope'], { a: 2 })).toBe('UNCHECKED');
    expect(verdict(['a < 5s'], { a: 2 })).toBe('UNCHECKED');
    expect(verdict(['a < 9'], { a: 2 })).toBe('CLEAR');
  });
  it('still stops on one broken rule when another is not known', () =>
    expect(verdict(['a < c', 'a < 2'], { a: 2 })).toBe('STOP'));
  it('asks a person when two changes set one value to different things', () => {
    const two = (n: number) => checkRelease(open(file(v, ['a < 9'], [{ a: 2 }, { a: n }])));
    expect(two(3)).toMatchObject({ verdict: 'REVIEW', contested: [{ key: 'a', changes: ['C0', 'C1'] }] });
    expect(two(2).verdict).toBe('CLEAR');
    // 2 is fine and 20 is not, so it turns on who wins.
    expect(two(20).verdict).toBe('REVIEW');
    expect(checkRelease(open(file(v, ['a < 2'], [{ a: 2 }, { a: 3 }]))).verdict).toBe('STOP');
  });
  it('does not stop on a reading of prose that no person agreed to', () => {
    const f = file(v, ['a < 2'], [{ a: 2 }]);
    f.rules[0]!.confirmed = false;
    expect(checkRelease(open(f)).verdict).toBe('REVIEW');
  });
  it('holds rules only on the days they are in force, and drops one that was replaced', () => {
    const f = file(v, ['a < 2', 'a < 5'], [{ a: 2 }]);
    f.rules[0]!.until = '2026-12-24';
    expect(checkRelease(open(f))).toMatchObject({ verdict: 'CLEAR', resting: [{ rule: 'R0' }] });
    delete f.rules[0]!.until;
    f.rules[1]!.supersedes = ['R0'];
    expect(checkRelease(open(f)).verdict).toBe('CLEAR');
    // An unconfirmed rule cannot put another out of force.
    f.rules[1]!.confirmed = false;
    expect(checkRelease(open(f)).verdict).toBe('STOP');
  });
  it('does not blame a release for a rule that was already broken, unless it makes it worse', () => {
    const go = (set: Record<string, number>) => checkRelease(open(file(v, ['a > 5'], [set])));
    expect(go({ b: 1 })).toMatchObject({
      verdict: 'REVIEW',
      broken: [{ before: true, worse: false, conflicts: [{ changes: [] }] }],
    });
    expect(go({ a: 3 }).verdict).toBe('REVIEW');
    expect(go({ a: 0 })).toMatchObject({ verdict: 'STOP', broken: [{ before: true, worse: true }] });
    expect(go({ a: 6 }).verdict).toBe('CLEAR');
    // Asked about the values as they stand, it says what is so.
    expect(checkRelease(open(file(v, ['a > 5']))).verdict).toBe('STOP');
  });
  it('names the one broken rule that mends the others with it', () => {
    const r = checkRelease(
      open(file(v, ['a >= b + 1', 'a >= b', '2 * a >= 2 * b + 6', 'a >= 2 * b'], [{ a: 1, b: 9 }])),
    );
    expect(r.broken.map((b) => [b.rule, b.follows])).toEqual([
      ['R0', 'R2'],
      ['R1', 'R2'],
      ['R2', undefined],
      ['R3', undefined],
    ]);
  });
  it('says what it takes as given', () => {
    const f = file(v, ['a < 9'], [{ a: 2 }]);
    f.values.a!.source = 'a.json';
    f.rules[0]!.confirmed = false;
    expect(checkRelease(open(f)).assumes).toEqual([
      expect.stringContaining('Whether the running systems have it was not looked at'),
      'No person has agreed to how R0 was read from prose.',
    ]);
    delete f.values.a!.source;
    expect(checkRelease(open(f)).assumes[1]).toBe('No source is given for a.');
  });
  it('stays quick when twenty thousand pairs of changes break a rule', () => {
    const n = 300;
    const f = file(
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`${i % 2 ? 'a' : 'b'}.v${i}`, { value: 1 }])),
      ['max(a.*) + max(b.*) <= 10'],
      Array.from({ length: n }, (_, i) => ({ [`${i % 2 ? 'a' : 'b'}.v${i}`]: 6 })),
    );
    const start = performance.now();
    const r = checkRelease(open(f));
    expect(performance.now() - start).toBeLessThan(5000);
    expect(r.broken[0]!.conflicts[0]).toMatchObject({ changes: ['C0', 'C1'], fewest: true, minimal: true });
    expect(r.broken[0]!.conflicts.length).toBeLessThanOrEqual(50);
    expect(r.broken[0]!.all).toBe(false);
  });
});

describe('reading a release', () => {
  it('names what is wrong, and where', () => {
    const at = (f: unknown) => {
      const o = openRelease(f);
      return o.ok ? [] : o.problems.map((p) => `${p.at}: ${p.why}`);
    };
    expect(at(null)[0]).toContain('JSON object');
    expect(at({ contextcourt: 'release/9' })[0]).toContain('release/1');
    expect(at(file({ 'pay.window': { value: 1 } }, [], [{ 'pay.windw': 2 }]))[0]).toContain(
      'Did you mean pay.window?',
    );
    expect(at(file({ a: { value: '3s' } }, [], [{ a: 'blue' }]))[0]).toContain('another kind of value');
    expect(at(file({ a: { valeu: 3 } as never }, []))[0]).toContain('Did you mean value?');
    expect(at({ ...file({ a: { value: 1 } }, ['a > 0', 'a > 0']), on: 'soon' })[0]).toContain('2027-01-31');
    const twice = file({ a: { value: 1 } }, ['a > 0', 'a > 1']);
    twice.rules[1]!.id = 'R0';
    expect(at(twice)[0]).toContain('twice');
    expect(at(file(JSON.parse('{"__proto__": {"value": 1}, "a b": {"value": 1}}'), []))[0]).toContain(
      'letters',
    );
  });
  it('does not take a name from the prototype for a value', () => {
    const o = openRelease(file({ a: { value: 1 } }, ['constructor > 0'], [{ a: 2 }]));
    expect(o.ok && checkRelease(o.release).verdict).toBe('UNCHECKED');
  });
});

describe('the order of a release', () => {
  it('splits a change when no order of whole changes is safe', () => {
    // The API drops the old field and the worker stops reading it in one change with something the API needs first.
    const f = file(
      { serves_old: { value: true }, serves_new: { value: false }, worker_reads_new: { value: false } },
      ['if worker_reads_new then serves_new', 'if not worker_reads_new then serves_old'],
      [{ serves_old: false, serves_new: true }, { worker_reads_new: true }],
    );
    const p = planOrder(open(f));
    expect(p.how).toBe('in parts');
    expect(p.steps.map((s) => s.set[0]!.key)).toEqual(['serves_new', 'worker_reads_new', 'serves_old']);
    expect(p.stuck[0]!.next.length).toBeGreaterThan(0);
  });
  it('says so when changes have to go out at the same moment, and when nothing works', () => {
    const f = file({ a: { value: 1 }, b: { value: 1 } }, ['a == b'], [{ a: 2 }, { b: 2 }]);
    expect(planOrder(open(f))).toMatchObject({ ok: true, how: 'some together' });
    f.changes[1]!.set.b = 3;
    expect(planOrder(open(f))).toMatchObject({ ok: false, how: 'none' });
  });
  it('waits for what a change needs, and spots a circle', () => {
    const f = file({ a: { value: 1 }, b: { value: 1 } }, ['a < 9'], [{ a: 2 }, { b: 2 }]);
    f.changes[0]!.after = ['C1'];
    expect(planOrder(open(f)).steps.map((s) => s.changes[0])).toEqual(['C1', 'C0']);
    f.changes[1]!.after = ['C0'];
    const p = planOrder(open(f));
    expect(p.how === 'none' || p.how === 'some together').toBe(true);
    f.changes[1]!.after = [];
    delete f.changes[0]!.after;
    f.changes[0]!.requires = 'b == 2';
    expect(planOrder(open(f)).steps.map((s) => s.changes[0])).toEqual(['C1', 'C0']);
  });
  it('counts the mixed state while a change rolls out bit by bit', () => {
    const f = file({ a: { value: 1 }, b: { value: 1 } }, ['a == b'], [{ a: 2, b: 2 }]);
    expect(planOrder(open(f)).ok).toBe(true);
    f.changes[0]!.rolling = true;
    expect(planOrder(open(f)).ok).toBe(false);
  });
  it('says how long to wait while old values are still in effect', () => {
    const f = structuredClone(RETENTION);
    f.values['payments.dedup_retention']!.lingers = '60s';
    expect(planOrder(open(f)).steps[0]).toMatchObject({ changes: ['retention'], wait: '60s' });
  });
  it('names the change that cannot be undone alone once all are out', () => {
    expect(planOrder(open(RETENTION)).back).toEqual({
      ok: true,
      notAlone: [{ change: 'retention', breaks: 'DEDUP-1' }],
    });
    expect(
      planOrder(open(file({ a: { value: 1 }, b: { value: 1 } }, ['a < 9', 'b < 9'], [{ a: 2 }, { b: 2 }])))
        .back,
    ).toEqual({ ok: true, notAlone: [] });
  });
  it('only waits when a later step depends on the old value being gone', () => {
    const f = file(
      { a: { value: 1, lingers: '5min' }, b: { value: 1 } },
      ['a < 9', 'b < 9'],
      [{ a: 2 }, { b: 2 }],
    );
    expect(planOrder(open(f)).steps.every((s) => !s.wait)).toBe(true);
    f.rules.push({ id: 'both', rule: 'a + b < 9' });
    expect(planOrder(open(f)).steps[0]).toMatchObject({ changes: ['C0'], wait: '5min' });
  });
  it('checks each mixture of old and new that a rule can meet while changes spread', () => {
    // Fifteen values change together, bit by bit. Only two of them bear on each other.
    const n = 15;
    const values = Object.fromEntries(Array.from({ length: n }, (_, i) => [`v${i}`, { value: 1 }]));
    const f = file(
      values,
      ['v13 == v14', ...Array.from({ length: n }, (_, i) => `v${i} < 5`)],
      [Object.fromEntries(Array.from({ length: n }, (_, i) => [`v${i}`, 2]))],
    );
    expect(planOrder(open(f)).ok).toBe(true);
    f.changes[0]!.rolling = true;
    expect(planOrder(open(f)).ok).toBe(false);
    f.rules.shift();
    expect(planOrder(open(f)).ok).toBe(true);
  });
  it('follows a chain of fifteen hundred changes that each need the one before', () => {
    const n = 1500;
    const f = file(
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`v${i}`, { value: false }])),
      Array.from({ length: n - 1 }, (_, i) => `if v${i} then v${i + 1}`),
      Array.from({ length: n }, (_, i) => ({ [`v${i}`]: true })),
    );
    const p = planOrder(open(f));
    expect(p.ok).toBe(true);
    expect(p.steps[0]!.changes).toEqual([`C${n - 1}`]);
    expect(p.steps.at(-1)!.changes).toEqual(['C0']);
  });
  it('gives up in good time, and says that it did', () => {
    // Two of these have to go out together, and there are far too many groups to try them all.
    const n = 40;
    const values = Object.fromEntries(Array.from({ length: n }, (_, i) => [`v${i}`, { value: 1 }]));
    const f = file(
      values,
      [
        Array.from({ length: n }, (_, i) => `v${i}`).join(' == 1 or ') + ' == 1 or v0 == 2',
        'v0 == v1',
        'v2 != 7',
      ],
      [{ v0: 2 }, { v1: 3 }, ...Array.from({ length: n - 2 }, (_, i) => ({ [`v${i + 2}`]: 2 }))],
    );
    const p = planOrder(open(f), 2000);
    expect(p).toMatchObject({ ok: false, complete: false });
  });
  it('orders two thousand changes in a moment', () => {
    const n = 1000;
    const values: ReleaseFile['values'] = {};
    for (let i = 0; i < n; i++) values[`s${i}.keep`] = { value: '60s' };
    for (let i = 0; i < n; i++) values[`s${i}.retry`] = { value: '30s' };
    const f = file(
      values,
      Array.from({ length: n }, (_, i) => `s${i}.keep >= s${i}.retry + 10s`),
      Array.from({ length: 2 * n }, (_, i) =>
        i < n ? { [`s${i}.retry`]: '70s' } : { [`s${i - n}.keep`]: '100s' },
      ),
    );
    const p = planOrder(open(f));
    expect(p).toMatchObject({ ok: true, how: 'one at a time' });
    expect(p.steps).toHaveLength(2 * n);
  });
});

describe('what depends on what', () => {
  it('shows the way from a change to a rule', () => {
    const r = open(PAYMENTS);
    const g = graphOf(r, checkRelease(r));
    expect(pathTo(g, 'change:B', 'rule:DEDUP-1')).toEqual([
      'change:B',
      'value:messages.max_queue_delay',
      'rule:DEDUP-1',
    ]);
    expect(pathTo(g, 'rule:DEDUP-1', 'change:B')).toBeNull();
    expect(g.out.get('change:A')!.filter((x) => x.link === 'conflicts with')).toHaveLength(2);
  });
  it('works out only the rules that read a changed value', () => {
    const n = 500;
    const values = Object.fromEntries(Array.from({ length: n }, (_, i) => [`v${i}`, { value: 1 }]));
    const live = new Live(
      open(
        file(
          values,
          Array.from({ length: n }, (_, i) => `v${i} < 5`),
        ),
      ),
    );
    live.worked = 0;
    expect(live.set(new Map([['v7', readValue(9)!]]))).toEqual([{ rule: 'R7', from: true, to: false }]);
    expect(live.worked).toBe(1);
  });
  it('puts in doubt the past results that rested on a rule, and no others', () => {
    const past = new PastResults();
    past.file('one', open(PAYMENTS));
    past.file('two', open(file({ a: { value: 1 } }, ['a < 5'], [{ a: 2 }])));
    expect(past.inDoubt(['rule:DEDUP-1'])).toEqual(['one']);
    expect(past.inDoubt(['value:payments.safety_margin'])).toEqual(['one']);
    expect(past.inDoubt(['value:a', 'rule:DEDUP-1'])).toEqual(['one', 'two']);
  });
});

describe('a sealed result', () => {
  it('comes out the same later, and shows when it was changed', async () => {
    const f = structuredClone(PAYMENTS);
    delete f.on;
    const s = await seal(f, new Date('2027-01-05T10:00:00Z'));
    if (!s.ok) throw new Error('unreadable');
    expect(s.sealed.release.on).toBe('2027-01-05');
    const copy = () => structuredClone(s.sealed);
    expect((await replay(copy())).same).toBe(true);
    const a = copy();
    a.result.verdict = 'CLEAR';
    expect((await replay(a)).same).toBe(false);
    const b = copy();
    b.release.values['payments.dedup_retention']!.value = '999s';
    expect((await replay(b)).same).toBe(false);
    expect((await replay({})).same).toBe(false);
  });
});

describe('the release made for timing', () => {
  it.each([1, 7, 400])('has %i rules, one of which three changes break together', (size) => {
    const r = open(largeRelease(size));
    expect(r.atoms).toHaveLength(size);
    const c = checkRelease(r);
    expect(c.verdict).toBe('STOP');
    expect(c.broken.map((b) => b.conflicts.map((x) => x.changes))).toEqual([[['A', 'B', 'C']]]);
    expect(everyGroup(r)!.filter((g) => g.verdict === 'STOP')).toHaveLength(1);
    // The same size gives the same file, so a time measured twice is of the same work.
    expect(largeRelease(size)).toEqual(largeRelease(size));
  });
  it('is worked out again only where one value reaches', () => {
    const r = open(largeRelease(400));
    const live = new Live(r);
    const before = live.worked;
    live.set(r.changes[0]!.set);
    expect(live.worked - before).toBe(1);
  });

  it('leaves out more than three changes when that is what it takes', () => {
    const p = makeUp(4895);
    const o = openRelease(p.file);
    if (!o.ok) throw new Error();
    const { repairs } = repairsOf(o.release);
    expect(repairs.map((r) => [r.kind, r.without, r.verdict])).toEqual([
      ['leave out', ['C0', 'C1', 'C2', 'C4'], expect.any(String)],
    ]);
  });
});
