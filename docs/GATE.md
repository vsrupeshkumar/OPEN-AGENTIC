# The gate: check a coding agent's plan before it builds

## 0. Start with the rules you already have

No account and no key. In any git repository:

```bash
npx github:vsrupeshkumar/OPEN-AGENTIC scan          # which of your written rules past changes broke
npx github:vsrupeshkumar/OPEN-AGENTIC scan --html report.html      # the same, as one page to send to someone
npx github:vsrupeshkumar/OPEN-AGENTIC guard --base origin/main     # this branch; exit 2 on a break
npx github:vsrupeshkumar/OPEN-AGENTIC init          # hold Claude Code and pull requests to them from now on
```

It reads AGENTS.md, CLAUDE.md and GEMINI.md in any folder, `.github/copilot-instructions.md`, and the Copilot, Cursor and Windsurf
rule files. A file in a subfolder speaks for that folder only. These kinds of rule are read:

| Kind                | Example                                               | Settled by                |
| ------------------- | ----------------------------------------------------- | ------------------------- |
| Leave it alone      | ``Do not edit files under `src/generated/`.``         | the files changed         |
| Stay inside         | ``Do not edit any files outside of `web/`.``          | the files changed         |
| Do not use a name   | ``Use `useIntl` instead of `injectIntl`.``            | the lines added           |
| Never commit it     | ``Never commit `.env` files.``                        | the files added           |
| One package manager | `Use pnpm, not npm or yarn.`                          | lockfiles, commands       |
| Commit messages     | `Use Conventional Commits.`                           | the commits               |
| No AI credit        | ``Do not add `Co-Authored-By: Claude` to commits.``   | the commits               |
| Sign-off            | ``All commits must be signed off (`git commit -s`).`` | the commits               |
| Do not run it       | ``Never use `--no-verify`.``                          | the command, as it is run |
| No direct push      | ``Never push directly to `main`.``                    | the command, as it is run |

Two of them never fail a pull request, they only ask someone to look:

- "Do not edit X **by hand**". A tool may still rewrite X, and a diff does not say who did. The hook below can tell, and does stop it.
- Commit titles. They are fine if the pull request is squashed under a title that has the form.

Everything else that gives an order is counted as not checked (`--all` lists it). That is most of what people write: on
[2,956 real repositories](../benchmarks/rulefiles/README.md), about one order in a hundred was a kind it can check, and about one repository
in five had at least one.

### Stop it before it happens

`init` adds three files and commits nothing:

- `.claude/hooks/contextcourt.mjs`, the check itself. It needs only git and Node.
- an entry in `.claude/settings.json`, beside whatever is there. A file that is not plain JSON is left alone.
- `.github/workflows/contextcourt.yml`, set to `report`, so that it cannot block anyone until you change it.

From then on, before Claude Code edits a file or runs a command, the hook holds that step to the rules **as committed**. A step that breaks one is
refused with the rule and its line, so the agent can do it another way. Where the rule names no other way, it asks you. If the check itself
fails, the step goes on and says it was **not checked**.

To undo it, delete those files and the entry in `.claude/settings.json`.

It took about 0.13 seconds a step on Aspire's rebuilt history, on our machine. It guides an agent; it is not a security boundary: a command
hidden in a script or a variable gets past it. Codex, Cursor and others are held by the pull request check, not by this hook.

To check every pull request:

```yaml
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
      - uses: vsrupeshkumar/OPEN-AGENTIC@main # pin a commit in real use
        with:
          mode: report # say so, but do not fail; leave out to block
```

It needs no secrets, so it works on pull requests from forks. The rules are read from the base branch: deleting a rule in the same
pull request does not get past it. To change a rule, change it first, in a pull request of its own.

To share the rules with every agent through Meko, set the variables below and run `scan --record`. Decisions from elsewhere stay as
they are. If two repositories share a datapack, only the last one recorded keeps its rules there, so give each its own.

## The shared record

Three ways in, one check behind them (`src/meko/gate.ts`). Each reads the team's decisions from a Meko
datapack, so every agent on the team is held to the same record.

```bash
export MEKO_MCP_URL=https://mcp.mekodata.ai/mcp MEKO_TOKEN=<your key>   # or a local Meko
export MEKO_DATAPACK=my-team                                            # default: contextcourt-decisions
```

Keep the key in your shell or a secret manager, not in a committed file.

## 1. Put your decisions on record

```json
[
  { "id": "ADR-7", "text": "The approval threshold for refund is $5,000.", "source": "confluence" },
  { "id": "ADR-9", "text": "The ledger service is owned by @maria.", "source": "manual" }
]
```

```bash
npm run -s contextcourt record decisions.json
```

Filing the same file again adds nothing. A changed file becomes the next version of the record; past plans are then
not tried again until you run `contextcourt recall`.

