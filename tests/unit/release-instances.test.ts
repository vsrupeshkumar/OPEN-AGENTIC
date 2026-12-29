import { describe, expect, it } from 'vitest';
import {
  checkRelease,
  instantiate,
  mendEverywhere,
  openRelease,
  rehearse,
  type Release,
  type ReleaseFile,
} from '../../src/release';

const opened = (f: ReleaseFile): Release => {
  const o = openRelease(f);
  if (!o.ok) throw new Error(JSON.stringify(o.problems));
  return o.release;
};
const base = {
  contextcourt: 'release/1' as const,
  values: {
    'pay.{region}.keep': { value: '120s', owner: 'Payments {region}' },
    'shop.window': { value: '30s', owner: 'Checkout' },
    'queue.delay': { value: '10s', owner: 'Messages' },
  },
  rules: [{ id: 'KEEP', rule: 'pay.{region}.keep >= shop.window + queue.delay + 10s', owner: '{region}' }],
  changes: [] as ReleaseFile['changes'],
};
const each = { region: ['eu', 'us-1', 'ap'] };
const write = (f: object, e: Record<string, readonly string[]> = each) => {
  const w = instantiate(f as Parameters<typeof instantiate>[0], e);
  if (!w.ok) throw new Error(w.problems.map((p) => `${p.at}: ${p.why}`).join('\n'));
  return w.written;
};
const problems = (f: object, e: Record<string, readonly string[]> = each) => {
  const w = instantiate(f as Parameters<typeof instantiate>[0], e);
  return w.ok ? '' : w.problems.map((p) => `${p.at}: ${p.why}`).join('\n');
};

describe('one definition for many', () => {
  it('writes out one value and one rule for each name', () => {
    const w = write(base);
    expect(Object.keys(w.file.values)).toEqual([
      'pay.eu.keep',
      'pay.us-1.keep',
      'pay.ap.keep',
      'shop.window',
      'queue.delay',
    ]);
    expect(w.file.values['pay.us-1.keep']).toEqual({ value: '120s', owner: 'Payments us-1' });
    expect(w.file.rules).toHaveLength(3);
    expect(w.file.rules[1]).toEqual({
      id: 'KEEP/us-1',
      rule: 'pay.us-1.keep >= shop.window + queue.delay + 10s',
      owner: 'us-1',
    });
    expect(w.rules.get('KEEP/ap')).toEqual({ of: 'KEEP', in: 'ap', at: { region: 'ap' } });
  });

  it('comes out as the same file written by hand, for any names and two placeholders', () => {
    const f = {
      ...base,
      values: {
        '{env}.{region}.cap': { value: 10 },
        '{env}.want': { value: 4 },
      },
      rules: [{ id: 'CAP', rule: '{env}.{region}.cap >= {env}.want' }],
    };
    const w = write(f, { env: ['test', 'live'], region: ['a', 'b'] });
    const pairs = ['test', 'live'].flatMap((e) => ['a', 'b'].map((r) => [e, r]));
    expect(w.file.rules).toEqual(
      pairs.map(([e, r]) => ({ id: `CAP/${e}/${r}`, rule: `${e}.${r}.cap >= ${e}.want` })),
    );
    expect(checkRelease(opened(w.file as ReleaseFile)).held).toBe(4);
  });

  it('leaves a file without names as it is, and never adds each to what is checked', () => {
    const plain = { ...base, values: { a: { value: 1 } }, rules: [{ id: 'A', rule: 'a >= 1' }] };
    expect(write(plain, {}).file).toEqual(plain);
    expect(write({ ...base, each }).file).not.toHaveProperty('each');
  });

  it('lets one written for a single name stand in place of the general one', () => {
    const w = write({
      ...base,
      values: { ...base.values, 'pay.eu.keep': { value: '300s' } },
      rules: [...base.rules, { id: 'KEEP/eu', rule: 'pay.eu.keep >= 200s' }],
    });
    expect(w.file.values['pay.eu.keep']).toEqual({ value: '300s' });
    expect(w.file.rules.filter((r) => r.id === 'KEEP/eu')).toEqual([
      { id: 'KEEP/eu', rule: 'pay.eu.keep >= 200s' },
    ]);
    expect(w.file.rules).toHaveLength(3);
  });

  it('writes a change out for every name it sets, with an exception where one is given', () => {
    const w = write({
      ...base,
      changes: [{ id: 'less', set: { 'pay.{region}.keep': '90s', 'pay.eu.keep': '110s' } }],
    });
    expect(w.file.changes![0]!.set).toEqual({
      'pay.eu.keep': '110s',
      'pay.us-1.keep': '90s',
      'pay.ap.keep': '90s',
    });
  });

  it('lets a sum run over all of them', () => {
    const w = write({
      ...base,
      values: { 'mem.{region}': { value: 3 }, cap: { value: 8 } },
      rules: [{ id: 'SUM', rule: 'sum(mem.*) <= cap' }],
    });
    expect(checkRelease(opened(w.file as ReleaseFile)).verdict).toBe('STOP');
  });

  it('says what is wrong, and never writes out a part of it', () => {
    expect(problems(base, { region: [] })).toContain('nothing would be checked');
    expect(problems(base, { region: ['eu', 'eu'] })).toContain('twice');
    expect(problems(base, { region: ['../x'] })).toContain('is not a name');
    expect(problems(base, { region: [7 as unknown as string] })).toContain('is not a name');
    expect(problems(base, { 'a b': ['eu'] })).toContain('one word');
    expect(
      problems({ ...base, values: { ...base.values, 'shop.x': { value: 1, source: '{region}' } } }),
    ).toContain('all have one name');
    expect(
      problems({ ...base, rules: [{ id: 'A', rule: 'shop.window > 1s', because: '{region}' }] }),
    ).toContain('what must hold does not');
    expect(problems({ ...base, changes: [{ id: 'x-{region}', set: { 'shop.window': '1s' } }] })).toContain(
      'one change',
    );
    const many = Array.from({ length: 1000 }, (_, i) => `n${i}`);
    expect(problems({ ...base, values: { '{a}.{b}': {} }, rules: [] }, { a: many, b: many })).toContain(
      '1000000 values',
    );
  });

  it('does not touch a placeholder nobody declared, so the engine refuses it', () => {
    const w = write({ ...base, rules: [{ id: 'X', rule: 'pay.{zone}.keep >= 1s' }] });
    const o = openRelease(w.file as ReleaseFile);
    expect(o.ok && checkRelease(o.release).verdict).not.toBe('CLEAR');
  });
});

