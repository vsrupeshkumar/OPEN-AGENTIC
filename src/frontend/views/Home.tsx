/**
 * Home — the landing page of the standalone preview.
 *
 * Told like a product film: big type, short lines, one 3D object per scene.
 * Nothing on this page is a screenshot: the Meko Court teaser reads the
 * recorded court run, the framed "stage" is the local engine (its counters
 * read the in-memory stores, the quick-run box and every detector card call
 * the real engine), and the metrics are measured in this tab.
 */
import { useEffect, useRef, useState } from 'react';
import { runLiveBenchmark, type LiveBenchmark } from '../sandbox/liveBenchmark';
import type { AnalysisView } from '../types';
import { AnalysisResult } from './Overview';
import { Art } from '../art';
import { DRIFT_ICON, Icon, type IconName } from '../components/Icon';
import { CountUp, RotatingWord, useTravel } from '../live/Motion';
import { FieldAnnotations, LiveField, LiveTicker } from '../live/LiveField';
import { heroAnnotations, heroTicker, type LiveStats } from '../live/field';
import { version } from '../../../package.json';
import { madeOn, RUNS } from '../meko/runs';
import { VerdictChip } from '../components/VerdictChip';
import {
  listSandboxProposals,
  runSandboxAnalysis,
  sandboxStoreCounts,
  SANDBOX_DEMO_KEYS,
} from '../sandbox/sandboxEngine';

const REPO_URL = 'https://github.com/vsrupeshkumar/OPEN-AGENTIC';

const DETECTORS: Array<{ key: string; title: string; type: string; quote: string; body: string }> = [
  {
    key: 'PAY-142',
    title: 'Policy vs ticket',
    type: 'direct contradiction',
    quote: '“…no extra approval.”',
    body: 'A comment breaks the rule.',
  },
  {
    key: 'REL-88',
    title: 'Ready, but blocked',
    type: 'release readiness',
    quote: '“A critical defect blocks it.”',
    body: 'Marked ready. Blocker open.',
  },
  {
    key: 'OPS-12',
    title: 'Two owners',
    type: 'ownership',
    quote: '“Owner: @bob.”',
    body: '@alice here, @bob there.',
  },
  {
    key: 'FIN-300',
    title: 'Two thresholds',
    type: 'incompatible requirements',
    quote: '“Threshold: $25k.”',
    body: '$10k vs $25k, one rule.',
  },
  {
    key: 'POL-24',
    title: 'Outdated policy',
    type: 'decision supersession',
    quote: '“Use the 2024 policy.”',
    body: 'Cites a superseded rule.',
  },
  {
    key: 'DOC-7',
    title: 'Doc vs comment',
    type: 'cross-source',
    quote: '“Over $500: no finance sign-off.”',
    body: 'Design doc says yes. Comment says no.',
  },
  {
    key: 'EPIC-3',
    title: 'Epic vs child',
    type: 'cross-issue',
    quote: '“No approval needed.”',
    body: 'The child undoes the epic.',
  },
  {
    key: 'PAY-150',
    title: 'No conflict',
    type: 'no conflict',
    quote: '“> $10k yes · < $1k no”',
    body: 'Different ranges. No alarm.',
  },
];

/** The loop, evidence to proof; Approve is the human step. */
const LOOP: Array<{ step: string; note: string; icon: IconName; human?: boolean }> = [
  { step: 'Evidence', note: 'decision records', icon: 'evidence' },
  { step: 'Detect', note: 'claims that clash', icon: 'detect' },
  { step: 'Verify', note: 'can only downgrade', icon: 'verify' },
  { step: 'Propose', note: 'one exact fix', icon: 'propose' },
  { step: 'Approve', note: 'a person, never an agent', icon: 'approve', human: true },
  { step: 'Execute', note: 'once, as approved', icon: 'execute' },
  { step: 'Prove', note: 'read back + ledger', icon: 'prove' },
];

/** Quick-run chips: the headline cross-source case first. */
const QUICK_KEYS = ['DOC-7', 'PAY-142', 'REL-88', 'FIN-300']
  .map((k) => SANDBOX_DEMO_KEYS.find((d) => d.key === k))
  .filter((d): d is (typeof SANDBOX_DEMO_KEYS)[number] => Boolean(d));

