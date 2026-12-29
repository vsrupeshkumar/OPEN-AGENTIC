# Changelog

Every release of ContextCourt. Versions follow [Semantic Versioning](https://semver.org/);
while the major version is 0, a minor release adds features and may change behaviour.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

The newest section must match `package.json`; `tests/unit/release.test.ts` checks it, and
`.github/workflows/release.yml` publishes a GitHub Release when a `vX.Y.Z` tag is pushed.

## [0.24.0] - 2026-12-29

### Added

- **One rule for every region, shop or cluster.** `each` in the release file names them, or says which folders to find them in. One definition then
  becomes a value and a rule for each. A branch that adds a region is held to the rules with it. The answer tells the same break once, and offers one
  amount for all of them where one works.
- **`release rehearse`**: ordinary releases made up from your own values, to show which rules teams can break together without any of them seeing it, and
  how much room each rule has left. Agents, here and on other sites, can ask for it as `rehearse_release`.
- **`release history`**: today's rules over what was merged before. It names the merges that broke one, those where both sides had been fine until they
  met, and how long each took to put right.
- `node scripts/demo-fleet.mjs` makes a repository with 40 regions and runs all three on it.

### Changed

- One change may set 10,000 values. It was 200.
- Files are read through one Git process and not one for each, which makes large repositories much faster to check.

## [0.23.0] - 2026-12-24

### Added

- **Check a release**: changes by several agents, each fine alone, held against every team's rules together. It names the smallest group that breaks a
  rule, offers repairs that are each checked again, and finds a safe order. No model takes part in a verdict.
- **Three agentic team sites** answer through the bridge of their own networks: what they share, and whether they could live with a repair. The page shows
  everything that crossed. A site that does not answer makes the result UNCHECKED.
- **Two worked cases that run**: a payment system that charges twice, and an API field that a third program still reads.
- **`contextcourt release`**: init, inspect, check, compose, explain, repair, plan, draft, verify and replay, with values read from JSON, YAML and text in Git.
- **The Action can hold every open pull request together** with `release: "true"`, and stops only for a clash the pull request has a part in.
- **A release clerk** in the agent network, which asks the team sites and explains the answer.
- **`release/1` and `release-exchange/1`**: open formats with schemas and 76 worked cases for a checker in any language.
- **Policy sentences read into draft rules**, with a question back when one could mean two things. A draft can ask for a person and never stop a release.
- `contextcourt-release.js` and `team-site.js`: the engine, and what makes a page answer other sites, as one file each.
- Benchmarks with raw results, judged by a separate reference.

### Fixed

- The glass behind the floating bar was lost in the built site, so text underneath showed through it.
- Links to the challenge led to a page that does not exist.
- Found by an independent review of the release check before it was released: a pull request passed when it made a broken rule worse, when its
  clash was one of many, when the release file pointed at the wrong place, or when its own unknown was hidden by somebody else's clash. Settings
  given twice were chosen between, a site's refusal did not count, `3.9` passed for later than `3.10`, a slow pattern hung the check, and
  some policy sentences were read the wrong way round. Each has a test now.

## [0.22.0] - 2026-12-24

### Added

- **Ask the court**: a public page where people and agents have a plan ruled on. Three agents run in the browser on the Agentic Web reference
  runtime, with the visitor's own model and key. A plan can also be ruled on by hand, with no key.
- **An agent's words cannot pass or stop a plan.** Only what the visitor or the calling site wrote can. A rewording can at most ask for a person.
- **Other sites can ask**: a bridge that rules on a caller's plan under the caller's own rules, and keeps nothing.
- **`court-gate.js`**: one file that holds another agentic site's irreversible actions to that site's rules.
- The network can ask a partner site, Already Decided, after the visitor agrees.
- **Your own rules**: paste up to 40 and rule by them instead of the sample record. The page names those it cannot read.
- **A link to a ruling**: the browser that opens it works the ruling out again and compares receipts.
- **The whole message to another site**: the consent card no longer stops at 140 characters, marks what looks private, and asks again after
  "Always allow" when something private turns up. `borderCheck` does the same on any site with the reference runtime.
- **Try a rule on what agents already did**: which actions it would have stopped, and which of those a person had agreed to.
- `demo/shop.html`: a made-up shop that holds its agent's orders to rules you can change, checks its messages and keeps a journal.

### Changed

- The site and README are about the Open Agentic Web Challenge. The recorded Meko court is under "Past rulings".
- Commands and links use the repository's new name.

## [0.21.0] - 2026-12-24

### Added

- **`contextcourt init`**: adds a Claude Code hook and a pull request workflow to a repository. It writes over nothing and commits nothing.
- **The hook checks each edit and command** against the rules as committed, before it happens. It quotes the rule it stops on. No account or
  network, and a failure never stops the session.
- **Seven more kinds of rule**: never commit a file, one package manager, commit message form, no AI credit lines, sign-off, commands not to run,
  and no direct push.
- `scan --html FILE`: the scan as one page to send to someone.
- [A count on real instruction files](benchmarks/rulefiles/README.md). About one repository in five has a rule it can hold, up from one in twenty-five.
  It reads about one order in a hundred, which misses the bar we had set.
- A card on the pull requests page: type an agent's next steps and see which rule each one breaks.

### Changed

- "Do not edit X by hand" is now read. In a pull request it asks for a look and never fails the check.
- A rule that wraps over several lines is read whole, and one under a heading such as "Tests" is not taken for the whole repository.
- `scan --record` leaves out the kinds of rule that the check on the record cannot settle.

## [0.20.0] - 2026-12-24

### Added

- **`contextcourt scan`**: reads the rules already written in AGENTS.md, CLAUDE.md, Copilot, Cursor, Windsurf and Gemini files, and
  shows which past changes broke each one since it was written. Needs git and Node, and no account, key or network. Run it on any
  repository with `npx github:vsrupeshkumar/context-con scan`.
- **`contextcourt guard`** and a GitHub Action (`uses: vsrupeshkumar/context-con@main`): the same rules, held against a pull request.
  The rules are read at the base, so a change cannot get past one by deleting it.
- `scan --record` puts those rules on the shared record in Meko, beside the decisions already there.
- "Try your own" on the pull requests page takes a whole instruction file.
- [Office hours](docs/OFFICE_HOURS.md): who would need this, what could kill it, and what to test next.
- AGENTS.md: this repository's own rules, checked by its own Action.

### Changed

- The command line is built into one file, `cli/contextcourt.mjs`. CI checks that it matches the source.

## [0.19.0] - 2026-12-24

### Added

- **Pull requests are checked, not only plans.** `contextcourt pr` and the MCP tool `contextcourt-check-pull-request` hold a git
  diff against decisions of three kinds: leave a file alone, stay inside a folder, do not use a name. The ruling is filed in
  Meko, and the next pull request that breaks the same decision is told which ones came before.
- **The pull requests page** (`#/app/pulls`, no sign-in): six real projects, each played step by step from the rule to what
  really happened, and a box to try your own rule and diff.
- [A study on real pull requests](benchmarks/realprs/README.md), from AIDev (CC BY 4.0), and `npm run demo:prs`.

### Changed

- The navigation leads with pull requests and the incident. Courtroom and Integrations moved to Engine labs.
- What is scrolled to or focused no longer lands under the fixed bars.

### Fixed

- The same plan checked twice at the same moment, in one process, is ruled on and remembered once.

## [0.18.0] - 2026-12-23

### Added

- **The incident page** (`#/app/incident`, no sign-in): one stale plan, one rule change, and what it did to fifteen
  rulings, from a recorded run. Every case has its own link.
- **Same ruling, new reason.** `preview` and `change` now also list past plans whose verdict holds but whose reason changed.
- **Limits compared by amount.** A plan with a $5,000 approval limit is stopped by a $2,500 rule, with the amount at which
  they part.
- **Clauses in everyday wording**: more of what a plan uses, avoids, does and leaves out is read and compared.
- A way through can change just the figure and keep the rest of the sentence.
- **Code tested apart from the plan**, bound by hash to the file it ran on (`src/meko/patch.ts`).
- A local server that speaks Meko's protocol (`scripts/meko-stand-in.ts`), so separate processes can share a record.
- `npm run demo:judge`, `bench:contextcon`, `report:contextcon`, `verify:contextcon`, `trial:agent` and `report:readers`,
  and [the evaluation](docs/contextcon/EVALUATION.md) they write.
- The reader test as a page (`#/app/study`). Nobody has taken it yet.

### Changed

- Conflicts in natural wording stopped: 5 of 40 before, 22 of 40 now, still with no wrong STOP or CLEAR on that set.
- "Keep session tokens in localStorage" against a rule that forbids it is now STOP; it was UNCHECKED.

## [0.17.0] - 2026-12-23

### Added

- **Resume.** `contextcourt resume` finishes the checks that died partway, from what Meko holds, starting at the last
  step that was done. Before, a check whose hook ran out of time stayed unfinished unless the agent asked again.
- **Why.** `contextcourt why <plan|receipt|last>` and the MCP tool `contextcourt-why` explain one ruling in plain
  words from the trace alone, and say first if it does not add up.
- **A way through.** A STOP now comes with the plan changed to follow the decision, checked before it is offered. In the
  gate's message, in `why`, and on the Meko Court page, which also shows what the verdict rests on.
- The audit and the audit report say how many rulings have every handoff on file, and the time and tokens per
  decision, read back from Meko.
- `npm run bench:recovery`: a check killed at every call it makes, and resumed.
- `docs/contextcon/READER_TEST.md`: the two-minute reader test, ready to run. Nobody has taken it yet.

### Changed

- A judge's turn now names the day it ruled for, and a plan's turn its digest, so that either can be picked up later.

### Fixed

- A past case is now ordered by when it was ruled, not when it was filed.
- `docs/GATE.md` left out the `--` that npm needs before `--author`.

## [0.16.0] - 2026-12-23

### Added

- **Recall.** When a decision is added, reworded or withdrawn, `contextcourt preview` and `change` try every
  past plan again on what it read plus what changed since, and list the rulings that flip, including plans let
  through because nothing was on record. A promoted STOP that no longer stands gets a recall notice.
- **A cold audit.** `npm run meko:audit` rebuilds every ruling from the datapack in a separate process, tries it
  again and reports change, loss, forged-looking memories and plans never ruled on. It only reads.
- **A gate for coding agents** (`docs/GATE.md`): `contextcourt check`, an MCP server with the
  `contextcourt-check-plan` tool, and a Claude Code hook on `ExitPlanMode`.
- The record has numbered versions. `contextcourt change` ends a decision and starts a new one, never edits one.
- `contextcourt recall` tries every past plan again on the record as it stands, for a record filed again as a whole or a
  change that failed halfway. The audit says which rulings are due.
- Meko Court page: rule on your own plan, change a decision and see what flips, replay any ruling in the
  browser. It opens without signing in.
- `npm run bench:natural`: 228 naturally worded and adversarial cases, showing where the engine is weak.

### Changed

- CLEAR now needs every sentence of the plan to be read and to agree with the record. Before, one matching
  sentence could clear a plan whose other sentences were never read. A sentence that says more than the decision it
  matches, and a heading that carries a claim, no longer clear either.
- Reports and the UI come from a run on a local Meko server and say so, with the day the run was made beside
  the day the record was read as of.
- Meko's own `token_savings` estimate is no longer shown as a headline: it assumes a 10,000-token floor.

### Fixed

- The landing page no longer scrolls sideways on phones and tablets, nor the dashboard on a 320 px phone.
- The sign-in page has a `main` landmark, as the other pages do.
- Lint covers scripts, benchmarks and browser tests too, not only `src` and `tests`.
- `contextcourt-check-plan` was described in the UI and the skill but did not exist.
- Blocks of a view could stay invisible after going back to it.
- A check never files its own copy of the record, so it cannot undo a change made while it runs.
- A check or a change that failed halfway can be run again: nothing is filed twice and the audit still adds up.
- The hook answers within 20 seconds when Meko hangs, and says the plan was not checked.
- A STOP that Meko could not share at first is shared on the next check, and a recalled STOP that stands again says so.
- The audit tells a change that was started but never finished from a memory that was altered.
- Decisions are shown to an agent as one quoted line. One that reads like instructions is withheld.
- An agent name must be a plain name, not an e-mail address or one of the court's own agents.
- Plans and decisions are redacted before anything is sent to Meko, not only before the check.

## [0.15.0] - 2026-12-23

### Added

- **A science vocabulary (opt-in).** `checkPlan({ vocabulary: 'science' })` reads maths and physics claims:
  values with SI units compared at the precision they were stated in (`src/core/quantity.ts`), the status
  of a theorem or conjecture (open, proved, disproved, independent of ZFC), unit definitions and
  classifications (`src/core/science.ts`). Team mode is unchanged; `npm run bench:plan` gives the same
  output.
- **As-of-date rulings.** A decision on record can carry `from`, `until` and `cite`. The judge reads only
  what was in force on the run date, replay applies the same filter, and each ruling carries a dated
  history of the verdict it would have got in every earlier era.
- `npm run meko:science`: 28 dated, cited decisions and 14 agent answers; 14 / 14 as expected, 14 / 14
  replayed. Writes `docs/contextcon/SCIENCE_REPORT.md`.

## [0.14.0] - 2026-12-15

### Added

- **ContextCourt on Meko, for ContextCon (theme 07, Show Your Work).** The team's record, every plan-check
  ruling and every decision trace now live in one shared [Meko](https://mekodata.ai) datapack (YugabyteDB).
  A clerk agent puts each decision on record (`memory_add`); coding agents submit plans
  (`conversation_add_message`); the judge agent reads only the slice `context_search` returns and runs the
  deterministic plan check over it; the auditor agent saves each STOP or REVIEW as a ruling, promotes a STOP
  to collective memory (`memory_promote`) and stores the receipt (`artifact_put`). A plan one agent was
  stopped on is recognized when another agent submits it. `src/meko/` holds a dependency-free MCP client
  (Streamable HTTP, JSON or SSE replies, Meko's in-band errors), an in-memory stand-in with Meko's reply
  shapes, the court and the audit report.
- `npm run meko`: the run on the Northwind record (31 decisions, 14 plans from Claude Code, Cursor and
  Codex), live when `MEKO_MCP_URL` and `MEKO_TOKEN` are set, otherwise on the stand-in. Every decision is
  replayed from its trace, and `docs/contextcon/AUDIT_REPORT.md` is written from trace data alone: 86% fewer
  tokens than stuffing the record, the same verdict in 14 / 14, 0 contradictions cleared, 2 / 2 repeats
  recognized, 14 / 14 replayed. Exits non-zero if a contradiction is cleared or a replay differs.
- **Ready for a live datapack.** The MCP client does the full handshake (`initialize`, then
  `notifications/initialized`), sends the negotiated protocol version and session id, and makes one fresh
  handshake when a session expires. Tool arguments are the ones Meko's MCP reference lists, since Meko
  Cloud refuses any other, and every call names a conversation, as Meko requires. Running again on the
  same datapack stores nothing twice: the datapack is found by name before one is made, the record is
  added only when its manifest artifact is missing, and every turn is seeded. Promoted rulings are read
  back from the datapack's knowledge base, where Meko moves them. Only the clerk's memories count as
  decisions and only the auditor's as rulings, and a plan is saved as the coding agent's answer, never as
  a user turn, so Meko's fact extraction does not store a plan as a fact. The stand-in now refuses what
  Meko refuses (unknown arguments, a missing conversation, a taken datapack name).
- `npm run meko:check`: a read-only check before the first live run. It collects every call the court
  makes from a run on the stand-in, reads Meko's own tool schemas (`tools/list`) and fails on a tool Meko
  does not offer, an argument a tool does not take, a required argument left out or a value of the wrong
  type. It also looks the datapack up by name. It writes nothing and uses none of the Free tier's limits,
  so a mismatch shows up before a live run can stop halfway with part of the record stored.

## [0.13.0] - 2026-12-11

### Added

- **Plan check: before the work.** A plan, PR description, ticket or coding agent's intended change is
  checked against the decisions on record for a Jira issue (its description, comments, linked issues and
  linked Confluence pages, read exactly as the investigation reads them) and gets one verdict: **STOP**
  (a recorded decision is verifiably contradicted; both sides quoted verbatim), **REVIEW** (a person
  decides: hedged, different scope, superseded or stale, or the record disagrees with itself), **CLEAR**
  (the plan states what the record states and nothing conflicts) or **UNCHECKED** (nothing to check
  against; not a pass). New **Plan check** tab with examples, Rovo action and MCP tool
  `contextcourt-check-plan`, the `plan-check` Rovo skill, and the same check in the browser sandbox.
  Read-only and rate-limited; the plan is screened for injected instructions and personal data and its
  text is never stored (the audit ledger keeps a digest); every result carries a `pc_` receipt. A plan is
  never stopped on a decision the record itself disputes, and a claim follows a decision only inside the
  decision's range (`conditionCovers`): "below \$500" follows "below \$1,000", "above \$10,000" does not.
- `npm run bench:plan`: the production plan check on the 260 labeled scenarios and the unseen probe beside
  two approach-class baselines. STOP precision 1.000 on every split, 130 / 130 provable contradictions
  stopped (unseen 10 / 12), 0 contradictions cleared (baselines 55 and 33). Gated in CI.

### Changed

- The issue's record (description, comments, linked issues, linked pages, lab decisions) is read by one
  function, `readIssueRecord`, shared by the investigation and the plan check.

## [0.12.0] - 2026-12-09

### Added

- **Conflicts, not pairs.** A case groups its findings into conflicts: one per question (predicate,
  subject, conditions, environment), with every answer given, sample statements, how many records
  state each answer, and the conflict's most important finding. Questions read as plain questions
  ("Who owns "payments service"?"). The case view lists conflicts first with **Draft fix** per
  conflict and folds the raw findings when there are more than ten. A 2,000-comment issue's 49,018
  findings are 10 conflicts. Conflicts are stored on the case (at most 100, `conflictCount` beyond)
  and returned by the analysis and by Rovo `contextcourt-get-case`. Grouping never changes a finding.

### Changed

- When a case stores at most 500 findings, every conflict keeps its most important finding before
  any conflict gets a second one; ranking alone let a heavily restated conflict hide another.
- The analysis response returns the stored findings plus `findingCount`, `conflicts` and
  `omittedFindings` instead of every finding (49,018 objects would not fit a resolver response or an
  agent's context). Collective memory works on the stored findings.

### Fixed

- Sandbox case severity compared severities as text (`MEDIUM` beat `HIGH` and `CRITICAL`).
- Case view showed "Fix drafted" and "Citation copied" as errors.

## [0.11.0] - 2026-12-09

### Changed

- **Large issues are 11–68× faster to analyze, with identical answers.** Candidate generation
  compares each claim only with later claims on the same predicate (same pairs, same order as the
  all-pairs scan), subject tokens are computed once per subject, supersession parsing and text
  folding run once per record instead of once per pair (also in re-hearing), and finding-id and
  exception bookkeeping use sets instead of rescanning the findings list. A 2,000-comment issue
  thread drops from 24.2 s to 0.36 s; 800 comments from 576 ms to 52 ms.

### Added

- `npm run bench:scale` and `benchmarks/SCALE_RESULTS.md`: engine latency on long issue threads and
  on every labelled scenario pooled into one evidence set.
- `tests/integration/persistence-scale.test.ts`: the 2,000-comment case fits Forge limits in 27
  storage calls; kept findings outrank dropped ones; batch-failure fallback; case severity.
- `tests/unit/scale-gate.test.ts`: candidate generation equals the all-pairs scan; `analyze()` output
  is byte-identical to 0.10.0 on three large workloads (SHA-256); latency budgets in CI.

## [0.10.0] - 2026-12-09

### Added

- **Close the loop, and prove it closed.** A person rules on a verified contradiction: which
  claim stands, or a time-boxed exception to it. ContextCourt recommends a side from source
  authority (decision record over requirement and comments, firm over hedged, explicit
  supersession, then recency) and records whether the ruling followed it.
- **Approval bound to the evidence.** A second person approves the exact change _and_ a
  fingerprint of every cited source. Before the write, the sources are read again as the user;
  if any changed or became unreadable, nothing is written (`EVIDENCE_CHANGED`).
- **Correct the requirement.** A ruling can rewrite the one overruled sentence in the issue
  description (exactly one occurrence, in one text node, or it is refused), then posts an
  authenticated ruling notice. The write is read back.
- **Re-hearing.** After the write, the _original question_ is heard again on fresh evidence:
  `RESOLVED` (source corrected, superseded by the ruling, or exception in force),
  `ORDER_PENDING`, `STILL_CONFLICTING`, `REOPENED` or `CANNOT_CONFIRM`, with reasons and what
  each source says now, sealed with a digest. A comment, a follow-up issue or a landed write is
  never reported as resolution.
- **Reopen on change.** A Jira change on the issue, or an edit to any Confluence page its rulings
  read, marks those rulings due; they are re-heard before they are shown as settled again. A notice
  edited after posting no longer counts. New scope `read:confluence-content.summary` (page-edit
  events only; the trigger reads the page id, never the content).
- **Resolve view** (live and sandbox): both sides, the recommendation, the ruling form, the
  second approval, apply, the certificate, and world events (re-assert, edit the decision page,
  lose access) to watch the verdict follow the evidence. The Review queue shows ruling, stale
  refusals and verdict next to the read-back.
- Resolvers `getRulingOptions`, `prepareRuling`, `listRulings`, `rehearCase`, `getResolution`;
  read-only Rovo action and MCP tool `contextcourt-get-resolution-proof`.
- **Resolution benchmark** (`npm run bench:resolution`, gated in CI): 11 hard cases. ContextCourt
  11/11 with 0 false "resolved"; action-success and write read-back 5/11; naive re-run 7/11.
  Stale approvals: 0/2 writes vs 2/2 for an evidence-unbound approval. Author-built scenarios;
  see `benchmarks/RESOLUTION_RESULTS.md` for the limits.
- Detection: legitimate exceptions (an explicit carve-out for a scope is not a contradiction),
  disjoint environments, and hedged claims (never verified against a firm one).

### Changed

- Resolution records are erased with their source (`resolution:` joins tenant erasure).

### Fixed

- Reduced-motion e2e sampled the hero canvas before layout settled on slow runners.

## [0.9.0] - 2026-12-05

### Added

- **Three pages, not one:** landing (`#/`), sign-in (`#/sign-in`), dashboard (`#/app/<view>`).
  The dashboard opens only with a seat; links survive sign-in; Back, Forward and reload work.
- **Take a seat:** Analyst, Reviewer or Lead, each showing what is waiting for it. Sandbox seats,
  not accounts: no password, kept for the tab. In Jira, Atlassian signs you in.
- **Check it yourself** (`#/verify`, public): 12 claims run by the real engine in the tab.
  The reader approves or rejects; nothing runs on its own. Downloadable JSON report.
- **Hosted demo workflow** for GitHub Pages (off until enabled: `PAGES_DEMO=on`).
- **Release tooling:** this changelog, `npm run release:notes`, the release workflow.
- README: a 3-minute judge path; `readme-facts.test.ts` keeps its numbers true.

### Changed

- The seat and the "Acting as" picker are one identity.
- Node requirement: 22.12.0 or newer (what every check runs on); `.nvmrc` keeps 24.22.1 for Forge.

### Fixed

- Effects returning `scrollTo`'s Promise crashed React on unmount; now a lint rule.
- Command palette: Escape closes it from anywhere.

## [0.8.0] - 2026-12-05

### Added

- **People web:** who said what, about which subject, in which issue; red lines where people clash;
  time travel through the knowledge graph.
- **Contrast lens:** two clashing statements side by side, the differing words marked.
- **Command palette** (Ctrl/⌘ K).
- Full-page screenshots of every dashboard.

## [0.7.0] - 2026-12-05

### Added

- Live layer: dot-matrix field, tickers, field notes, status rail (pausable, reduced-motion aware).
- One icon set; motion in every view.

### Changed

- Atlassian Design System colour and type, then a glassier, bluer classic-serif headline layer.
- Short, crisp copy everywhere.
- Toolchain: eslint 10.

### Fixed

- Contrast and layout issues from visual QA; the os-determinism test flake at its root.

## [0.6.0] - 2026-12-04

### Added

- **Context Relay:** sealed, permission-filtered Context Passports a decision can travel with,
  optionally encrypted; tampering breaks the seal.

### Fixed

- Forge egress format and Vitest config warnings.

## [0.5.0] - 2026-12-03

### Added

- **Proofs:** verdict certificates, minimal consistency repair, decision survival.
- **Operating loop (Operate):** intent to verified, governed execution, with a temporal knowledge graph.
- PII governance, feature-flag debt, hackathon theme map.
- Playwright browser tests in CI; coverage thresholds across every backend module.

### Changed

- Hardening: locks, fact correction, erasure, retention purge, fail-closed read budgets,
  jittered backoff, paged event history, injected clocks.

### Security

- Both moderate npm advisories resolved via overrides.

## [0.4.0] - 2026-12-03

### Added

- **Decision Labs:** governed experiments, knowledge continuity, case rooms (sandbox and live).
- Labels and Rovo skills.

### Fixed

- Finding-id collisions and hygiene bugs.

## [0.3.0] - 2026-12-03

### Added

- Five detection types with a language-aware normalizer, and a benchmark gate in CI.
- Landing page and product film.
- Cross-source evidence: parent epics, linked issues, Confluence decision pages.
- Collective memory: context packs, gaps, precedents, decision traces.
- Seeded live demo issues on a Jira site.

### Fixed

- The live Forge path; a blank standalone preview.

## [0.2.0] - 2026-10-31

### Added

- **Human approval loop** with separation of duties, cancel and revoke, rejection rationale.
- Independent post-execution read-back verification; documented review-queue ordering.
- Standalone browser preview: the whole product clickable with no Atlassian credentials.
- Interactive tamper-evidence for the audit ledger.
- Reliability: idempotent retries, rate limiting, audit logical clock.

### Fixed

- Audit chain order.

## [0.1.0] - 2026-10-28

### Added

- Forge app scaffold; evidence engine ("no evidence, no verified contradiction").
- Jira and Teamwork Graph adapters, Rovo agent, MCP tools.
- Digest-chained audit ledger; labelled benchmark; tests and CI.

[0.24.0]: https://github.com/vsrupeshkumar/OPEN-AGENTIC/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/vsrupeshkumar/OPEN-AGENTIC/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/vsrupeshkumar/OPEN-AGENTIC/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.20.0...v0.21.0
[0.20.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/vsrupeshkumar/context-con/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/vsrupeshkumar/context-con/releases/tag/v0.1.0
