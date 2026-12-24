import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  CALLS,
  PROTOCOL,
  asSettings,
  askOwners,
  changedSince,
  checkTogether,
  consider,
  faultIn,
  fromSettings,
  gather,
  hello,
  partOf,
  together,
  type AskOptions,
  type Peer,
  type TeamFile,
} from '../../src/release/exchange';
import { checkRelease } from '../../src/release/check';
import { openRelease } from '../../src/release/model';
import { PAYMENTS } from '../../src/release/payments';
import { applyRepair, repairsOf } from '../../src/release/repair';
import { teamActions } from '../../src/agentic/teamSite';

const read = (name: string): TeamFile =>
  JSON.parse(readFileSync(new URL(`../../sites/${name}/team.json`, import.meta.url), 'utf8')) as TeamFile;
const checkout = read('checkout');
const messages = read('messages');
const payments = read('payments');

/** A site that answers from its file, the way its bridge does. */
const site = (t: TeamFile, over: Partial<Peer> = {}): Peer => ({
  id: t.service,
  origin: `https://${t.service}.example`,
  service: t.service,
  call: async (action, args) => {
    const a = teamActions(t, true).find((x) => x.name === action);
    if (!a) throw new Error('Action is not exposed to this caller.');
    // What crosses between two origins is copied, never shared.
    return structuredClone(await (a.execute as (x: unknown) => unknown)(structuredClone(args)));
  },
  ...over,
});
const three = () => [site(checkout), site(messages), site(payments)];
const quick: AskOptions = { timeoutMs: 60, retries: 1 };
const put = async (peers: Peer[], o: AskOptions = quick) => together(await gather(peers, o), 'Test');

describe('what leaves a site', () => {
  it('is only what its team marked as shared', async () => {
    for (const t of [checkout, messages, payments]) {
      const sent = JSON.stringify([hello(t), await partOf(t)]);
      const kept = [
        ...Object.entries(t.values).flatMap(([k, v]) => (v.shared ? [] : [k, String(v.source)])),
        ...t.rules.flatMap((r) => (r.shared ? [] : [r.id, r.rule, String(r.because)])),
      ];
      expect(kept.length).toBeGreaterThan(0);
      for (const k of kept) expect(sent).not.toContain(k);
    }
  });
  it('leaves out the private half of a change, and a change that is all private', async () => {
    const c = payments.changes[0]!;
    expect(Object.keys(c.set)).toEqual(['payments.dedup_retention', 'payments.small_store']);
    expect((await partOf(payments)).changes[0]!.set).toEqual({ 'payments.dedup_retention': '100s' });
    const t = structuredClone(payments);
    t.changes = [{ id: 'X', set: { 'payments.small_store': true } }];
    expect((await partOf(t)).changes).toEqual([]);
  });
  it('says how much is kept, and nothing about what it is', () => {
    expect(hello(payments)).toEqual({
      protocols: [PROTOCOL],
      team: 'Payment Engineering',
      service: 'payments',
      shares: { values: 2, rules: 1, changes: 1 },
      keeps: { values: 1, rules: 1 },
    });
  });
  it('has a version that changes when what is shared changes, and only then', async () => {
    const a = await partOf(checkout);
    const later = await partOf(checkout, new Date(Date.now() + 1000));
    expect(later.version).toBe(a.version);
    const priv = structuredClone(checkout);
    priv.values['checkout.bank_limit']!.value = '80s';
    expect((await partOf(priv)).version).toBe(a.version);
    const open = structuredClone(checkout);
    open.values['checkout.retry_window']!.value = '31s';
    expect((await partOf(open)).version).not.toBe(a.version);
  });
});

