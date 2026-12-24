/** Every combination of the changes, each held against the rules by itself. */
import { VerdictChip } from '../components/VerdictChip';
import { axis, type Budget, type Group } from './work';

export function Combos(props: {
  groups: Group[];
  budget: Budget | null;
  /** A part of the release is not here, so nothing can be called safe. */
  partial: boolean;
}) {
  const { groups, budget, partial } = props;
  const drawn = groups.every((g) => g.needs !== undefined && g.has !== undefined);
  const { end } = axis(Math.max(1, ...groups.flatMap((g) => [g.needs ?? 0, g.has ?? 0])));
  const n = (x: number) => Math.round(x * 100) / 100;
  const pct = (x: number) => `${(x / end) * 100}%`;
  const bad = groups.filter((g) => g.verdict === 'STOP').length;
  return (
    <section className="rel-combos" aria-labelledby="combos-h">
      <h2 id="combos-h">Every combination</h2>
      <p>
        {Math.max(...groups.map((g) => g.changes.length))} changes can go out in {groups.length} ways.{' '}
        {bad === 0
          ? partial
            ? 'None breaks a rule that is here, but a part is missing.'
            : 'None of them breaks a rule.'
          : bad === 1
            ? 'One breaks a rule.'
            : `${bad} break a rule.`}
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Released</th>
            {drawn && <th scope="col">Needs{budget?.unit ? `, in ${budget.unit}` : ''}</th>}
            {drawn && <th scope="col">Has</th>}
            <th scope="col">Verdict</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.changes.join(' ')} className={g.verdict === 'STOP' ? 'bad' : ''}>
              <th scope="row">{g.changes.join(' + ') || 'None'}</th>
              {drawn && (
                <td className="combo-lane">
                  <span className="combo-bar" style={{ width: pct(g.needs!) }} />
                  <i style={{ left: pct(g.has!) }} aria-hidden="true" />
                  <b>{n(g.needs!)}</b>
                </td>
              )}
              {drawn && <td className="num">{n(g.has!)}</td>}
              <td>
                <VerdictChip verdict={g.verdict} size="sm" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
