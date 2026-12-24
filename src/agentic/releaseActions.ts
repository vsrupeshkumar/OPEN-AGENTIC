/**
 * Checking a release, for an agent: one another site or a visitor describes, or
 * the one the team sites are about to make. The engine decides. An agent only
 * carries the question there and the answer back.
 */
import { checkRelease, type Result } from '../release/check';
import {
  askOwners,
  checkTogether,
  fromSettings,
  gather,
  together,
  type Peer,
  type Setting,
} from '../release/exchange';
import { FORMAT, openRelease, type Raw, type ReleaseFile } from '../release/model';
import { planOrder } from '../release/order';
import { seal } from '../release/record';
import { repairsOf, type Repair } from '../release/repair';
import { bridgePeer } from './bridgePeer';
import { object, text, type ActionDefinition, type Json } from './define';
import { listed, make } from './releaseSites';

const list = (description: string, items: Json, maxItems: number, minItems = 0): Json => ({
  type: 'array',
  description,
  ...(minItems ? { minItems } : {}),
  maxItems,
  items,
});
const SETTING = object(
  {
    name: text('Such as checkout.retry_window.', 200),
    value: text('Such as 30s, 5 GiB, true or 2.1.0.', 500),
  },
  ['name', 'value'],
);
export const RELEASE_INPUT = object(
  {
    values: list('Every value the rules speak of, as it stands before any change.', SETTING, 200, 1),
    rules: list(
      'What must hold, in the rule language: "payments.keep >= checkout.retry + 10s", "if worker.reads_name then api.serves_name".',
      object({ id: text('A short id.', 120), rule: text('The rule.', 2000) }, ['id', 'rule']),
      100,
      1,
    ),
    changes: list(
      'The changes that are to go out together.',
      object(
        {
          id: text('A short id, such as a branch.', 120),
          set: list('What it sets, and to what.', SETTING, 50, 1),
        },
        ['id', 'set'],
      ),
      50,
      1,
    ),
  },
  ['values', 'rules', 'changes'],
);
export interface ReleaseArgs {
  values: Setting[];
  rules: Array<{ id: string; rule: string }>;
  changes: Array<{ id: string; set: Setting[] }>;
}

const raw = (v: string): Raw => (v === 'true' ? true : v === 'false' ? false : v);
const setOf = (s: readonly Setting[]) => Object.fromEntries(s.map((x) => [x.name, raw(x.value)]));

const MEANS: Record<Result['verdict'], string> = {
  STOP: 'A rule does not hold with all of these changes in.',
  REVIEW: 'A person has to look at this.',
  CLEAR:
    'Every rule given was worked out and holds with all of these changes in. Nothing else was looked at.',
  UNCHECKED: 'This could not be checked in full. It is not a pass.',
};
const repairForAgent = (p: Repair): Json => ({
  ...(p.moves.length ? { set: p.moves.map((m) => ({ name: m.key, to: m.to, insteadOf: m.proposed })) } : {}),
  ...(p.without.length ? { leaveOut: p.without } : {}),
  needsAYesFrom: p.teams,
  thenItIs: p.verdict,
});

/** The answer an agent passes on: small, with every figure in it worked out by the engine. */
export async function releaseForAgent(file: ReleaseFile, missing: readonly string[] = []): Promise<Json> {
  const o = openRelease(file);
  if (!o.ok) return { ok: false, reason: 'The release cannot be read.', problems: o.problems.slice(0, 5) };
  const { release } = o;
  const result = checkRelease(release);
  const verdict = result.verdict === 'CLEAR' && missing.length ? 'UNCHECKED' : result.verdict;
  const sealed = await seal(file);
  const plan = verdict === 'CLEAR' && release.changes.length > 1 ? planOrder(release) : null;
  return {
    ok: true,
    verdict,
    means: MEANS[verdict],
    eachAlone: Object.fromEntries(
      release.changes
        .slice(0, 20)
        .map((c) => [c.spec.id, checkRelease(release, [c], { explain: false }).verdict]),
    ),
    broken: result.broken
      .filter((b) => !b.follows)
      .slice(0, 5)
      .map((b) => ({
        rule: b.rule,
        says: b.text,
        workedOut: b.worked,
        ...(b.short ? { shortBy: b.short } : {}),
        ...(b.because ? { because: b.because } : {}),
        itTakes: b.conflicts[0]?.changes ?? [],
        noFewerChangesBreakIt: b.conflicts[0]?.fewest ?? false,
      })),
    ...(result.contested.length ? { setToDifferentThings: result.contested } : {}),
    ...(result.unknown.length ? { notKnown: result.unknown.slice(0, 5).map((u) => u.why) } : {}),
    ...(result.verdict === 'STOP'
      ? { waysToFix: repairsOf(release).repairs.slice(0, 5).map(repairForAgent) }
      : {}),
    ...(plan
      ? {
          order: plan.ok
            ? plan.steps.map((s) => ({
                release: s.changes,
                ...(s.waitsFor ? { notFirstBecauseItWouldBreak: s.waitsFor } : {}),
                ...(s.wait ? { thenWait: s.wait } : {}),
              }))
            : 'No safe order was found.',
        }
      : {}),
    ...(sealed.ok ? { receipt: sealed.sealed.receipt } : {}),
  };
}

