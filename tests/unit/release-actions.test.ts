/** What an agent gets when it asks about a release, with the real files of the three team sites behind it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bridgeActions } from '../../src/agentic/bridgeActions';
import { CHECK_RELEASE, checkTeamSites, type ReleaseArgs } from '../../src/agentic/releaseActions';
import { teamActions } from '../../src/agentic/teamSite';
import type { Peer, TeamFile } from '../../src/release/exchange';

const SITES = ['checkout', 'messages', 'payments'];
const file = (s: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../sites', s, 'team.json'), 'utf8')) as TeamFile;
const peer = (service: string, down = false): Peer => ({
  id: service,
  service,
  origin: `https://${service}.example`,
  call: async (action, args) => {
    if (down) throw new Error('Nothing answers at this address.');
    const a = teamActions(file(service), true).find((x) => x.name === action)!;
    return (a.execute as (x: unknown) => unknown)(args);
  },
});
const run = async (a: { execute: unknown }, args: unknown) =>
  (await (a.execute as (x: unknown) => unknown)(args)) as Record<string, never> & {
    verdict: string;
    [k: string]: unknown;
  };
const sites = (down?: string) =>
  checkTeamSites(() => Promise.resolve(SITES.map((s) => peer(s, s === down))), 500);

const three: ReleaseArgs = {
  values: [
    { name: 'keep', value: '120s' },
    { name: 'retry', value: '30s' },
    { name: 'queue', value: '10s' },
  ],
  rules: [{ id: 'R', rule: 'keep >= retry + queue + 10s' }],
  changes: [
    { id: 'a', set: [{ name: 'retry', value: '70s' }] },
    { id: 'b', set: [{ name: 'queue', value: '35s' }] },
    { id: 'c', set: [{ name: 'keep', value: '100s' }] },
  ],
};

describe('check_release', () => {
  it('says that three changes, each clear, break a rule together', async () => {
    const r = await run(CHECK_RELEASE, three);
    expect(r).toMatchObject({
      ok: true,
      verdict: 'STOP',
      eachAlone: { a: 'CLEAR', b: 'CLEAR', c: 'CLEAR' },
      broken: [
        {
          rule: 'R',
          workedOut: '100s >= 115s is false',
          itTakes: ['a', 'b', 'c'],
          noFewerChangesBreakIt: true,
        },
      ],
    });
    expect(r.receipt).toMatch(/^rel_/);
  });
  it('gives the order when there is no clash', async () => {
    const r = await run(CHECK_RELEASE, { ...three, changes: three.changes.slice(0, 2) });
    expect(r).toMatchObject({ verdict: 'CLEAR' });
    expect(r.order).toHaveLength(2);
  });
  it('never calls what it cannot read a pass', async () => {
    expect(
      await run(CHECK_RELEASE, { ...three, rules: [{ id: 'R', rule: 'keep is long enough' }] }),
    ).toMatchObject({
      verdict: 'UNCHECKED',
    });
    expect(
      await run(CHECK_RELEASE, { ...three, changes: [{ id: 'x', set: [{ name: 'nobody', value: '1' }] }] }),
    ).toMatchObject({ ok: false });
  });
  it('is shared with other sites, and only reads', () => {
    const a = bridgeActions().find((x) => x.name === 'check_release')!;
    expect(a).toMatchObject({ effect: 'read', availability: 'bridge', callerOrigins: ['*'] });
  });
});

describe('check_team_sites', () => {
  it('asks each site and holds their answers together', async () => {
    const r = await run(sites(), {});
    expect(r).toMatchObject({ verdict: 'STOP' });
    expect(r.asked).toHaveLength(3);
    expect(JSON.stringify(r)).not.toContain('PAY-12');
  });
  it('tries a fix, and passes on what the owner’s own rules say', async () => {
    const no = await run(sites(), { tryWith: [{ name: 'payments.dedup_retention', value: '115s' }] });
    expect(no).toMatchObject({ verdict: 'CLEAR', owners: [{ service: 'payments', answer: 'refuses' }] });
    const yes = await run(sites(), { tryWith: [{ name: 'messages.max_queue_delay', value: '20s' }] });
    expect(yes).toMatchObject({ verdict: 'CLEAR', owners: [{ service: 'messages', answer: 'agrees' }] });
    expect(await run(sites(), { tryWith: [{ name: 'other.thing', value: '1' }] })).toMatchObject({
      ok: false,
    });
  });
  it('with a site down, does not call the rest clear', async () => {
    const r = await run(sites('payments'), {});
    expect(r).toMatchObject({ verdict: 'UNCHECKED' });
    expect(r.asked).toContainEqual(
      expect.objectContaining({
        service: 'payments',
        answered: false,
        why: 'Nothing answers at this address.',
      }),
    );
  });
});
