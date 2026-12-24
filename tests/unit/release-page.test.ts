/**
 * What the release page says. All of it is worked out from the release file
 * alone, so it is held here against the engine and against plain arithmetic.
 */
import { describe, expect, it } from 'vitest';
import fields from '../../examples/field-removal/release.json';
import { impact, START } from '../../src/frontend/release/Impact';
import {
  axis,
  budgets,
  changedHere,
  finding,
  headline,
  ifFirst,
  label,
  messagesOf,
  moments,
  patchOf,
  repairWords,
  withValue,
  without,
  work,
  writeLike,
  type Worked,
} from '../../src/frontend/release/work';
import type { ReleaseFile } from '../../src/release/model';
import { PAYMENTS, RETENTION } from '../../src/release/payments';

const FIELDS = fields as unknown as ReleaseFile;
const done = (file: ReleaseFile, off: string[] = [], partsMissing = false): Worked => {
  const w = work(file, off, partsMissing);
  if (!w.ok) throw new Error(JSON.stringify(w.problems));
  return w;
};

describe('three changes that only clash together', () => {
  const w = done(PAYMENTS);
  it('says so first, and says how many it takes', () => {
    expect(w.result.verdict).toBe('STOP');
    expect(headline(w)).toBe('Each change passes. Together they charge customers twice.');
    expect(finding(w)).toBe(
      'It takes all 3 changes to break DEDUP-1. Leave any one of them out and it holds.',
    );
  });
  it('shows every combination with the lengths a person would add up', () => {
    // retry window + queue delay + 10 against retention, by hand.
    const by = (on: string[]) => ({
      needs: (on.includes('A') ? 70 : 30) + (on.includes('B') ? 35 : 10) + 10,
      has: on.includes('C') ? 100 : 120,
    });
    expect(w.groups).toHaveLength(8);
    for (const g of w.groups!) {
      expect({ needs: g.needs, has: g.has }).toEqual(by(g.changes));
      expect(g.verdict).toBe(by(g.changes).needs > by(g.changes).has ? 'STOP' : 'CLEAR');
    }
    expect(w.groups!.filter((g) => g.verdict === 'STOP').map((g) => g.changes)).toEqual([['A', 'B', 'C']]);
  });
  it('draws the rule as two lengths, and names what is missing', () => {
    const [b] = budgets(w);
    expect(b).toMatchObject({ unit: 's', slack: -15, slackWords: '15s', held: false });
    expect(b!.needs.map((t) => [t.key, t.size, t.change])).toEqual([
      ['checkout.retry_window', 70, 'A'],
      ['messages.max_queue_delay', 35, 'B'],
      ['payments.safety_margin', 10, null],
    ]);
    expect(b!.has.map((t) => [t.size, t.now])).toEqual([[100, '120s']]);
  });
  it('runs the payments, and runs them again for every fix it offers', () => {
    expect(w.trial).toMatchObject({ ok: false, harm: 'charge customers twice' });
    expect(w.trial!.run!.twice.length).toBeGreaterThan(0);
    expect(w.repairs.repairs.length).toBeGreaterThanOrEqual(3);
    for (const t of w.tried) expect(t).toMatchObject({ ok: true, short: '0 of 1,000 charged twice' });
  });
  it('says a fix as a sentence, and as the line to change', () => {
    const [first] = w.repairs.repairs;
    expect(repairWords(first!, w.release)).toBe('Set the retry window to 55s, not 70s');
    expect(patchOf(w.release, first!)).toBe(
      ['# checkout/config.json', '- "checkout.retry_window": "70s"', '+ "checkout.retry_window": "55s"'].join(
        '\n',
      ),
    );
  });
  it('is clear with any one of them left out', () => {
    for (const x of ['A', 'B', 'C']) {
      const less = done(PAYMENTS, [x]);
      expect(less.result.verdict).toBe('CLEAR');
      expect(headline(less)).toBe('Together, these changes keep every rule.');
      expect(finding(less)).toBeNull();
      expect(less.trial!.ok).toBe(true);
      // The table still shows all three, so that the reader sees what was left out.
      expect(less.groups).toHaveLength(8);
    }
  });
  it('is never called clear while a part is missing', () => {
    const w2 = done(PAYMENTS, ['A'], true);
    expect(w2.result.verdict).toBe('UNCHECKED');
    expect(headline(w2)).toBe('Nobody can call this release safe yet.');
    expect(w2.plan).toBeNull();
    // What is broken stays broken.
    expect(done(PAYMENTS, [], true).result.verdict).toBe('STOP');
  });
});

