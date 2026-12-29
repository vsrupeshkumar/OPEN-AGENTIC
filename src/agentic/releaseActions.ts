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
  namedTwice,
  together,
  type Peer,
  type Setting,
} from '../release/exchange';
import { FORMAT, openRelease, type Raw, type Release, type ReleaseFile } from '../release/model';
import { instantiate } from '../release/instances';
import { planOrder } from '../release/order';
import { seal } from '../release/record';
import { rehearse } from '../release/rehearse';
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

/**
 * Tries allowed for one call, so that a page is never frozen by a question
 * somebody else wrote: fewer, the more there is to read in each. It is counted
 * and not timed, so the answer is the same on every machine.
 */
const triesFor = (r: Release): number => {
  const reads = r.atoms.reduce((n, a) => n + a.refs.length, 0) + r.changes.length;
  return Math.max(20, Math.min(1500, Math.floor(20_000 / Math.max(1, reads))));
};
const twice = (where: string, list: readonly Setting[]): Json | null => {
  const name = namedTwice(list);
  return name === undefined
    ? null
    : { ok: false, reason: `${name} is given twice in ${where}. Say which of the two is meant.` };
};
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

/** What the sites that own the values say, when they were asked. */
interface SitesSay {
  verdict: Result['verdict'];
  means?: string;
}
const RANK: ReadonlyArray<Result['verdict']> = ['STOP', 'REVIEW', 'UNCHECKED', 'CLEAR'];