describe('one move for all of them', () => {
  const broken = (set: Record<string, string>) => {
    const w = write({
      ...base,
      values: { ...base.values, 'pay.eu.keep': { value: '100s', owner: 'Payments eu' } },
      changes: [
        { id: 'a', set: { 'shop.window': '70s' } },
        { id: 'b', set },
      ],
    });
    return { release: opened(w.file as ReleaseFile), values: w.values };
  };
  it('gives the least amount that mends every one, and checks it', () => {
    const { release, values } = broken({ 'queue.delay': '55s' });
    const [m, ...more] = mendEverywhere(release, values);
    // pay.eu.keep is an exception of its own, so nothing is said for it and one value cannot mend them all.
    expect(m).toBeUndefined();
    expect(more).toEqual([]);
    const w = write({
      ...base,
      changes: [
        { id: 'a', set: { 'shop.window': '70s' } },
        { id: 'b', set: { 'queue.delay': '55s' } },
      ],
    });
    const all = mendEverywhere(opened(w.file as ReleaseFile), w.values);
    expect(all).toEqual([
      {
        value: 'pay.{region}.keep',
        to: '135s',
        in: ['eu', 'us-1', 'ap'],
        teams: ['Payments ap', 'Payments eu', 'Payments us-1'],
      },
    ]);
    const verdictAt = (keep: string) =>
      checkRelease(
        opened({
          ...(w.file as ReleaseFile),
          changes: [
            ...w.file.changes!,
            { id: 'c', set: Object.fromEntries([...w.values.keys()].map((k) => [k, keep])) },
          ],
        }),
      ).verdict;
    expect(verdictAt('135s')).toBe('CLEAR');
    expect(verdictAt('134s')).toBe('STOP');
  });
  it('offers nothing where a value is fixed or a limit forbids it', () => {
    for (const extra of [{ fixed: true }, { max: '130s' }, { one_of: ['120s', '180s'] }]) {
      const w = write({
        ...base,
        values: { ...base.values, 'pay.{region}.keep': { value: '120s', ...extra } },
        changes: [
          { id: 'a', set: { 'shop.window': '70s' } },
          { id: 'b', set: { 'queue.delay': '55s' } },
        ],
      });
      expect(mendEverywhere(opened(w.file as ReleaseFile), w.values)).toEqual([]);
    }
  });
});