describe('trying another value', () => {
  it('sets it in the change that sets it, and leaves the given file alone', () => {
    const f = withValue(PAYMENTS, 'checkout.retry_window', '55s');
    expect(f.changes[0]!.set).toEqual({ 'checkout.retry_window': '55s' });
    expect(f.values['checkout.retry_window']!.value).toBe('30s');
    expect(PAYMENTS.changes[0]!.set).toEqual({ 'checkout.retry_window': '70s' });
    expect(done(f).result.verdict).toBe('CLEAR');
    expect(changedHere(PAYMENTS, f)).toEqual([{ key: 'checkout.retry_window', here: '55s', there: '70s' }]);
  });
  it('sets it as it stands when no change does', () => {
    const f = withValue(PAYMENTS, 'payments.safety_margin', '0s');
    expect(f.values['payments.safety_margin']!.value).toBe('0s');
    expect(changedHere(PAYMENTS, f)).toEqual([{ key: 'payments.safety_margin', here: '0s', there: '10s' }]);
  });
  it('writes a typed number the way the file writes it', () => {
    expect(writeLike('70s', 55)).toBe('55s');
    expect(writeLike(70, 55, 's')).toBe(55);
    expect(writeLike('1.5 min', 2)).toBe('2min');
    expect(writeLike('12', 7)).toBe('7');
    expect(writeLike(undefined, 7, 'ms')).toBe('7ms');
  });
  it('says when only the safety margin is used up, and nobody was charged twice', () => {
    const f = withValue(PAYMENTS, 'payments.dedup_retention', '110s');
    const w = done(f);
    expect(w.result.verdict).toBe('STOP');
    expect(w.trial!.ok).toBe(true);
    expect(headline(w)).toBe('Each change passes. Together they break a rule.');
  });
  it('forgets the order between changes that are left out', () => {
    const f: ReleaseFile = {
      ...PAYMENTS,
      changes: PAYMENTS.changes.map((c) => (c.id === 'B' ? { ...c, after: ['A'] } : c)),
    };
    expect(without(f, ['A']).changes.map((c) => c.after)).toEqual([[], undefined]);
    expect(done(f, ['A']).result.verdict).toBe('CLEAR');
  });
});

describe('two changes where the order matters', () => {
  const w = done(RETENTION);
  it('shows the values after each step', () => {
    const all = moments(w.release, w.plan);
    expect(all.map((m) => m.name)).toEqual(['Now', 'retention', 'retry']);
    expect(all.map((m) => m.values.get('payments.dedup_retention'))).toEqual([
      { words: '60s', changed: false },
      { words: '100s', changed: true },
      { words: '100s', changed: false },
    ]);
    expect(all.map((m) => m.values.get('checkout.retry_window')!.words)).toEqual(['30s', '30s', '70s']);
    expect(all.every((m) => !m.broken.length && m.trial!.ok)).toBe(true);
  });
  it('works out what would have broken the other way round', () => {
    const late = w.plan!.steps.find((s) => s.waitsFor)!;
    expect(late.changes).toEqual(['retry']);
    expect(ifFirst(w.release, late)).toBe('60s >= 90s is false');
    expect(w.groups!.find((g) => g.changes.join() === 'retry')!.verdict).toBe('STOP');
  });
});