interface Counts {
  cases: number;
  pending: number;
  executed: number;
  verified: number;
}

function readCounts(): Counts {
  const proposals = listSandboxProposals();
  return {
    cases: sandboxStoreCounts().cases,
    pending: proposals.filter((p) => p.state === 'PENDING_APPROVAL').length,
    executed: proposals.filter((p) => p.state === 'EXECUTED').length,
    verified: proposals.filter((p) => p.verification?.outcome === 'VERIFIED').length,
  };
}

export function Home(props: {
  onOpenApp: () => void;
  /** The Meko Court: why each agent plan was ruled the way it was. */
  onOpenMeko: () => void;
  onWatchFilm: () => void;
  onOpenReview: () => void;
  /** The public self-check (standalone). */
  onVerify?: () => void;
}) {
  const [counts, setCounts] = useState<Counts>(readCounts);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AnalysisView | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCounts(readCounts());
  }, []);
  const [bench, setBench] = useState<LiveBenchmark | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);
  const loadBench = () => {
    setBenchError(null);
    runLiveBenchmark()
      .then(setBench)
      .catch((e: unknown) => setBenchError(e instanceof Error ? e.message : String(e)));
  };
  useEffect(loadBench, []);
  const f3 = (x: number | undefined) => (x === undefined ? '…' : x.toFixed(3));

  const run = async (k: string, scroll = false) => {
    const issueKey = k.trim().toUpperCase();
    if (!issueKey) return;
    setKey(issueKey);
    setBusy(true);
    try {
      setResult((await runSandboxAnalysis(issueKey)) as AnalysisView);
    } catch (err) {
      setResult({ status: 'ANALYSIS_FAILED', error: String(err) });
    } finally {
      setBusy(false);
      setCounts(readCounts());
      if (scroll) stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const rootRef = useReveal();
  const now = useTravel(LOOP.length);
  // Only measured values feed the live layer; anything not measured yet shows "…".
  const live: LiveStats = {
    fpr: bench?.overall.fpr,
    f1: bench?.overall.f1,
    probeF1: bench?.probe.f1,
    scenarios: bench?.overall.n,
    ...counts,
  };

  return (
    <div className="home" ref={rootRef}>
      <section className="hero">
        <LiveField className="hero-field" seed={7} cell={9} params={{ scale: 0.05 }} interactive />
        <div>
          <span className="hero-chip reveal">
            <i aria-hidden="true" />
            For teams whose agents ship at the same time
          </span>
          <h1 className="reveal d1">
            Every change{' '}
            <em>
              <RotatingWord words={['passed.', 'merged.', 'shipped.', 'helped.']} />
            </em>
            <br />
            Together
            <br />
            they broke it.
          </h1>
          <p className="hero-lede reveal d2">
            When several agents change a system at once, each can be right and the result still wrong.
            ContextCourt holds the whole release against every team’s rules, names the fewest changes that
            clash, and gives you fixes it has already checked.
          </p>
          <div className="hero-actions reveal d3">
            <a className="button primary cta" href="#/app/release">
              <Icon name="release" size={17} /> Check a release
            </a>
            <a className="button ghost" href="#/app/court">
              <Icon name="courtroom" size={15} /> Ask the court
            </a>
            <a className="button ghost" href="#/app/pulls">
              <Icon name="cross-issue" size={15} /> See real pull requests
            </a>
            <button className="button ghost" onClick={props.onOpenMeko}>
              <Icon name="meko" size={15} /> See why plans were stopped
            </button>
            <a className="button ghost" href="#/app/incident">
              <Icon name="contradiction" size={15} /> Watch one rule change
            </a>
            {props.onVerify && (
              <button className="button ghost" onClick={props.onVerify}>
                <Icon name="proofs" size={15} /> Check it yourself
              </button>
            )}
            <button className="button ghost" onClick={props.onWatchFilm}>
              <Icon name="play" size={15} /> Watch the film
            </button>
            <a className="text-link" href={REPO_URL} target="_blank" rel="noreferrer">
              <Icon name="code" size={15} /> GitHub
            </a>
          </div>
          <div className="hero-note reveal d3">
            No sign-in · real engine in this tab · three agent sites, asked live
          </div>
        </div>
        <div className="hero-art reveal d2" aria-hidden="true">
          <Art name="coin" />
          <Art name="scale" />
          <div className="glass-tag dark tag-verdict">
            <div className="tag-head">
              <span>Verdict</span>
              <b>Worked out</b>
            </div>
            <div className="tag-value">Stop</div>
            <div className="tag-bar">
              <i />
            </div>
            <div className="tag-foot">fewest changes named · receipt replays</div>
          </div>
          <FieldAnnotations items={heroAnnotations(live)} />
          <div className="glass-tag tag-sources">
            <div className="tag-head">
              <span>Weighed</span>
              <b>3 teams</b>
            </div>
            <div className="tag-foot" style={{ opacity: 1, fontSize: 13 }}>
              Checkout, Messages
              <br />
              and Payments
            </div>
          </div>
        </div>
      </section>

      <LiveTicker className="hero-ticker reveal d3" label="Measured in this tab" items={heroTicker(live)} />

      <MekoTeaser onOpen={props.onOpenMeko} />

      <section className="scene-band">
        <div>
          <h2 className="reveal">
            Decided in a <em>design doc.</em>
            <br />
            Undone in a <em>comment.</em>
          </h2>
          <p className="reveal d1">
            Policy: finance approves refunds over $500. Three weeks later, a comment says no. Caught, both
            sides quoted.
          </p>
        </div>
        <div className="scene-visual reveal d1">
          <Art name="cards" />
          <div className="glass-tag">
            <div className="tag-head">
              <span>Evidence</span>
              <b>Live</b>
            </div>
            <div className="tag-value">2</div>
            <div className="tag-foot" style={{ opacity: 1 }}>
              sources · doc + comment
            </div>
          </div>
        </div>
      </section>

      <div className="stage reveal" ref={stageRef}>
        <div className="stage-frame">
          <div className="stage-bar">
            <span className="dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>local engine · in memory · runs in this tab</span>
          </div>
          <div className="stage-body">
            <div className="stat-strip" aria-label="Local engine counters">
              <Stat value={counts.cases} label="cases" icon="cases" />
              <Stat value={counts.pending} label="to review" icon="pending" />
              <Stat value={counts.executed} label="executed" icon="executed" />
              <Stat value={counts.verified} label="verified" icon="verified" />
              <Stat value={f3(bench?.overall.precision)} label="precision" icon="precision" />
            </div>

            <form
              className="quick-run"
              onSubmit={(e) => {
                e.preventDefault();
                void run(key);
              }}
            >
              <input
                className="input"
                placeholder="e.g. DOC-7"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                aria-label="Case id"
              />
              <button className="button primary grip" type="submit" disabled={busy}>
                {busy ? 'Weighing…' : 'Weigh evidence'}
              </button>
              <span className="muted">Try:</span>
              {QUICK_KEYS.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  className="button subtle demo-key mono"
                  onClick={() => void run(d.key)}
                  disabled={busy}
                  title={d.label}
                >
                  {d.key}
                </button>
              ))}
            </form>

            {result && <AnalysisResult result={result} />}

            {counts.cases > 0 && (
              <p className="muted" style={{ marginTop: 12 }}>
                Case opened.{' '}
                <button className="link-button" style={{ margin: 0 }} onClick={props.onOpenApp}>
                  Draft a fix →
                </button>
                {counts.pending > 0 && (
                  <>
                    {' · '}
                    <button className="link-button" style={{ margin: 0 }} onClick={props.onOpenReview}>
                      {counts.pending} to review →
                    </button>
                  </>
                )}
              </p>
            )}

            <div className="judge-box">
              <span className="eyebrow">90-second tour</span>
              <ol>
                <li>
                  <b>Weigh DOC-7.</b> Design doc vs comment: caught.
                </li>
                <li>
                  <b>Weigh PAY-150.</b> No conflict: stays quiet.
                </li>
                <li>
                  <b>Open the courtroom.</b> Draft, approve, verify.
                </li>
              </ol>
            </div>
          </div>
        </div>
      </div>

      <section className="scene-band flip">
        <div>
          <h2 className="reveal">
            It weighs.
            <br />
            <em>Both sides.</em>
          </h2>
          <p className="reveal d1">“Over $10k” vs “under $1k”? Not a conflict. No evidence, no verdict.</p>
        </div>
        <div className="scene-visual reveal d1">
          <Art name="balanced" />
        </div>
      </section>

      <section className="section" aria-labelledby="detectors-h">
        <div className="section-head">
          <h2 id="detectors-h" className="reveal">
            Seven drifts. <em>One silence.</em>
          </h2>
          <span className="eyebrow">click to run</span>
        </div>
        <div className="detector-grid">
          {DETECTORS.map((det, i) => (
            <button
              key={det.key}
              className={`detector reveal d${(i % 3) + 1}${/^cross/.test(det.type) ? ' cross' : ''}`}
              onClick={() => void run(det.key, true)}
              disabled={busy}
            >
              <span className="detector-head">
                <span className={`detector-icon kind-${DRIFT_ICON[det.type] ?? 'quiet'}`}>
                  <Icon name={DRIFT_ICON[det.type] ?? 'quiet'} size={20} />
                </span>
                <span className="detector-key">{det.key}</span>
                <span className="eyebrow">{det.type}</span>
              </span>
              <h3>{det.title}</h3>
              <span className="quote">{det.quote}</span>
              <p>{det.body}</p>
              <span className="detector-run">
                Run <Icon name="arrow" size={14} />
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="scene-band">
        <div>
          <h2 className="reveal">
            Agents draft.
            <br />
            <em>People decide.</em>
          </h2>
          <p className="reveal d1">One exact fix. A second person approves. Runs once. Proven. Logged.</p>
        </div>
        <div className="scene-visual reveal d1">
          <Art name="lock" />
        </div>
      </section>

      <section className="section" aria-labelledby="loop-h">
        <div className="section-head">
          <h2 id="loop-h" className="reveal">
            One loop. <em>One human.</em>
          </h2>
          <span className="eyebrow">evidence → proof</span>
        </div>
        <ol className="loop reveal">
          {LOOP.map((l, i) => (
            <li
              key={l.step}
              className={`${l.human ? 'human' : ''}${i === now ? ' now' : ''}`.trim() || undefined}
            >
              <Icon name={l.icon} size={22} className="loop-icon" />
              <b>{l.step}</b>
              <span>{l.note}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="section" aria-labelledby="metrics-h">
        <div className="section-head">
          <h2 id="metrics-h" className="reveal">
            Measured, <em>not claimed.</em>
          </h2>
          <span className="eyebrow">npm run bench</span>
        </div>
        {benchError && (
          <div className="alert error" role="alert">
            Benchmark failed: {benchError}{' '}
            <button className="link-button" onClick={loadBench}>
              Retry
            </button>
          </div>
        )}
        <div className="metric-grid" aria-busy={!bench}>
          <Metric
            live
            icon="alarm"
            value={f3(bench?.overall.fpr)}
            label="false-alarm rate"
            text={bench ? `${bench.overall.fp} false alarms · ${bench.overall.n} cases` : 'Measuring…'}
          />
          <Metric
            icon="precision"
            value={f3(bench?.overall.f1)}
            label="F1 · benchmark"
            text={bench ? `Recall ${f3(bench.overall.recall)}` : 'Measuring…'}
          />
          <Metric
            icon="probe"
            value={f3(bench?.probe.f1)}
            label="F1 · unseen probe"
            text={bench ? `${bench.probe.n} unseen pairs · ${bench.probe.fp} false alarms` : 'Measuring…'}
          />
          <Metric
            icon="gate"
            value="CI"
            label="regression gate"
            text={`One false alarm fails the build.${bench ? ` ${bench.ms} ms here.` : ''}`}
          />
        </div>
      </section>

      <section className="closing">
        <Art name="seal" className="reveal" />
        <h2 className="reveal d1">
          Decided once.
          <br />
          <em>Kept true.</em>
        </h2>
        <div className="hero-actions reveal d2">
          <button className="button primary cta" onClick={props.onOpenMeko}>
            <Icon name="meko" size={17} /> See why plans were stopped
          </button>
          <button className="button ghost" onClick={props.onOpenApp}>
            <Icon name="courtroom" size={15} /> Open the courtroom
          </button>
          <button className="button ghost" onClick={props.onWatchFilm}>
            <Icon name="play" size={15} /> Watch the film
          </button>
        </div>
      </section>

      <footer className="site-footer">
        <span>ContextCourt · the court agents ask before they act</span>
        <span>
          MIT · Open Agentic Web Challenge ·{' '}
          <a
            className="text-link"
            href={`${REPO_URL}/blob/main/CHANGELOG.md`}
            target="_blank"
            rel="noreferrer"
          >
            v{version}
          </a>
        </span>
      </footer>
    </div>
  );
}

/** The Meko Court in one glance: three rulings from the recorded run and its totals. */
function MekoTeaser({ onOpen }: { onOpen: () => void }) {
  const run = RUNS[0]!.data;
  const picks = ['plan_01', 'plan_09', 'plan_08', 'plan_12']
    .map((id) => run.run.decisions.find((d) => d.planId === id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));
  const replayed = run.replays.filter((r) => r.matches).length;
  return (
    <section className="section meko-teaser" aria-labelledby="meko-h">
      <div className="section-head">
        <h2 id="meko-h" className="reveal">
          Why did the agent <em>do that?</em>
        </h2>
        <span className="eyebrow">Meko Court · recorded run, {madeOn(run.run.endpoint)}</span>
      </div>
      <div className="teaser-grid reveal d1">
        <ul className="teaser-docket" aria-label="Rulings from the recorded run">
          {picks.map((d) => (
            <li key={d.planId}>
              <span className={`agent-badge a-${d.author.replace(/[^a-z]/g, '')}`}>{d.author}</span>
              <q>{d.planText}</q>
              <VerdictChip verdict={d.verdict} size="sm" />
              <span className="teaser-why">{d.summary}</span>
            </li>
          ))}
        </ul>
        <div className="teaser-side">
          <div className="teaser-num">
            <b>{run.totals.reductionPct}%</b>
            <span>less context read than the whole record</span>
          </div>
          <div className="teaser-num">
            <b>
              {replayed}/{run.replays.length}
            </b>
            <span>rulings replay from their trace</span>
          </div>
          <div className="teaser-num">
            <b>{run.totals.contradictionsCleared}</b>
            <span>labelled contradictions waved through, on our own test plans</span>
          </div>
          <button className="button primary" onClick={onOpen}>
            <Icon name="meko" size={16} /> See every ruling and why
          </button>
        </div>
      </div>
    </section>
  );
}

/** Adds `in` to every `.reveal` element as it scrolls into view. */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('.reveal'));
    if (typeof IntersectionObserver === 'undefined') {
      items.forEach((el) => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return ref;
}

function Stat({ value, label, icon }: { value: number | string; label: string; icon: IconName }) {
  return (
    <div className="stat">
      <Icon name={icon} size={18} className="stat-icon" />
      <div className="stat-value">
        <CountUp value={value} />
      </div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function Metric({
  value,
  label,
  text,
  live,
  icon,
}: {
  value: string;
  label: string;
  text: string;
  live?: boolean;
  icon: IconName;
}) {
  return (
    <div className={`metric${live ? ' has-field' : ''}`}>
      {live && (
        <LiveField
          variant="dark"
          className="metric-field"
          seed={3}
          cell={8}
          params={{ level: 0.44, scale: 0.13 }}
        />
      )}
      <Icon name={icon} size={20} className="metric-icon" />
      <div className="metric-value">
        <CountUp value={value} ms={1200} />
      </div>
      <div className="metric-label">{label}</div>
      <p>{text}</p>
    </div>
  );
}
