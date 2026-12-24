/** The rulings a court made and recorded earlier, tried again here before anyone relies on them. */
import { RUNS, madeOn, type Decision } from '../frontend/meko/runs';
import { replayNow, wayFor } from '../frontend/meko/live';
import { shown } from './court';

const run = RUNS.find((r) => r.id === 'team')!.data;
const ids = run.run.decisions.map((d) => d.planId);

const sentence = (d: Decision): string => {
  const c = d.conflicts[0];
  if (c)
    return `The plan says “${shown(c.planQuote)}” ${c.decisionEvidenceId} says “${shown(c.decisionQuote)}”`;
  const f = d.followed[0];
  return f ? `${f.decisionEvidenceId} says “${shown(f.decisionQuote)}” The plan agrees.` : d.summary;
};

export async function recordedWhy(id: string): Promise<Record<string, unknown>> {
  const d = run.run.decisions.find((x) => x.planId.toLowerCase() === id.toLowerCase());
  if (!d)
    return {
      ok: false,
      field: 'ruling',
      reason: `There is no ruling ${JSON.stringify(id.slice(0, 40))}. The recorded ones are ${ids[0]} to ${ids[ids.length - 1]}; rulings of this visit start with R-.`,
    };
  const [replay, way] = await Promise.all([replayNow(run, d), wayFor(run, d.author, d.planText)]);
  return {
    ok: true,
    ruling: d.planId,
    madeBefore: `${run.madeAt.slice(0, 10)}, ${madeOn(run.run.endpoint)}`,
    agent: d.author,
    plan: shown(d.planText),
    verdict: d.verdict,
    say: sentence(d),
    decisionsRead: d.retrieved.map((r) => r.decisionId),
    carriedBy: d.butFor
      ? { decisions: d.butFor.set, withoutThemItComesTo: d.butFor.without }
      : { decisions: [], note: 'No decision carried this verdict. It rests on nobody having decided.' },
    ...(way ? { wayThrough: { plan: shown(way.plan), comesTo: way.verdict } } : {}),
    steps: d.steps.map((s) => `${s.agent}: ${s.action}`),
    receipt: d.receipt,
    triedAgainNow: replay.matches
      ? 'same verdict and same receipt'
      : 'it no longer comes to the same receipt',
  };
}
