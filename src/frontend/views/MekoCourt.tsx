/**
 * Meko Court: "why did the agent do that?" answered from the record.
 *
 * Coding agents (claude-code, cursor, codex) submit plans. The court searches
 * the Meko datapack (context_search) for the decisions on record, rules STOP,
 * REVIEW, CLEAR or UNCHECKED, remembers the ruling (memory_add, promote),
 * stores a receipt (artifact_put) and replays every ruling from its trace.
 * This view reads the two recorded runs, re-runs them on request, and explains each ruling in plain
 * words: the plan, what it was checked against, both sides of any conflict,
 * the receipt and the replay. For the maths and physics run it also shows
 * how the same plan was judged in each dated era of the record.
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Icon } from '../components/Icon';
import { VerdictChip } from '../components/VerdictChip';
import type { WayThrough } from '../../core/wayThrough';
import { replayNow, wayFor } from '../meko/live';
import { Way, Workbench } from './meko/Workbench';
import {
  agentName,
  COURT_AGENT,
  longDate,
  madeOn,
  replayOf,
  RUNS,
  sourceName,
  VERDICT_MEANING,
  VERDICT_WORD,
  yearOf,
  type CourtRun,
  type Decision,
  type Era,
  type RunInfo,
  type Verdict,
} from '../meko/runs';

const VERDICTS: Verdict[] = ['STOP', 'REVIEW', 'CLEAR', 'UNCHECKED'];

export function MekoCourt() {
  const [runId, setRunId] = useState<RunInfo['id']>('team');
  const info = RUNS.find((r) => r.id === runId) ?? RUNS[0]!;
  const run = info.data;
  const [filter, setFilter] = useState<Verdict | 'ALL'>('ALL');
  const [selectedId, setSelectedId] = useState<string>(run.run.decisions[0]!.planId);
  const detailRef = useRef<HTMLHeadingElement>(null);
  const [focusDetail, setFocusDetail] = useState(0);

  // A new run opens on its first plan, unfiltered.
  useEffect(() => {
    setFilter('ALL');
    setSelectedId(info.data.run.decisions[0]!.planId);
  }, [runId]);

  // Opening a plan moves the reader to its answer (on a phone the panel sits below the table).
  useEffect(() => {
    if (!focusDetail) return;
    const h = detailRef.current;
    if (!h) return;
    h.focus({ preventScroll: true });
    if (window.matchMedia('(max-width: 1100px)').matches) h.scrollIntoView({ block: 'start' });
  }, [focusDetail]);

  const rows = useMemo(
    () => run.run.decisions.filter((d) => filter === 'ALL' || d.verdict === filter),
    [run, filter],
  );
  const selected = run.run.decisions.find((d) => d.planId === selectedId) ?? run.run.decisions[0]!;
  const open = (planId: string) => {
    setSelectedId(planId);
    setFocusDetail((n) => n + 1);
  };

  return (
    <div className="view meko-view">
      <header className="view-header meko-header">
        <span className="view-icon">
          <Icon name="meko" size={22} />
        </span>
        <div className="eyebrow">Past rulings · show your work</div>
        <h1>
          Why did the agent <em>do that?</em>
        </h1>
        <p className="muted">
          Coding agents submit plans; the court holds each one against what the team already decided. Try a
          plan of your own, change a decision, or open any ruling below to see why.
        </p>
      </header>

      <RunSwitch runId={runId} onChange={setRunId} />
      <RunMeta info={info} />
      <Workbench key={runId} run={run} />
      <Stats run={run} />

      <div className="meko-grid">
        <section className="card meko-table-card" aria-labelledby="meko-plans-h">
          <div className="meko-table-head">
            <h2 id="meko-plans-h">Plans on the docket</h2>
            <div className="verdict-filter" role="group" aria-label="Filter by verdict">
              <button
                className={`filter-chip${filter === 'ALL' ? ' active' : ''}`}
                aria-pressed={filter === 'ALL'}
                onClick={() => setFilter('ALL')}
              >
                All <b>{run.run.decisions.length}</b>
              </button>
              {VERDICTS.filter((v) => run.totals.verdicts[v] > 0).map((v) => (
                <button
                  key={v}
                  className={`filter-chip f-${v.toLowerCase()}${filter === v ? ' active' : ''}`}
                  aria-pressed={filter === v}
                  onClick={() => setFilter(v)}
                >
                  {VERDICT_WORD[v]} <b>{run.totals.verdicts[v]}</b>
                </button>
              ))}
            </div>
          </div>
          <div className="meko-table-scroll">
            <table className="meko-table">
              <caption className="sr-only">
                Plans submitted by coding agents in the {info.label} run, with the court's verdict. Choose a
                plan to see why.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">Agent</th>
                  <th scope="col">What the agent proposed</th>
                  <th scope="col">Verdict</th>
                  <th scope="col">Replay</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const on = d.planId === selected.planId;
                  const replay = replayOf(run, d.planId);
                  return (
                    <tr key={d.planId} className={on ? 'selected' : undefined} onClick={() => open(d.planId)}>
                      <td>
                        <button
                          className="plan-open mono"
                          aria-current={on ? 'true' : undefined}
                          aria-label={`Why ${d.planId}: ${VERDICT_WORD[d.verdict]}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            open(d.planId);
                          }}
                        >
                          {d.planId.replace(/^sci_/, '')}
                        </button>
                      </td>
                      <td>
                        <AgentBadge agent={d.author} />
                      </td>
                      <td className="plan-cell">
                        {d.planText}
                        {d.repeatOfPlan && <span className="repeat-tag">repeat of {d.repeatOfPlan}</span>}
                      </td>
                      <td>
                        <VerdictChip verdict={d.verdict} size="sm" />
                      </td>
                      <td>
                        {replay?.matches ? (
                          <span className="replay-ok" title={`Replayed: same receipt ${replay.receipt}`}>
                            <Icon name="executed" size={14} /> match
                          </span>
                        ) : (
                          <span className="replay-bad">differs</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <WhyPanel key={`${runId}:${selected.planId}`} run={run} d={selected} headingRef={detailRef} />
      </div>
    </div>
  );
}

function RunSwitch({ runId, onChange }: { runId: RunInfo['id']; onChange: (id: RunInfo['id']) => void }) {
  return (
    <div className="run-switch" role="group" aria-label="Court run">
      {RUNS.map((r) => (
        <button
          key={r.id}
          className={`run-option${r.id === runId ? ' active' : ''}`}
          aria-pressed={r.id === runId}
          onClick={() => onChange(r.id)}
        >
          <Icon name={r.id === 'team' ? 'cases' : 'timeline'} size={16} />
          <span>
            <b>{r.label}</b>
            <small>{r.blurb}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

function RunMeta({ info }: { info: RunInfo }) {
  const r = info.data.run;
  const coding = info.data.totals.agents.filter((a) => !COURT_AGENT.test(a));
  return (
    <p className="run-meta">
      <span>
        <Icon name="meko" size={14} /> datapack <b className="mono">{r.datapackName}</b>
      </span>
      <span>{r.decisionsOnRecord} decisions on record</span>
      <span>
        agents <b>{coding.join(', ')}</b>
      </span>
      <span title={r.recordManifest}>
        manifest <b className="mono">{r.recordManifest.slice(0, 10)}…</b>
      </span>
      <span>
        {madeOn(r.endpoint)}, {longDate(info.data.madeAt)}
      </span>
      <span>record as of {longDate(r.ranAt)}</span>
    </p>
  );
}

function Stats({ run }: { run: CourtRun }) {
  const t = run.totals;
  const replayed = run.replays.filter((r) => r.matches).length;
  return (
    <section className="meko-stats" aria-label="Run summary">
      <div className="meko-stat accent">
        <Icon name="sparkle" size={18} className="meko-stat-icon" />
        <div className="meko-stat-value">{t.reductionPct}%</div>
        <div className="meko-stat-label">less context read</div>
        <p>
          Meko’s search gave the judge about {t.tokensSent.toLocaleString('en-US')} tokens; the whole record
          is {t.tokensStuffed.toLocaleString('en-US')} over the same plans.
        </p>
      </div>
      <div className="meko-stat">
        <Icon name="verified" size={18} className="meko-stat-icon" />
        <div className="meko-stat-value">
          {t.agreeWithBaseline}
          <span>/{t.decisions}</span>
        </div>
        <div className="meko-stat-label">same verdict as baseline</div>
        <p>The baseline reads the whole record.</p>
      </div>
      <div className="meko-stat">
        <Icon name="contradiction" size={18} className="meko-stat-icon" />
        <div className="meko-stat-value">{t.contradictionsCleared}</div>
        <div className="meko-stat-label">contradictions cleared</div>
        <p>Of the plans we labelled as contradictions. We wrote these plans ourselves.</p>
      </div>
      <div className="meko-stat">
        <Icon name="replay" size={18} className="meko-stat-icon" />
        <div className="meko-stat-value">
          {replayed}
          <span>/{run.replays.length}</span>
        </div>
        <div className="meko-stat-label">replays match</div>
        <p>Every ruling re-ran from its trace to the same verdict and receipt.</p>
      </div>
      <VerdictBar run={run} />
    </section>
  );
}

function VerdictBar({ run }: { run: CourtRun }) {
  const t = run.totals;
  const parts = VERDICTS.filter((v) => t.verdicts[v] > 0);
  const label = parts.map((v) => `${t.verdicts[v]} ${VERDICT_WORD[v].toLowerCase()}`).join(', ');
  return (
    <div className="verdict-split">
      <div className="verdict-split-bar" role="img" aria-label={`Verdicts: ${label}`}>
        {parts.map((v) => (
          <i key={v} className={`v-${v.toLowerCase()}`} style={{ flexGrow: t.verdicts[v] }} />
        ))}
      </div>
      <ul className="verdict-split-legend" aria-hidden="true">
        {parts.map((v) => (
          <li key={v}>
            <i className={`v-${v.toLowerCase()}`} /> {VERDICT_WORD[v]} <b>{t.verdicts[v]}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AgentBadge({ agent }: { agent: string }) {
  const court = COURT_AGENT.test(agent);
  return (
    <span className={`agent-badge${court ? ' court' : ` a-${agent.replace(/[^a-z]/g, '')}`}`}>
      {court ? agentName(agent) : agent}
    </span>
  );
}

/** The answer to "why?", in plain words, built only from what the run recorded. */
function plainWhy(d: Decision): string {
  const who = d.author;
  const n = d.retrieved.length;
  const found =
    n === 0
      ? 'The judge searched Meko and found no decision on record that speaks to it.'
      : `The judge searched Meko and found ${n} decision${n === 1 ? '' : 's'} on record.`;
  const c = d.conflicts[0];
  const f = d.followed[0];
  let because: string;
  if (d.verdict === 'STOP' && c) {
    because = `Decision ${c.decisionEvidenceId} says “${c.decisionQuote}” Both cannot hold, so the plan was stopped before any work started.`;
  } else if (d.verdict === 'REVIEW' && c) {
    because = `Decision ${c.decisionEvidenceId} says “${c.decisionQuote}” That may conflict (${c.reason}), so a person decides; the agent does not.`;
  } else if (d.verdict === 'CLEAR' && f) {
    because = `Decision ${f.decisionEvidenceId} says “${f.decisionQuote}”, which is what the plan says. Nothing on record conflicts.`;
  } else if (d.verdict === 'UNCHECKED') {
    because = 'With no evidence there is no verdict: the plan was not checked, and that is not a pass.';
  } else {
    because = d.summary;
  }
  const repeat = d.repeatOfPlan
    ? ` It repeats ${d.repeatOfPlan}, which the court recognised from memory and ruled the same way.`
    : '';
  return `${who} proposed “${d.planText}” ${found} ${because}${repeat}`;
}

