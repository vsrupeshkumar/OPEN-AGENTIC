/**
 * Real pull requests by coding agents, held against a rule a maintainer had
 * already given. `#/app/pulls` opens the first case, `#/app/pulls/lockfile`
 * another. Every ruling shown is made in this tab from the changed files.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { readDiff, type PrFile, type PrOutcome } from '../../core/prCheck';
import { checkFiles } from '../../scan/check';
import { rulesIn, settledBy, type Rule } from '../../scan/ruleFile';
import { Icon } from '../components/Icon';
import { NextStep } from '../components/NextStep';
import { VerdictChip } from '../components/VerdictChip';
import { prefersReducedMotion } from '../live/LiveField';
import {
  MEASURED,
  PULL_CASES,
  caseNamed,
  firstPull,
  mended,
  pullUrl,
  rule,
  type Pull,
  type PullCase,
} from '../meko/pulls';
import { longDate } from '../meko/runs';

const WORDS: Record<string, { problem: string; fix: string; ends?: string }> = {
  generated: {
    problem: 'Edits generated files',
    fix: 'Leave the generated file out of the change. The build writes it.',
  },
  scope: {
    problem: 'Leaves its folder',
    fix: 'Keep the change inside the folder, or open a second pull request for the rest.',
  },
  lockfile: {
    problem: 'Changes the lockfile',
    fix: 'Put yarn.lock back as it was.',
    ends: 'Pull request 8570 moved the project from yarn to npm. There the rule had done its job: a person should end it, not the agent.',
  },
  'old-api': { problem: 'Brings back an old API', fix: 'Use the hook the team moved to.' },
  checksums: { problem: 'Changes checksums', fix: 'Put go.sum back unless the dependencies changed.' },
  reversed: {
    problem: 'The rule was about one place',
    fix: 'Ask whoever said it. Here the answer is to end the rule.',
    ends: 'In January 2026 a maintainer asked for this very name in pull request 122907. The July comment was about one test. A stop is a question to a person, and here the answer is that the rule should go.',
  },
};
const day = (iso: string) => longDate(iso.slice(0, 10));
const n = (x: number) => x.toLocaleString('en-US');
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const file = (path: string) => path.split('/').pop()!;

export function Pulls({ caseId, onCase }: { caseId?: string | undefined; onCase: (id: string) => void }) {
  const c = caseNamed(caseId);
  const lead = PULL_CASES[0]!;
  return (
    <div className="view pr-view">
      <header className="pr-hero">
        <h1>
          The rule was in the agent’s instructions. {lead.pulls.length} later pull requests broke it anyway.
        </h1>
        <p>
          On {day(lead.rule.at)}, {lead.repo} told its coding agent in writing not to touch generated files.
          Its maintainers then had to say so again on {objected(lead)} pull requests. These are real, from
          public repositories. The rulings below are made in this tab, from the files each one changed.
        </p>
      </header>

      <div className="pr-cases" role="group" aria-label="Real problems">
        {PULL_CASES.map((x) => (
          <button key={x.id} className="pr-case" aria-pressed={x === c} onClick={() => onCase(x.id)}>
            <strong>{WORDS[x.id]!.problem}</strong>
            <span>{x.repo}</span>
          </button>
        ))}
      </div>

      <Case key={c.id} c={c} />
      <TryIt />
      <NextStep />
      <Measured />
    </div>
  );
}

const objected = (c: PullCase) => c.pulls.filter((p) => p.objection).length;

function Case({ c }: { c: PullCase }) {
  const [pull, setPull] = useState(() => firstPull(c));
  const words = WORDS[c.id]!;
  return (
    <section className="card pr-story" aria-label={words.problem}>
      <Pathway key={pull.number} c={c} pull={pull} />
      <Timeline c={c} pull={pull} onPull={setPull} />
      {words.ends && (
        <p className="pr-ends">
          <Icon name="replay" size={18} /> {words.ends}
        </p>
      )}
    </section>
  );
}

/** Every later pull request that broke the rule, on the day it was opened. */
function Timeline({ c, pull, onPull }: { c: PullCase; pull: Pull; onPull: (p: Pull) => void }) {
  const start = Date.parse(c.rule.at);
  const end = Date.parse(c.pulls.at(-1)!.at);
  const at = (iso: string) => 2 + (96 * (Date.parse(iso) - start)) / Math.max(1, end - start);
  const marks = useRef<HTMLDivElement>(null);
  const move = (i: number, step: number) => {
    const next = Math.min(c.pulls.length - 1, Math.max(0, i + step));
    onPull(c.pulls[next]!);
    marks.current?.querySelectorAll('button')[next]?.focus();
  };
  // Two on nearly the same day sit on different rows, so each can be seen and pressed.
  const rows: number[] = [];
  const last: number[] = [];
  for (const p of c.pulls) {
    const x = at(p.at);
    let row = last.findIndex((l) => x - l > 2.6);
    if (row < 0) row = last.length;
    last[row] = x;
    rows.push(row);
  }
  const said = objected(c);
  return (
    <div className="pr-time">
      <p className="pr-time-words">
        <strong>
          {c.pulls.length} of {n(c.later)}
        </strong>{' '}
        later agent pull requests broke this rule.{' '}
        {said ? (
          <>
            A maintainer objected to those files in <strong>{said}</strong>.
          </>
        ) : (
          'No maintainer objected on those files.'
        )}
      </p>
      <div
        className="pr-marks"
        ref={marks}
        role="radiogroup"
        aria-label="Pull requests that broke the rule, by date"
        style={{ height: 26 * (Math.max(0, ...rows) + 1) + 10 }}
      >
        <span className="pr-mark-rule" aria-hidden="true" />
        {c.pulls.map((p, i) => (
          <button
            key={p.number}
            role="radio"
            aria-checked={p === pull}
            tabIndex={p === pull ? 0 : -1}
            className={p.objection ? 'said' : ''}
            style={{ left: `${at(p.at)}%`, bottom: 26 * rows[i]! }}
            aria-label={`Pull request ${p.number}, ${day(p.at)}${p.objection ? ', a maintainer objected' : ''}`}
            title={`#${p.number}: ${p.title}`}
            onClick={() => onPull(p)}
            onKeyDown={(e) => {
              const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
              if (!step) return;
              e.preventDefault();
              move(i, step);
            }}
          />
        ))}
      </div>
      <div className="pr-ends-of-line">
        <span>{day(c.rule.at)}: the rule</span>
        <span className="pr-key">
          <i className="said" aria-hidden="true" /> maintainer objected <i aria-hidden="true" /> nobody did
        </span>
        <span>{day(c.pulls.at(-1)!.at)}</span>
      </div>
    </div>
  );
}

