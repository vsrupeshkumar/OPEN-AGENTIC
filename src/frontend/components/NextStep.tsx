/**
 * An agent's next steps, checked in this tab before they are taken, by the same code the
 * hook runs. Looks like the card beside it on the pull requests page, and shares its styles.
 */
import { useId, useState } from 'react';
import { checkCommand, checkEdit, isAsk, type Found } from '../../scan/command';
import { rulesIn, type WrittenRule } from '../../scan/ruleFile';
import { VerdictChip } from './VerdictChip';

const RULES = `- Use pnpm, not npm or yarn.
- Never hand-edit \`src/generated/\`.
- Never push directly to \`main\`.
- Never run \`git add .\`.`;
const STEPS = `npm install left-pad
edit src/generated/api.ts
git push origin main
git add .
pnpm add left-pad`;

/** "edit PATH" is an edit. Anything else is a command, run on a branch of its own. */
function check(rules: WrittenRule[], step: string): Found[] {
  const path = /^edit\s+(\S+)$/.exec(step)?.[1];
  return path
    ? checkEdit(rules, [{ path, added: [], status: 'M' }])
    : checkCommand(rules, step, 'your-branch');
}

export function NextStep() {
  const [text, setText] = useState(RULES);
  const [steps, setSteps] = useState(STEPS);
  const id = useId();
  const { read } = rulesIn('AGENTS.md', text);
  const lines = steps
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    <section className="card pr-try" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>Stop it before it happens</h2>
      <p>
        The hook checks each edit and command an agent is about to make. Try some here: one step on a line.
      </p>
      <div className="pr-try-in">
        <label>
          The written rules
          <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label>
          The agent’s next steps
          <textarea rows={6} spellCheck={false} value={steps} onChange={(e) => setSteps(e.target.value)} />
        </label>
      </div>
      <div className="pr-try-out" role="status">
        {read.length === 0 ? (
          'None of this is a kind of rule it can check, so every step stays with a person.'
        ) : (
          <ul>
            {lines.map((step, i) => {
              const found = check(read, step);
              return (
                <li key={`${i}${step}`}>
                  <VerdictChip verdict={!found.length ? 'CLEAR' : isAsk(found) ? 'REVIEW' : 'STOP'} />{' '}
                  <span>{step}</span>
                  <small>
                    {found.length
                      ? found.map((f) => `Line ${f.rule.line}: ${f.rule.text}. ${f.why}`).join(' ')
                      : 'It breaks none of these rules.'}
                  </small>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p>To put this in a repository of yours, run this in its folder. It commits nothing:</p>
      <pre className="pr-try-run">
        <code>npx github:vsrupeshkumar/OPEN-AGENTIC init</code>
      </pre>
    </section>
  );
}
