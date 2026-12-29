<div align="center">

# ContextCourt

### Every change passes. Together they break. Find out before the release.

Several coding agents each make a change that is fine on its own. ContextCourt asks every team's own website, checks all the changes together, and shows
which ones break something, how to mend it, and in which order to release. Agents ask and explain. Code decides.

[Check a release](#check-a-release) · [Ask the court](#ask-the-court) · [Quickstart](#quickstart) · [Use it with your agent](#put-it-in-front-of-a-coding-agent) · [Measured numbers](#measured-numbers) · [What is not proven yet](#status-what-is-real-and-what-is-not-yet)

</div>

![Three changes pass alone. Together they charge customers twice](docs/open-agentic-web/release.png)

Entered in the **Open Agentic Web Challenge** · [Submission](docs/open-agentic-web/SUBMISSION.md) · [For judges](docs/open-agentic-web/JUDGES.md) ·
[How it is built](docs/open-agentic-web/ARCHITECTURE.md) · [What exists already](docs/open-agentic-web/RESEARCH.md) · [A pilot](docs/open-agentic-web/PILOT.md)

## Check a release

```bash
npm ci && npm run preview     # then open http://localhost:4173/#/app/release
```

Checkout's agent lets a payment be retried for 70 seconds. Messaging's agent lets a message wait 35. Payments' agent forgets a payment after 100. Each is fine,
and so is every pair. With all three, a repeat arrives after the first was forgotten, and the customer is charged twice.

- **The smallest group to blame**, with the sum: 100 s is kept and 115 s is needed.
- **Repairs, each checked again**, and put to the site of the team that owns the value. It answers from rules it does not show.
- **A safe order**, because a release can be fine at both ends and broken in the middle.
- **In your repository**, over branches or all open pull requests:

```bash
npx github:vsrupeshkumar/OPEN-AGENTIC release init
npx github:vsrupeshkumar/OPEN-AGENTIC release compose --base main branch-a branch-b branch-c
```

- **One rule for every region.** Write `payments.{region}.retention` once, and it holds in every folder under `deploy/`, new ones too.
- **Before anything goes wrong**, `release rehearse` makes up ordinary changes from your own settings and shows where teams can clash unseen.
- **After it went wrong**, `release history` holds old merges to today's rules: which should have been stopped, and how long each took to put right.

See all three on a made-up company with 40 regions: `node scripts/demo-fleet.mjs`

On 6,000 made-up releases answered by a separate reference, it stopped all 1,131 bad ones and none of the 4,869 good ones. Checking each change alone let 198 bad
ones through. No company uses it yet. [The manual](docs/open-agentic-web/RELEASE_CHECK.md) · [How it was measured](benchmarks/release/README.md) ·
[The open format](spec/release-1/README.md)

## Ask the court

One plan at a time: a person, or another site's agent, asks whether it breaks something that was already decided.

```bash
npm ci && npm run preview     # then open http://localhost:4173/#/app/court
```

- **Agents run in your browser**, on the challenge's reference runtime and the model you choose: a clerk, a drafting
  clerk and a registrar. You can also rule on a plan by hand, with no key and no model.
- **No agent can decide a verdict.** STOP and CLEAR rest only on words you typed. An agent's rewording can at most ask for
  a person.
- **Nothing on the record changes until you confirm it**, in a dialog that names the past rulings it would turn.
- **Rule by your own rules**, pasted one per line, and send a ruling as a link that the other browser works out again.
- **See the whole message** an agent sends to another site, with private details marked. The usual card stops at 140 characters.
- **Try a rule on what agents already did**, and see which actions you had agreed to it would have stopped.
- **Other sites can ask too.** Their agent sends a plan and their own rules, and gets a ruling and a receipt.

The network is [`context_court.hocon`](src/frontend/public/context_court.hocon). After editing it, rebuild the published files
with the challenge's `build_network.mjs`, as its first lines say.

## The same engine, in your repository

**Try it on your own repository.** No account, no key, nothing sent anywhere:

```bash
npx github:vsrupeshkumar/OPEN-AGENTIC scan
```

It reads the rules in your AGENTS.md, CLAUDE.md or Copilot instructions and shows which past changes broke each one. On Microsoft's
Aspire project, rebuilt from public data, it takes under a second:

```text
.github/copilot-instructions.md:5  Don't update files under `*/api/*.cs` … as they are generated
  Broken by 32 changes of the 1,027 since 2025-06-07 (32 by a coding agent).
```

**Stop the next one before it happens:**

```bash
npx github:vsrupeshkumar/OPEN-AGENTIC init
```

Claude Code is then held to those rules before each edit and command, and every pull request is checked too
([what it adds, and how to undo it](docs/GATE.md#0-start-with-the-rules-you-already-have)). No model is asked.

It is for hard rules: leave a file alone, use one package manager, never push to main. On 2,956 real repositories about one in five had
such a rule, but it could check only about one instruction in a hundred, and it lists the rest as not checked
([count and limits](benchmarks/rulefiles/README.md)).

**What a file cannot hold goes on the shared record.**

Claude Code, Cursor and Codex write a plan before they write code. ContextCourt checks that plan against what your
team already decided and answers **STOP**, **REVIEW**, **CLEAR** or **UNCHECKED**, quoting both sides. The decisions,
the rulings and the full trace live in one shared Meko datapack, so a plan that stopped one agent stops the next one
too.

One rule holds everywhere: **no evidence, no verified contradiction.** If the record does not say it, the court does not
claim it.

|                                       |                                                              |
| ------------------------------------- | ------------------------------------------------------------ |
| **14 / 14** same verdict              | as reading the whole record, on **73% less** context         |
| **34 / 34** rulings rebuilt           | from Meko alone, by a separate process                       |
| **57 / 57** dead checks finished      | from their traces, after being killed at every possible call |
| **0** labelled contradictions cleared | in any run or benchmark                                      |
| **1695 / 1695** unit tests            | and 61 browser tests                                         |

_Measured on a local Meko server, on plans and decisions we wrote ourselves. On loosely worded plans the engine still often
answers UNCHECKED: see [the weak spot](#the-weak-spot)._

**See it in the page:** `npm ci && npm run preview`, then open http://localhost:4173/#/app/pulls. Microsoft's Aspire project told its
coding agent in writing not to touch generated files. 32 later pull requests did, and maintainers objected on 18. The page plays
each one through the check, with five other real projects ([data and limits](benchmarks/realprs/README.md)).

**Then** http://localhost:4173/#/app/incident. A $3,000 refund would have skipped
approval because an agent followed yesterday's rule. The page shows what changed, which plans it touched, and the test that
checks the fix. It was recorded on a [stand-in server, not Meko](docs/contextcon/INCIDENT.md).

The recorded court below is built on [Meko](https://mekodata.ai), and was entered in **ContextCon 2026–27** (Meko + YugabyteDB), theme 07 _Show Your Work_ ·
[Submission](docs/contextcon/SUBMISSION.md) · [Architecture](docs/contextcon/ARCHITECTURE.md) ·
[Audit report](docs/contextcon/AUDIT_REPORT.md)

## Contents

1. [The problem](#the-problem)
2. [Watch it work](#watch-it-work)
3. [How a plan moves through the court](#how-a-plan-moves-through-the-court)
4. [How the verdict is reached](#how-the-verdict-is-reached)
5. [Quickstart](#quickstart)
6. [Put it in front of a coding agent](#put-it-in-front-of-a-coding-agent)
7. [Why was it ruled that way?](#why-was-it-ruled-that-way)
8. [When a decision changes: recall](#when-a-decision-changes-recall)
9. [When a check dies: resume](#when-a-check-dies-resume)
10. [Answers that changed over time](#answers-that-changed-over-time)
11. [Architecture](#architecture)
12. [How ContextCourt uses Meko](#how-contextcourt-uses-meko)
13. [Measured numbers](#measured-numbers)
14. [The weak spot](#the-weak-spot)
15. [Under the hood: the engine and the math](#under-the-hood-the-engine-and-the-math)
16. [Check it yourself](#check-it-yourself)
17. [Against the judging criteria](#against-the-judging-criteria)
18. [Develop and test](#develop-and-test)
19. [Status: what is real and what is not yet](#status-what-is-real-and-what-is-not-yet)
20. [Releases](#releases)

## The problem

Coding agents break team decisions they never saw. A refund threshold agreed in a meeting, an owner named in a design
doc, an approval rule from last quarter: none of it is in the agent's prompt. So the agent builds against it, and a
person finds out in review, or in production.

ContextCourt puts a check in front of the work, while changing course is still cheap:

| Without it                                            | With it                                                              |
| ----------------------------------------------------- | -------------------------------------------------------------------- |
| The agent never learns the decision exists            | The plan is held against the record before any code is written       |
| A second agent makes the same mistake next week       | The first ruling is shared, and the same plan is stopped as a repeat |
| "Why did it do that?" means digging through chat logs | One command answers in plain words, from the trace                   |
| A decision changes and nobody knows what it broke     | Recall lists the past plans that no longer hold                      |

## Watch it work

Type a plan that breaks a decision. It is stopped, with both sides quoted and a changed plan that has already been
checked. Take it, and the plan is clear. Then add a new decision, and see which past plan it breaks.

![A plan is typed, stopped, changed and cleared; then a new decision flips a past ruling](docs/images/readme/walkthrough.webp)

This is the real engine running in the page. Every plan of the recorded run is there too, with its verdict, its reason
and a replay:

![The docket: 14 plans from three coding agents, their verdicts, and why plan_02 was stopped](docs/images/readme/docket.webp)

<details>
<summary><b>On a phone</b></summary>
<br>
<img src="docs/images/readme/phone.webp" alt="The Meko Court page on a phone" width="300">
</details>

## How a plan moves through the court

![Animated: a plan goes from Claude Code to the judge, to Meko and back, is stopped, and the ruling is remembered; the same plan from Codex is then stopped as a repeat](docs/images/readme/how-a-plan-moves.svg)

Three court agents share the work, and each writes its own turns in Meko. The **clerk** puts decisions on record. The
**judge** reads the part of the record a plan touches and rules. The **auditor** signs the ruling, stores a receipt and
shares it. The same trip, call by call:

```mermaid
sequenceDiagram
  autonumber
  actor A as Coding agent
  participant J as Judge
  participant M as Meko datapack
  participant E as Engine
  participant U as Auditor
  Note over M: The clerk has already put the<br/>team's decisions on record
  A->>M: the plan, as a turn (conversation_add_message)
  J->>M: context_search with the plan's words
  M-->>J: the decisions it touches, and earlier rulings
  J->>E: the plan and those decisions
  E-->>J: verdict, both quotes, receipt
  J->>M: the ruling and its reasoning, as a turn
  alt STOP or REVIEW, not ruled before
    U->>M: remember the ruling (memory_add)
    opt STOP
      U->>M: share it with every agent (memory_promote)
    end
  end
  U->>M: store the receipt (artifact_put), sign the case
  J-->>A: STOP, REVIEW, CLEAR or UNCHECKED, and what to do
```

| Step         | Who                                | What happens                                                                                         |
| ------------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Record**   | `contextcourt-clerk`               | Each team decision goes on record word for word, with its source and the dates it holds              |
| **Submit**   | `claude-code`, `cursor` or `codex` | The plan is saved as a turn in the agent's own conversation                                          |
| **Search**   | `contextcourt-judge`               | `context_search` returns only what the plan touches, and earlier rulings                             |
| **Rule**     | `contextcourt-judge`               | The engine compares the plan with each decision, side by side                                        |
| **Remember** | `contextcourt-auditor`             | STOP and REVIEW are saved as rulings; a STOP is promoted so every agent on the datapack finds it     |
| **Prove**    | `contextcourt-auditor`             | A `pc_…` receipt is stored: a digest of the plan, the decisions read, the verdict and the conflicts  |
| **Audit**    | anyone                             | A separate process rebuilds every ruling from Meko, tries it again, and reports what does not add up |

In the recorded run this happens twice. `claude-code` is stopped on plan_01, about a merchant payout. Later `codex`,
which never saw that ruling, submits the same plan as plan_13: the judge finds the ruling in shared knowledge and answers
STOP, a repeat, with the same receipt `pc_f4e1bbced95709e5`.

Meko decides what the judge reads. The verdict comes from a deterministic engine
([`src/core/planCheck.ts`](src/core/planCheck.ts)), never from a search score or a model.

## How the verdict is reached

```mermaid
flowchart TD
  P([A plan]) --> Q1{{"Does a decision in force<br/>verifiably contradict it?"}}
  Q1 -- "yes, and the record agrees with itself" --> STOP["<b>STOP</b><br/>change the plan, or ask the owner"]
  Q1 -- no --> Q2{{"A possible conflict, or a<br/>record that disputes itself?"}}
  Q2 -- yes --> REVIEW["<b>REVIEW</b><br/>a person decides"]
  Q2 -- no --> Q3{{"Was every sentence read, and does<br/>each one state what the record states?"}}
  Q3 -- yes --> CLEAR["<b>CLEAR</b><br/>go ahead"]
  Q3 -- no --> UN["<b>UNCHECKED</b><br/>not a pass"]
  classDef stop fill:#fdecea,stroke:#c62828,color:#7f1d1d
  classDef review fill:#fff6db,stroke:#b7791f,color:#6b4500
  classDef clear fill:#eefbe0,stroke:#4d8a17,color:#2f5510
  classDef un fill:#eef0f4,stroke:#6b7280,color:#374151
  class STOP stop
  class REVIEW review
  class CLEAR clear
  class UN un
```

| Verdict       | What it means                                                                                 | What happens next                                           |
| ------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| **STOP**      | A recorded decision is contradicted. Both sides are quoted word for word                      | Change the plan. A way through is offered when one is found |
| **REVIEW**    | It may conflict: hedged wording, another scope, a superseded rule, or a record that disagrees | A person decides                                            |
| **CLEAR**     | Every sentence was read and states what the record states                                     | Go ahead                                                    |
| **UNCHECKED** | Some of the plan could not be checked                                                         | Not a pass. The agent gets the related decisions to read    |

**A way through.** With a STOP, the engine puts the decision's own words in place of the sentence that broke it and checks
the changed plan before offering it. It changes the plan's words; the agent still has to do what they say.

<p align="center"><img src="docs/images/readme/stop-and-way-through.webp" alt="A stopped plan, both sides quoted, and a way through that comes to CLEAR" width="620"></p>

## Quickstart

You need Node 22.12.0 or newer. No account is needed for this part.

```bash
git clone https://github.com/vsrupeshkumar/OPEN-AGENTIC.git && cd OPEN-AGENTIC
npm ci
npm run preview               # the pages above, at http://localhost:4173
```

Run the whole court from the command line, on an in-memory stand-in (not Meko):

```bash
npm run meko                  # 14 plans; rewrites docs/contextcon/AUDIT_REPORT.md
npm run meko:science          # 20 maths and physics answers; rewrites SCIENCE_REPORT.md
```

### On a real Meko

Local, with no account:

```bash
curl -fsSL https://mekodata.ai/install.sh | sh
meko start
export MEKO_MCP_URL=http://127.0.0.1:7777/mcp MEKO_TOKEN=$(meko token)
npm run meko:check            # read-only: does this Meko take every call the court makes?
npm run meko                  # the court, live
npm run meko:audit            # a new process rebuilds every ruling from Meko
```

On Meko Cloud, [create a free account](https://cloud.mekodata.ai/signup), make a key under Settings > API Keys, and
change only the first line:

```bash
export MEKO_MCP_URL=https://mcp.mekodata.ai/mcp MEKO_TOKEN=<your Meko key>
```

<details>
<summary><b>What a run writes, and what it costs on the free plan</b></summary>

- `npm run meko` writes `docs/contextcon/AUDIT_REPORT.md` and `run.json`; `npm run meko:science` writes
  `SCIENCE_REPORT.md` and `science-run.json`. The page shows those files.
- A run exits non-zero if a labelled contradiction is cleared or a decision does not replay to the same receipt.
- `MEKO_DATAPACK` names the datapack (defaults: `contextcourt-decisions` and `contextcourt-science`). Running again on
  the same one is safe: nothing is stored twice, and every earlier STOP or REVIEW is recognized as a repeat.
- Meko's free plan is a one-time allowance of 1,000 conversation turns and 1,000 searches. A run sends 43 turns and 14
  searches, so plan on about 20 runs, keep one datapack name, and run `npm run meko:check` first.

</details>

## Put it in front of a coding agent

```mermaid
flowchart LR
  subgraph Ways in
    CLI["Command line<br/>contextcourt check"]
    MCP["MCP server<br/>Cursor, Codex, any client"]
    HOOK["Claude Code hook<br/>when a plan is handed over"]
  end
  CLI & MCP & HOOK --> G["The gate"]
  G <--> M[("Meko datapack")]
  G -- STOP --> D["Plan denied, with the reason<br/>and a way through"]
  G -- REVIEW --> H["You are asked"]
  G -- "CLEAR or UNCHECKED" --> N["Told what was found,<br/>your usual approval stays"]
  G -. "no answer in 20 s" .-> O["Goes on, marked<br/>NOT CHECKED"]
```

With `MEKO_MCP_URL` and `MEKO_TOKEN` set:

```bash
npm run -s contextcourt record decisions.json   # [{ "id": "ADR-7", "text": "...", "source": "manual" }]
npm run -s contextcourt check plan.md           # exit code: 0 CLEAR, 2 STOP, 3 REVIEW, 4 UNCHECKED
claude mcp add contextcourt -- npm run -s contextcourt mcp
```

What the agent gets back (real output, local Meko):

```text
ContextCourt: STOP. Do not build this. Change the plan, or ask whoever owns the decision to change it.
- The plan says "The approval threshold for refund is $25,000." but decision DEC-102 says "The approval threshold for refund is $5,000.".
A way through, checked: do what DEC-102 says ("The approval threshold for refund is $5,000.") instead of "The approval threshold for refund is $25,000.", and the plan comes to CLEAR.
Receipt pc_5119c4bd53f8e2d1.
```

The hook can stop a plan; it never approves one. If Meko is out of reach, work goes on and the plan is marked NOT
CHECKED. Setup for all three: [docs/GATE.md](docs/GATE.md).

## Why was it ruled that way?

One command answers from Meko alone, and tries the ruling again while it is at it:

```text
$ npm run -s contextcourt why last
plan_dbcff3a67751: STOP, the plan was stopped before any work started.

1. The plan. claude-code planned: "The approval threshold for refund is $25,000."
2. The evidence. The judge read 3 of the 3 decisions on record: DEC-101, DEC-102, DEC-103.
3. The rule. DEC-102 says "The approval threshold for refund is $5,000." The plan says "The approval threshold for refund is $25,000."
4. The outcome. Stop: this plan contradicts 1 recorded decision. Both sides are quoted below.
5. What would change it. Without DEC-102, the same plan comes to UNCHECKED.
   A way through, checked: do what DEC-102 says ("The approval threshold for refund is $5,000.") instead of "The approval threshold for refund is $25,000.", and the plan comes to CLEAR.

Trace: claude-code -> contextcourt-judge -> contextcourt-auditor.
Cost: 0.1 s; about 49 tokens read, 49 for the whole record; no model was called.
Checked: tried again from Meko just now, with the same verdict and the same receipt (pc_5119c4bd53f8e2d1).
```

On the page, the same answer for a plan of the recorded run: the conflict, what would change it, and all six steps of the
trace.

<p align="center"><img src="docs/images/readme/why.webp" alt="Why plan_02 was stopped: both sides, what would change it, and the six-step trace" width="520"></p>

## When a decision changes: recall

A plan can pass because nothing was on record. No trace of that ruling names a decision written a month later, so
searching the traces for it finds nothing. Recall tries every past plan again on what it read **plus everything that
changed since**:

```mermaid
flowchart TD
  C["A decision is added,<br/>reworded or withdrawn"] --> V["The clerk files a new<br/>version of the record"]
  V --> T["Every past plan is tried again:<br/>what it read + what changed"]
  T --> Q{{"Same verdict?"}}
  Q -- yes --> K["The ruling stands"]
  Q -- no --> W{{"Weaker than before?"}}
  W -- no --> F["New ruling filed, with the<br/>decision that flipped it"]
  W -- yes --> A["Held against every<br/>decision in force first"] --> F
  F --> N["If a shared STOP no longer holds,<br/>a recall notice is put beside it"]
```

<p align="center"><img src="docs/images/readme/recall.webp" alt="Adding a decision flips plan_12 from NOT CHECKED to STOP" width="620"></p>

```text
$ npm run -s contextcourt preview add DEC-140 "loyalty points migration must be additionally approved by the controller."
14 past rulings tried again; 1 would flip. 0 of them had read a changed decision; 1 had not, because it was not there.
- plan_12 (codex): UNCHECKED -> STOP, because of DEC-140. ...
```

`preview` writes nothing; `change` files it. Withdrawing one rule never lifts a STOP that another rule still needs. A
decision that starts or ends by its own date counts as changed. Meko's promotion is one-way, so the recall notice is how
the next agent learns that a shared STOP is out of date. `tests/unit/meko-retrial.test.ts` compares recall with a full
re-run of the court for every decision on the record, removed and added.

## When a check dies: resume

A hook can run out of time and a process can be killed, leaving a plan with no ruling, or a ruling nobody filed.
Everything needed to finish is in the trace, so any process can do it, without the plan or the agent:

```mermaid
stateDiagram-v2
  [*] --> Submitted: the plan is saved
  Submitted --> Ruled: the judge rules
  Ruled --> Filed: the auditor signs
  Filed --> [*]
  Submitted --> DiedEarly: killed
  Ruled --> DiedLate: killed
  DiedEarly --> Ruled: resume rules on it now
  DiedLate --> Filed: resume rebuilds it, the receipt must match
  DiedEarly: Plan with no ruling
  DiedLate: Ruling nobody filed
```

Here a check was killed 0.7 seconds in (real output, local Meko, shortened):

```text
$ npm run -s contextcourt audit
! plan plan_598110f79bae was submitted but never ruled on
Some checks died before they were done. To finish them: contextcourt resume

$ npm run -s contextcourt -- resume --now
plan_598110f79bae (codex), submitted when it died: STOP. The plan says "The ledger service is owned by @bob." but decision DEC-103 says "The ledger service is owned by @maria.". ...
1 finished.
```

`npm run bench:recovery` kills a check at every call it makes, before and after the reply. Nothing resumes on its own: you
run the command, or schedule it. Without `--now` it leaves checks younger than two minutes alone, since they may still be
running.

## Answers that changed over time

`npm run meko:science` puts a dated, cited record of real maths and physics answers into a second
datapack: the Planck constant from the CODATA 1986 set to the exact 2019 value, the SI definitions of
the kilogram and metre, Pluto, the count of known Mersenne primes, Fermat's Last Theorem, the four
colour theorem, the Poincaré and abc conjectures, the continuum and Riemann hypotheses.

<p align="center"><img src="docs/images/readme/history.webp" alt="The Planck constant answer: stopped, then clear from 2015 to 2019, then stopped again" width="520"></p>

Each agent answer is ruled against the record **in force on the run date**, and every ruling carries
its **history**: the verdict the same answer would have got in each earlier era, with the citation that
decided it. Values are compared at the precision they were stated in, so `6.626e-34 J s` agrees with the
exact value in every era, while the CODATA 2014 value `6.626070040e-34 J s` was CLEAR from 2015-06-25 to
2019-05-20 and is STOP now:

| From       | Until      | Verdict for "6.626070040e-34 J s" | On record                                   |
| ---------- | ---------- | --------------------------------- | ------------------------------------------- |
| 2011-06-02 | 2015-06-25 | STOP                              | 6.62606957e-34 J s (CODATA 2010 set)        |
| 2015-06-25 | 2019-05-20 | CLEAR                             | 6.626070040e-34 J s (CODATA 2014 set)       |
| 2019-05-20 | now        | STOP                              | 6.62607015e-34 J s, exact (26th CGPM, 2018) |

The full tables, one per answer, are in [docs/contextcon/SCIENCE_REPORT.md](docs/contextcon/SCIENCE_REPORT.md);
the Meko Court view draws them as timelines. A disputed record is shown as disputed: since March 2021 the
record holds both "the abc conjecture is open" and Mochizuki's claimed proof, so "the abc conjecture was
proved" is REVIEW, not CLEAR.

## Architecture

```mermaid
flowchart LR
  AG["<b>Coding agents</b><br/>claude-code, cursor, codex"]
  CL["<b>Clerk</b><br/>puts decisions on record"]
  JU["<b>Judge</b><br/>searches and rules"]
  EN["<b>Engine</b> (src/core)<br/>plan check, receipt"]
  AU["<b>Auditor</b><br/>signs, stores, shares"]
  subgraph MK["Meko datapack"]
    direction TB
    CONV[("Conversations<br/>every turn")]
    MEM[("Memory<br/>decisions, rulings")]
    KB[("Knowledge base<br/>shared STOP rulings")]
    ART[("Artifacts<br/>record versions, receipts")]
  end
  LATER["<b>Later, from Meko alone</b><br/>audit, why, resume, recall"]
  AG -- plan --> CONV
  CL -- memory_add --> MEM
  CL -- artifact_put --> ART
  JU <-- context_search --> MEM
  JU <-- context_search --> KB
  JU -- ruling and reasoning --> CONV
  JU <--> EN
  AU -- memory_add --> MEM
  AU -- memory_promote --> KB
  AU -- artifact_put --> ART
  MK -. read .-> LATER
```

| Layer              | Where                                 | What it is                                                                                                                      |
| ------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Meko court         | `src/meko/court.ts`                   | The clerk, judge and auditor; as-of-date rulings, ruling history, `replayDecision`                                              |
| Record             | `src/meko/clerk.ts`, `record.ts`      | Numbered versions of the record; `change` ends a decision and starts a new one, it never edits one                              |
| Cold audit         | `src/meko/docket.ts`                  | Rebuilds every ruling from a datapack id alone, and only reads                                                                  |
| Recall             | `src/meko/retrial.ts`, `retry.ts`     | Tries past plans again on what they read plus everything that changed since                                                     |
| Filing             | `src/meko/auditor.ts`                 | The auditor's half of a check, shared by live and resumed ones                                                                  |
| Resume             | `src/meko/resume.ts`                  | Finds the checks that died and finishes them from the last step done                                                            |
| Why                | `src/meko/why.ts`                     | One ruling in plain words, from the audit                                                                                       |
| Way through        | `src/core/wayThrough.ts`              | Swaps in the decision's words and checks the changed plan                                                                       |
| Gate               | `src/meko/gate.ts`, `mcpServer.ts`    | One plan checked from the command line, a Claude Code hook or any MCP client                                                    |
| MCP client         | `src/meko/client.ts`                  | Dependency-free Streamable HTTP client: `initialize`, `notifications/initialized`, session id, one fresh handshake on expiry    |
| In-memory stand-in | `src/meko/inMemory.ts`                | Answers with Meko's documented reply shapes and refuses what Meko refuses; searches by keyword overlap, a floor for Meko        |
| Preflight          | `src/meko/preflight.ts`, `meko:check` | Compares every call the court makes with Meko's live `tools/list` schemas before anything is written                            |
| Report             | `src/meko/report.ts`                  | The audit report and science report, generated only from the run's trace data                                                   |
| Decision engine    | `src/core/`                           | Normalizer, contradiction detectors, plan check, conditions and quantities, science vocabulary, receipts, digest-chained ledger |
| Security           | `src/security/`                       | Injection sanitizer and PII redaction: a plan is screened before it is checked, and its text is never treated as instructions   |
| UI                 | `src/frontend/`                       | React + Vite; the Meko Court view, the self-check and the plan-check sandbox, all running the real engine in the browser        |

The full diagram, with the trace and replay path step by step:
[docs/contextcon/ARCHITECTURE.md](docs/contextcon/ARCHITECTURE.md).

## How ContextCourt uses Meko

| Meko feature                 | How ContextCourt uses it                                                                                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Datapacks**                | One governed workspace for the record, rulings and traces, found by name or made once (`datapack_list`, `datapack_create`); a second one for the science record |
| **`memory_add`**             | Each decision on record, verbatim, with source and freshness, added once per record; each STOP or REVIEW saved as a ruling                                      |
| **`memory_promote`**         | A STOP ruling moves into the datapack's knowledge base and collective memory, so every agent's search finds it. One-way, as a ruling should be                  |
| **`context_search`**         | The judge reads only the slice the plan touches, and earlier rulings, from memory and the knowledge base in one call                                            |
| **Conversations**            | One per agent and purpose: each coding agent's plans, each plan check, each audit; reconnected by `session_id` on a re-run, every turn with a `seed`            |
| **Artifacts**                | The record's manifest and every `pc_` receipt as JSON (`artifact_put`, `artifact_get`), named by content and fetchable whole                                    |
| **Decision traces**          | Each judge turn carries its reasoning (what it searched, what it read, why it ruled), its plan as actions, and receipt, decision and memory ids, tokens         |
| **Audit from Meko alone**    | `conversation_list`, `conversation_get`, `artifact_get`, `memory_get_by_id` and `memory_get_all` rebuild every ruling in a separate process                     |
| **`memory_update`**          | When a decision ends, its memory says so in place, so a search no longer returns it as current                                                                  |
| **Many agents, one context** | Six agents (three of them coding agents) read and write the same datapack                                                                                       |

Two rules keep the shared memory honest:

- **Provenance.** Only the clerk's memories count as decisions and only the auditor's as rulings. A
  memory from any other agent carrying a decision or ruling tag is ignored and counted in the report.
- **A plan is never a fact.** Meko extracts facts from saved user turns, so a coding agent's plan is
  saved as the agent's answer, not as the user's words. A plan about to be stopped never becomes a fact.

One limit to know: Meko's `agent_id` is a label the caller sends. Anyone holding the datapack's key could
write as any of the three court agents. A judge's turn that was edited or is gone, and a shared ruling that is
gone, show up, because the auditor signs for the judge's turn. It does not catch a forger who holds the key and
rewrites both.

## Measured numbers

From `npm run meko` on a **local Meko server** (Meko's own search; it stores in SQLite, while Meko Cloud
runs on YugabyteDB) with the fictional Northwind record: 31 decisions and 14 plans, all written by us. Source:
[docs/contextcon/AUDIT_REPORT.md](docs/contextcon/AUDIT_REPORT.md).

| Measure                                              | Northwind                                 | Science (36 dated decisions, 20 answers)            |
| ---------------------------------------------------- | ----------------------------------------- | --------------------------------------------------- |
| Verdicts                                             | STOP 9 · REVIEW 1 · CLEAR 3 · UNCHECKED 1 | STOP 10 · REVIEW 1 · CLEAR 9 · UNCHECKED 0          |
| Tokens the judge read vs stuffing the whole record   | 1,768 vs 6,581 (73.1% fewer)              | 2,957 vs 9,123 (67.6% fewer)                        |
| Same verdict as reading the whole record             | 14 / 14                                   | 20 / 20                                             |
| Matches the reviewer's answer                        | 13 / 14 (the miss is a REVIEW)            | 19 / 20 (the miss, the abc conjecture, is a REVIEW) |
| Labelled contradictions let through as CLEAR         | 0                                         | 0                                                   |
| Rulings remembered / promoted to shared knowledge    | 8 / 7                                     | 11 / 10                                             |
| Repeats recognized from another agent's ruling       | 2 / 2                                     | none in this set                                    |
| Rulings rebuilt from Meko alone, in a second process | 14 / 14                                   | 20 / 20                                             |
| Killed checks finished from the trace                | 57 / 57, over 113 ways to die             | not run                                             |

Tokens are estimated at 4 characters each, the same rule for both arms, and count only the context the judge
is given. The judge is a deterministic engine, so no model tokens are spent or saved by the check itself.

### On real pull requests

From 79,454 review comments on pull requests by coding agents ([AIDev](https://huggingface.co/datasets/hao-li/AIDev), CC BY 4.0).
On the half of the repositories the checker was not tuned on:

| Measure                                                          | Result |
| ---------------------------------------------------------------- | ------ |
| Checks of a maintainer's rule on a later pull request            | 5,408  |
| Distinct pull requests stopped                                   | 104    |
| of those, a maintainer objected on that same file                | 26     |
| Times a maintainer had to say the rule again, and it was stopped | 8 of 8 |

That study used three kinds of rule, which 94 of the comments state. The other 78 stops had no objection on file, so this is not a
precision figure ([method and limits](benchmarks/realprs/README.md)). `npm run demo:prs` replays six projects.

## The weak spot

The engine reads plain rules: who approves, who owns, what the limit is, what is prohibited. People and agents
often write otherwise. `npm run bench:natural` runs plans and decisions worded naturally, written by a language
model asked to break the engine:

| Set                             | Plans           | STOP | REVIEW | CLEAR | UNCHECKED |
| ------------------------------- | --------------- | ---: | -----: | ----: | --------: |
| natural                         | in conflict     |   22 |      2 |     0 |        16 |
| natural                         | not in conflict |    0 |      4 |     0 |       116 |
| natural, plus one true sentence | in conflict     |   22 |      2 |     0 |        16 |
| natural, plus one true sentence | not in conflict |    0 |      4 |     0 |       116 |
| targeted                        | in conflict     |   10 |      1 |     0 |         7 |
| targeted                        | not in conflict |    0 |      9 |     3 |        10 |
| holdout                         | in conflict     |    9 |      0 |     0 |         7 |
| holdout                         | not in conflict |    0 |      4 |     5 |         3 |

It stops 22 of the 40 natural conflicts (5 before 0.18) and clears none. These sets were in view while the engine was
improved. On new text by the same author, before any tuning, it stopped 5 of 10, with 1 wrong STOP in 50 that has since been fixed
([evaluation](docs/contextcon/EVALUATION.md)). It also clears few harmless plans: a sentence that says anything
the decision does not mention is not cleared, whatever words it uses. So UNCHECKED is not a dead end: the gate hands the coding
agent the decisions Meko thought relevant, word for word, to read before it builds. It says plainly that this
is not a pass.

## Under the hood: the engine and the math

The judge runs the same plan check as the rest of ContextCourt: every claim in a plan is checked against
the record it is given.

- A plan is never stopped on a decision the record itself disputes; that is REVIEW.
- A claim only follows a decision whose range covers it: "below \$500" follows "below \$1,000"; "above
  \$10,000" does not, and a stopped claim is never listed as followed.
- The plan is screened for injected instructions and personal data before it is checked, and every
  result carries a receipt (`pc_…`) over the plan, the record and the verdict.
- Coding agents get the same check through the [MCP server and hook](docs/GATE.md): stop on STOP, never read
  REVIEW or UNCHECKED as a pass.

`npm run bench:plan` runs the production path on 260 labelled scenarios and a 24-scenario unseen probe,
beside two approach-class baselines tuned on the dev split:

|                                              | plan check                    | keyword negation      | similarity + polarity |
| -------------------------------------------- | ----------------------------- | --------------------- | --------------------- |
| STOP precision (dev / held-out / unseen)     | **1.000 / 1.000 / 1.000**     | 0.769 / 0.769 / 0.700 | 0.800 / 0.800 / 0.643 |
| Provable contradictions stopped              | **130 / 130**; unseen 10 / 12 | 90 / 130; 7 / 12      | 110 / 130; 9 / 12     |
| Contradictions cleared, all splits           | **0**                         | 55                    | 33                    |
| Plans with nothing to check against, cleared | **0**                         | 20                    | 20                    |
| Consistent plans cleared (dev)               | 0.444                         | 0.667                 | 0.667                 |

The baselines clear more consistent plans because they clear everything they do not flag; the plan check
leaves the rest UNCHECKED or sends them to a person, and never stops them. Synthetic, author-generated
scenarios, worded the way the engine reads best (compare [the weak spot](#the-weak-spot)); approach classes, not
vendor products. Full table:
[benchmarks/PLAN_CHECK_RESULTS.md](benchmarks/PLAN_CHECK_RESULTS.md), gated in CI by
`tests/unit/plan-check-gate.test.ts`.

The contradiction detectors underneath are measured on their own benchmark (`npm run bench`, 260
scenarios): precision **1.000**, recall **0.867**, F1 **0.929**, false-positive rate **0.000**. CI fails
the build on any false verified contradiction (`tests/unit/benchmark-gate.test.ts`); details in
[benchmarks/RESULTS.md](benchmarks/RESULTS.md).

<details>
<summary><b>How it decides: the math</b></summary>

Every number below is the one in the code (`src/core/`), not a description of it.

**A verified contradiction is a conjunction of gates.** For two claims $a$ and $b$ backed by evidence
records $e_a$ and $e_b$:

```math
\begin{aligned}
\text{VERIFIED}(a,b) \iff\;
& \underbrace{e_a, e_b \text{ exist}}_{\text{availability}}
\;\wedge\; \underbrace{\neg\,\text{restricted}(e_a, e_b)}_{\text{permission}}
\;\wedge\; \underbrace{\neg\,\text{stale}(e_a, e_b)}_{\text{temporal}} \\
\wedge\; & \underbrace{\neg\,\text{superseded}(a, b)}_{\text{supersession}}
\;\wedge\; \underbrace{\text{explicit}(a) \wedge \text{explicit}(b)}_{\text{claims}}
\;\wedge\; \underbrace{\text{subj}(a) = \text{subj}(b)}_{\text{scope}} \\
\wedge\; & \underbrace{C_a \cap C_b \neq \varnothing}_{\text{conditions}}
\;\wedge\; \underbrace{e_a \neq e_b}_{\text{two sides}}
\end{aligned}
```

A failed gate can only **downgrade** the verdict, never upgrade it (`src/core/contradiction.ts`).
Each claim carries an amount interval $C$: for "transfers above \$10,000 need approval" and "transfers
below \$1,000 do not", $C_a \cap C_b = \varnothing$, so the two are consistent (`src/core/conditions.ts`).

**A decision is read only while it is in force.** The judge rules as of a date $t$; a decision with
validity $[v_{from}, v_{to})$ is read iff $v_{from} \le t < v_{to}$. The history re-runs the check once
per era between consecutive validity boundaries (`src/meko/court.ts`).

**A receipt is a digest, and replay compares digests.**

```math
\text{receipt} = \texttt{pc\_} \Vert \operatorname{SHA\text{-}256}\big(\operatorname{JSON}\{\delta_{\text{plan}},\ \operatorname{sort}(\delta_{\text{record}}),\ \text{verdict},\ \text{conflicts}\}\big)_{[0,16)},
\qquad \text{replay holds} \iff \text{receipt}' = \text{receipt} \wedge \text{no traced id missing}
```

The replay re-reads the decisions by the ids the trace recorded, applies the same as-of filter, and
re-runs the check (`replayDecision` in `src/meko/caseFile.ts`, `planCheckReceipt` in `src/core/planCheck.ts`).

**The audit ledger is a hash chain.** $\delta_i = \operatorname{SHA\text{-}256}(\operatorname{JSON}(E_{i-1}))$,
valid iff every event's preceding digest equals $\delta_i$; editing any stored event breaks every link
after it (`src/audit/auditLog.ts`).

</details>

## Check it yourself

`#/verify` in the page, no sign-in. One button runs 12 claims through the real engine in your tab, and one of them waits
for your decision. **Download report** saves the results as JSON. Covered by `self-check.test.ts` and
`e2e/verify.spec.ts`.

![The self-check after a run: 12 of 12 claims held](docs/images/readme/verify.webp)

## Against the judging criteria

| Criterion                    | Where to look                                                                                                                                                                                               |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Technological implementation | Three agents, six site actions, a two-way partner link, and a rule that a model's words can never pass or stop a plan ([how](docs/open-agentic-web/SUBMISSION.md#what-is-different-agents-read-code-rules)) |
| Design                       | One page where the chat, the docket and the record are the same court, and which works with no key                                                                                                          |
| Potential impact             | Any site can ask it, and [one file](docs/open-agentic-web/COURT_GATE.md) holds another site's agent to its own rules                                                                                        |
| Quality of the idea          | A court between agents: a ruling with both sides quoted, a way through, and recall when a decision changes                                                                                                  |

For ContextCon, theme 07's expected outcomes: a multi-agent system that makes real decisions (14 plan checks by six
agents per run); traces for 10 or more decisions (14 per run); an "explain this decision" walkthrough
for a non-technical reader (every decision in the report); an audit report generated from trace data
(`AUDIT_REPORT.md`, rewritten by every run); replaying from a trace (every decision, every run); resuming a failed
check from its trace (`npm run bench:recovery`, 57 of 57 on a live local Meko).

## Develop and test

Requirements: Node 22.12.0 or newer. (`.nvmrc` pins the version CI uses.)

```bash
npm ci
npm run meko && npm run meko:science      # the court, no account
npm run preview                           # the UI at http://localhost:4173
```

```bash
npm run typecheck && npm run lint && npm run format:check
npm test                                  # unit tests, including the benchmark and plan-check gates
npm run e2e                               # Playwright, in the browser
npm run bench && npm run bench:plan       # the detection and plan-check benchmarks
```

| Check                 | Result                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------- |
| Unit tests            | **1695 / 1695** (121 files) · coverage thresholds in CI                                                     |
| Browser               | 61 Playwright tests in CI, 0 page errors                                                                    |
| Meko court            | `tests/unit/meko-court.test.ts`, `tests/unit/meko-preflight.test.ts`: stand-in, re-runs, provenance, replay |
| Plan check, 284 plans | STOP precision 1.000 on every split; 0 contradictions cleared                                               |
| Supply chain          | `npm audit`: 0 high or critical                                                                             |

**Five-minute check:** `npm ci && npm test && npm run meko && npm run preview` gives
1695 / 1695 tests including the benchmark gates, a fresh audit report, and the clickable UI.

<details>
<summary><b>Where things are</b></summary>

| Folder             | What is in it                                                              |
| ------------------ | -------------------------------------------------------------------------- |
| `src/core/`        | The engine: reading sentences, comparing claims, plan check, receipts      |
| `src/scan/`        | `scan` and `guard`: a repository's own rules, held against its own history |
| `src/meko/`        | The court on Meko: clerk, judge, auditor, gate, audit, resume, why, recall |
| `src/frontend/`    | The pages, running the same engine in the browser                          |
| `src/security/`    | Injection screening and personal-data redaction                            |
| `scripts/`         | The commands; `scripts/readme-shots.mjs` retakes the pictures here         |
| `benchmarks/`      | The benchmarks and their results                                           |
| `docs/contextcon/` | Architecture, submission, reports, reader test, demo script                |
| `tests/`, `e2e/`   | Unit and browser tests                                                     |

</details>

## Status: what is real and what is not yet

| Claim                                     | Status                                                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| The plan check engine                     | The production engine. Strong on plainly worded rules, weak on loose wording ([measured](#the-weak-spot))                            |
| The court, audit, recall and gate on Meko | Run live against a **local Meko server** on 0.17, not since; all 34 recorded rulings replay the same on 0.19                         |
| The refund incident                       | Run on a **stand-in server, not Meko**, in separate processes ([INCIDENT.md](docs/contextcon/INCIDENT.md))                           |
| Meko Cloud                                | **Not run yet**: it needs an account key. `npm run meko:check` compares every call with the live schemas first                       |
| The Claude Code hook                      | Run as Claude Code runs it, on events we wrote (`npm run trial:agent`); not yet inside a live session                                |
| Whether it makes coding agents better     | **Not measured.** The projects in the pull request study ran without it                                                              |
| `scan` and `guard`                        | Tested on real git repositories made by the tests, and on Aspire's history rebuilt from a dataset; no outside user yet               |
| The hook on edits and commands            | Run as a process on the events Claude Code documents; not yet inside a live session. How often its stops are right: **not measured** |
| What the reader takes for a rule          | 192 of 200 right on unseen files, **judged by the AI that wrote it** ([method](benchmarks/rulefiles/README.md))                      |
| The pull request check                    | Measured on real pull requests after the fact; run through Meko's protocol on a **stand-in** only                                    |
| The two-minute reader test                | **Nobody has taken it yet.** It is ready in [READER_TEST.md](docs/contextcon/READER_TEST.md)                                         |
| The plans, decisions and labels           | Fictional and written by us, except the pull request study                                                                           |

## Releases

Current: **v0.24.0**. Every release and what changed: [`CHANGELOG.md`](CHANGELOG.md).

| Version | Date       | Headline                                                                              |
| ------- | ---------- | ------------------------------------------------------------------------------------- |
| 0.24.0  | 2026-12-29 | One rule for every region, clashes shown before they happen, and old merges replayed   |
| 0.23.0  | 2026-12-24 | Check a release: changes that are each fine, held together, with repairs and an order  |
| 0.22.0  | 2026-12-24 | An open agentic site: the court agents ask before they act                            |
| 0.21.0  | 2026-12-24 | `init`: hold Claude Code to your written rules before each edit and command           |
| 0.20.0  | 2026-12-24 | `scan` and a GitHub Action: hold any repository to the rules it already wrote         |
| 0.19.0  | 2026-12-24 | Real pull requests, checked against what maintainers had already said                 |
| 0.18.0  | 2026-12-23 | One rule change followed through: plans, reasons and code                             |
| 0.17.0  | 2026-12-23 | Finish dead checks from the trace, `why` in plain words, a checked way through a STOP |
| 0.16.0  | 2026-12-23 | Recall, a cold audit from Meko alone, and a real gate for agents                      |
| 0.15.0  | 2026-12-23 | Maths and physics: dated, cited answers with ruling history                           |
| 0.14.0  | 2026-12-15 | ContextCon: the record, rulings and traces on Meko                                    |
| 0.13.0  | 2026-12-11 | Plan check: a plan checked against the record before work                             |
| 0.12.0  | 2026-12-09 | Conflicts: findings grouped by disagreement                                           |
| 0.11.0  | 2026-12-09 | Large records: 11–68× faster analysis                                                 |
| 0.10.0  | 2026-12-09 | Close the loop: rulings, evidence-bound approval, re-hearing                          |
| 0.9.0   | 2026-12-05 | Landing → sign-in → dashboard; Check it yourself; hosted demo                         |
| 0.8.0   | 2026-12-05 | People web, Contrast lens, command palette                                            |
| 0.7.0   | 2026-12-05 | Live layer, design-system look, short copy, icons                                     |
| 0.6.0   | 2026-12-04 | Context Relay: sealed Context Passports                                               |
| 0.5.0   | 2026-12-03 | Proofs, the operating loop, hardening                                                 |
| 0.4.0   | 2026-12-03 | Decision Labs                                                                         |
| 0.3.0   | 2026-12-03 | Five detectors, landing page and film, cross-source evidence                          |
| 0.2.0   | 2026-10-31 | Human approval loop, read-back verification, browser sandbox                          |
| 0.1.0   | 2026-10-28 | Engine, adapters, audit ledger, benchmark                                             |

To cut a release: bump the version (`npm version minor --no-git-tag-version`), add its section at the
top of `CHANGELOG.md`, commit, then tag and push the tag (`git tag -a vX.Y.Z -m vX.Y.Z`). The
[release workflow](.github/workflows/release.yml) checks that the tag, `package.json`, the lockfile and
the changelog agree, runs the checks, and publishes the release with the built site attached.
`npm run release:notes -- vX.Y.Z` prints the notes locally.

## License

MIT: see [LICENSE](LICENSE).
