/** The values at each moment of a release, from now to when all of it is out. */
import { Icon } from '../components/Icon';
import type { Plan } from '../../release/order';
import { ifFirst, label, moments, type Worked } from './work';

const MOST = 6;

export function Moments({ w }: { w: Worked }) {
  const { plan, release } = w;
  const all = moments(release, plan);
  const shown = all.slice(0, MOST + 1);
  const keys = [...shown[0]!.values.keys()].slice(0, 14);
  const ran = shown.some((m) => m.trial);
  return (
    <div className="rel-moments">
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Value</span>
            </th>
            {shown.map((m, i) => (
              <th key={i} scope="col">
                {i === 0 || !plan?.ok ? (
                  m.name
                ) : (
                  <>
                    <small>Step {i}</small> {m.name}
                  </>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => (
            <tr key={k}>
              <th scope="row">
                {label(k)} <small>{k.split('.').slice(0, -1).join('.')}</small>
              </th>
              {shown.map((m, i) => {
                const v = m.values.get(k)!;
                return (
                  <td key={i} className={v.changed ? 'changed' : ''}>
                    {v.words}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="moment-sum">
            <th scope="row">Rules</th>
            {shown.map((m, i) => (
              <td key={i} className={m.broken.length ? 'bad' : 'good'}>
                <Icon name={m.broken.length ? 'contradiction' : 'executed'} size={14} />{' '}
                {m.broken.length ? `${m.broken.slice(0, 2).join(', ')} broken` : 'All hold'}
              </td>
            ))}
          </tr>
          {ran && (
            <tr className="moment-sum">
              <th scope="row">Run</th>
              {shown.map((m, i) => (
                <td key={i} className={m.trial && !m.trial.ok ? 'bad' : ''}>
                  {m.trial?.short ?? 'Nothing to run'}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
      {all.length > shown.length && <p>And {all.length - shown.length} more steps.</p>}
    </div>
  );
}

const HOW: Record<Plan['how'], string> = {
  'one at a time': 'One change at a time, in this order. Every rule holds at every step.',
  'in parts':
    'No order of whole changes works, because each one breaks a rule if it goes first. Split up, they do: the old and the new way stay side by side until everyone has moved.',
  'some together':
    'No order works one change at a time. The changes on one line have to go out at the same moment.',
  none: 'No safe order was found.',
};

export function Order({ w }: { w: Worked }) {
  const { plan, release } = w;
  if (!plan) return null;
  const first = plan.steps.findIndex((s) => s.waitsFor);
  const late = first > 0 ? plan.steps[first]! : null;
  return (
    <section className="rel-order" aria-labelledby="order-h">
      <h2 id="order-h">{plan.ok ? 'The order to release them in' : 'No safe order'}</h2>
      <p>
        {plan.steps.length === 1 && plan.ok
          ? 'It is one step, and every rule holds before and after it.'
          : HOW[plan.how]}
        {!plan.ok && !plan.complete && ' The search was cut short, so there may be one after all.'}
      </p>
      {plan.ok && <Moments w={w} />}
      {late && (
        <p>
          <b>Not {late.changes.join(' and ')} first.</b> {late.waitsFor} would break: {ifFirst(release, late)}
          .
        </p>
      )}
      {!plan.ok && plan.stuck[0] && (
        <ul>
          {plan.stuck[0].next.slice(0, 8).map((x) => (
            <li key={x.change}>
              <b>{x.change}</b> next breaks {x.breaks}.
            </li>
          ))}
        </ul>
      )}
      {plan.ok && plan.steps.length > 1 && (
        <p>
          {plan.back.ok
            ? 'To go back, undo the steps from the last to the first.'
            : `Going back is not safe in the same way. ${plan.back.why ?? ''}`}
          {plan.back.notAlone.map((x) => ` Do not undo ${x.change} alone: ${x.breaks} would break.`).join('')}
        </p>
      )}
      {plan.steps.some((s) => s.wait) && (
        <p>
          {plan.steps
            .filter((s) => s.wait)
            .map(
              (s) => `Wait ${s.wait} after ${s.changes.join(' and ')}, while its old value is still in use.`,
            )
            .join(' ')}
        </p>
      )}
    </section>
  );
}
