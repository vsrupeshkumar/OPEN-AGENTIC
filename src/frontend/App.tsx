import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrandMark, Masthead, type NavItem } from './components/Masthead';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SandboxProvider, useSandbox } from './sandbox/SandboxContext';
import { WorkflowOverlay } from './sandbox/WorkflowOverlay';
import { listSandboxProposals, SANDBOX_DEMO_KEYS } from './sandbox/sandboxEngine';
import { CommandPalette, viewCommands, type Command } from './components/CommandPalette';
import { DotLoader, LiveField, LiveTicker } from './live/LiveField';
import { railStatus, railTicker } from './live/field';
import { useAutoRise, usePointerTilt } from './live/Motion';
import { prefersReducedMotion } from './live/LiveField';
import { guard, parseHash, toHash, DEFAULT_VIEW, type Route } from './gate/route';
import { seatStore, useSeat } from './gate/seat';
import { personaOf } from './sandbox/personas';
import { version } from '../../package.json';

// Views load on first use: the shell paints fast.
const Landing = lazy(() => import('./gate/Landing').then((m) => ({ default: m.Landing })));
const SignIn = lazy(() => import('./gate/SignIn').then((m) => ({ default: m.SignIn })));
const Verify = lazy(() => import('./gate/Verify').then((m) => ({ default: m.Verify })));
const Overview = lazy(() => import('./views/Overview').then((m) => ({ default: m.Overview })));
const Cases = lazy(() => import('./views/Cases').then((m) => ({ default: m.Cases })));
const CaseDetail = lazy(() => import('./views/CaseDetail').then((m) => ({ default: m.CaseDetail })));
const ReviewQueue = lazy(() => import('./views/ReviewQueue').then((m) => ({ default: m.ReviewQueue })));
const AuditLedger = lazy(() => import('./views/AuditLedger').then((m) => ({ default: m.AuditLedger })));
const Integrations = lazy(() => import('./views/Integrations').then((m) => ({ default: m.Integrations })));
const Experiments = lazy(() => import('./views/labs/Experiments').then((m) => ({ default: m.Experiments })));
const Continuity = lazy(() => import('./views/labs/Continuity').then((m) => ({ default: m.Continuity })));
const CaseRoom = lazy(() => import('./views/labs/CaseRoom').then((m) => ({ default: m.CaseRoom })));
const Operate = lazy(() => import('./views/Operate').then((m) => ({ default: m.Operate })));
const Proofs = lazy(() => import('./views/labs/Proofs').then((m) => ({ default: m.Proofs })));
const Resolve = lazy(() => import('./views/Resolve').then((m) => ({ default: m.Resolve })));
const Handoff = lazy(() => import('./views/Handoff').then((m) => ({ default: m.Handoff })));
const PlanCheck = lazy(() => import('./views/PlanCheck').then((m) => ({ default: m.PlanCheck })));
const WebView = lazy(() => import('./views/Web').then((m) => ({ default: m.WebView })));
const MekoCourt = lazy(() => import('./views/MekoCourt').then((m) => ({ default: m.MekoCourt })));
const Court = lazy(() => import('./views/Court').then((m) => ({ default: m.Court })));
const Release = lazy(() => import('./views/Release').then((m) => ({ default: m.Release })));
const Incident = lazy(() => import('./views/Incident').then((m) => ({ default: m.Incident })));
const Pulls = lazy(() => import('./views/Pulls').then((m) => ({ default: m.Pulls })));
const Study = lazy(() => import('./views/Study').then((m) => ({ default: m.Study })));
const Film = lazy(() => import('./film/Film').then((m) => ({ default: m.Film })));

