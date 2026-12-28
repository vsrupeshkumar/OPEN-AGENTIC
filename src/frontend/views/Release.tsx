/**
 * A release held against every team's rules at once. `#/app/release` reads it
 * from the three team sites; `#/app/release/order` and the like open the other
 * examples. Everything on the page is worked out here, from the release alone.
 */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import fieldsFile from '../../../examples/field-removal/release.json';
import { VerdictChip } from '../components/VerdictChip';
import { DotLoader } from '../live/LiveField';
import type { ReleaseFile } from '../../release/model';
import { PAYMENTS, RETENTION } from '../../release/payments';
import { applyRepair, type Repair } from '../../release/repair';
import { Clockwork, type Row } from '../release/Clockwork';
import { Combos } from '../release/Combos';
import { asks, Fixes } from '../release/Fixes';
import { Graph } from '../release/Graph';
import { Impact } from '../release/Impact';
import { Moments, Order } from '../release/Moments';
import { useSites } from '../release/sites';
import { Crossings, SitesStrip } from '../release/SitesStrip';
import { OwnFile, Receipt, Speed } from '../release/Tools';
import { Words } from '../release/Words';
import {
  budgets,
  changedHere,
  finding,
  headline,
  label,
  withValue,
  without,
  work,
  writeLike,
  type Worked,
} from '../release/work';
import '../release/release.css';

const SCENES = {
  sites: {
    name: 'Three teams, one release',
    about:
      'Three agents, each on its own team’s website, want to change how a payment is retried, queued and remembered.',
  },
  order: {
    name: 'Which goes first',
    about: 'Two changes that belong together. One of the two orders to release them in is not safe.',
  },
  fields: {
    name: 'A field removed',
    about:
      'An agent replaces a field in the orders API, and another moves the web page over to the new one. A third program reads the old field too.',
  },
  own: { name: 'Your own release', about: 'Any values, any rules, any changes, from a file you have.' },
} as const;
type Scene = keyof typeof SCENES;
const isScene = (s: string | undefined): s is Scene => s !== undefined && Object.hasOwn(SCENES, s);
const FILES = { order: RETENTION, fields: fieldsFile as unknown as ReleaseFile };

export function Release({ item, onItem }: { item?: string | undefined; onItem: (id: string) => void }) {
  const scene: Scene = isScene(item) ? item : 'sites';
  const [level, setLevel] = useState<'overview' | 'detail'>('overview');
  return (
    <div className="view rel-view">
      <div className="rel-bar">
        <nav aria-label="Releases">
          {(Object.keys(SCENES) as Scene[]).map((s) => (
            <button
              key={s}
              type="button"
              className="link-button"
              aria-current={s === scene ? 'page' : undefined}
              onClick={() => onItem(s)}
            >
              {SCENES[s].name}
            </button>
          ))}
        </nav>
        <div className="rel-level" role="group" aria-label="How much to show">
          {(['overview', 'detail'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)}>
              {l === 'overview' ? 'Overview' : 'Engineering'}
            </button>
          ))}
        </div>
      </div>
      <Workspace key={scene} scene={scene} detail={level === 'detail'} />
    </div>
  );
}