describe('asking a team about a change', () => {
  it('is answered from rules the team keeps to itself', () => {
    expect(consider(checkout, { 'checkout.retry_window': '55s' }).answer).toBe('agrees');
    expect(consider(messages, { 'messages.max_queue_delay': '20s' }).answer).toBe('agrees');
    const no = consider(payments, { 'payments.dedup_retention': '115s' });
    expect(no.answer).toBe('refuses');
    expect(no.why).toEqual([payments.rules.find((r) => !r.shared)!.tell]);
  });
  it('does not tell a private name from one that does not exist', () => {
    const [a, b] = ['checkout.bank_limit', 'checkout.no_such_thing'].map((k) =>
      consider(checkout, { [k]: '5s' }),
    );
    expect(a!.answer).toBe('ask a person');
    expect(a!.why[0]!.replace('bank_limit', '')).toBe(b!.why[0]!.replace('no_such_thing', ''));
  });
  it('says as little as it can about a private rule with no words for others', () => {
    const t = structuredClone(payments);
    for (const r of t.rules) delete r.tell;
    const { why } = consider(t, { 'payments.dedup_retention': '115s' });
    expect(why).toEqual(['It goes against a rule we do not share.']);
  });
  it('refuses what is outside its range or fixed, and asks a person about what it cannot read', () => {
    expect(consider(checkout, { 'checkout.retry_window': '4s' }).answer).toBe('refuses');
    const t = structuredClone(checkout);
    t.values['checkout.retry_window']!.fixed = true;
    expect(consider(t, { 'checkout.retry_window': '40s' })).toMatchObject({ answer: 'refuses' });
    for (const bad of ['soon', true, '3GB'])
      expect(consider(checkout, { 'checkout.retry_window': bad }).answer).toBe('ask a person');
    expect(consider(checkout, {}).answer).toBe('ask a person');
  });
  it('does not hold an old fault of the team against the question, unless the change makes it worse', () => {
    const t = structuredClone(checkout);
    t.values['checkout.bank_limit']!.value = '20s';
    t.changes = [];
    expect(consider(t, { 'checkout.retry_window': '25s' }).answer).toBe('ask a person');
    expect(consider(t, { 'checkout.retry_window': '35s' }).answer).toBe('refuses');
    expect(consider(t, { 'checkout.retry_window': '20s' }).answer).toBe('agrees');
  });
  it('treats a rule nobody confirmed as a question for a person', () => {
    const t = structuredClone(checkout);
    t.rules[0]!.confirmed = false;
    expect(consider(t, { 'checkout.retry_window': '95s' }).answer).toBe('ask a person');
  });
});

describe('putting the parts together', () => {
  it('finds what no single team could see', async () => {
    const t = await put(three());
    expect(t.missing).toEqual([]);
    const r = checkTogether(t);
    if (!r.ok) throw new Error(r.why);
    expect(r.result.verdict).toBe('STOP');
    expect(r.result.broken[0]!.conflicts[0]!.changes).toEqual(['A', 'B', 'C']);
    // Each team's own check, with everything it has, private things too, finds nothing.
    for (const x of [checkout, messages, payments]) {
      const set = x.changes[0]!.set;
      expect(
        consider(x, Object.fromEntries(Object.entries(set).filter(([k]) => x.values[k]!.shared))).answer,
      ).toBe('agrees');
    }
  });
  it('comes to what the one-file example says', async () => {
    const t = await put(three());
    const a = openRelease(t.file);
    const b = openRelease(PAYMENTS);
    if (!a.ok || !b.ok) throw new Error('not read');
    const say = (o: typeof a) => {
      const r = checkRelease(o.release);
      return [r.verdict, r.broken.map((x) => [x.rule, x.worked, x.short, x.conflicts.map((c) => c.changes)])];
    };
    expect(say(a)).toEqual(say(b));
    const moves = (o: typeof a) =>
      repairsOf(o.release)
        .repairs.filter((r) => r.kind === 'adjust')
        .map((r) => r.moves.map((m) => [m.key, m.to]));
    expect(moves(a)).toEqual(moves(b));
  });
  it('says where every value and rule came from', async () => {
    const { file } = await put(three());
    expect(file.values['checkout.retry_window']).toMatchObject({
      owner: 'Checkout Engineering',
      service: 'checkout',
      source: 'https://checkout.example checkout/config.json',
    });
    expect(file.rules.every((r) => r.source?.startsWith('https://payments.example'))).toBe(true);
  });
  it('takes a repair only as far as the owner agrees, and what they agree to holds', async () => {
    const peers = three();
    const o = openRelease((await put(peers)).file);
    if (!o.ok) throw new Error('not read');
    const answers = new Map<string, string>();
    for (const r of repairsOf(o.release).repairs.filter((x) => x.kind === 'adjust')) {
      const set = Object.fromEntries(r.moves.map((m) => [m.key, m.to]));
      const [a] = await askOwners(peers, set, quick);
      answers.set(Object.entries(set).join(), a!.answer);
      const fixed = openRelease(applyRepair(o.release, r));
      if (!fixed.ok) throw new Error('not read');
      expect(checkRelease(fixed.release).verdict).toBe('CLEAR');
    }
    expect(Object.fromEntries(answers)).toEqual({
      'checkout.retry_window,55s': 'agrees',
      'messages.max_queue_delay,20s': 'agrees',
      'payments.dedup_retention,115s': 'refuses',
    });
  });
});

