/**
 * What the agents can do on this page. The runtime loads this module through
 * `actions.module` in agent-manifest.json, and calls `registerActions`.
 *
 * Each action is a thin wrapper round the session the page's own forms use, so
 * an agent and a visitor are held to the same rules and see the same docket.
 */
import {
  MAX_DECISION,
  READ_RECORD,
  RULE_INPUT,
  listed,
  object,
  ruleArgs,
  rulingForAgent,
  text,
  type ActionDefinition,
  type ActionRegistryFacade,
  type Json,
  type RuleArgs,
} from './actions';
import { madeUpDay, openJournal, tryRules } from './backtest';
import { shown } from './court';
import { recordedWhy } from './recorded';
import { CHECK_RELEASE, REHEARSE_RELEASE, checkTeamSites, listedPeers } from './releaseActions';
import { session as visit, type Change, type CourtSession, type Filed, type Flip } from './session';
import { butFor } from './why';

const flipsForAgent = (flips: readonly Flip[]) => ({
  rulingsThatWouldTurn: flips.length,
  rulings: flips.slice(0, 20).map((f) => ({
    ruling: f.ruling,
    plan: shown(f.plan),
    from: f.from,
    to: f.to,
    because: f.because,
    ...(f.readIt
      ? {}
      : { note: 'This ruling had not read the changed decision, so searching its trace would miss it.' }),
  })),
});

const filedForAgent = (f: Filed): Json => ({ ok: true, ruling: f.id, ...rulingForAgent(f.ruling) });

