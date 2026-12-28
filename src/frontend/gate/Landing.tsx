/**
 * The public front of the standalone app: the landing story (Home) under its
 * own slim header. No dashboard navigation here; the dashboard opens after
 * sign-in.
 */
import { lazy, Suspense, useEffect } from 'react';
import { BrandMark } from '../components/Masthead';
import { Icon } from '../components/Icon';
import { DotLoader } from '../live/LiveField';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { personaOf, type PersonaId } from '../sandbox/personas';

const Home = lazy(() => import('../views/Home').then((m) => ({ default: m.Home })));

/** Sections of the landing page the header jumps to (scrolling, not hash links: the hash is the route). */
const JUMPS = [
  { id: 'meko-h', label: 'Past rulings' },
  { id: 'loop-h', label: 'How it works' },
  { id: 'metrics-h', label: 'Numbers' },
];

export function Landing(props: {
  seat: PersonaId | null;
  onEnter: () => void;
  onOpenReview: () => void;
  onOpenMeko: () => void;
  onWatchFilm: () => void;
  onVerify: () => void;
}) {
  // The release check is where this page leads, so it is ready before anyone asks.
  useEffect(() => {
    void import('../views/Release').catch(() => {});
  }, []);
  const jump = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="landing-shell">
      <header className="landing-bar">
        <a className="brand" href="#/" aria-label="ContextCourt home">
          <BrandMark />
          <span className="brand-name">ContextCourt</span>
        </a>
        <nav aria-label="Landing sections" className="landing-jumps">
          <a className="link-button" href="#/app/release">
            Release check
          </a>
          <a className="link-button" href="#/app/court">
            Ask the court
          </a>
          {JUMPS.map((j) => (
            <button key={j.id} className="link-button" onClick={() => jump(j.id)}>
              {j.label}
            </button>
          ))}
          <button className="link-button" onClick={props.onWatchFilm}>
            <Icon name="play" size={13} /> Film
          </button>
          <button className="link-button verify-link" onClick={props.onVerify}>
            <Icon name="proofs" size={13} /> Check it yourself
          </button>
        </nav>
        <button className="button primary landing-enter" onClick={props.onEnter}>
          {props.seat ? (
            <>
              <Icon name="courtroom" size={15} /> Dashboard
              <span className="landing-seat"> · {personaOf(props.seat).short}</span>
            </>
          ) : (
            <>
              <Icon name="signin" size={15} /> Sign in
            </>
          )}
        </button>
      </header>
      <main className="landing-main" role="main">
        <ErrorBoundary label="The landing page" resetKey="landing">
          <Suspense fallback={<DotLoader />}>
            <Home
              onOpenApp={props.onEnter}
              onOpenReview={props.onOpenReview}
              onOpenMeko={props.onOpenMeko}
              onWatchFilm={props.onWatchFilm}
              onVerify={props.onVerify}
            />
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
