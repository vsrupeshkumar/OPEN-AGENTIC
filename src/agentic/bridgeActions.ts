/**
 * What this site shares with other agent sites, through its action bridge. The
 * bridge loads this module in a hidden frame with no page, so it reads nothing
 * of a visit and keeps nothing.
 */
import { inForce } from '../meko/record';
import {
  READ_RECORD,
  RULE_INPUT,
  listed,
  ruleArgs,
  rulingForAgent,
  type ActionDefinition,
  type ActionRegistryFacade,
  type RuleArgs,
} from './actions';
import { ruleOnPlan } from './court';
import { CHECK_RELEASE, REHEARSE_RELEASE } from './releaseActions';
import { SAMPLE } from './sample';

/**
 * The reads every other site may call, through this site's bridge. They hold no
 * visitor's data: a caller sends a plan, and rules of its own if it has them.
 */
export function bridgeActions(): ActionDefinition[] {
  const shared = { availability: 'bridge' as const, callerOrigins: ['*'] };
  const now = () => new Date();
  return [
    {
      ...READ_RECORD,
      ...shared,
      description:
        'Read the sample record this court publishes, with decision ids. Changes nothing. A caller with rules of its own does not need it.',
      execute: (a: { about?: string }) =>
        listed(
          SAMPLE.filter((d) => inForce(d, now().toISOString())),
          a.about,
        ),
    },
    {
      ...shared,
      name: 'rule_on_plan',
      description:
        'Hold a plan against rules and return the verdict: STOP, REVIEW, CLEAR or UNCHECKED, with both quotes and a receipt. Code rules, not a model. Send the asker’s own rules in rules, word for word. Without them, the sample record is used. Changes nothing and keeps nothing. UNCHECKED is not a pass.',
      effect: 'read',
      inputSchema: RULE_INPUT,
      execute: async (a: RuleArgs) => {
        const got = ruleArgs(a);
        if ('refusal' in got) return got.refusal;
        const ruling = await ruleOnPlan(
          got.rules ?? SAMPLE,
          { plan: a.plan, speaker: 'caller', ...(a.plainPlan ? { plainPlan: a.plainPlan } : {}) },
          now(),
        );
        return {
          ok: true,
          heldAgainst: got.rules ? 'your rules' : 'the sample record',
          ...rulingForAgent(ruling),
        };
      },
    },
    { ...shared, ...CHECK_RELEASE },
    { ...shared, ...REHEARSE_RELEASE },
  ];
}

export const registerActions = (actions: ActionRegistryFacade): void => {
  for (const a of bridgeActions()) actions.register(a);
};