const NEXT_STEP: Record<Verdict, string> = {
  STOP: 'the agent changes its plan, or whoever owns the decision changes the decision.',
  REVIEW: 'a person reads both sides and decides.',
  CLEAR: 'the usual approval. The court never approves a plan itself.',
  UNCHECKED: 'a person reads the plan as they would without the court.',
};

function WhyPanel({
  run,
  d,
  headingRef,
}: {
  run: CourtRun;
  d: Decision;
  headingRef: RefObject<HTMLHeadingElement>;
}) {
  const replay = replayOf(run, d.planId);
  const conflictIds = new Set(d.conflicts.map((c) => c.decisionEvidenceId));
  const followedIds = new Set(d.followed.map((f) => f.decisionEvidenceId));
  const textOf = useMemo(() => new Map(run.record.map((x) => [x.id, x.text])), [run]);
  const [live, setLive] = useState<{ matches: boolean; receipt: string } | null>(null);
  const [allConflicts, setAllConflicts] = useState(false);
  const conflicts = allConflicts ? d.conflicts : d.conflicts.slice(0, 2);
  return (
    <aside className={`card why-panel v-${d.verdict.toLowerCase()}`} aria-labelledby="why-h">
      <div className="why-top">
        <span className="mono why-id">{d.planId}</span>
        <AgentBadge agent={d.author} />
        <VerdictChip verdict={d.verdict} size="lg" />
      </div>
      <h2 id="why-h" className="why-title" ref={headingRef} tabIndex={-1}>
        Why <em>{VERDICT_WORD[d.verdict].toLowerCase()}?</em>
      </h2>
      <p className="why-meaning">{VERDICT_MEANING[d.verdict]}</p>
      <p className="why-plain">{plainWhy(d)}</p>
      <p className="why-next">
        <b>What happens next:</b> {NEXT_STEP[d.verdict]}
      </p>

      <section className="why-section" aria-label="The plan">
        <h3>
          <Icon name="plan" size={15} /> The plan
        </h3>
        <blockquote className="why-quote plan">
          <p>{d.planText}</p>
          <footer>submitted by {d.author}</footer>
        </blockquote>
      </section>

      <section className="why-section" aria-label="Checked against">
        <h3>
          <Icon name="evidence" size={15} /> Checked against{' '}
          <span className="muted">context_search · {d.retrieved.length} retrieved</span>
        </h3>
        {d.retrieved.length === 0 ? (
          <p className="muted">Nothing retrieved. No evidence, no verdict.</p>
        ) : (
          <ul className="retrieved-list">
            {d.retrieved.map((r) => (
              <li key={r.memoryId}>
                <span className="mono decision-id">{r.decisionId}</span>
                <span className="score" aria-label={`relevance ${r.score.toFixed(2)}`}>
                  <i style={{ width: `${Math.round(Math.min(1, r.score) * 100)}%` }} />
                </span>
                <span className="score-num mono">{r.score.toFixed(2)}</span>
                {conflictIds.has(r.decisionId) && <span className="rel-tag conflict">conflicts</span>}
                {followedIds.has(r.decisionId) && <span className="rel-tag agrees">agrees</span>}
                <span className="retrieved-text">{textOf.get(r.decisionId)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {d.conflicts.length > 0 && (
        <section className="why-section" aria-label="The conflict, both sides">
          <h3>
            <Icon name="contradiction" size={15} /> The conflict, both sides
            {d.conflicts.length > 1 && <span className="muted"> · {d.conflicts.length} found</span>}
          </h3>
          {conflicts.map((c, i) => (
            <div key={`${c.decisionEvidenceId}-${i}`} className="both-sides">
              <blockquote className="why-quote plan">
                <span className="side-label">The plan says</span>
                <p>{c.planQuote}</p>
              </blockquote>
              <span className="versus" aria-hidden="true">
                vs
              </span>
              <blockquote className={`why-quote record l-${c.level.toLowerCase()}`}>
                <span className="side-label">
                  Decision <b className="mono">{c.decisionEvidenceId}</b> ·{' '}
                  {sourceName(c.decisionSource?.system)}
                </span>
                <p>{c.decisionQuote}</p>
              </blockquote>
              <p className="conflict-reason">
                <VerdictChip verdict={c.level as Verdict} size="sm" /> {c.reason}
              </p>
            </div>
          ))}
          {d.conflicts.length > 2 && (
            <button className="link-button" onClick={() => setAllConflicts(!allConflicts)}>
              {allConflicts ? 'Show fewer' : `Show all ${d.conflicts.length}`}
            </button>
          )}
        </section>
      )}

      <WhatWouldChangeIt run={run} d={d} />

      {d.followed.length > 0 && (
        <section className="why-section" aria-label="Agrees with the record">
          <h3>
            <Icon name="quiet" size={15} /> Agrees with the record
          </h3>
          {d.followed.map((f) => (
            <blockquote key={f.decisionEvidenceId} className="why-quote record agrees">
              <span className="side-label">
                Decision <b className="mono">{f.decisionEvidenceId}</b>
              </span>
              <p>{f.decisionQuote}</p>
            </blockquote>
          ))}
        </section>
      )}

      <section className="why-section" aria-label="Trace">
        <h3>
          <Icon name="audit" size={15} /> Trace <span className="muted">· {d.steps.length} steps</span>
        </h3>
        <ol className="why-trace">
          {d.steps.map((s, i) => (
            <li key={i} className={COURT_AGENT.test(s.agent) ? 'court' : 'author'}>
              <span className="why-trace-who">
                {COURT_AGENT.test(s.agent) ? agentName(s.agent) : s.agent}
              </span>
              <span className="why-trace-what">
                <b>{s.action}</b>
                <span>{s.detail}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {d.history && d.history.length > 0 && <History eras={d.history} ranAt={run.run.ranAt} />}

      <section className="why-section receipt" aria-label="Receipt">
        <h3>
          <Icon name="receipt" size={15} /> Receipt
        </h3>
        <dl className="receipt-grid">
          <dt>Receipt</dt>
          <dd className="mono">{d.receipt}</dd>
          <dt>Artifact</dt>
          <dd className="mono" title={d.artifactHash}>
            sha256 {d.artifactHash.slice(0, 16)}…
          </dd>
          <dt>Remembered</dt>
          <dd>
            {d.rulingMemoryId ? (
              <>
                memory_add <span className="mono">{d.rulingMemoryId.slice(0, 8)}</span>
                {d.promoted ? ' · promoted to the datapack' : ''}
              </>
            ) : d.repeatOf ? (
              <>
                reused <span className="mono">{d.repeatOf}</span>
              </>
            ) : (
              'not needed: nothing to warn the next agent about'
            )}
          </dd>
          <dt>Context</dt>
          <dd>
            {d.tokensSent} tokens read, {d.tokensStuffed} if the record were stuffed in
          </dd>
          <dt>Baseline</dt>
          <dd>
            {d.baselineVerdict === d.verdict ? 'same verdict' : 'differs'} ({VERDICT_WORD[d.baselineVerdict]})
          </dd>
        </dl>
        <p className={`replay-line ${(live ?? replay)?.matches ? 'ok' : 'bad'}`} role="status">
          <Icon name="replay" size={15} />
          {live
            ? live.matches
              ? `Replayed just now in your browser: same verdict, same receipt ${live.receipt}.`
              : 'Your browser did not reproduce this ruling.'
            : replay?.matches
              ? `Replayed from its trace: same verdict, same receipt ${replay.receipt}.`
              : 'Replay did not reproduce this ruling.'}
        </p>
        <button className="button subtle" onClick={() => void replayNow(run, d).then(setLive)}>
          <Icon name="replay" size={14} /> Replay it now
        </button>
      </section>
    </aside>
  );
}

/** The two ways to a different answer, both found by trying: without a decision, and with its words followed. */
function WhatWouldChangeIt({ run, d }: { run: CourtRun; d: Decision }) {
  const [way, setWay] = useState<WayThrough | null>(null);
  useEffect(() => {
    let here = true;
    void wayFor(run, d.author, d.planText).then((w) => here && setWay(w));
    return () => {
      here = false;
    };
  }, [run, d]);
  if (!d.butFor && !way) return null;
  return (
    <section className="why-section" aria-label="What would change it">
      <h3>
        <Icon name="replay" size={15} /> What would change it
      </h3>
      {d.butFor && (
        <p>
          Without <b className="mono">{d.butFor.set.join(' and ')}</b>, the same plan comes to{' '}
          <VerdictChip verdict={d.butFor.without} size="sm" />
        </p>
      )}
      {way && <Way way={way} />}
    </section>
  );
}

/** Same plan, judged against the record as it stood in each dated era. */
function History({ eras, ranAt }: { eras: Era[]; ranAt: string }) {
  const nowYear = yearOf(ranAt) + (Number(ranAt.slice(5, 7)) - 1) / 12;
  const span = (iso: string | null, fallback: number) =>
    iso ? yearOf(iso) + (Number(iso.slice(5, 7)) - 1) / 12 : fallback;
  const firstUntil = eras[0]?.until ? span(eras[0].until, nowYear) : nowYear;
  const start = eras[0]?.from ? span(eras[0].from, firstUntil) : firstUntil - 20;
  const current = Math.max(
    0,
    eras.findIndex((e) => e.until === null),
  );
  const [active, setActive] = useState(current);
  const era = eras[active] ?? eras[0]!;
  return (
    <section className="why-section history" aria-labelledby="history-h">
      <h3 id="history-h">
        <Icon name="timeline" size={15} /> How the ruling changed over time
      </h3>
      <p className="muted history-lede">
        The same plan, judged against the record as it stood in each era. The current era is the ruling.
      </p>
      <div className="era-bar" role="group" aria-label="Eras of the record">
        {eras.map((e, i) => {
          const from = span(e.from, start);
          const until = span(e.until, nowYear);
          const label = `${e.from ? yearOf(e.from) : 'Before'} to ${e.until ? yearOf(e.until) : 'now'}: ${VERDICT_WORD[e.verdict]}`;
          return (
            <button
              key={`${e.from}-${i}`}
              className={`era v-${e.verdict.toLowerCase()}${i === active ? ' active' : ''}`}
              style={{ flexGrow: Math.max(0.5, until - from) }}
              aria-pressed={i === active}
              aria-label={label}
              title={label}
              onClick={() => setActive(i)}
            >
              <span aria-hidden="true">{e.from ? yearOf(e.from) : '…'}</span>
            </button>
          );
        })}
        <span className="era-now" aria-hidden="true">
          now
        </span>
      </div>
      <div className={`era-detail v-${era.verdict.toLowerCase()}`} aria-live="polite">
        <div className="era-when">
          <b>{era.from ? longDate(era.from) : 'Before the record'}</b>
          <Icon name="arrow" size={13} />
          <b>{era.until ? longDate(era.until) : 'now'}</b>
          <VerdictChip verdict={era.verdict} size="sm" />
          {era.until === null && <span className="era-current">current ruling</span>}
        </div>
        <p className="era-sentence">{era.sentence}</p>
        <p className="era-cite">
          Cited <span className="mono">{era.decisionIds.join(', ')}</span> · receipt{' '}
          <span className="mono">{era.receipt}</span>
        </p>
      </div>
      <ol className="era-list">
        {eras.map((e, i) => (
          <li key={`${e.receipt}-${i}`} className={i === active ? 'active' : undefined}>
            <button className="era-row" onClick={() => setActive(i)} aria-pressed={i === active}>
              <span className="era-dates mono">
                {e.from ? yearOf(e.from) : '…'}–{e.until ? yearOf(e.until) : 'now'}
              </span>
              <VerdictChip verdict={e.verdict} size="sm" />
              <span className="mono era-ids">{e.decisionIds.join(', ')}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
