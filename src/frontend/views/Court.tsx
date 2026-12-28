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
import { rulingFromText, rulingToText, type Reopened } from '../../agentic/share';
import { Backtests } from '../court/Backtests';
import { sharedRuling } from '../court/shared';
import { Way } from './meko/Workbench';
import '../court/court.css';

const STATUS: Record<AssistantStatus, string> = {
  connecting: 'Connecting the assistant…',
  'needs-key': 'The assistant needs your AI provider key. Add it in the AI model settings below the chat.',
  ready: 'The assistant is connected to this page.',
  failed: 'The assistant could not load. You can still rule on a plan by hand above.',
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
          both sides. Other sites’ agents can ask this court too, or{' '}
          <a href="./demo/shop.html">hold their own orders to their own rules</a>.
        </p>
      </header>

      <Shared />
      <div className="bench-grid">
        <ByHand own={session.isOwn()} />
        <Docket rulings={court.rulings} />
      </div>
      <TheRecord changes={court.changes.length} own={session.isOwn()} />
      <Backtests />

      <section className="card" aria-labelledby="assistant-heading">
        <h2 id="assistant-heading">Ask the court’s agents</h2>
        <p className="muted">
          Your messages and this page’s record go to the AI provider you choose. Your key stays in this
          browser and goes to that provider only. If you agree, a short question can also go to a partner
          site: you see all of it first, with anything that looks private marked. You confirm every change to
          the record.
        </p>
        <p id="assistant-status" role="status" className="muted small-print">
          {STATUS[status]}
        </p>
        <div ref={chat} />
      </section>
    </div>
  );
}

/** A ruling from a link, worked out again here. Nobody has to believe the sender. */
function Shared() {
  const text = useSyncExternalStore(sharedRuling.subscribe, sharedRuling.snapshot);
  const [seen, setSeen] = useState<{ text: string; got: Reopened | null } | null>(null);
  useEffect(() => {
    let here = true;
    if (text !== null) void rulingFromText(text).then((got) => here && setSeen({ text, got }));
    return () => {
      here = false;
    };
  }, [text]);
  if (text === null || seen?.text !== text) return null;
  const { got } = seen;
  return (
    <section className="card bench" aria-labelledby="shared-h">
      <h2 id="shared-h">A ruling someone sent you</h2>
      {!got && (
        <p>This link is incomplete or was changed, so there is no ruling to show. Ask for it again.</p>
      )}
      {got && (
        <>
          <p>
            {got.same
              ? 'Your browser worked it out again and came to the same receipt.'
              : 'Your browser worked it out again and came to a different receipt. Go by the ruling below, not by what you were told.'}
          </p>
          <p className="muted small-print">
            The sender wrote the plan
            {got.rules ? ' and the rules listed here' : '. It is held against this page’s sample record'}.
            Nothing here changes your own record.
          </p>
          <blockquote className="bench-line">{shown(got.filed.plan)}</blockquote>
          <OneRuling filed={got.filed} sent />
          {got.rules && (
            <details>
              <summary>The sender’s rules ({got.rules.length})</summary>
              <ul className="flip-list">
                {got.rules.map((r) => (
                  <li key={r.id}>
                    <span className="mono">{r.id}</span>
                    <q>{shown(r.text)}</q>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      <div className="row">
        <button className="button subtle" onClick={sharedRuling.close}>
          Close it
        </button>
      </div>
    </section>
  );
}

function ShareIt({ filed }: { filed: Filed }) {
  const [note, setNote] = useState('');
  const [link, setLink] = useState('');
  const text = rulingToText(filed);
  if (text === null) return null;
  const copy = async () => {
    const url = `${location.origin}${location.pathname}#/app/court?ruling=${text}`;
    const what = filed.on.length ? 'the plan and the changes or rules you put on the record' : 'the plan';
    try {
      await navigator.clipboard.writeText(url);
      setLink('');
      setNote(`Link copied. It contains ${what}, so send it only to people who may read them.`);
    } catch {
      setLink(url);
      setNote(`Copy this link. It contains ${what}, so send it only to people who may read them.`);
    }
  };
  return (
    <>
      <button className="button subtle" onClick={() => void copy()}>
        Copy a link to this ruling
      </button>
      <p role="status" aria-label="The link" className="muted small-print">
        {note}
      </p>
      {link && <input className="input" readOnly value={link} aria-label="Link to this ruling" />}
    </>
  );
}

function ByHand({ own }: { own: boolean }) {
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
      <p className="muted">
        No key and no model. Held against {own ? 'your own rules' : 'the sample record below'}. Plain
        sentences that state what will happen work best.
      </p>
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
        {(own ? [] : EXAMPLES).map(([label, text]) => (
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

function OneRuling({ filed, sent = false }: { filed: Filed; sent?: boolean }) {
  const { ruling } = filed;
  const open = ruling.verdict === 'UNCHECKED' ? [] : notCovered(ruling.own);
  const wording = sent || ruling.speaker === 'agent' ? null : ruling.restated;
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
      {ruling.way && !sent && (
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
      {!sent && <ShareIt filed={filed} />}
    </>
  );
}

/** Lines of a list as rules: without bullets, numbers and headings. */
const linesOf = (text: string): string[] =>
  text
    .split(/\n+/)
    .filter((l) => !/^\s*#/.test(l))
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);

const OWN_EXAMPLE = `Refunds over $500 require approval from finance.
Production deploys require approval from the release manager.
Marketing emails must be approved by legal.`;

function OwnRules({ changes, onNote }: { changes: number; onNote: (words: string) => void }) {
  const [text, setText] = useState('');
  const use = async () => {
    if (
      changes > 0 &&
      !(await openDialog({
        title: 'Replace the record?',
        sentence: 'The changes you made to it and the rulings of this visit are cleared.',
        confirm: 'Use these rules',
        decline: 'Change nothing',
        details: [['Rules', String(linesOf(text).length)]],
        exact: linesOf(text).join('\n'),
      }))
    )
      return;
    const done = await session.bringOwn(linesOf(text));
    if (!done.ok) return onNote(done.reason);
    setText('');
    onNote(
      `${done.count} of your rules ${done.count === 1 ? 'is' : 'are'} on the record. ${
        done.unread.length
          ? `The engine cannot read these, so they will not stop a plan: ${done.unread.map((u) => `“${shown(u)}”`).join(' ')} Say them as a limit, an owner or an approval.`
          : 'The engine can read all of them.'
      }`,
    );
  };
  return (
    <details>
      <summary>Use your own rules instead</summary>
      <p className="muted">
        One rule on each line, up to 40. They stay in this browser, unless you chat with the agents or copy a
        link.
      </p>
      <textarea
        className="input bench-text"
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={OWN_EXAMPLE}
        aria-label="Your own rules"
      />
      <div className="row">
        <button className="button primary" onClick={() => void use()}>
          Rule by these
        </button>
        <button className="button subtle" onClick={() => setText(OWN_EXAMPLE)}>
          Fill in an example
        </button>
      </div>
    </details>
  );
}

function TheRecord({ changes, own }: { changes: number; own: boolean }) {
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
        {own
          ? `${decisions.length} ${decisions.length === 1 ? 'rule' : 'rules'} of your own.`
          : `${decisions.length} decisions of a made-up payments team.`}{' '}
        You and the agents rule by the same ones, and your changes stay in this browser.
      </p>
      <OwnRules changes={changes} onNote={setNote} />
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
