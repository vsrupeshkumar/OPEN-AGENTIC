/** The ways to mend a release, each checked again, run again, and put to the team that owns the value. */
import { useState } from 'react';
import { Icon } from '../components/Icon';
import type { Repair } from '../../release/repair';
import { about, type Answer } from './sites';
import { patchOf, repairWords, type Worked } from './work';

const SAYS: Record<Answer['state'], string> = {
  asking: 'is being asked',
  agrees: 'says yes',
  refuses: 'says no',
  'ask a person': 'wants a person to decide',
  'no answer': 'did not answer',
};
/** What a repair would set, as it is put to its owner. */
export const asks = (r: Repair) => Object.fromEntries(r.moves.map((m) => [m.key, m.raw]));

export function Fixes(props: {
  w: Worked;
  /** The teams' answers, when there are sites to ask. */
  answers: ReadonlyMap<string, Answer> | null;
  onTry: (r: Repair) => void;
}) {
  const { w, answers } = props;
  const { repairs, fewest, complete } = w.repairs;
  const [open, setOpen] = useState<number | null>(null);
  if (!repairs.length)
    return (
      <section className="rel-fixes" aria-labelledby="fixes-h">
        <h2 id="fixes-h">Ways to fix it</h2>
        <p>
          {complete
            ? 'No single value, and no two or three of them together, can be moved so that every rule holds.'
            : 'None was found before the search was cut short. There may be one.'}
        </p>
      </section>
    );
  const moves = repairs.filter((r) => r.kind !== 'leave out');
  const waits = repairs.filter((r) => r.kind === 'leave out');
  const row = (r: Repair) => {
    const i = repairs.indexOf(r);
    const answer = r.moves.length ? answers?.get(about(asks(r))) : undefined;
    const trial = w.tried[i];
    return (
      <li key={i} className={answer?.state === 'refuses' ? 'refused' : ''}>
        <div className="fix-what">
          <b>{repairWords(r, w.release)}</b>
          <span className={`fix-owner ${answer?.state.replaceAll(' ', '-') ?? ''}`}>
            {answer && <i aria-hidden="true" />}
            {answer ? (
              <>
                {r.teams.join(' and ')}’s site {SAYS[answer.state]}
                {answer.state !== 'asking' && answer.why[0] ? `: “${answer.why[0]}”` : '.'}
              </>
            ) : r.teams.length ? (
              `Needs a yes from ${r.teams.join(' and ')}.`
            ) : (
              'Nobody is named as the owner.'
            )}
          </span>
          <span className="fix-proof">
            <Icon name="verified" size={14} /> Every rule holds when it is checked again.
            {trial ? ` ${trial.says}` : ''}
          </span>
          {open === i && <pre className="fix-patch">{patchOf(w.release, r)}</pre>}
        </div>
        <div className="fix-do">
          <button type="button" className="button" onClick={() => props.onTry(r)}>
            Try it
          </button>
          {r.moves.length > 0 && (
            <button
              type="button"
              className="link-button"
              aria-expanded={open === i}
              onClick={() => setOpen(open === i ? null : i)}
            >
              {open === i ? 'Hide' : 'Show'} the file change
            </button>
          )}
        </div>
      </li>
    );
  };
  return (
    <section className="rel-fixes" aria-labelledby="fixes-h">
      <h2 id="fixes-h">Ways to fix it</h2>
      <p>
        {moves.length > 0
          ? `Each is the smallest move of ${fewest ? 'the fewest values' : 'the values it changes'} that works.`
          : 'No value can be moved to fix it. Some of the changes have to wait.'}{' '}
        Worked out and run here, not on your running services.
        {answers && ' A yes from a site is not yet a yes from its team.'}
      </p>
      {moves.length > 0 && <ul>{moves.map(row)}</ul>}
      {waits.length > 0 && (
        <details open={!moves.length}>
          <summary>Or let {waits.length === 1 ? 'one change' : 'some of them'} wait</summary>
          <ul>{waits.map(row)}</ul>
        </details>
      )}
    </section>
  );
}
