/** Policy sentences read as rules: the development set whole, and that nothing it is unsure of becomes one. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { devItems, flat } from '../../benchmarks/release/policy-score';
import { FORMAT, checkRelease, openRelease } from '../../src/release';
import { draftRule, readPolicy, singular } from '../../src/release/policy';

describe('readPolicy', () => {
  it.each(devItems().map((i) => [i.text, i] as const))('%s', (_t, i) => {
    const r = readPolicy(i.text);
    expect(r.ok ? flat(r.policy) : null).toEqual(i.expect);
  });
  it.each([
    ['Refunds over 5m need finance approval.', 'minutes or millions'],
    ['Payments over $100 need approval.', 'Who has to approve'],
    ['Payments need extra approval.', 'Who has to approve'],
    ['Deploys need approval from legal if the vendor is new or it holds data and it ships abroad.', 'mixes'],
    ['If the refund is above $1,000 or the order is late, a supervisor must approve it.', 'two rules'],
    ['Logs must be kept for 6 months.', 'How many days'],
    ['From 31 February 2027, deploys are forbidden.', 'no such day'],
    ['Deploys are forbidden until March.', 'Which day'],
    ['All services must use TLS 1.2 or higher.', 'counted in'],
    ['', 'no sentence'],
  ])('asks about: %s', (text, about) => {
    const r = readPolicy(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.ask).toContain(about);
  });
  it('points at the words it read', () => {
    const text = 'Payments above $5,000 require finance approval unless the vendor is approved.';
    const r = readPolicy(text);
    if (!r.ok) throw new Error(r.ask);
    for (const s of r.policy.spans)
      if (s.start >= 0) expect(text.slice(s.start, s.end).toLowerCase()).toBe(s.text.toLowerCase());
    expect(r.policy.spans.map((s) => s.part)).toEqual(['subject', 'limit', 'demand', 'unless']);
  });
  it('stays quick on text made to be slow', () => {
    for (const t of [
      'must '.repeat(119),
      `${'a '.repeat(290)}approval`,
      `if ${'x is y and '.repeat(50)}z`,
      '1,'.repeat(299),
      'no '.repeat(199),
    ]) {
      const start = performance.now();
      readPolicy(t);
      expect(performance.now() - start, t.slice(0, 20)).toBeLessThan(400);
    }
  });
  it('makes one of many', () => {
    expect(['policies', 'purchases', 'patches', 'data access', 'taxes'].map(singular)).toEqual([
      'policy',
      'purchase',
      'patch',
      'data access',
      'tax',
    ]);
  });
});

describe('draftRule', () => {
  it('gives a rule the engine can read, which can ask and never stop', () => {
    for (const i of devItems()) {
      const r = readPolicy(i.text);
      if (!r.ok) continue;
      const d = draftRule('D', r.policy, 'policy.md:1');
      const o = openRelease({
        contextcourt: FORMAT,
        on: '2027-01-15',
        values: d.values,
        rules: [d.rule],
        changes: [],
      });
      expect(o.ok && o.release.unread, i.text).toEqual([]);
    }
    const r = readPolicy('Payments above $5,000 require finance approval unless the vendor is approved.');
    if (!r.ok) throw new Error(r.ask);
    const d = draftRule('D', r.policy);
    const at = (paid: string, approved: boolean, vendor: boolean) => {
      const o = openRelease({
        contextcourt: FORMAT,
        values: {
          'payment.amount': { value: '$10' },
          'payment.approved_by_finance': { value: approved },
          'payment.the_vendor_is_approved': { value: vendor },
        },
        rules: [d.rule],
        changes: [{ id: 'pay', set: { 'payment.amount': paid } }],
      });
      if (!o.ok) throw new Error(JSON.stringify(o.problems));
      return checkRelease(o.release).verdict;
    };
    expect(at('$5,000', false, false)).toBe('CLEAR');
    expect(at('$5,001', false, false)).toBe('REVIEW');
    expect(at('$5,001', true, false)).toBe('CLEAR');
    expect(at('$5,001', false, true)).toBe('CLEAR');
  });
});

describe('the published measurement', () => {
  const dir = join(import.meta.dirname, '../../benchmarks/release');
  const read = (f: string) => readFileSync(join(dir, f), 'utf8');
  it('was made on the sealed sentences as they are', () => {
    const sha = createHash('sha256').update(read('policy-heldout.json')).digest('hex');
    for (const f of ['policy-first-run.json', 'policy-results.json'])
      expect((JSON.parse(read(f)) as { heldOut: { sha256: string } }).heldOut.sha256).toBe(sha);
  });
});