describe('when a site does not play its part', () => {
  const never: Peer['call'] = () => new Promise(() => undefined);
  it('never makes a release look better by being away', async () => {
    for (const gone of [0, 1, 2]) {
      const peers = three().map((p, i) => (i === gone ? { ...p, call: never } : p));
      const t = await put(peers);
      expect(t.missing).toEqual([{ service: peers[gone]!.service, why: 'No answer in time.' }]);
      const r = checkTogether(t);
      if (!r.ok) throw new Error(r.why);
      expect(r.result.verdict).toBe('UNCHECKED');
    }
  });
  it('still finds what the parts that did come break', async () => {
    const t = structuredClone(payments);
    t.changes[0]!.set['payments.dedup_retention'] = '1s';
    t.rules.push({ id: 'PAY-1', rule: 'payments.dedup_retention >= 60s', shared: true });
    const r = checkTogether(await put([site(checkout, { call: never }), site(messages), site(t)]));
    expect(r.ok && r.result.verdict).toBe('STOP');
  });
  it('tries a read again, and says how often', async () => {
    const good = site(checkout);
    let n = 0;
    const [s] = await gather(
      [
        {
          ...good,
          call: (...a) => {
            if (n++ === 0) throw new Error('Action bridge unavailable.');
            return good.call(...a);
          },
        },
      ],
      quick,
    );
    expect(s).toMatchObject({ ok: true, tries: 2 });
    const call = vi.fn(() => Promise.reject(new Error('Action bridge unavailable.')));
    const [f] = await gather([site(checkout, { call })], { ...quick, retries: 2 });
    expect(f).toMatchObject({ ok: false, why: 'Action bridge unavailable.', tries: 3 });
    expect(call).toHaveBeenCalledTimes(3);
  });
  it('does not wait for one before asking the others', async () => {
    const start = performance.now();
    await gather(
      three().map((p) => ({ ...p, call: never })),
      { timeoutMs: 100, retries: 0 },
    );
    expect(performance.now() - start).toBeLessThan(250);
  });
  it('is not asked twice when it answered but speaks something else', async () => {
    const call = vi.fn(async () => ({ protocols: ['release-exchange/2'] }));
    const [s] = await gather([site(checkout, { call })], quick);
    expect(s).toMatchObject({ ok: false, tries: 1 });
    expect(!s!.ok && s!.why).toBe(`It speaks release-exchange/2, and this needs ${PROTOCOL}.`);
    expect(call).toHaveBeenCalledTimes(1);
  });
  it('is not believed about another team’s service', async () => {
    const part = await partOf(checkout);
    const now = Date.now();
    const fault = (p: unknown) => faultIn(p, 'checkout', 300_000, now);
    expect(fault(part)).toBeNull();
    expect(fault({ ...part, service: 'payments' })).toMatch('It speaks for payments');
    expect(
      fault({ ...part, values: { ...part.values, 'payments.dedup_retention': { value: '1h' } } }),
    ).toMatch('which is not its own');
    expect(fault({ ...part, changes: [{ id: 'Z', set: { 'payments.dedup_retention': '1h' } }] })).toMatch(
      'which is not its own',
    );
    expect(fault({ ...part, at: new Date(now - 301_000).toISOString() })).toBe('Its answer is too old.');
    expect(fault({ ...part, at: new Date(now + 120_000).toISOString() })).toMatch('from the future');
    expect(fault({ ...part, at: 'yesterday' })).toBe('Its answer is too old.');
    expect(fault({ ...part, protocol: 'x' })).toMatch('It does not speak');
    for (const p of [
      null,
      3,
      [],
      {},
      { ...part, values: [] },
      { ...part, rules: {} },
      { ...part, changes: [3] },
    ])
      expect(fault(p)).toEqual(expect.any(String));
    expect(fault({ ...part, changes: [], values: { 'checkout.x': { value: '1s', huh: 1 } } })).toMatch(
      'cannot be read',
    );
  });
  it('cannot retire another team’s rule', async () => {
    const t = structuredClone(checkout);
    t.rules.push({
      id: 'MINE',
      rule: 'checkout.retry_window > 0s',
      supersedes: ['PAY-DEDUP', 'DEDUP-1'],
      shared: true,
    });
    const all = await put([site(t), site(messages), site(payments)]);
    expect(all.file.rules.find((r) => r.id === 'MINE')!.supersedes).toEqual([]);
    const r = checkTogether(all);
    expect(r.ok && r.result.verdict).toBe('STOP');
  });
  it('is left out when two sites claim one service', async () => {
    const t = await put([...three(), site(checkout, { id: 'copy', origin: 'https://other.example' })]);
    expect(t.missing).toEqual([{ service: 'checkout', why: 'Two sites say they speak for it.' }]);
    const r = checkTogether(t);
    expect(r.ok && r.result.verdict).toBe('UNCHECKED');
  });
  it('keeps two teams’ same names for a change apart', async () => {
    const m = structuredClone(messages);
    m.changes[0]!.id = 'A';
    const t = await put([site(checkout), site(m), site(payments)]);
    expect(t.file.changes.map((c) => c.id)).toEqual(['A', 'messages:A', 'C']);
    const r = checkTogether(t);
    expect(r.ok && r.result.broken[0]!.conflicts[0]!.changes).toEqual(['A', 'messages:A', 'C']);
  });
  it('can be called off', async () => {
    const stop = new AbortController();
    const seen: AbortSignal[] = [];
    const going = gather(
      three().map((p) => ({
        ...p,
        call: (_a: string, _b: unknown, signal: AbortSignal) => {
          seen.push(signal);
          return new Promise(() => undefined);
        },
      })),
      { timeoutMs: 5000, retries: 3, signal: stop.signal },
    );
    stop.abort();
    const states = await going;
    expect(states.map((s) => !s.ok && [s.why, s.tries])).toEqual([
      ['Cancelled.', 1],
      ['Cancelled.', 1],
      ['Cancelled.', 1],
    ]);
    expect(seen.every((s) => s.aborted)).toBe(true);
  });
  it('gives no answer about a repair rather than a made-up one', async () => {
    const ask = (over: Partial<Peer>) =>
      askOwners([site(checkout, over)], { 'checkout.retry_window': '55s' }, quick);
    expect(await ask({ call: never })).toEqual([
      { service: 'checkout', answer: 'no answer', why: ['No answer in time.'] },
    ]);
    expect((await ask({ call: async () => ({ answer: 'agrees' }) }))[0]!.answer).toBe('no answer');
    expect(await askOwners([], { 'x.y': 1 })).toEqual([
      { service: 'x', answer: 'no answer', why: ['No site speaks for it.'] },
    ]);
  });
  it('is asked again before going ahead, and a part that moved is named', async () => {
    const moving = structuredClone(messages);
    const peers = [site(checkout), site(moving), site(payments)];
    const states = await gather(peers, quick);
    expect(await changedSince(states, quick)).toEqual([]);
    moving.changes[0]!.set['messages.max_queue_delay'] = '36s';
    expect(await changedSince(states, quick)).toEqual(['messages']);
  });
});