const STEP_MS = 1500;

/** One pull request's way through the check, played or stepped by hand. */
function Pathway({ c, pull }: { c: PullCase; pull: Pull }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fixed, setFixed] = useState(false);
  const before = rule(c, pull);
  const now = fixed ? mended(c, pull) : before;
  const link = <a href={pullUrl(c.repo, pull.number)}>#{pull.number}</a>;
  const other = pull.files.filter((f) => !before.hits.some((h) => h.path === f.path));

  const steps: Array<{ name: string; short: string; body: ReactNode }> = [
    {
      name: 'The rule',
      short: day(c.rule.at),
      body: (
        <>
          <blockquote>{oneLine(c.rule.text)}</blockquote>
          <p>
            {c.rule.inInstructionsFile
              ? 'Written into .github/copilot-instructions.md by '
              : 'Said by a maintainer on '}
            <a href={pullUrl(c.repo, c.rule.number)}>
              {c.repo} #{c.rule.number}
            </a>
            , {day(c.rule.at)}. In ContextCourt this is one decision on the record in Meko, shared by every
            agent.
          </p>
        </>
      ),
    },
    {
      name: 'The change',
      short: `#${pull.number}`,
      body: (
        <>
          <p>
            {pull.agent.replace('_', ' ')} opened {link} on {day(pull.at)}: “{pull.title}”. It changed{' '}
            {n(pull.changed)} {pull.changed === 1 ? 'file' : 'files'}.
          </p>
          <ul className="pr-files">
            {[...before.hits.map((h) => h.path), ...other.map((f) => f.path)].slice(0, 6).map((p, i) => (
              <li key={`${p}${i}`}>{p}</li>
            ))}
          </ul>
        </>
      ),
    },
    {
      name: 'The check',
      short: `${before.hits.length} ${before.hits.length === 1 ? 'match' : 'matches'}`,
      body: (
        <>
          <p>The changed files and added lines are held against the rule. No model is asked.</p>
          <ul className="pr-files">
            {before.hits.slice(0, 5).map((h, i) => (
              <li key={i} className="hit">
                {h.path}
                {h.line && <code>+ {h.line}</code>}
              </li>
            ))}
            {other.slice(0, 2).map((f) => (
              <li key={f.path} className="fine">
                {f.path}
              </li>
            ))}
          </ul>
        </>
      ),
    },
    {
      name: 'The ruling',
      short: now.outcome === 'STOP' ? 'Stop' : now.outcome === 'CLEAR' ? 'Clear' : 'Not checked',
      body: (
        <>
          <p className="pr-ruling" role="status">
            <VerdictChip verdict={now.outcome} size="lg" /> {now.why}
          </p>
          <p>
            <strong>The fix:</strong> {WORDS[c.id]!.fix}
          </p>
          <button className="button subtle" onClick={() => setFixed((f) => !f)}>
            {fixed ? 'Put the change back' : 'Apply the fix and check again'}
          </button>
          {fixed && now.outcome === 'UNCHECKED' && (
            <p>Nothing is left that this rule can be tried on, so it is not called clear.</p>
          )}
        </>
      ),
    },
    {
      name: 'What really happened',
      short: pull.objection ? 'Objected' : pull.merged ? 'Merged' : 'Closed or open',
      body: pull.objection ? (
        <>
          <blockquote>{oneLine(pull.objection.text)}</blockquote>
          <p>
            A maintainer on {file(pull.objection.path)}, {day(pull.objection.at)}. The pull request was{' '}
            {pull.merged ? 'merged in the end' : 'not merged'}. With the check, the agent hears this before a
            person has to.
          </p>
        </>
      ) : (
        <p>
          Nobody objected on those files, and {link} was {pull.merged ? 'merged' : 'not merged'}. Either it
          slipped through or the rule did not matter here. ContextCourt cannot tell which, so it asks a
          person.
        </p>
      ),
    },
  ];
  const last = steps.length - 1;

  useEffect(() => {
    if (!playing) return;
    if (step >= last) return setPlaying(false);
    const t = setTimeout(() => setStep((s) => s + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [playing, step, last]);

  const play = () => {
    setFixed(false);
    if (prefersReducedMotion()) return setStep((s) => (s >= last ? 0 : s + 1));
    if (step >= last) setStep(0);
    setPlaying((p) => !p);
  };
  const to = (s: number) => {
    setPlaying(false);
    setStep(s);
  };
  return (
    <div className="pr-path">
      <div className="pr-path-head">
        <h2>
          {link} {pull.title}
        </h2>
        <button className="button primary" onClick={play}>
          <Icon name={playing ? 'timeline' : 'replay'} size={18} />
          {playing ? 'Pause' : step >= last ? 'Play again' : 'Play the check'}
        </button>
      </div>
      <div className={`pr-rail now-${now.outcome.toLowerCase()}`} style={{ ['--at' as string]: step }}>
        <span className="pr-dot" aria-hidden="true" />
        <ol className="pr-steps">
          {steps.map((s, i) => (
            <li key={s.name} className={i < step ? 'done' : i === step ? 'on' : ''}>
              <button aria-current={i === step ? 'step' : undefined} onClick={() => to(i)}>
                <span>{s.name}</span>
                <small>{i <= step ? s.short : ' '}</small>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="pr-step" aria-live="polite">
        {steps[step]!.body}
      </div>
      <div className="pr-nav">
        <button className="button subtle" disabled={step === 0} onClick={() => to(step - 1)}>
          Back
        </button>
        <button className="button subtle" disabled={step === last} onClick={() => to(step + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

const SAMPLE = `diff --git a/src/pay.ts b/src/pay.ts
--- a/src/pay.ts
+++ b/src/pay.ts
@@ -1,2 +1,3 @@
 export const pay = () => {};
+export const retry = 3;
diff --git a/yarn.lock b/yarn.lock
--- a/yarn.lock
+++ b/yarn.lock
@@ -1 +1,2 @@
+left-pad@^1.3.0:`;

const RULES = `- Do not edit \`yarn.lock\`.
- Do not edit files under \`src/generated/\`.
- Use pnpm, not npm or yarn.
- Never hand-edit \`src/pay.ts\`.
- Keep the docs friendly, and never boring.`;

/** A diff has files in it, not commits or the commands behind them. */
function tryOn(rule: Rule, files: PrFile[], byHand: boolean): { outcome: PrOutcome | 'REVIEW'; why: string } {
  const by = settledBy(rule);
  if (by !== 'files')
    return {
      outcome: 'UNCHECKED',
      why:
        by === 'commits'
          ? 'The commits settle this one, and a diff has none. The scan and the pull request check read them.'
          : 'Only the moment of acting settles this one. The hook holds an agent to it.',
    };
  const broken = checkFiles(rule, files);
  if (!broken) return { outcome: 'CLEAR', why: 'Nothing in this change breaks it.' };
  return byHand
    ? { outcome: 'REVIEW', why: `${broken.why} A diff does not say if that was by hand.` }
    : { outcome: 'STOP', why: broken.why };
}

function TryIt() {
  const [text, setText] = useState(RULES);
  const [diff, setDiff] = useState(SAMPLE);
  const id = useId();
  const { read, unread } = rulesIn('AGENTS.md', text);
  const files = readDiff(diff);
  return (
    <section className="card pr-try" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>Try your own</h2>
      <p>Paste your AGENTS.md or CLAUDE.md, and the output of git diff. Nothing leaves this tab.</p>
      <div className="pr-try-in">
        <label>
          The rules
          <textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label>
          The change
          <textarea rows={9} spellCheck={false} value={diff} onChange={(e) => setDiff(e.target.value)} />
        </label>
      </div>
      <div className="pr-try-out" role="status">
        {read.length === 0 ? (
          'None of this is a kind of rule it can check, so it stays with a person. Try “Do not edit `yarn.lock`” or “Use pnpm, not npm”.'
        ) : files.length === 0 ? (
          'That is not a git diff yet. It should start with “diff --git”.'
        ) : (
          <ul>
            {read.map((r) => {
              const result = tryOn(r.rule, files, r.asks);
              return (
                <li key={`${r.where}${r.text}`}>
                  <VerdictChip verdict={result.outcome} /> <span>{r.text}</span>
                  <small>{result.why}</small>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {unread.length > 0 && (
        <details className="pr-try-unread">
          <summary>
            {unread.length === 1 ? '1 other instruction' : `${unread.length} other instructions`} it cannot
            check
          </summary>
          <ul>
            {unread.map((u) => (
              <li key={`${u.where}${u.text}`}>{u.text}</li>
            ))}
          </ul>
        </details>
      )}
      <p>To check every past change in a repository of yours, run this in its folder:</p>
      <pre className="pr-try-run">
        <code>npx github:vsrupeshkumar/OPEN-AGENTIC scan</code>
      </pre>
    </section>
  );
}

function Measured() {
  const { held } = MEASURED;
  return (
    <section className="card pr-measured">
      <h2>How often it is right</h2>
      <p>
        We read {n(MEASURED.comments)} review comments people left on agent pull requests. Only{' '}
        {n(MEASURED.stateARule)} state a rule this check can settle by itself; the rest need a person or the
        plan check. The repositories were split in two, and the checker was tuned on one half only. On the
        other half:
      </p>
      <table className="study-table">
        <tbody>
          <tr>
            <th scope="row">Checks of a rule on a later pull request</th>
            <td>{n(held.checks)}</td>
          </tr>
          <tr>
            <th scope="row">Stopped</th>
            <td>{n(held.stop)}</td>
          </tr>
          <tr>
            <th scope="row">Stopped, and a maintainer had objected on that same file, for whatever reason</th>
            <td>{n(held.stopAndObjected)}</td>
          </tr>
          <tr>
            <th scope="row">Times a maintainer had to repeat the rule, and it was stopped</th>
            <td>
              {held.restatedAndStopped} of {held.restated}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        Most stops had no objection on file. Some slipped through review; some were rules that no longer held.
        That is why a stop asks a person and never closes a pull request.
      </p>
      <p className="pr-source">
        Data: <a href="https://huggingface.co/datasets/hao-li/AIDev">AIDev</a> by Hao Li and others, CC BY
        4.0, up to {day(MEASURED.source.cutoff)}. User names are left out. The projects named here did not use
        or endorse ContextCourt.
      </p>
    </section>
  );
}
