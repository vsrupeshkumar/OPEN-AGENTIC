/**
 * A gate for any agentified website: hold an action against the site's own
 * rules before the visitor is asked to confirm it.
 *
 *   import { courtGate } from './court-gate.js';
 *   courtGate(engine, {
 *     rules: [{ id: 'SPEND-1', text: 'Orders over $100 require approval from finance.' }],
 *     plans: { place_order: (a) => `This order of $${a.total} does not require approval.` },
 *   });
 *
 * It wraps the confirmation hook of the challenge's reference runtime, runs in
 * the visitor's browser, and calls no model and no server. It can refuse an
 * action or let the site ask as it always did. It never confirms one.
 */
import { Journal, type Answer } from './journal';
import { asRecord, ruleOnPlan, rulingWords, type OwnRule, type Ruling } from './court';

export { borderCheck, findingWords, readMessage } from './border';
export { Journal };

export interface GateRuling {
  verdict: Ruling['verdict'];
  /** The ruling in plain sentences, with both quotes. */
  say: string;
  receipt: string;
  /** Rules the engine cannot read. They do not protect this site: reword them. */
  unreadRules: string[];
}

/** Hold one plan against some rules. The same plan and rules always give the same receipt. */
export async function holdAgainst(rules: readonly OwnRule[], plan: string): Promise<GateRuling> {
  const r = await ruleOnPlan(asRecord(rules), { plan, speaker: 'caller' }, new Date());
  return { verdict: r.verdict, say: rulingWords(r), receipt: r.own.receipt, unreadRules: r.unreadRules };
}

export interface PendingAction {
  action: string;
  arguments: Record<string, unknown>;
}
export interface GatedEngine {
  onActionConfirm: (items: PendingAction[]) => Promise<boolean> | boolean;
}

export interface GateOptions {
  rules: readonly OwnRule[] | (() => readonly OwnRule[]);
  /**
   * For each action to hold, what the call would do, in plain sentences made from
   * its arguments. The runtime asks only about actions declared `irreversible`, so
   * only those can be held.
   */
  plans: Record<string, (args: Record<string, unknown>) => string>;
  /** Told of every ruling before the visitor is asked, so the site can show it. */
  onRuling?: (action: string, ruling: GateRuling) => void;
  /** Keeps what was held and what the visitor answered, so that a new rule can be tried on it. */
  journal?: Journal;
}

/** Returns a function that takes the gate off again. */
export function courtGate(engine: GatedEngine, options: GateOptions): () => void {
  const ask = engine.onActionConfirm;
  const gated: GatedEngine['onActionConfirm'] = async (items) => {
    const held: Array<{ rules: readonly OwnRule[]; action: string; plan: string; ruling: GateRuling }> = [];
    const note = (answer: Answer, last: Answer = answer) =>
      held.forEach(({ rules, action, plan, ruling }, i) =>
        options.journal?.action(rules, {
          action,
          plan,
          verdict: ruling.verdict,
          receipt: ruling.receipt,
          answer: i === held.length - 1 ? last : answer,
        }),
      );
    for (const item of items) {
      const say = Object.hasOwn(options.plans, item.action) ? options.plans[item.action] : undefined;
      if (!say) continue;
      const rules = typeof options.rules === 'function' ? options.rules() : options.rules;
      const plan = say(item.arguments);
      const ruling = await holdAgainst(rules, plan);
      held.push({ rules, action: item.action, plan, ruling });
      options.onRuling?.(item.action, ruling);
      // The runtime runs nothing and gives the agent this reason.
      if (ruling.verdict === 'STOP') {
        note('not run', 'refused');
        throw new Error(ruling.say);
      }
    }
    try {
      const yes = await ask.call(engine, items);
      note(yes ? 'agreed' : 'declined');
      return yes;
    } catch (e) {
      note('not run');
      throw e;
    }
  };
  engine.onActionConfirm = gated;
  return () => {
    if (engine.onActionConfirm === gated) engine.onActionConfirm = ask;
  };
}
