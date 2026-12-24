import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  applyRepair,
  checkRelease,
  everyGroup,
  openRelease,
  planOrder,
  repairsOf,
  type Release,
} from '../../src/release';
import { PAYMENTS } from '../../src/release/payments';
import { runPayments } from '../../src/release/simulate';
// @ts-expect-error a plain script, as an example should be
import { tryRelease } from '../../examples/field-removal/try.mjs';

const open = (f: unknown): Release => {
  const o = openRelease(f);
  if (!o.ok) throw new Error(JSON.stringify(o.problems));
  return o.release;
};

describe('payments, run', () => {
  it('charges twice after all three changes: the repeat comes at 105 s, the record went at 100 s', () => {
    const r = runPayments({ retryWindow: 70, queueDelay: 35, retention: 100 });
    expect(r.latest).toBe(105);
    expect(r.twice.length).toBeGreaterThan(10);
    expect(r.charges).toBe(r.payments + r.twice.length);
    expect(r.trace.slice(-3).map((x) => [x.at, x.what])).toEqual([
      [100, 'record expired'],
      [105, 'charged again'],
      [105, 'reply lost'],
    ]);
  });
  const settings = (v: Record<string, unknown>) => ({
    retryWindow: Number.parseFloat(String(v['checkout.retry_window'])),
    queueDelay: Number.parseFloat(String(v['messages.max_queue_delay'])),
    retention: Number.parseFloat(String(v['payments.dedup_retention'])),
  });
  const after = (f: Release['file'], ids?: readonly string[]) =>
    Object.assign(
      Object.fromEntries(Object.entries(f.values).map(([k, s]) => [k, s.value])),
      ...f.changes.filter((c) => !ids || ids.includes(c.id)).map((c) => c.set),
    ) as Record<string, unknown>;
  it('charges once for every group of changes that comes out clear', () => {
    for (const g of everyGroup(open(PAYMENTS)))
      expect({
        g: g.changes,
        twice: runPayments(settings(after(PAYMENTS, g.changes))).twice.length > 0,
      }).toEqual({
        g: g.changes,
        twice: g.verdict === 'STOP',
      });
  });
  it('charges once after every repair on offer', () => {
    const r = open(PAYMENTS);
    const { repairs } = repairsOf(r);
    expect(repairs.length).toBeGreaterThanOrEqual(3);
    for (const x of repairs) expect(runPayments(settings(after(applyRepair(r, x)))).twice).toEqual([]);
  });
  it('never charges twice where the rule holds, over many settings', () => {
    let clear = 0;
    let twice = 0;
    for (let w = 5; w <= 125; w += 20)
      for (let q = 0; q <= 60; q += 12)
        for (let keep = 10; keep <= 210; keep += 25) {
          const f = structuredClone(PAYMENTS);
          f.changes = [
            {
              id: 'all',
              set: {
                'checkout.retry_window': `${w}s`,
                'messages.max_queue_delay': `${q}s`,
                'payments.dedup_retention': `${keep}s`,
              },
            },
          ];
          const n = runPayments({ retryWindow: w, queueDelay: q, retention: keep }, 60, w + q + keep).twice
            .length;
          // What really decides it, without the 10 s margin the team keeps.
          expect({ w, q, keep, n: n > 0 }).toEqual({ w, q, keep, n: keep <= w + q });
          if (checkRelease(open(f)).verdict === 'CLEAR') {
            clear++;
            expect(n).toBe(0);
          }
          if (n) twice++;
        }
    expect(clear).toBeGreaterThan(50);
    expect(twice).toBeGreaterThan(50);
  });
  it('comes out the same each time', () => {
    const s = { retryWindow: 70, queueDelay: 35, retention: 100 };
    expect(runPayments(s, 200, 7)).toEqual(runPayments(s, 200, 7));
    expect(() => runPayments({ ...s, retention: Number.NaN })).toThrow(RangeError);
  });
});

describe('a field removed from an API, run over HTTP', () => {
  const file = JSON.parse(readFileSync('examples/field-removal/release.json', 'utf8')) as Release['file'];
  const start = Object.fromEntries(Object.entries(file.values).map(([k, v]) => [k, v.value!]));

  it('finds the invoice job that both agents forgot, and it really fails', async () => {
    const r = checkRelease(open(file));
    expect(r).toMatchObject({
      verdict: 'STOP',
      broken: [{ rule: 'JOB-OLD', owner: 'Billing', conflicts: [{ changes: ['api'] }] }],
    });
    const end = Object.assign({}, start, ...file.changes.map((c) => c.set));
    expect((await tryRelease(end)).map((b: { who: string }) => b.who)).toEqual(['worker']);
  });
  it('agrees with the running apps in every state they can be in', async () => {
    for (const oldField of [true, false])
      for (const newField of [true, false])
        for (const web of ['customer_name', 'customer'])
          for (const job of ['customer_name', 'customer']) {
            const v = {
              'api.serves_customer_name': oldField,
              'api.serves_customer': newField,
              'frontend.reads': web,
              'worker.reads': job,
            };
            const f = { ...file, changes: [{ id: 'all', set: v }] };
            const says = checkRelease(open(f)).broken.map((b) =>
              b.rule.startsWith('WEB') ? 'frontend' : 'worker',
            );
            expect({ v, broken: (await tryRelease(v)).map((b: { who: string }) => b.who) }).toEqual({
              v,
              broken: says,
            });
          }
  });
  it('works out a period in which both fields are served, and every step of it runs', async () => {
    const r = open(file);
    const ask = repairsOf(r).repairs.find((x) => x.kind === 'ask another team')!;
    expect(ask.moves).toMatchObject([{ key: 'worker.reads', to: 'customer', owner: 'Billing' }]);
    const plan = planOrder(open(applyRepair(r, ask)));
    expect(plan.how).toBe('in parts');
    const set = plan.steps.map((s) => s.set.map((x) => `${x.key} = ${x.to}`).join());
    expect(set[0]).toBe('api.serves_customer = true');
    expect(set.at(-1)).toBe('api.serves_customer_name = false');
    const now: Record<string, unknown> = { ...start };
    for (const s of plan.steps) {
      for (const x of s.set) now[x.key] = x.to === 'true' ? true : x.to === 'false' ? false : x.to;
      expect(await tryRelease(now)).toEqual([]);
    }
  });
});