const APP_NAV: NavItem[] = [
  { id: 'release', label: 'Release check' },
  { id: 'court', label: 'Ask the court' },
  { id: 'pulls', label: 'Pull requests' },
  { id: 'incident', label: 'Incident' },
  { id: 'meko', label: 'Past rulings' },
  { id: 'plan', label: 'Plan check' },
  // The engine's other tools: one click away, out of a first visitor's way.
  { id: 'overview', label: 'Courtroom', lab: true },
  { id: 'integrations', label: 'Integrations', lab: true },
  { id: 'web', label: 'Web', lab: true },
  { id: 'handoff', label: 'Handoff', lab: true },
  { id: 'operate', label: 'Operate', lab: true },
  { id: 'cases', label: 'Cases', lab: true },
  { id: 'review', label: 'Review', lab: true },
  { id: 'resolve', label: 'Resolve', lab: true },
  { id: 'experiments', label: 'Experiments', lab: true },
  { id: 'continuity', label: 'Continuity', lab: true },
  { id: 'room', label: 'Room', lab: true },
  { id: 'study', label: 'Reader test', lab: true },
  { id: 'proofs', label: 'Proofs', lab: true },
  { id: 'audit', label: 'Audit', lab: true },
];
/** Views a URL may name. Case detail is reached from Cases, never by link. */
const ROUTABLE = APP_NAV.map((n) => n.id);

/**
 * The app always runs the REAL engine locally, in this tab, over
 * deterministic fixtures, and shows the recorded Meko court runs. It has
 * three stages (landing page, sign-in, dashboard) and the dashboard opens
 * only with a seat (see gate/route.ts).
 */
export function App() {
  return (
    <SandboxProvider>
      <Standalone />
    </SandboxProvider>
  );
}

const routeNow = (): Route => guard(parseHash(window.location.hash, ROUTABLE), seatStore.get() !== null);

function Standalone() {
  const seat = useSeat();
  const [route, setRoute] = useState<Route>(routeNow);
  const [filmOpen, setFilmOpen] = useState(false);
  const [doors, setDoors] = useState(false);

  // The hash is the source of truth; the guard runs on every change, and a
  // redirect replaces the history entry so Back never returns to a refused URL.
  const sync = useCallback(() => {
    const r = routeNow();
    const h = toHash(r);
    if (window.location.hash !== h) window.history.replaceState(null, '', h);
    setRoute(r);
  }, []);
  useEffect(() => {
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [sync]);
  useEffect(() => {
    sync();
  }, [seat, sync]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [route.stage]);

  const go = useCallback(
    (r: Route) => {
      const h = toHash(r);
      if (window.location.hash !== h) window.location.hash = h;
      sync();
    },
    [sync],
  );
  const enter = useCallback(
    () => go(seatStore.get() ? { stage: 'app', view: DEFAULT_VIEW } : { stage: 'sign-in', next: null }),
    [go],
  );
  const signOut = useCallback(() => {
    go({ stage: 'landing' });
    seatStore.clear();
  }, [go]);

  const film = filmOpen && (
    <Suspense fallback={null}>
      <Film
        onClose={() => setFilmOpen(false)}
        onOpenApp={() => {
          setFilmOpen(false);
          enter();
        }}
      />
    </Suspense>
  );

  if (route.stage === 'landing')
    return (
      <Suspense fallback={<DotLoader />}>
        <Landing
          seat={seat}
          onEnter={enter}
          onOpenReview={() =>
            go(seatStore.get() ? { stage: 'app', view: 'review' } : { stage: 'sign-in', next: 'review' })
          }
          onOpenMeko={() => go({ stage: 'app', view: 'meko' })}
          onWatchFilm={() => setFilmOpen(true)}
          onVerify={() => go({ stage: 'verify' })}
        />
        {film}
      </Suspense>
    );

  if (route.stage === 'verify')
    return (
      <Suspense fallback={<DotLoader />}>
        <Verify
          version={`v${version}`}
          onHome={() => go({ stage: 'landing' })}
          onSignIn={enter}
          onOpenTrail={() =>
            go(seatStore.get() ? { stage: 'app', view: 'audit' } : { stage: 'sign-in', next: 'audit' })
          }
        />
      </Suspense>
    );

  if (route.stage === 'sign-in')
    return (
      <Suspense fallback={<DotLoader />}>
        <SignIn
          next={route.next}
          onBack={() => go({ stage: 'landing' })}
          onEnter={(view) => {
            setDoors(!prefersReducedMotion());
            go({ stage: 'app', view });
          }}
        />
      </Suspense>
    );

  return (
    <>
      <Shell
        routeView={route.view}
        routeItem={route.item}
        onItem={(item) => go({ stage: 'app', view: route.view, item })}
        onRoute={(view) => go({ stage: 'app', view })}
        onWatchFilm={() => setFilmOpen(true)}
        onVerify={() => go({ stage: 'verify' })}
        onSignIn={() => go({ stage: 'sign-in', next: null })}
        gate={
          seat
            ? {
                name: personaOf(seat).short,
                onSwitch: () => go({ stage: 'sign-in', next: route.view }),
                onSignOut: signOut,
                onHome: () => go({ stage: 'landing' }),
              }
            : undefined
        }
      />
      {doors && <Doors onDone={() => setDoors(false)} />}
      {film}
    </>
  );
}

/** The courtroom doors part as the dashboard opens. Decorative, takes no clicks, skipped under reduced motion. */
function Doors({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 1100);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="gate-doors" aria-hidden="true">
      <div className="gate-door">
        <BrandMark className="gate-seal" />
      </div>
      <div className="gate-door">
        <BrandMark className="gate-seal" />
      </div>
    </div>
  );
}

