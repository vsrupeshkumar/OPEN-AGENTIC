/** What a ruling rests on, found by taking decisions away until the verdict changes. */
import { butForTest } from '../core/causation';
import { planEvidenceFrom } from '../core/planCheck';
import { TENANT, evidenceOf, inForce, type DecisionOnRecord } from '../meko/record';
import { basis, type Ruling } from './court';

export async function butFor(r: Ruling, record: readonly DecisionOnRecord[], at: Date) {
  const b = basis(r);
  const now = at.toISOString();
  const found = butForTest({
    tenantId: TENANT,
    plan: await planEvidenceFrom(TENANT, r.speaker, b.text, now),
    record: await Promise.all(record.filter((d) => inForce(d, now)).map(evidenceOf)),
    now: at,
  });
  return found
    ? { decisions: found.set, withoutThemItComesTo: found.without }
    : { decisions: [], note: 'No decision carried this verdict. It rests on nobody having decided.' };
}
