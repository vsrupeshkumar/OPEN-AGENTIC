/** What this could be worth to a team. Every number that goes in is the reader's own. */
import { useState } from 'react';

export interface Guess {
  developers: number;
  pulls: number;
  conflicts: number;
  hours: number;
  cost: number;
  caught: number;
  upkeep: number;
}
export const START: Guess = {
  developers: 1000,
  pulls: 8,
  conflicts: 2,
  hours: 12,
  cost: 75,
  caught: 50,
  upkeep: 40,
};
/** Per month. Below nought, keeping the rules costs more than they save. */
export function impact(g: Guess): {
  pulls: number;
  conflicts: number;
  caught: number;
  hours: number;
  money: number;
} {
  const pulls = g.developers * g.pulls;
  const conflicts = (pulls * g.conflicts) / 1000;
  const caught = (conflicts * g.caught) / 100;
  const hours = caught * g.hours - g.upkeep;
  return { pulls, conflicts, caught, hours, money: hours * g.cost };
}

const ASKS: Array<{ key: keyof Guess; ask: string; note?: string; max: number }> = [
  { key: 'developers', ask: 'Developers', max: 1_000_000 },
  { key: 'pulls', ask: 'Pull requests each merges in a month', max: 1000 },
  {
    key: 'conflicts',
    ask: 'Of 1,000 pull requests, how many clash only once they are combined',
    note: 'We know of no good figure for this. Your incident reviews will have one.',
    max: 1000,
  },
  { key: 'hours', ask: 'Hours to find and mend one after it is out', max: 10_000 },
  { key: 'cost', ask: 'Cost of one of those hours, in dollars', max: 10_000 },
  {
    key: 'caught',
    ask: 'Out of 100 of them, how many go against a rule someone wrote down',
    note: 'Only a rule that is written down can be checked.',
    max: 100,
  },
  { key: 'upkeep', ask: 'Hours a month to write the rules and keep them right', max: 100_000 },
];

export function Impact({ measured }: { measured: string[] }) {
  const [g, setG] = useState<Guess>(START);
  const r = impact(g);
  const say = (n: number, digits = 0) => n.toLocaleString('en', { maximumFractionDigits: digits });
  return (
    <section className="rel-impact" aria-labelledby="impact-h">
      <h2 id="impact-h">What it could be worth to you</h2>
      <div className="impact-two">
        <div>
          <h3>Your guesses</h3>
          <p>None of these is a measurement. Change them to what you know.</p>
          <ul>
            {ASKS.map(({ key, ask, note, max }) => (
              <li key={key}>
                <label htmlFor={`impact-${key}`}>
                  {ask}
                  {note && <small>{note}</small>}
                </label>
                <input
                  id={`impact-${key}`}
                  type="number"
                  min={0}
                  max={max}
                  step="any"
                  value={g[key]}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n)) setG({ ...g, [key]: Math.min(max, Math.max(0, n)) });
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>If those guesses hold</h3>
          <p className="impact-sum" role="status">
            {r.hours >= 0 ? (
              <>
                <b>{say(r.hours, 1)} hours</b> a month saved, or ${say(r.money)}.
              </>
            ) : (
              <>
                It costs you <b>{say(-r.hours, 1)} hours</b> a month more than it saves.
              </>
            )}
          </p>
          <p>
            {say(r.pulls)} pull requests a month, {say(r.conflicts, 1)} that clash, {say(r.caught, 1)} caught
            before release. {say(g.hours, 1)} hours saved for each, less {say(g.upkeep, 1)} for keeping the
            rules. What a failure costs you by itself, such as refunds, is not counted.
          </p>
          {measured.length > 0 && (
            <>
              <h3>Measured, not guessed</h3>
              <ul className="impact-measured">
                {measured.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