describe('a field that a third program still reads', () => {
  const w = done(FIELDS);
  it('says what stops, from a program that really ran', () => {
    expect(headline(w)).toBe('One of these changes would stop the invoice job by itself.');
    expect(w.trial).toMatchObject({ ok: false, short: 'The invoice job failed' });
    expect(w.trial!.says).toMatch(/^The invoice job failed: .+/);
    expect(budgets(w)).toEqual([]);
  });
  it('names the setting itself, since a switch has no everyday name', () => {
    expect(w.repairs.repairs.map((r) => repairWords(r, w.release))).toEqual([
      'Keep api.serves_customer_name on',
      'Set worker.reads to customer, not customer_name',
    ]);
    for (const t of w.tried) expect(t).toMatchObject({ ok: true, short: 'Both programs ran' });
  });
  it('has no moment between now and the end while there is no order', () => {
    const all = moments(w.release, null);
    expect(all.map((m) => [m.name, m.broken])).toEqual([
      ['Now', []],
      ['After this release', ['JOB-OLD']],
    ]);
  });
});

describe('the smaller parts', () => {
  it('gives an axis that is long enough and has few marks', () => {
    for (const longest of [0.004, 0.7, 1, 9, 99, 100, 115, 120, 5000, 1e9]) {
      const { end, step } = axis(longest);
      expect(end).toBeGreaterThanOrEqual(longest);
      expect(end).toBeLessThan(longest * 1.6);
      expect(end / step).toBeLessThanOrEqual(7);
      expect(end / step).toBeGreaterThanOrEqual(2);
    }
    expect(axis(0)).toEqual({ end: 1, step: 1 });
    expect(axis(Number.NaN)).toEqual({ end: 1, step: 1 });
  });
  it('pairs each message with what came of it', () => {
    const run = done(PAYMENTS).trial!.run!;
    const all = messagesOf(run.trace);
    expect(all[0]).toEqual({ sent: 0, got: 0, what: 'charged' });
    expect(all.at(-1)).toEqual({ sent: 70, got: 105, what: 'charged again' });
    expect(all.slice(1, -1).every((m) => m.what === 'repeat refused')).toBe(true);
  });
  it('makes a name of a key', () => {
    expect(label('checkout.retry_window')).toBe('Retry window');
    expect(label('a-b')).toBe('A b');
  });
  it('has nothing to say when nothing is being released', () => {
    const w = done({ ...PAYMENTS, changes: [] });
    expect(headline(w)).toBe('Nothing is being released.');
    expect(w.groups).toBeNull();
    expect(w.plan).toBeNull();
  });
  it('does not call a release clear when a rule needs something nobody gives', () => {
    const w = done({ ...PAYMENTS, rules: [{ id: 'X', rule: 'nobody.knows >= 3' }] });
    expect(w.result.verdict).toBe('UNCHECKED');
    expect(w.result.unknown[0]!.why).toContain('nobody.knows');
    const half = done({ ...PAYMENTS, rules: [{ id: 'X', rule: 'checkout.retry_window >=' }] });
    expect(half.result.verdict).toBe('UNCHECKED');
  });
  it('says where a file cannot be read', () => {
    const w = work({ ...PAYMENTS, changes: [{ id: 'X', set: { 'checkout.retry_window': 'blue' } }] }, []);
    expect(w.ok).toBe(false);
    expect(!w.ok && w.problems[0]!.at).toContain('changes');
  });
});

describe('what it could be worth', () => {
  it('is the reader’s own numbers, multiplied out', () => {
    const r = impact({ developers: 100, pulls: 10, conflicts: 5, hours: 8, cost: 50, caught: 40, upkeep: 6 });
    // 1,000 pulls, 5 clash, 2 caught, 16 hours, less 6.
    expect(r).toEqual({ pulls: 1000, conflicts: 5, caught: 2, hours: 10, money: 500 });
  });
  it('can come out below nought', () => {
    expect(impact({ ...START, conflicts: 0 }).hours).toBe(-START.upkeep);
    expect(impact({ ...START, developers: 0 }).money).toBeLessThan(0);
  });
});