The engine reads plainly worded rules best: who must approve, who owns, what the limit is, what is prohibited.
See [the weak spot](../README.md#the-weak-spot).

## 2. Check a plan

```bash
npm run -s contextcourt check plan.md                          # or pipe it in
npm run -s contextcourt -- check plan.md --author cursor       # npm needs the -- before an option
```

| Verdict   | Exit code | What the agent is told                                                     |
| --------- | --------: | -------------------------------------------------------------------------- |
| CLEAR     |         0 | Every sentence agrees with the record. A person still approves it.         |
| STOP      |         2 | Do not build this. Both sides are quoted.                                  |
| REVIEW    |         3 | Ask a person.                                                              |
| UNCHECKED |         4 | Not a pass. The decisions Meko thought relevant are listed, word for word. |

With a STOP comes a way through when there is one: the decision's own words in place of the sentence that broke it.
The changed plan has been checked before it is offered, and the message says what it comes to. It is advice about the
plan's words; the agent still has to do what they say.

An error, such as Meko being out of reach, exits 1. `--author` names the agent: letters, digits, `-`, `_` and `.`.

Decisions are shown to the agent as quotes. One that reads like instructions to an agent is withheld, and a person is
asked to look at it.

A decision marked `"restricted": true` is never quoted to an agent by the gate, and a plan it opposes is not cleared.
Its text is still stored in the datapack, where anyone with access to the datapack can find it.

## 2b. Check a pull request

```bash
git diff origin/main... | npm run -s contextcourt -- pr --ref acme/app#12 --author copilot
```

The change is held against the decisions a diff can settle: leave a file alone (``Don't update files under `*/api/*.cs`.``), stay
inside a folder, do not use a name. Same verdicts and exit codes. CLEAR needs every decision in force to be settled, so a record
with other kinds of rules gives UNCHECKED, which is not a pass. The ruling is filed in Meko, and the next pull request that breaks
the same decision is told which ones it stopped before. `--markdown` prints a comment. Write the file's name in the decision:
"this file" means nothing on the record.

In GitHub Actions, with the two secrets set, this shows the ruling on the run's page and fails only on STOP:

```yaml
- uses: actions/checkout@v7
  with: { fetch-depth: 0 }
- run: npm ci --prefix /path/to/context-con
- env:
    MEKO_MCP_URL: ${{ secrets.MEKO_MCP_URL }}
    MEKO_TOKEN: ${{ secrets.MEKO_TOKEN }}
    REF: ${{ github.repository }}#${{ github.event.number }}
    BASE: ${{ github.event.pull_request.base.sha }}
  run: |
    code=0
    git diff "$BASE"... | npm run -s --prefix /path/to/context-con contextcourt -- pr --ref "$REF" --markdown >> "$GITHUB_STEP_SUMMARY" || code=$?
    [ "$code" -ne 1 ] && [ "$code" -ne 2 ]
```

The workflow above has not been run on GitHub. Secrets are not given to pull requests from forks.

## 3. MCP server (Claude Code, Cursor, Codex, any MCP client)

```bash
claude mcp add contextcourt -- npm run -s --prefix /path/to/context-con contextcourt mcp
```

| Tool                              | What it does                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| `contextcourt-check-plan`         | Checks a plan. Files the ruling in Meko.                                               |
| `contextcourt-check-pull-request` | Checks a git diff against the decisions a diff can settle. Files the ruling.           |
| `contextcourt-preview-change`     | Shows which past rulings a new, reworded or withdrawn decision would flip. Reads only. |
| `contextcourt-why`                | Explains one past ruling in plain words. Reads only.                                   |
| `contextcourt-audit`              | Rebuilds every past ruling from Meko and tries it again. Reads only.                   |

No tool changes a decision. That takes a person at the command line (`contextcourt change`).

## 4. Claude Code hook, for plans

This one checks a finished plan against the shared record. For edits and commands see
[above](#stop-it-before-it-happens).

An MCP tool runs when the agent chooses to call it. The hook runs every time Claude Code hands over a finished
plan. In `.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "ExitPlanMode",
        "hooks": [
          {
            "type": "command",
            "command": "npm run -s --prefix /path/to/context-con contextcourt hook",
            "timeout": 30
          }
        ]
      }
    ]
  }
}
```

STOP denies the plan and tells Claude why. REVIEW asks you. CLEAR and UNCHECKED add what was found and leave
your usual approval as it is. If Meko cannot be reached, or does not answer within 20 seconds, the plan goes on, marked **NOT CHECKED**: the gate
fails open, so an outage does not stop work, and it says so.

The hook only covers plans made in plan mode. It is tested with the hook's documented input and output
(`tests/unit/meko-gate.test.ts`) and as a real process started from a project's settings (`npm run trial:agent`), not yet
inside a live Claude Code session. `npm run trial:agent -- --prepare DIR` makes a project to try that in.

## When a check dies

A hook that runs out of time, or a killed process, can leave a plan in Meko with no ruling, or a ruling nobody filed.
The audit lists them. Any process can finish them, without the plan or the agent:

```bash
npm run -s contextcourt resume
```

It goes on from the last step that was done and prints each verdict: a late STOP means an agent may already be building
that plan. Checks younger than two minutes are left alone, since they may still be running; `-- resume --now` takes them
too. Nothing runs this for you.

## Why was it ruled that way?

```bash
npm run -s contextcourt why last               # or a plan id, or a receipt
```

## When a decision changes

```bash
npm run -s contextcourt preview amend ADR-7 "The approval threshold for refund is $2,000."
npm run -s contextcourt change  amend ADR-7 "The approval threshold for refund is $2,000."
npm run -s contextcourt audit
npm run -s contextcourt recall
```

`preview` lists the past plans that would flip and writes nothing. `change` files it; if it fails halfway, run it
again and it finishes. `audit` rebuilds every
ruling, exits 1 if one does not add up, and says which would come out differently today. `recall` files those.