export const CHECK_RELEASE: ActionDefinition = {
  name: 'check_release',
  description:
    'Hold several changes to configuration, limits, fields or versions against rules, all together: whether they break one that none breaks alone, which changes it takes, what would fix it, and the order to release in. Exact arithmetic, not a model. Send the asker’s own values, rules and changes. Changes nothing and keeps nothing. UNCHECKED is not a pass.',
  effect: 'read',
  inputSchema: RELEASE_INPUT,
  execute: (a: ReleaseArgs) =>
    releaseForAgent({
      contextcourt: FORMAT,
      values: Object.fromEntries(a.values.map((v) => [v.name, { value: raw(v.value) }])),
      rules: a.rules.map((r) => ({ id: r.id, rule: r.rule })),
      changes: a.changes.map((c) => ({ id: c.id, set: setOf(c.set) })),
    }),
};

/** The sites to ask, as this page lists them. */
export async function listedPeers(): Promise<Peer[]> {
  return Object.entries(await listed()).map(([service, url]) => bridgePeer(service, url, make));
}

/** Ask the team sites themselves, and hold what they answer to their rules together. */
export const checkTeamSites = (peers: () => Promise<Peer[]>, timeoutMs = 6000): ActionDefinition => ({
  name: 'check_team_sites',
  description:
    'Ask the three example team sites (checkout, messages, payments) what each wants to release now, and check it all together. Each answers from its own site. To try a fix, pass the values it would set in tryWith: the check runs again with them, and each site that owns one says whether it could live with it. Changes nothing on any site.',
  effect: 'read',
  inputSchema: object({
    tryWith: list('Values to try, such as payments.dedup_retention at 115s.', SETTING, 10),
  }),
  execute: async (a: { tryWith?: Setting[] }) => {
    const all = await peers();
    const states = await gather(all, { timeoutMs });
    const parts = together(states, 'Three teams, one release');
    const asked = states.map((s) =>
      s.ok
        ? {
            service: s.peer.service,
            site: s.peer.origin,
            answered: true,
            wants: s.part.changes.map((c) => c.id),
          }
        : { service: s.peer.service, site: s.peer.origin, answered: false, why: s.why },
    );
    const { file } = parts;
    const tries = a.tryWith ?? [];
    let owners: Json | undefined;
    if (tries.length) {
      const stranger = tries.find((t) => !Object.hasOwn(file.values, t.name));
      if (stranger)
        return {
          ok: false,
          reason: `No site shared a value called ${stranger.name}.`,
          shared: Object.keys(file.values),
        };
      const set = fromSettings({ team: '', service: '', values: file.values, rules: [], changes: [] }, tries);
      for (const [key, value] of Object.entries(set)) {
        const by = file.changes.filter((c) => Object.hasOwn(c.set, key));
        if (by.length) for (const c of by) c.set = { ...c.set, [key]: value };
        else file.changes.push({ id: `try-${file.changes.length + 1}`, set: { [key]: value } });
      }
      owners = {
        owners: (await askOwners(all, set, { timeoutMs })).map((r) => ({
          service: r.service,
          answer: r.answer,
          why: r.why,
        })),
      };
    }
    const seen = checkTogether(parts);
    if (!seen.ok) return { ok: false, reason: seen.why, asked };
    return {
      ...(await releaseForAgent(
        file,
        parts.missing.map((m) => m.service),
      )),
      asked,
      ...owners,
      note: 'These are example teams. The sites and the checks are real, the shop is not. Nothing was released.',
    };
  },
});
