/**
 * Puts the two checks in a repository: the hook that holds an agent to the
 * rules as it works, and the workflow that holds a pull request to them.
 * Adds only. It never writes over a file or a setting, and never commits.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ACTS } from './act';

const CLI = '.claude/hooks/contextcourt.mjs';
const SETTINGS = '.claude/settings.json';
const WORKFLOWS = '.github/workflows';
const COMMAND = `node "$CLAUDE_PROJECT_DIR"/${CLI} hook`;

const WORKFLOW = `name: ContextCourt
on: pull_request
permissions:
  contents: read
jobs:
  rules:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      # "report" only says what it finds. Change it to "block" once you trust it.
      - uses: vsrupeshkumar/OPEN-AGENTIC@main
        with:
          mode: report
`;

type Step = { path: string; what: 'made' | 'kept' | 'changed'; note?: string };
const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/** The settings with the hook in them, or null when it is there already. */
export function withHook(settings: unknown): Record<string, unknown> | null {
  if (!isObject(settings)) throw new Error(`${SETTINGS} is not a JSON object. It was left alone.`);
  const hooks = settings.hooks ?? {};
  if (!isObject(hooks)) throw new Error(`"hooks" in ${SETTINGS} is not an object. It was left alone.`);
  const before = hooks.PreToolUse ?? [];
  if (!Array.isArray(before))
    throw new Error(`"PreToolUse" in ${SETTINGS} is not a list. It was left alone.`);
  if (JSON.stringify(before).includes(CLI)) return null;
  const mine = { matcher: ACTS, hooks: [{ type: 'command', command: COMMAND, timeout: 15 }] };
  return { ...settings, hooks: { ...hooks, PreToolUse: [...before, mine] } };
}

export function init(root: string, builtCli: string): Step[] {
  const at = (p: string) => join(root, p);
  const read = (p: string) => (existsSync(at(p)) ? readFileSync(at(p), 'utf8') : null);
  const steps: Step[] = [];

  // Settled first: if the settings cannot be read, nothing is written at all.
  const was = read(SETTINGS);
  let parsed: unknown = {};
  try {
    if (was !== null) parsed = JSON.parse(was);
  } catch {
    throw new Error(`${SETTINGS} is not plain JSON, so nothing was changed.`);
  }
  const settings = withHook(parsed);

  const put = (path: string, write: (to: string) => void) => {
    if (existsSync(at(path))) return void steps.push({ path, what: 'kept' });
    mkdirSync(dirname(at(path)), { recursive: true });
    write(at(path));
    steps.push({ path, what: 'made' });
  };
  put(CLI, (to) => copyFileSync(builtCli, to));
  if (settings) {
    writeFileSync(at(SETTINGS), `${JSON.stringify(settings, null, 2)}\n`);
    steps.push({ path: SETTINGS, what: was === null ? 'made' : 'changed' });
  } else steps.push({ path: SETTINGS, what: 'kept' });

  const other = existsSync(at(WORKFLOWS))
    ? readdirSync(at(WORKFLOWS)).find(
        (f) => /\.ya?ml$/.test(f) && read(`${WORKFLOWS}/${f}`)!.includes('vsrupeshkumar/OPEN-AGENTIC'),
      )
    : undefined;
  if (other) steps.push({ path: `${WORKFLOWS}/${other}`, what: 'kept' });
  else put(`${WORKFLOWS}/contextcourt.yml`, (to) => writeFileSync(to, WORKFLOW));
  return steps;
}
