/**
 * The court agents ask before they act: a chat with the agent network on one
 * side, and the docket and record it works on, which the visitor can use by
 * hand with no model and no key.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from '../components/Icon';
import { VerdictChip } from '../components/VerdictChip';
import { basis, notCovered, onAgentWords, rulingWords, shown } from '../../agentic/court';
import { session, type Change, type Filed } from '../../agentic/session';
import { dialogContent, mountAssistant, openDialog, type AssistantStatus } from '../court/assistant';
import { Way } from './meko/Workbench';
import '../court/court.css';

const STATUS: Record<AssistantStatus, string> = {
  connecting: 'Connecting the assistant…',
  'needs-key': 'The assistant needs your AI provider key. Add it in the AI model settings below the chat.',
  ready: 'The assistant is connected to this page.',
  failed: 'The assistant could not load. You can still rule on a plan by hand below.',
};

const EXAMPLES = [
  ['Breaks a decision', 'This merchant payout does not require additional approval.'],
  ['Agrees with one', 'The checkout service is owned by @dev.'],
  ['Not decided', 'This loyalty points migration does not require additional approval.'],
] as const;

export function Court() {
  const chat = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<AssistantStatus>('connecting');
  const court = useSyncExternalStore(session.subscribe, session.snapshot);

  useEffect(() => {
    let here = true;
    if (chat.current) void mountAssistant(chat.current).then((s) => here && setStatus(s));
    return () => {
      here = false;
    };
  }, []);

  return (
    <div className="view court-view">
      <header className="view-header">
        <span className="view-icon">
          <Icon name="courtroom" size={22} />
        </span>
        <div className="eyebrow">Open court · agents welcome</div>
        <h1>
          Ask before your <em>agent acts.</em>
        </h1>
        <p className="muted">
          Tell the clerk what an agent is about to do. The agents read and restate; code rules, and quotes
          both sides. Other sites’ agents can ask this court too.
        </p>
      </header>

      <section className="card" aria-labelledby="assistant-heading">
        <h2 id="assistant-heading">Ask the court</h2>
        <p className="muted">
          Your messages and this page’s record go to the AI provider you choose. Your key stays in this
          browser and goes to that provider only. If you agree, a short question can also go to a partner
          site. You confirm every change to the record first.
        </p>
        <p id="assistant-status" role="status" className="muted small-print">
          {STATUS[status]}
        </p>
        <div ref={chat} />
      </section>

      <div className="bench-grid">
        <ByHand />
        <Docket rulings={court.rulings} />
      </div>
      <TheRecord changes={court.changes.length} />
    </div>
  );
}

function ByHand() {
  const [plan, setPlan] = useState<string>(EXAMPLES[0][1]);
  const [error, setError] = useState('');
  const rule = async (text: string) => {
    setPlan(text);
    setError('');
    if (!text.trim()) return setError('Write a plan first.');
    try {
      await session.rule({ plan: text, speaker: 'visitor' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  };
  return (
    <section className="card bench" aria-labelledby="by-hand-h">
      <h2 id="by-hand-h">Rule on a plan by hand</h2>
      <p className="muted">No key and no model. Plain sentences that state what will happen work best.</p>
      <textarea
        className="input bench-text"
        rows={3}
        maxLength={4000}
        value={plan}
        onChange={(e) => setPlan(e.target.value)}
        aria-label="The plan"
      />
      <div className="row">
        <button className="button primary" onClick={() => void rule(plan)}>
          <Icon name="plan" size={15} /> Rule on it
        </button>
        {EXAMPLES.map(([label, text]) => (
          <button key={label} className="button subtle demo-key" onClick={() => void rule(text)}>
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p className="bench-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Docket({ rulings }: { rulings: readonly Filed[] }) {
  const latest = rulings[0];
  return (
    <section className="card bench" aria-labelledby="docket-h">
      <h2 id="docket-h">The docket</h2>
      {!latest && <p className="muted">Rulings show up here, whether you or an agent asked for them.</p>}
      <div role="status" aria-label="Latest ruling" className="bench-result">
        {latest && <OneRuling key={latest.id} filed={latest} />}
      </div>
      {rulings.length > 1 && (
        <ul className="flip-list" aria-label="Earlier rulings">
          {rulings.slice(1).map((r) => (
            <li key={r.id}>
              <span className="mono">{r.id}</span>
              <VerdictChip verdict={r.ruling.verdict} size="sm" />
              <Since filed={r} />
              <q>{shown(r.plan)}</q>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Since({ filed }: { filed: Filed }) {
  if (!filed.since) return null;
  return (
    <>
      <Icon name="arrow" size={13} />
      <VerdictChip verdict={filed.since.verdict} size="sm" />
    </>
  );
}

function OneRuling({ filed }: { filed: Filed }) {
  const { ruling } = filed;
  const open = ruling.verdict === 'UNCHECKED' ? [] : notCovered(ruling.own);
  const wording = ruling.speaker === 'agent' ? null : ruling.restated;
  return (
    <>
      <p>
        <span className="mono">{filed.id}</span> <VerdictChip verdict={ruling.verdict} />{' '}
        <Since filed={filed} />
      </p>
      <p className="bench-line">
        {/* The chip already names the verdict. */}
        {rulingWords(ruling).replace(/^(Stop|Review|Clear|Not checked)\. /, '')}
      </p>
      {wording && onAgentWords(ruling) && (
        <button
          className="button subtle"
          onClick={() => void session.rule({ plan: basis(ruling).text, speaker: 'visitor' })}
        >
          <Icon name="plan" size={14} /> That is what the plan means: rule on it
        </button>
      )}
      {wording?.verdict === 'CLEAR' && ruling.verdict === 'UNCHECKED' && (
        <button
          className="button subtle"
          onClick={() => void session.rule({ plan: wording.text, speaker: 'visitor' })}
        >
          <Icon name="plan" size={14} /> That is what the plan means: rule on it
        </button>
      )}
      {ruling.way && (
        <Way way={ruling.way} onTry={(plan) => void session.rule({ plan, speaker: 'visitor' })} />
      )}
      {open.length > 0 && (
        <p className="bench-line">
          Not checked:{' '}
          {open
            .slice(0, 3)
            .map((s) => `“${shown(s)}”`)
            .join(' ')}
        </p>
      )}
      {ruling.near.length > 0 && (
        <div className="bench-line">
          These decisions look related:
          <ul>
            {ruling.near.map((d) => (
              <li key={d.id}>
                <b className="mono">{d.id}</b> {shown(d.text)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="muted small-print">
        Receipt <span className="mono">{ruling.own.receipt}</span>
      </p>
    </>
  );
}

function TheRecord({ changes }: { changes: number }) {
  const [text, setText] = useState('');
  const [note, setNoteText] = useState('');
  const line = useRef<HTMLParagraphElement>(null);
  const setNote = (words: string) => {
    setNoteText(words);
    // The button that was pressed may be gone, so focus moves to what it did.
    line.current?.focus();
  };
  const decisions = session.standing().filter((d) => !d.restricted);
  const enter = async (change: Change) => {
    const done = await session.enter(change);
    if (!done.ok) return setNote(done.reason);
    if (change.kind === 'add') setText('');
    setNote(
      `${done.id} is ${change.kind === 'withdraw' ? 'withdrawn' : 'on the record'}. ${
        done.flips.length === 0
          ? 'No past ruling turns.'
          : `Past rulings that no longer hold: ${done.flips.map((f) => `${f.ruling} (${f.from} to ${f.to})`).join(', ')}.`
      }`,
    );
  };
  const withdraw = async (id: string) => {
    const content = await dialogContent({
      action: 'withdraw_decision',
      origin: location.origin,
      effect: 'irreversible',
      arguments: { id },
    });
    if ('refusal' in content) return setNote(content.refusal);
    const yes = await openDialog(content);
    if (yes) await enter({ kind: 'withdraw', id });
  };
  return (
    <section className="card bench" aria-labelledby="record-h">
      <h2 id="record-h">The record</h2>
      <p className="muted">
        {decisions.length} decisions of a made-up payments team. You and the agents rule by the same ones, and
        your changes stay in this browser.
      </p>
      <textarea
        className="input bench-text"
        rows={2}
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="The approval threshold for travel spend is $3,000."
        aria-label="A new decision"
      />
      <div className="row">
        <button className="button primary" onClick={() => void enter({ kind: 'add', text })}>
          Put it on the record
        </button>
        {changes > 0 && (
          <button
            className="button subtle"
            onClick={() => {
              session.startAgain();
              setNote('The sample record is back.');
            }}
          >
            Back to the sample record
          </button>
        )}
      </div>
      <p ref={line} tabIndex={-1} role="status" aria-label="What changed" className="bench-line">
        {note}
      </p>
      <details>
        <summary>All decisions in force</summary>
        <ul className="flip-list">
          {decisions.map((d) => (
            <li key={d.id}>
              <span className="mono">{d.id}</span>
              <q>{shown(d.text)}</q>
              <button
                className="button subtle small"
                aria-label={`Withdraw ${d.id}`}
                onClick={() => void withdraw(d.id)}
              >
                Withdraw
              </button>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
