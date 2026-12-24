/**
 * "The film" — a self-playing product demo told in kinetic scenes.
 *
 * Told in the language of a product film: big light type on a teal-to-sky
 * field, a phone running the product, and 3D objects (coin, scale, seal,
 * lock) rendered offline and bundled locally. No video file and no external
 * assets, so it runs offline in any browser. One
 * requestAnimationFrame clock drives auto-advance AND the progress bar, and
 * pausing also pauses every CSS animation, so the three never drift apart.
 *
 * Content mirrors the real product: the PAY-142 demo issue, its two evidence
 * records, the proposal → human approval → read-back verification loop and
 * the digest-chained audit ledger.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BrandMark } from '../components/Masthead';
import { Art, type ArtName } from '../art';
import './film.css';

type Theme = 'verdigris' | 'docket';

interface Scene {
  id: string;
  theme: Theme;
  /** Milliseconds on screen. */
  duration: number;
  /** Screen-reader caption for the scene. */
  caption: string;
  render: () => ReactNode;
}

const d = (ms: number): CSSProperties => ({ ['--d' as string]: `${ms}ms` });

// ---------------------------------------------------------------------------
// Objects: 3D renders (see src/frontend/art.tsx)
// ---------------------------------------------------------------------------

function Obj({ name, className = '', style }: { name: ArtName; className?: string; style?: CSSProperties }) {
  return (
    <span className={`obj obj-${name} ${className}`} style={style}>
      <Art name={name} />
    </span>
  );
}

// ---------------------------------------------------------------------------
// Product mock (a case panel running ContextCourt)
// ---------------------------------------------------------------------------

function Device({
  children,
  className = '',
  title = 'PAY-142',
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <div className={`device ${className}`}>
      <div className="device-screen">
        <div className="device-bar">
          <span className="device-time">9:41</span>
          <i className="island" />
          <span className="device-sig" />
        </div>
        <div className="device-nav">
          <span>‹ Cases</span>
          <b>{title}</b>
          <span className="cc-dot" />
        </div>
        <div className="device-body">{children}</div>
      </div>
    </div>
  );
}

function FloatCard(props: {
  label: string;
  status: string;
  value: string;
  foot: string;
  bar?: number;
  style?: CSSProperties;
}) {
  return (
    <div className="float-card" style={props.style}>
      <div className="float-head">
        <span>{props.label}</span>
        <b>{props.status}</b>
      </div>
      <div className="float-value">{props.value}</div>
      {props.bar !== undefined && (
        <div className="float-bar">
          <i style={{ width: `${props.bar}%` }} />
        </div>
      )}
      <div className="float-foot">{props.foot}</div>
    </div>
  );
}