describe('a step of its own', () => {
  it('rounds to the step that still mends it', () => {
    const w = write({
      ...base,
      values: { ...base.values, 'pay.{region}.keep': { value: '120s', step: '60s' } },
      changes: [
        { id: 'a', set: { 'shop.window': '70s' } },
        { id: 'b', set: { 'queue.delay': '55s' } },
      ],
    });
    expect(mendEverywhere(opened(w.file as ReleaseFile), w.values)).toMatchObject([{ to: '180s' }]);
  });
});

describe('rehearsal', () => {
  const plain: ReleaseFile = {
    contextcourt: 'release/1',
    values: {
      keep: { value: '120s', owner: 'Payments' },
      window: { value: '40s', owner: 'Checkout' },
      delay: { value: '20s', owner: 'Messages' },
      lonely: { value: 3 },
    },
    rules: [{ id: 'KEEP', rule: 'keep >= window + delay + 10s' }],
    changes: [],
  };

  it('gives the same releases for the same seed, and others for another', () => {
    const r = opened(plain);
    expect(rehearse(r, { seed: 4 })).toEqual(rehearse(r, { seed: 4 }));
    expect(rehearse(r, { seed: 4 })).not.toEqual(rehearse(r, { seed: 5 }));
  });

  it('only shows clashes that come out the same when checked as a real release', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = rehearse(opened(plain), { seed, releases: 500 });
      expect(r.unseen).toBeLessThanOrEqual(r.broken);
      for (const t of r.traps) {
        if (!t.unseen) continue;
        const changes = t.example!.moves.map((m) => ({ id: m.team, set: { [m.key]: m.to } }));
        const again = opened({ ...plain, changes });
        const whole = checkRelease(again);
        expect(whole.verdict).toBe('STOP');
        expect(whole.broken[0]!.rule).toBe(t.rule);
        expect(changes.length).toBeGreaterThan(1);
        for (const c of again.changes) expect(checkRelease(again, [c]).verdict).toBe('CLEAR');
      }
    }
  });

  it('works out the room exactly: it holds at that part and breaks past it', () => {
    const [room] = rehearse(opened(plain), { releases: 1 }).room;
    // 50s left. The largest part is keep, 120s; all three come to 180s.
    expect(room).toMatchObject({ rule: 'KEEP', alone: 41.7, together: 27.8 });
    const at = (p: number) =>
      checkRelease(
        opened({
          ...plain,
          changes: [
            {
              id: 'all',
              set: {
                keep: `${120 * (1 - p)}s`,
                window: `${40 * (1 + p)}s`,
                delay: `${20 * (1 + p)}s`,
              },
            },
          ],
        }),
      ).verdict;
    expect(at(0.277)).toBe('CLEAR');
    expect(at(0.279)).toBe('STOP');
  });

  it('keeps to what a value may be, and says which values nothing reads', () => {
    const r = rehearse(
      opened({
        ...plain,
        values: {
          ...plain.values,
          keep: { value: '120s', owner: 'Payments', fixed: true },
          window: { value: '40s', owner: 'Checkout', max: '50s' },
          delay: { value: '20s', owner: 'Messages', max: '30s' },
        },
      }),
    );
    expect(r.broken).toBe(0);
    expect(r.unwatched).toEqual(['lonely']);
  });

  it('does not call a rule safe that is broken or cannot be worked out', () => {
    const r = rehearse(opened({ ...plain, values: { ...plain.values, keep: { value: '10s' }, window: {} } }));
    expect(r).toMatchObject({ releases: 0, room: [{ now: 'not known' }] });
    const b = rehearse(opened({ ...plain, values: { ...plain.values, keep: { value: '10s' } } }));
    expect(b).toMatchObject({ releases: 0, room: [{ now: 'broken' }] });
  });
});