describe('the actions a team site offers', () => {
  it('describe their input in words the challenge’s runtime reads', async () => {
    const runtime = (await import(
      /* @vite-ignore */ new URL('../../src/frontend/public/runtime/actions.js', import.meta.url).href
    )) as { checkSchema: (s: unknown) => void; validateData: (s: unknown, v: unknown) => void };
    for (const t of [checkout, messages, payments])
      for (const a of teamActions(t, true)) expect(() => runtime.checkSchema(a.inputSchema)).not.toThrow();
    const ask = teamActions(checkout, true)[2]!;
    const set = asSettings({ 'checkout.retry_window': '55s' });
    expect(() => runtime.validateData(ask.inputSchema, { set })).not.toThrow();
    expect(() => runtime.validateData(ask.inputSchema, { set: [] })).toThrow();
    expect(() => runtime.validateData(ask.inputSchema, { set, more: 1 })).toThrow();
  });
  it('read a value that came as text as the kind the team has there', () => {
    const t = structuredClone(payments);
    t.values['payments.workers'] = { value: 3, shared: true };
    const set = {
      'payments.small_store': true,
      'payments.workers': 4,
      'payments.dedup_retention': '9s',
      x: 'y',
    };
    expect(fromSettings(t, asSettings(set))).toEqual(set);
    expect(fromSettings(t, [{ name: 'payments.workers', value: ' ' }])).toEqual({ 'payments.workers': ' ' });
  });
  it('only read, and only the bridge lets other sites call them', () => {
    const open = teamActions(checkout, true);
    expect(open.map((a) => a.name)).toEqual([CALLS.hello, CALLS.part, CALLS.ask]);
    expect(open.every((a) => a.effect === 'read')).toBe(true);
    expect(open.every((a) => a.availability === 'bridge' && a.callerOrigins?.[0] === '*')).toBe(true);
    expect(teamActions(checkout, false).every((a) => !a.availability && !a.callerOrigins)).toBe(true);
  });
});