function Workspace({ scene, detail }: { scene: Scene; detail: boolean }) {
  const sites = useSites(scene === 'sites');
  const [own, setOwn] = useState<ReleaseFile | null>(null);
  const [draft, setDraft] = useState<ReleaseFile | null>(null);
  const [off, setOff] = useState<readonly string[]>([]);

  const silent = scene === 'sites' && !sites.asking && sites.states !== null && !sites.parts;
  const given =
    scene === 'sites'
      ? (sites.parts?.file ?? (silent ? PAYMENTS : null))
      : scene === 'own'
        ? own
        : FILES[scene];
  const missing = scene === 'sites' ? (sites.parts?.missing ?? []) : [];
  const file = draft ?? given;
  const w = useMemo(() => file && work(file, off, missing.length > 0), [file, off, missing.length]);

  // Put each repair to the team that owns the value, as soon as there is one.
  const { askAbout } = sites;
  const questions = JSON.stringify(
    scene === 'sites' && !silent && w?.ok ? w.repairs.repairs.filter((r) => r.moves.length).map(asks) : [],
  );
  useEffect(() => {
    const sets = JSON.parse(questions) as Array<ReturnType<typeof asks>>;
    if (!sets.length) return;
    // Not while a value is being dragged.
    const t = setTimeout(() => askAbout(sets), 250);
    return () => clearTimeout(t);
  }, [questions, askAbout]);

  const restart = () => {
    setDraft(null);
    setOff([]);
  };
  const tryIt = (r: Repair) => {
    if (!file || !w?.ok) return;
    if (r.moves.length) setDraft(applyRepair({ ...w.release, file }, { ...r, without: [] }));
    if (r.without.length) setOff([...new Set([...off, ...r.without])]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const leave = (change: string) => setOff([...new Set([...off, change])]);

  if (scene === 'own' && (!own || !w))
    return (
      <>
        <header className="rel-hero">
          <h1>Hold your own release against your own rules.</h1>
          <p>{SCENES.own.about} Start from this one, or open a file.</p>
        </header>
        <section className="card">
          <OwnFile start={PAYMENTS} onOpen={setOwn} />
        </section>
        <Words />
      </>
    );
  if (!file || !w)
    return (
      <header className="rel-hero">
        <h1>Asking three teams for their part.</h1>
        <p>{SCENES.sites.about}</p>
        <SitesStrip sites={sites} />
        <DotLoader />
      </header>
    );
  if (!w.ok)
    return (
      <header className="rel-hero">
        <h1>This release cannot be read.</h1>
        <ul>
          {w.problems.slice(0, 8).map((p, i) => (
            <li key={i}>
              <span className="mono">{p.at}</span> {p.why}
            </li>
          ))}
        </ul>
        <button type="button" className="button primary" onClick={restart}>
          Start again
        </button>
      </header>
    );

  const { result, trial } = w;
  const here = given && draft ? changedHere(given, draft) : [];
  const [budget] = budgets(w);
  const told = finding(w);
  return (
    <>
      <header className="rel-hero">
        <h1>{headline(w)}</h1>
        <p>{SCENES[scene].about}</p>
        {scene === 'sites' && <SitesStrip sites={sites} />}
        {silent && (
          <p className="rel-note" role="status">
            None of the three sites answered. What you see is the copy that comes with this page, so nobody
            has been asked.
          </p>
        )}
        <div className="rel-verdict">
          <VerdictChip verdict={result.verdict} size="lg" />
          <p>
            {told && <>{told} </>}
            {trial && <>{trial.says} </>}
            {result.verdict === 'STOP' &&
              trial?.ok &&
              'Nothing went wrong in this run. The rule asks for more room.'}
            {result.verdict === 'UNCHECKED' &&
              (missing.length
                ? missing.map((m) => `${cap(m.service)}: ${lower(m.why)}`).join(' ')
                : result.unknown.length
                  ? `${result.unknown[0]!.rule}: ${result.unknown[0]!.why}`
                  : 'No rule speaks about what it changes.')}
          </p>
        </div>
        {(here.length > 0 || off.length > 0) && (
          <p className="rel-note" role="status">
            {here.map(
              (h) =>
                `${label(h.key)} is ${h.here} here and ${h.there} ${scene === 'sites' ? 'on its team’s site' : 'in the file'}. `,
            )}
            {off.length > 0 && `Left out: ${off.join(', ')}. `}
            {scene === 'sites' && !silent && 'Their own files have not changed. '}
            <button type="button" className="link-button" onClick={restart}>
              Start again
            </button>
          </p>
        )}
      </header>

      <section className="card rel-figure">
        {budget ? (
          <Clockwork
            budget={budget}
            rows={rowsOf(file, off, w)}
            run={trial?.run ?? null}
            onValue={(t, n) => t.key && setDraft(withValue(file, t.key, rawFor(file, t.key, n)))}
            onSwitch={(c, on) => setOff(on ? off.filter((x) => x !== c) : [...off, c])}
          />
        ) : (
          <>
            {file.changes.length > 0 && <Switches file={file} off={off} onOff={setOff} />}
            <Moments w={{ ...w, plan: null }} />
          </>
        )}
      </section>

      <div className="rel-two">
        {w.groups && (
          <div className="card">
            <Combos groups={w.groups} budget={budget ?? null} partial={missing.length > 0} />
          </div>
        )}
        {result.verdict === 'STOP' && (
          <div className="card">
            <Fixes w={w} answers={scene === 'sites' && !silent ? sites.answers : null} onTry={tryIt} />
          </div>
        )}
        {result.verdict === 'UNCHECKED' && (
          <div className={`card${w.groups ? '' : ' wide'}`}>
            <Missing w={w} parts={missing} onAsk={scene === 'sites' ? sites.ask : null} />
          </div>
        )}
        {w.plan && (
          <div className={`card${w.groups ? '' : ' wide'}`}>
            <Order w={w} />
          </div>
        )}
      </div>

      {detail && (
        <Detail w={w} file={without(file, off)} sites={scene === 'sites' ? sites : null} onLeave={leave} />
      )}
      {scene === 'own' && (
        <section className="card">
          <OwnFile
            start={file}
            onOpen={(f) => {
              setOwn(f);
              restart();
            }}
          />
        </section>
      )}
      {!detail && scene === 'sites' && (
        <section className="card">
          <Impact measured={[`${brief(w.ms.check)} to check this release, in this tab.`]} />
        </section>
      )}
    </>
  );
}
/** The clock of a browser is coarse, so a very short time is only known to be short. */
const brief = (ms: number) => (ms < 0.1 ? 'Under 0.1 ms' : `${ms.toFixed(1)} ms`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function rowsOf(file: ReleaseFile, off: readonly string[], w: Worked): Map<string, Row> {
  const out = new Map<string, Row>();
  for (const [key, v] of Object.entries(file.values)) {
    const c = file.changes.filter((x) => Object.hasOwn(x.set, key)).at(-1);
    const on = !c || !off.includes(c.id);
    out.set(key, {
      change: c?.id ?? null,
      on,
      owner: v.owner ?? w.release.known.get(key)?.spec.owner,
      why: c?.why,
      now: String(v.value ?? 'not known'),
      proposed: String(c?.set[key] ?? v.value ?? ''),
      // Even a value its owner calls fixed can be tried here. No repair will move it.
      free: true,
    });
  }
  return out;
}
const rawFor = (file: ReleaseFile, key: string, n: number) => {
  const c = file.changes.filter((x) => Object.hasOwn(x.set, key)).at(-1);
  return writeLike(c ? c.set[key] : file.values[key]?.value, n, file.values[key]?.unit);
};

/** Why nobody can say yet: the parts that did not come, and the rules that need something nobody gave. */
function Missing(props: {
  w: Worked;
  parts: ReadonlyArray<{ service: string; why: string }>;
  onAsk: (() => void) | null;
}) {
  const { unknown } = props.w.result;
  return (
    <section aria-labelledby="missing-h">
      <h2 id="missing-h">What is missing</h2>
      <p>
        {props.parts.length > 0
          ? 'Its values, its rules and its change are not in this check. A rule it holds may well be the one that breaks.'
          : 'These rules need something that no file gives.'}
      </p>
      <ul className="rel-list">
        {props.parts.map((m) => (
          <li key={m.service}>
            <b>{cap(m.service)}</b>: {lower(m.why)}
          </li>
        ))}
        {unknown.slice(0, 8).map((u) => (
          <li key={u.rule}>
            <b>{u.rule}</b> {u.why}
          </li>
        ))}
      </ul>
      {props.onAsk && props.parts.length > 0 && (
        <button type="button" className="button" onClick={props.onAsk}>
          Ask again
        </button>
      )}
    </section>
  );
}

/** A long setting may only break at a dot or an underscore. */
function Key({ children }: { children: string }) {
  return (
    <>
      {children.split(/(?<=[._])/).map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </>
  );
}

/** On and off for each change, when there is no picture to switch them in. */
function Switches(props: { file: ReleaseFile; off: readonly string[]; onOff: (off: string[]) => void }) {
  return (
    <ul className="rel-switches">
      {props.file.changes.slice(0, 40).map((c) => (
        <li key={c.id}>
          <label>
            <input
              type="checkbox"
              role="switch"
              className="clock-switch"
              checked={!props.off.includes(c.id)}
              onChange={(e) =>
                props.onOff(e.target.checked ? props.off.filter((x) => x !== c.id) : [...props.off, c.id])
              }
            />
            <span>
              <b>{c.id}</b> {c.why}
              <small>{[c.by, c.owner].filter(Boolean).join(', for ')}</small>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

const TABS = ['Check it again', 'What crossed', 'Speed', 'The file'] as const;

function Detail(props: {
  w: Worked;
  file: ReleaseFile;
  sites: ReturnType<typeof useSites> | null;
  onLeave: (change: string) => void;
}) {
  const { w, file, sites } = props;
  const { result, release } = w;
  const tabs = TABS.filter((t) => t !== 'What crossed' || sites);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Check it again');
  const b = result.broken[0];
  return (
    <>
      <div className="rel-three">
        <section className="card" aria-labelledby="in-h">
          <h2 id="in-h">What goes in</h2>
          <h3>Changes</h3>
          <ul className="rel-list">
            {release.changes.slice(0, 20).map((c) => (
              <li key={c.spec.id}>
                <b>{c.spec.id}</b> {c.spec.by && <span>{c.spec.by}</span>}
                {Object.entries(c.spec.set).map(([k, v]) => (
                  <small key={k} className="mono">
                    <Key>{k}</Key> from {String(release.known.get(k)?.spec.value)} to {String(v)}
                  </small>
                ))}
              </li>
            ))}
          </ul>
          <h3>Rules in force</h3>
          <ul className="rel-list">
            {file.rules
              .filter((r) => !result.resting.some((x) => x.rule === r.id))
              .slice(0, 20)
              .map((r) => {
                const bad = result.broken.some((x) => x.rule.split('#')[0] === r.id);
                const open = result.unknown.some((x) => x.rule.split('#')[0] === r.id);
                return (
                  <li key={r.id}>
                    <b>{r.id}</b>{' '}
                    <span className={bad ? 'bad' : ''}>{bad ? 'broken' : open ? 'not known' : 'holds'}</span>
                    <small className="mono">
                      <Key>{r.rule}</Key>
                    </small>
                  </li>
                );
              })}
          </ul>
          {result.resting.length > 0 && (
            <>
              <h3>Not in force</h3>
              <ul className="rel-list">
                {result.resting.slice(0, 10).map((r) => (
                  <li key={r.rule}>
                    <b>{r.rule}</b> {r.why}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <section className="card" aria-labelledby="graph-h">
          <h2 id="graph-h">What depends on what</h2>
          <Graph w={w} onLeave={props.onLeave} />
          {!w.plan && (
            <>
              <h3>Before and after</h3>
              <Moments w={w} />
            </>
          )}
        </section>
        <section className="card" aria-labelledby="why-h">
          <h2 id="why-h">Why</h2>
          {b ? (
            <>
              <p>
                <VerdictChip verdict={result.verdict} size="sm" /> <b>{b.rule}</b>
                {b.owner && ` of ${b.owner}`}
              </p>
              <p className="mono rel-worked">{b.worked}</p>
              {b.because && <p>{b.because}</p>}
              <h3>Where each number comes from</h3>
              <ul className="rel-list">
                {b.uses.slice(0, 12).map((u) => (
                  <li key={u.key}>
                    <b>{u.value}</b> <span>{label(u.key)}</span>
                    <small>
                      {u.change ? `Change ${u.change}, was ${u.was}. ` : 'As it stands. '}
                      {u.source ?? 'No source given.'}
                    </small>
                  </li>
                ))}
              </ul>
              {b.conflicts.slice(0, 3).map((c) => (
                <div key={c.changes.join()}>
                  <h3>
                    {c.changes.length
                      ? `With one of ${c.changes.join(', ')} left out`
                      : 'Broken from the start'}
                  </h3>
                  <ul className="rel-list">
                    {c.without.map((x) => (
                      <li key={x.change}>
                        <b>Without {x.change}</b> <span className="mono">{x.worked}</span>
                      </li>
                    ))}
                  </ul>
                  <p>
                    {c.fewest
                      ? `No group of fewer changes breaks it. ${c.how === 'sum' ? 'That follows from the sum.' : 'Every smaller group was tried.'}`
                      : c.minimal
                        ? 'No change in it can be left out. A smaller group made of other changes was not ruled out.'
                        : 'The search was cut short, so it may not be the smallest.'}
                  </p>
                </div>
              ))}
            </>
          ) : (
            <p>
              <VerdictChip verdict={result.verdict} size="sm" /> {result.held} rule
              {result.held === 1 ? '' : 's'} hold{result.held === 1 ? 's' : ''} with these changes in.
            </p>
          )}
          {result.unknown.length > 0 && (
            <>
              <h3>Not known</h3>
              <ul className="rel-list">
                {result.unknown.slice(0, 8).map((u) => (
                  <li key={u.rule}>
                    <b>{u.rule}</b> {u.why}
                  </li>
                ))}
              </ul>
            </>
          )}
          <h3>Taken as given</h3>
          <ul className="rel-list">
            {result.assumes.map((a) => (
              <li key={a}>{a}</li>
            ))}
            {result.outside.length > 0 && (
              <li>No rule speaks about {result.outside.slice(0, 5).join(', ')}.</li>
            )}
          </ul>
        </section>
      </div>
      <Tabs tabs={tabs} tab={tab} onTab={setTab}>
        {tab === 'Check it again' && <Receipt file={file} />}
        {tab === 'What crossed' && sites && <Crossings sites={sites} />}
        {tab === 'Speed' && <Speed w={w} />}
        {tab === 'The file' && (
          <>
            <p>
              The whole release, as <span className="mono">contextcourt release check</span> reads it.
            </p>
            <pre className="fix-patch">{JSON.stringify(file, null, 2)}</pre>
          </>
        )}
      </Tabs>
    </>
  );
}

function Tabs<T extends string>(props: {
  tabs: readonly T[];
  tab: T;
  onTab: (t: T) => void;
  children: ReactNode;
}) {
  const { tabs, tab } = props;
  return (
    <section className="card rel-tabs">
      <div role="tablist" aria-label="More about this result">
        {tabs.map((t, i) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`rel-tab-${i}`}
            aria-selected={t === tab}
            aria-controls="rel-panel"
            tabIndex={t === tab ? 0 : -1}
            onClick={() => props.onTab(t)}
            onKeyDown={(e) => {
              const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const n = (i + step + tabs.length) % tabs.length;
              props.onTab(tabs[n]!);
              document.getElementById(`rel-tab-${n}`)?.focus();
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="rel-panel" aria-labelledby={`rel-tab-${tabs.indexOf(tab)}`} tabIndex={0}>
        {props.children}
      </div>
    </section>
  );
}