interface ShellProps {
  /** The view the URL names, and how to change it. */
  routeView?: string;
  /** The recorded case the URL names, on the views that have them. */
  routeItem?: string | undefined;
  onItem?: (item: string) => void;
  onRoute?: (view: string) => void;
  onWatchFilm?: () => void;
  onVerify?: () => void;
  onSignIn?: () => void;
  /** The signed-in seat; none for a visitor reading a public view. */
  gate?: { name: string; onSwitch: () => void; onSignOut: () => void; onHome: () => void };
}

function Shell({ routeView, routeItem, onItem, onRoute, onWatchFilm, onVerify, onSignIn, gate }: ShellProps) {
  const [active, setActive] = useState(routeView ?? DEFAULT_VIEW);
  const [selectedCase, setSelectedCase] = useState<string | null>(null);
  const [pendingProposals, setPendingProposals] = useState(0);
  const [handoffKey, setHandoffKey] = useState<string | null>(null);
  const [autoRun, setAutoRun] = useState<{ key: string; n: number } | null>(null);
  const { setOverlayStep } = useSandbox();

  // The review badge shows real pending proposals, refreshed when views change.
  useEffect(() => {
    setPendingProposals(listSandboxProposals().filter((p) => p.state === 'PENDING_APPROVAL').length);
  }, [active]);

  const openCase = useCallback((caseId: string) => {
    setSelectedCase(caseId);
    setActive('case-detail');
  }, []);

  const navigate = useCallback(
    (id: string) => {
      setActive(id);
      window.scrollTo({ top: 0 });
      onRoute?.(id);
    },
    [onRoute],
  );

  // Back / Forward / a typed URL change the view the URL names.
  useEffect(() => {
    if (routeView)
      setActive((a) => (a === routeView || (a === 'case-detail' && routeView === 'cases') ? a : routeView));
  }, [routeView]);

  const openHandoff = useCallback(
    (key: string) => {
      setHandoffKey(key);
      navigate('handoff');
    },
    [navigate],
  );

  const nav = APP_NAV;

  // ⌘K: every view, plus the actions people reach for most.
  const commands = useMemo<Command[]>(
    () => [
      ...viewCommands(nav, navigate),
      ...SANDBOX_DEMO_KEYS.map((d) => ({
        id: `analyze-${d.key}`,
        label: `Analyze ${d.key}`,
        hint: d.label.replace(/\s*\(.*\)$/, ''),
        icon: 'evidence' as const,
        run: () => {
          setAutoRun((r) => ({ key: d.key, n: (r?.n ?? 0) + 1 }));
          navigate('overview');
        },
      })),
      {
        id: 'meko-why',
        label: 'Why did the agent do that?',
        hint: 'Past rulings',
        icon: 'meko',
        run: () => navigate('meko'),
      },
      {
        id: 'map-web',
        label: 'Map the people web',
        hint: 'who said what',
        icon: 'web',
        run: () => navigate('web'),
      },
      ...(onWatchFilm
        ? [{ id: 'film', label: 'Watch the film', hint: '90 s', icon: 'play' as const, run: onWatchFilm }]
        : []),
      ...(onVerify
        ? [
            {
              id: 'self-check',
              label: 'Run the self-check',
              hint: 'every claim',
              icon: 'proofs' as const,
              run: onVerify,
            },
          ]
        : []),
      ...(gate
        ? [
            { id: 'home-page', label: 'Home page', hint: 'landing', icon: 'home' as const, run: gate.onHome },
            {
              id: 'switch-seat',
              label: 'Switch seat',
              hint: gate.name,
              icon: 'room' as const,
              run: gate.onSwitch,
            },
            {
              id: 'sign-out',
              label: 'Sign out',
              hint: gate.name,
              icon: 'signout' as const,
              run: gate.onSignOut,
            },
          ]
        : []),
    ],
    [nav, navigate, onWatchFilm, onVerify, gate],
  );
  const mode = 'local' as const;
  const tabActive = active === 'case-detail' ? 'cases' : active;
  const viewLabel =
    active === 'case-detail' ? 'Case' : (APP_NAV.find((n) => n.id === active)?.label ?? active);
  const status = railStatus(mode);
  const mainRef = useRef<HTMLElement>(null);
  useAutoRise(mainRef, active);
  usePointerTilt();

  return (
    <div className="app-shell local-engine">
      <div className="top-banner" role="status">
        Local engine · real engine, in your browser · Court runs recorded on a local Meko server · v{version}
        {' · '}saved locally{' · '}
        <button
          className="link-button banner-reset"
          onClick={() => {
            if (
              window.confirm(
                'Reset the local engine? Cases, proposals, experiments, labels and your changes to the court’s record are cleared.',
              )
            )
              void Promise.all([import('./sandbox/persist'), import('../agentic/session')]).then(([m, c]) => {
                c.session.startAgain();
                m.resetSandbox();
              });
          }}
        >
          Reset
        </button>
      </div>
      <Masthead
        items={nav}
        active={tabActive}
        onSelect={navigate}
        badge={{ id: 'review', count: Math.min(pendingProposals, 99) }}
        mode={mode}
        version={`v${version}`}
        seat={gate}
        onSignIn={onSignIn}
      />
      <main className="app-main" role="main" data-view={active} ref={mainRef}>
        {/* A field behind each view header; each view gets its own landscape. */}
        <LiveField
          key={active}
          className="view-field"
          seed={seedFor(active)}
          cell={10}
          params={{ level: 0.46 }}
        />
        <ErrorBoundary label="This view" resetKey={active}>
          <Suspense fallback={<DotLoader />}>
            {active === 'release' && <Release item={routeItem} onItem={(id) => onItem?.(id)} />}
            {active === 'court' && <Court />}
            {active === 'meko' && <MekoCourt />}
            {active === 'study' && <Study />}
            {active === 'incident' && <Incident caseId={routeItem} onCase={(id) => onItem?.(id)} />}
            {active === 'pulls' && <Pulls caseId={routeItem} onCase={(id) => onItem?.(id)} />}
            {active === 'overview' && <Overview onHandoff={openHandoff} autoRun={autoRun} />}
            {active === 'web' && <WebView onOpenOperate={() => navigate('operate')} />}
            {active === 'handoff' && <Handoff issueKey={handoffKey} />}
            {active === 'plan' && <PlanCheck />}
            {active === 'cases' && <Cases onOpen={openCase} />}
            {active === 'review' && <ReviewQueue onPendingCount={setPendingProposals} />}
            {active === 'resolve' && <Resolve />}
            {active === 'experiments' && <Experiments />}
            {active === 'continuity' && <Continuity />}
            {active === 'room' && <CaseRoom />}
            {active === 'operate' && <Operate />}
            {active === 'proofs' && <Proofs />}
            {active === 'audit' && <AuditLedger />}
            {active === 'integrations' && <Integrations />}
            {active === 'case-detail' && (
              <CaseDetail caseId={selectedCase} onBack={() => navigate('cases')} onHandoff={openHandoff} />
            )}
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="status-rail">
        <div className="status-rail-inner">
          <span className={`rail-status${status.ok ? '' : ' off'}`} role="status">
            <span>{status.text}</span>
          </span>
          <LiveTicker
            tone="glass"
            label="Status ticker"
            items={railTicker({ mode, pending: pendingProposals, view: viewLabel, version: `v${version}` })}
          />
        </div>
      </footer>
      <button className="help-fab" onClick={() => setOverlayStep(0)} aria-label="Open the guided workflow">
        ?
      </button>
      <WorkflowOverlay onGoto={navigate} />
      <CommandPalette commands={commands} />
    </div>
  );
}

/** A stable small seed per view id, so each view has its own field. */
function seedFor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return Math.abs(h % 997) + 1;
}
