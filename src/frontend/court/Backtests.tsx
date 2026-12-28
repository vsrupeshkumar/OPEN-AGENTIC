/** Try a rule on what agents already did, before it is put in force. */
import { useState, useSyncExternalStore } from 'react';
import {
  actionsIn,
  madeUpDay,
  openJournal,
  readJournal,
  tryRules,
  type Backtest,
  type Open,
} from '../../agentic/backtest';
import { shown } from '../../agentic/court';
import type { Answer } from '../../agentic/journal';

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

const ANSWER: Record<Answer, string> = {
  agreed: 'A person agreed to this.',
  declined: 'A person had said no already.',
  refused: 'The site had refused it already.',
  'not run': 'It never ran.',
  passed: 'It went ahead.',
};

function Outcome({ r }: { r: Backtest }) {
  const agreed = r.stopped.filter((s) => s.answer === 'agreed').length;
  return (
    <>
      {r.unread.length > 0 && (
        <p>
          The engine cannot read {r.unread.map((u) => `“${shown(u)}”`).join(' or ')}, so it would stop
          nothing. Say it as a limit, an owner or an approval.
        </p>
      )}
      <p>
        <strong>
          It would have stopped {r.stopped.length} more of {count(r.actions, 'action')}.
        </strong>{' '}
        {r.stopped.length > 0 && `A person had agreed to ${agreed} of them.`}
      </p>
      {r.clashes && (
        <p>
          <strong>Replace the old rule; do not add this beside it.</strong> The two disagree, and with both in
          force the court can only ask a person. Less may be stopped than today.
        </p>
      )}
      {r.doubtful > 0 && (
        <p>
          {count(r.doubtful, 'ruling')} in this journal {r.doubtful === 1 ? 'does' : 'do'} not match the
          receipt beside it, so the journal may have been changed.
        </p>
      )}
      <ul className="flip-list">
        {r.stopped.slice(0, 20).map((s, i) => (
          <li key={i}>
            <q>{shown(s.plan)}</q> <span className="muted">{ANSWER[s.answer]}</span>
          </li>
        ))}
      </ul>
      {r.stopped.length > 20 && <p className="muted small-print">The first 20 are shown.</p>}
    </>
  );
}

export function Backtests() {
  const open = useSyncExternalStore(openJournal.subscribe, openJournal.snapshot);
  const own = open.file;
  const [rule, setRule] = useState('Orders over $200 require approval from finance.');
  const [busy, setBusy] = useState(false);
  // A result belongs to the journal it was worked out on, and goes when another is opened.
  const [tried, setTried] = useState<{ on: Open; note: string; result: Backtest | null } | null>(null);
  const now = tried?.on === open ? tried : null;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const read = file.size > 1_000_000 ? null : readJournal(await file.text());
    if (read) openJournal.set(read);
    else openJournal.fail('That file is not a journal from the court gate.');
  };
  const go = async () => {
    setBusy(true);
    const r = await tryRules(own ?? (await madeUpDay()), rule.split('\n'));
    setBusy(false);
    setTried({ on: open, note: r.ok ? '' : r.reason, result: r.ok ? r : null });
  };
  const messages = own?.entries.filter((e) => e.kind === 'message') ?? [];
  const marked = messages.filter((m) => m.kind === 'message' && m.found.length).length;
  return (
    <section className="card bench" aria-labelledby="backtest-h">
      <h2 id="backtest-h">Try a rule on what agents already did</h2>
      <p className="muted">
        {own
          ? `A journal from ${shown(own.site)}: ${count(actionsIn(own).length, 'action')} and ${count(messages.length, 'message')} to other sites, ${marked} with something private in ${marked === 1 ? 'it' : 'them'}.${own.leftOut ? ` ${count(own.leftOut, 'action')} too long to keep ${own.leftOut === 1 ? 'was' : 'were'} left out.` : ''} `
          : 'A made-up day at a shop: 8 orders, held to a $1,000 limit. '}
        Before a rule is in force, see what it would have stopped.
      </p>
      <textarea
        className="input bench-text"
        rows={2}
        value={rule}
        onChange={(e) => setRule(e.target.value)}
        aria-label="A rule to try"
      />
      <div className="row">
        <button className="button primary" disabled={busy} onClick={() => void go()}>
          {busy ? 'Trying it…' : 'Try it'}
        </button>
        {own && (
          <button className="button subtle" onClick={() => openJournal.set(null)}>
            Back to the made-up day
          </button>
        )}
      </div>
      <div role="status" aria-label="What the rule would do">
        {(now?.note || open.problem) && <p>{now?.note || open.problem}</p>}
        {now?.result && <Outcome r={now.result} />}
      </div>
      <details>
        <summary>Open a journal from your own site</summary>
        <p className="muted">
          <a href="./demo/shop.html">The demo shop</a> makes one. Your site does too, with{' '}
          <a href="https://github.com/vsrupeshkumar/OPEN-AGENTIC/blob/main/docs/open-agentic-web/COURT_GATE.md">
            court-gate.js
          </a>
          . It is read in this browser and sent nowhere.
        </p>
        <input
          type="file"
          className="input"
          accept=".json,application/json"
          aria-label="Journal file"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
      </details>
    </section>
  );
}