/** The actions of the open page. */
export function pageActions(session: CourtSession): ActionDefinition[] {
  const refused = async (change: Change): Promise<Json | null> => session.refusal(change) as Json | null;
  return [
    {
      ...READ_RECORD,
      description:
        'Read the decisions in force on this page’s record, with their ids. Call it before you answer about what was decided, and again each turn: the visitor can change the record. Changes nothing.',
      execute: (a: { about?: string }) => listed(session.standing(), a.about),
    },
    {
      name: 'rule_on_plan',
      description:
        'Hold a plan against the record and return the verdict: STOP, REVIEW, CLEAR or UNCHECKED, with both quotes and a receipt. Code rules, not a model. Call it whenever someone says what they or their agent are about to do. Puts the ruling on the page, unless rules are given. UNCHECKED is not a pass.',
      // It adds a line to the docket the visitor sees.
      effect: 'write',
      inputSchema: RULE_INPUT,
      execute: async (a: RuleArgs) => {
        const got = ruleArgs(a);
        if ('refusal' in got) return got.refusal;
        const known = new Set(session.snapshot().record.map((d) => d.id));
        const clash = got.rules?.find((r) => known.has(r.id));
        if (clash)
          return {
            ok: false,
            field: 'rules',
            reason: `${clash.id} is already on this record. Name the rule something else.`,
          };
        const filed = await session.rule(
          { plan: a.plan, ...(a.plainPlan ? { plainPlan: a.plainPlan } : {}) },
          got.rules,
        );
        // A ruling under the asker's own rules is not kept, so it has no id to ask about.
        return got.rules
          ? { ok: true, heldAgainst: 'the asker’s rules', ...rulingForAgent(filed.ruling) }
          : filedForAgent(filed);
      },
    },
    {
      name: 'explain_ruling',
      description:
        'Explain one ruling: the decision it rests on, what the verdict would be without that decision, and what would change it. Call it for "why". Takes a ruling id from this visit, such as R-1, or one of the recorded rulings plan_01 to plan_14. Changes nothing.',
      effect: 'read',
      inputSchema: object({ ruling: text('The id of the ruling, such as R-1 or plan_10.', 80) }, ['ruling']),
      execute: async (a: { ruling: string }) => {
        const id = a.ruling.trim();
        const filed = session.snapshot().rulings.find((r) => r.id.toLowerCase() === id.toLowerCase());
        if (!filed) return recordedWhy(id);
        return {
          ok: true,
          plan: shown(filed.plan),
          ...filedForAgent(filed),
          carriedBy: await butFor(filed.ruling, session.snapshot().record, new Date(filed.at)),
          ...(filed.since
            ? { sinceThen: { nowComesTo: filed.since.verdict, because: filed.since.because } }
            : {}),
        };
      },
    },
    {
      name: 'preview_change',
      description:
        'Show which past rulings would no longer hold if a decision were added, replaced or withdrawn. Changes nothing. Call it when someone asks "what if", and before recording a change.',
      effect: 'read',
      inputSchema: object(
        {
          change: {
            type: 'string',
            enum: ['add', 'replace', 'withdraw'],
            description: 'The kind of change.',
          },
          id: text('For replace and withdraw: the decision’s id from website_read_record.', 80),
          text: text('For add and replace: the words of the decision.', MAX_DECISION),
        },
        ['change'],
      ),
      execute: async (a: { change: Change['kind']; id?: string; text?: string }) => {
        const change = { kind: a.change, id: a.id ?? '', text: a.text ?? '' } as Change;
        const no = await refused(change);
        if (no) return no;
        return { ok: true, ...flipsForAgent(await session.flips(change)) };
      },
    },
    {
      name: 'try_rule',
      description:
        'Try a new rule on what agents already did: which actions in the open journal it would have stopped, and which of those a person had agreed to. Call it when someone wonders whether a rule is too strict or too loose. Uses a made-up day when the visitor has opened no journal. Changes nothing.',
      effect: 'read',
      inputSchema: object({ rule: text('The rule, in the visitor’s own words.', MAX_DECISION) }, ['rule']),
      execute: async (a: { rule: string }) => {
        const own = openJournal.snapshot().file;
        const r = await tryRules(own ?? (await madeUpDay()), [a.rule]);
        if (!r.ok) return { ...r };
        return {
          ok: true,
          journal: own ? 'the visitor’s' : 'a made-up day, not real activity',
          actions: r.actions,
          wouldNowStop: r.stopped.length,
          ofThoseAPersonAgreedTo: r.stopped.filter((s) => s.answer === 'agreed').length,
          examples: r.stopped.slice(0, 10).map((s) => ({ plan: shown(s.plan), theyHad: s.answer })),
          ...(r.unread.length
            ? { warning: 'The engine cannot read this rule, so it would stop nothing. Say it another way.' }
            : {}),
          ...(r.clashes
            ? {
                replace:
                  'It disagrees with a rule in force. It has to replace that rule: with both on record the court only asks a person.',
              }
            : {}),
          ...(r.doubtful
            ? { note: `${r.doubtful} rulings in this journal do not match their receipts.` }
            : {}),
        };
      },
    },
    {
      name: 'record_decision',
      description:
        'Put a decision on the record, or replace one. Every later ruling follows it. Call it only when the visitor asks for it, with their words. The browser shows them the decision and asks before it is recorded. Returns its id and the past rulings it turned.',
      effect: 'irreversible',
      inputSchema: object(
        {
          text: text('The decision, in the visitor’s own words.', MAX_DECISION),
          replaces: text('The id of the decision it replaces. Leave it out for a new one.', 80),
        },
        ['text'],
      ),
      execute: async (a: { text: string; replaces?: string }) => entered(session, recordChange(a)),
    },
    {
      name: 'withdraw_decision',
      description:
        'End a decision, so plans are no longer held against it. Call it only when the visitor asks for it. The browser asks them first. Returns the past rulings that no longer hold.',
      effect: 'irreversible',
      inputSchema: object({ id: text('The decision’s id from website_read_record.', 80) }, ['id']),
      execute: async (a: { id: string }) => entered(session, { kind: 'withdraw', id: a.id.trim() }),
    },
    CHECK_RELEASE,
    REHEARSE_RELEASE,
    checkTeamSites(listedPeers),
  ];
}

/** What `record_decision` asks for, as a change to the record. */
export const recordChange = (a: { text: string; replaces?: string }): Change =>
  a.replaces?.trim()
    ? { kind: 'replace', id: a.replaces.trim(), text: a.text }
    : { kind: 'add', text: a.text };

const entered = async (session: CourtSession, change: Change): Promise<Json> => {
  const done = await session.enter(change);
  if (!done.ok) return { ...done };
  const readable = change.kind === 'withdraw' || (await session.canRead(change.text));
  return {
    ok: true,
    decision: done.id,
    ...flipsForAgent(done.flips),
    ...(readable
      ? {}
      : {
          warning:
            'It is on the record, but the engine cannot read a rule in these words, so it will not stop a plan.',
        }),
  };
};

export const registerActions = (actions: ActionRegistryFacade): void => {
  for (const a of pageActions(visit)) actions.register(a);
};