function Chips() {
  const chips = ['ev_PAY-142', 'ev_PAY-142-c0', 'sha256:4f1c…', 'policy · v3', 'comment · Dana'];
  return (
    <div className="chips" aria-hidden="true">
      {chips.map((c, i) => (
        <span key={c} className={`chip chip-${i}`} style={d(300 + i * 160)}>
          {c}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

const SCENES: Scene[] = [
  {
    id: 'hook',
    theme: 'verdigris',
    duration: 4200,
    caption: 'Your team decided.',
    render: () => (
      <div className="kinetic">
        <span className="w" style={d(0)}>
          Your
        </span>
        <Obj name="coin" className="coin-slot spin-in" style={d(450)} />
        <span className="w" style={d(950)}>
          team <em>decided.</em>
        </span>
      </div>
    ),
  },
  {
    id: 'drift',
    theme: 'verdigris',
    duration: 5600,
    caption: 'Then the work drifted: the policy requires approval, a comment says it does not.',
    render: () => (
      <>
        <h2 className="headline top-left w" style={d(0)}>
          Then the work
          <br />
          <em>drifted.</em>
        </h2>
        <Device className="rise-in">
          <div className="issue-title">High-value transfer to vendor</div>
          <div className="issue-meta">In progress · Payments</div>
          <div className="issue-label">Description</div>
          <p className="issue-text">
            <mark className="hl" style={d(1500)}>
              High-value transfers require approval
            </mark>{' '}
            from the controller.
          </p>
          <div className="issue-label">Comment · Dana Dev</div>
          <p className="issue-text">
            Clarification: this high-value transfer{' '}
            <mark className="hl hl-red" style={d(2300)}>
              does not require additional approval.
            </mark>
          </p>
        </Device>
        <FloatCard
          label="Evidence"
          status="Live"
          value="2"
          foot="sources · description + comment"
          style={{ ...d(2900), right: '9%', top: '24%' }}
        />
      </>
    ),
  },
  {
    id: 'cross',
    theme: 'verdigris',
    duration: 5200,
    caption: 'Decided in a design doc. Undone by an agent. ContextCourt reads both.',
    render: () => (
      <div className="split">
        <span className="w" style={d(100)}>
          Decided in
          <br />
          <em>a doc.</em>
        </span>
        <Obj name="cards" className="pop big" style={d(500)} />
        <span className="w right" style={d(1000)}>
          Undone
          <br />
          by an <em>agent.</em>
        </span>
      </div>
    ),
  },
  {
    id: 'verdict',
    theme: 'verdigris',
    duration: 5000,
    caption: 'It cites. Both sides. A verified contradiction with evidence on each side.',
    render: () => (
      <>
        <div className="split">
          <span className="w" style={d(200)}>
            It cites.
          </span>
          <Device className="rise-in compact">
            <div className="verdict">
              <Obj name="coin" className="pop verdict-obj" style={d(500)} />
              <div className="verdict-kicker">Verified contradiction</div>
              <div className="verdict-title">Policy vs. comment</div>
              <dl className="kv">
                <dt>Policy</dt>
                <dd>ev_PAY-142</dd>
                <dt>Comment</dt>
                <dd>ev_PAY-142-c0</dd>
                <dt>Severity</dt>
                <dd className="sev">High</dd>
              </dl>
            </div>
          </Device>
          <span className="w right" style={d(900)}>
            Both
            <br />
            <em>sides.</em>
          </span>
        </div>
        <Chips />
      </>
    ),
  },
  {
    id: 'propose',
    theme: 'docket',
    duration: 5600,
    caption: 'It proposes one safe fix, scored low risk, and waits for a person.',
    render: () => (
      <>
        <h2 className="headline top-left w" style={d(0)}>
          Propose one
          <br />
          <em>safe fix.</em>
        </h2>
        <Obj name="balanced" className="balance-slot fade-in" style={d(400)} />
        <FloatCard
          label="Risk"
          status="Low"
          value="18%"
          bar={18}
          foot="1 target · 1 operation · digest-bound"
          style={{ ...d(1300), left: '30%', top: '58%' }}
        />
        <Device className="rise-in right-side">
          <div className="issue-label">Proposal · awaiting review</div>
          <div className="issue-title">Add decision reference</div>
          <dl className="kv">
            <dt>Target</dt>
            <dd>PAY-142</dd>
            <dt>Payload</dt>
            <dd>sha256:4f1c…9a</dd>
            <dt>Agent may</dt>
            <dd>draft only</dd>
          </dl>
          <div className="approve-row">
            <span className="btn-ghost">Reject</span>
            <span className="btn-approve" style={d(2600)}>
              Approve
            </span>
          </div>
        </Device>
      </>
    ),
  },
  {
    id: 'approved',
    theme: 'docket',
    duration: 5000,
    caption: 'Approved by a person, executed exactly, verified by read-back. No agent acts alone.',
    render: () => (
      <div className="split split-left">
        <Device className="rise-in compact">
          <div className="verdict">
            <Obj name="seal" className="pop verdict-obj small" style={d(400)} />
            <div className="verdict-kicker ok">Executed after approval</div>
            <div className="verdict-title count">+1 comment on PAY-142</div>
            <dl className="kv">
              <dt>Approved by</dt>
              <dd>a second person</dd>
              <dt>Read-back</dt>
              <dd className="ok">Verified</dd>
            </dl>
          </div>
        </Device>
        <span className="w right" style={d(800)}>
          No agent
          <br />
          <em>acts alone.</em>
        </span>
        <Obj name="lock" className="pop lock-float" style={d(1300)} />
      </div>
    ),
  },
  {
    id: 'verify',
    theme: 'docket',
    duration: 2600,
    caption: 'Verify it.',
    render: () => (
      <div className="kinetic">
        <span className="w" style={d(0)}>
          Verify it.
        </span>
        <Obj name="seal" className="pop inline-glyph" style={d(350)} />
      </div>
    ),
  },
  {
    id: 'chain',
    theme: 'docket',
    duration: 2800,
    caption: 'Seal every step in a tamper-evident audit ledger.',
    render: () => (
      <div className="kinetic">
        <span className="w" style={d(0)}>
          Seal every <em>step.</em>
        </span>
        <Obj name="lock" className="pop inline-glyph" style={d(350)} />
      </div>
    ),
  },
  {
    id: 'outro',
    theme: 'verdigris',
    duration: 5600,
    caption: 'ContextCourt. The court agents ask before they act.',
    render: () => (
      <div className="outro">
        <Obj name="scale" className="pop outro-obj" style={d(0)} />
        <div className="outro-line w" style={d(700)}>
          <BrandMark className="outro-mark" /> ContextCourt
        </div>
        <div className="outro-sub w" style={d(1100)}>
          The court agents ask first. <em>No evidence, no verdict.</em>
        </div>
      </div>
    ),
  },
];

export const FILM_DURATION_MS = SCENES.reduce((n, s) => n + s.duration, 0);

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

export function Film({ onClose, onOpenApp }: { onClose: () => void; onOpenApp: () => void }) {
  const [index, setIndex] = useState(0);
  const [loop, setLoop] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const elapsed = useRef(0);
  const dialog = useRef<HTMLDivElement>(null);
  const scene = SCENES[index]!;

  const go = useCallback((next: number) => {
    elapsed.current = 0;
    setProgress(0);
    if (next >= SCENES.length) {
      setLoop((l) => l + 1);
      setIndex(0);
    } else {
      setIndex((next + SCENES.length) % SCENES.length);
    }
  }, []);

  // One clock for auto-advance and the progress bar.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      elapsed.current += now - last;
      last = now;
      if (elapsed.current >= scene.duration) {
        go(index + 1);
        return;
      }
      setProgress(elapsed.current / scene.duration);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, index, loop, scene.duration, go]);

  // Keyboard + focus management.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
      else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [index, go, onClose]);

  return (
    <div
      ref={dialog}
      className={`film${playing ? '' : ' paused'}`}
      role="dialog"
      aria-modal="true"
      aria-label="ContextCourt — the film"
      tabIndex={-1}
    >
      <div className={`film-bg bg-verdigris${scene.theme === 'verdigris' ? ' on' : ''}`} />
      <div className={`film-bg bg-docket${scene.theme === 'docket' ? ' on' : ''}`} />
      <div className="film-grain" />

      <div className="film-progress" aria-hidden="true">
        {SCENES.map((s, i) => (
          <button key={s.id} className="seg" tabIndex={-1} onClick={() => go(i)} title={s.caption}>
            <i style={{ width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }} />
          </button>
        ))}
      </div>

      <button className="film-close" onClick={onClose} aria-label="Close film">
        ✕
      </button>

      <div className="scene" key={`${scene.id}-${loop}`}>
        {scene.render()}
      </div>

      <p className="sr-only" aria-live="polite">
        {scene.caption}
      </p>

      <button className="film-next" onClick={() => go(index + 1)} aria-label="Next scene">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12h13M13 6l6 6-6 6" />
        </svg>
      </button>

      <div className="film-controls">
        <button className="film-pill" onClick={() => setPlaying((p) => !p)} aria-pressed={!playing}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <span className="film-count">
          {String(index + 1).padStart(2, '0')} / {String(SCENES.length).padStart(2, '0')}
        </span>
      </div>

      {scene.id === 'outro' && (
        <button className="film-cta" onClick={onOpenApp}>
          Open the courtroom →
        </button>
      )}
    </div>
  );
}
