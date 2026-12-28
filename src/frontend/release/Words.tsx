/** A rule put in words, and the rule the engine reads in them. */
import { useMemo, useState } from 'react';
import { draftRule, readPolicy, type Policy } from '../../release/policy';

const FIRST =
  'Payments above $5,000 require finance approval unless the customer belongs to an approved enterprise account and the transaction is covered by an active agreement.';
const ASKS: Record<Policy['demand']['kind'], (who?: string) => string> = {
  approval: (who) => `Approval by ${who}`,
  bound: () => 'The amount has to stay within this',
  forbidden: () => 'It may not happen',
  required: () => 'It has to be so',
  none: () => 'No approval is needed',
};
const amount = (l: NonNullable<Policy['limit']>): string =>
  `${{ '>': 'more than', '>=': 'at least', '<': 'less than', '<=': 'at most' }[l.op]} ${l.amount.toLocaleString('en-US')} ${
    {
      ms: 'milliseconds',
      '%': 'percent',
      count: '',
      bytes: 'bytes',
      USD: 'US dollars',
      EUR: 'euros',
      GBP: 'pounds',
    }[l.unit]
  }`.trim();

export function Words() {
  const [text, setText] = useState(FIRST);
  const r = useMemo(() => readPolicy(text), [text]);
  const p = r.ok ? r.policy : null;
  const rows: Array<[string, string]> = p
    ? [
        ['About', p.subject],
        ...(p.limit ? [['Amount', amount(p.limit)] as [string, string]] : []),
        ['Asks for', ASKS[p.demand.kind](p.demand.who)],
        ...p.when.map((w, i): [string, string] => [
          i ? (p.unless.length ? 'and' : (p.join ?? 'and')) : 'When',
          w,
        ]),
        ...p.unless.map((w, i): [string, string] => [i ? (p.join ?? 'and') : 'Unless', w]),
        ...(p.from ? [['From', p.from] as [string, string]] : []),
        ...(p.until ? [['Until', p.until] as [string, string]] : []),
        ...(p.unused.length
          ? [['Not used', p.unused.map((w) => `“${w}”`).join(', ')] as [string, string]]
          : []),
      ]
    : [];
  return (
    <section className="rel-words" aria-labelledby="words-h">
      <h2 id="words-h">Write a rule in words</h2>
      <p>
        Fixed rules read the sentence, not a model. When it could mean two things you get a question back.
        What comes out is a draft: until a person agrees to it, it can ask for a look and never stop a
        release.
      </p>
      <label htmlFor="words-text">The sentence</label>
      <textarea
        id="words-text"
        className="input"
        rows={3}
        maxLength={600}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div role="status" aria-label="How it was read">
        {r.ok ? (
          <>
            <dl>
              {rows.map(([k, v], i) => (
                <div key={i}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <pre className="mono" tabIndex={0} aria-label="The draft rule">
              {JSON.stringify(draftRule('DRAFT-1', r.policy).rule, null, 2)}
            </pre>
          </>
        ) : (
          <p className="rel-words-ask">{r.ask}</p>
        )}
      </div>
    </section>
  );
}