/** The answer an agent passes on: small, with every figure in it worked out by the engine. */
export async function releaseForAgent(
  file: ReleaseFile,
  missing: readonly string[] = [],
  sites: SitesSay = { verdict: 'CLEAR' },
): Promise<Json> {
  const o = openRelease(file);
  if (!o.ok) return { ok: false, reason: 'The release cannot be read.', problems: o.problems.slice(0, 5) };
  const { release } = o;
  const tries = triesFor(release);
  const result = checkRelease(release, release.changes, { tries });
  const known = result.verdict === 'CLEAR' && missing.length ? 'UNCHECKED' : result.verdict;
  const plan = known === 'CLEAR' && release.changes.length ? planOrder(release, tries * 10) : null;
  const ours = plan && !plan.ok ? 'REVIEW' : known;
  const verdict = RANK.find((v) => v === ours || v === sites.verdict)!;
  const sealed = await seal(file);
  return {
    ok: true,
    verdict,
    means:
      verdict !== ours && sites.means
        ? sites.means
        : plan && !plan.ok
          ? 'Every rule holds with all of it in, but no safe order to get there was found.'
          : MEANS[verdict],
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
      ? { waysToFix: repairsOf(release, tries).repairs.slice(0, 5).map(repairForAgent) }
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
  execute: async (a: ReleaseArgs) =>
    twice('values', a.values) ??
    a.changes.reduce<Json | null>((bad, c) => bad ?? twice(`the change ${c.id}`, c.set), null) ??
    releaseForAgent({
      contextcourt: FORMAT,
      values: Object.fromEntries(a.values.map((v) => [v.name, { value: raw(v.value) }])),
      rules: a.rules.map((r) => ({ id: r.id, rule: r.rule })),
      changes: a.changes.map((c) => ({ id: c.id, set: setOf(c.set) })),
    }),
};

/** The most values and rules one question may be written out to. */
const AGENT_MOST = { values: 2000, rules: 1000 };
/** Enough to find what clashes easily, and few enough that a page stays quick. */
const MADE_UP = 600;
export interface RehearseArgs {
  values: Array<Setting & { team?: string }>;
  rules: Array<{ id: string; rule: string }>;
  each?: Array<{ name: string; names: string[] }>;
}
export const REHEARSE_RELEASE: ActionDefinition = {
  name: 'rehearse_release',
  description:
    'Before anybody has written a change: make up hundreds of ordinary releases from these values, hold each to the rules, and say which rules teams can break together without any of them seeing it, with an example and how much room each rule has left. Shows what can happen, not how often. Not a model. Changes nothing and keeps nothing.',
  effect: 'read',
  inputSchema: object(
    {
      values: list(
        'Every value the rules speak of, as it stands now, and the team that sets it.',
        object(
          {
            name: text(
              'Such as checkout.retry_window, or payments.{region}.keep for one in every region.',
              200,
            ),
            value: text('Such as 30s, 5 GiB or true.', 500),
            team: text('Who sets it. Values of one team are not moved at the same time.', 200),
          },
          ['name', 'value'],
        ),
        200,
        1,
      ),
      rules: list(
        'What must hold, in the rule language: "payments.{region}.keep >= checkout.retry + 10s".',
        object({ id: text('A short id.', 120), rule: text('The rule.', 2000) }, ['id', 'rule']),
        100,
        1,
      ),
      each: list(
        'The names to write a {placeholder} out for.',
        object(
          {
            name: text('Such as region.', 60),
            names: list('Such as eu and us.', text('One name.', 80), 100, 1),
          },
          ['name', 'names'],
        ),
        3,
      ),
    },
    ['values', 'rules'],
  ),
  execute: async (a: RehearseArgs) => {
    const bad = twice('values', a.values);
    if (bad) return bad;
    const each = Object.fromEntries((a.each ?? []).map((e) => [e.name, e.names]));
    const w = instantiate(
      {
        contextcourt: FORMAT,
        values: Object.fromEntries(
          a.values.map((v) => [v.name, { value: raw(v.value), ...(v.team ? { owner: v.team } : {}) }]),
        ),
        rules: a.rules.map((r) => ({ id: r.id, rule: r.rule })),
      },
      each,
      AGENT_MOST,
    );
    if (!w.ok) return { ok: false, reason: 'It cannot be read.', problems: w.problems.slice(0, 5) };
    const o = openRelease({ ...w.written.file, changes: [] });
    if (!o.ok) return { ok: false, reason: 'It cannot be read.', problems: o.problems.slice(0, 5) };
    const r = rehearse(o.release, {
      releases: MADE_UP,
      nameOf: (id) => w.written.rules.get(id.replace(/#\d+$/, ''))?.of ?? id,
    });
    const shaky = r.room.filter((x) => x.now !== 'holds');
    const left = [...o.release.unread.map((u) => u.why)];
    return {
      ok: true,
      madeUp: r.releases,
      brokeARule: r.broken,
      thoughEachChangePassedAlone: r.unseen,
      canClashUnseen: r.traps
        .filter((t) => t.unseen)
        .slice(0, 5)
        .map((t) => ({ rule: t.rule, times: t.unseen, example: t.example! })) as unknown as Json,
      leastRoomFirst: r.room
        .filter((x) => x.together !== undefined)
        .slice(0, 5)
        .map((x) => ({
          rule: x.rule,
          teams: x.teams,
          breaksIfOneTeamMovesPercent: x.alone!,
          breaksIfAllMovePercent: x.together!,
        })),
      ...(shaky.length ? { alreadyBrokenOrNotKnown: shaky.slice(0, 5).map((x) => x.rule) } : {}),
      ...(left.length ? { notRead: left.slice(0, 5) } : {}),
      ...(r.unwatched.length ? { noRuleReads: r.unwatched.slice(0, 10) } : {}),
      note: r.releases
        ? 'These releases are made up. They show what can happen, not how often it will.'
        : 'Nothing was tried: no rule given holds and can be worked out. It is not a pass.',
    };
  },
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
            // Rules it did not show. It was asked whether they are kept.
            keepsToItself: s.keeps.rules,
          }
        : { service: s.peer.service, site: s.peer.origin, answered: false, why: s.why },
    );
    const { file } = parts;
    const tries = a.tryWith ?? [];
    const bad = twice('tryWith', tries);
    if (bad) return bad;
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
    }
    // Each site holds what is planned, with what is tried in its place, to the rules it did not show.
    const planned = Object.assign({}, ...file.changes.map((c) => c.set)) as Record<string, Raw>;
    const said = Object.keys(planned).length ? await askOwners(all, planned, { timeoutMs }) : [];
    const [no, person, silent] = (['refuses', 'ask a person', 'no answer'] as const).map((x) =>
      said.filter((r) => r.answer === x).map((r) => r.service),
    ) as [string[], string[], string[]];
    const sites: SitesSay = no.length
      ? { verdict: 'STOP', means: `The rules shown hold, but ${no.join(' and ')} cannot live with it.` }
      : person.length
        ? {
            verdict: 'REVIEW',
            means: `The rules shown hold, but ${person.join(' and ')} wants a person to look.`,
          }
        : silent.length
          ? {
              verdict: 'UNCHECKED',
              means: `${silent.join(' and ')} did not say whether it can live with it. It is not a pass.`,
            }
          : { verdict: 'CLEAR' };
    const seen = checkTogether(parts);
    if (!seen.ok) return { ok: false, reason: seen.why, asked };
    return {
      ...(await releaseForAgent(
        file,
        parts.missing.map((m) => m.service),
        sites,
      )),
      asked,
      owners: said,
      note: 'These are example teams. The sites and the checks are real, the shop is not. Nothing was released.',
    };
  },
});
