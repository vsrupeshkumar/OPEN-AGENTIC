/**
 * A rule as two lengths on one axis, and under it one payment that really ran,
 * on the same axis. The bars are the controls: each has a handle at its end.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { prefersReducedMotion } from '../live/LiveField';
import type { Run } from '../../release/simulate';
import { axis, label, messagesOf, type Budget, type Term } from './work';

export interface Row {
  /** The change that sets it, also while that change is left out. */
  change: string | null;
  on: boolean;
  owner: string | undefined;
  /** What the change is for, in the words of the agent that wants it. */
  why: string | undefined;
  /** What it is now, and what the change would make it. */
  now: string;
  proposed: string;
  /** False for a value whose owner says it is fixed. */
  free: boolean;
}

const pct = (n: number, of: number): string => `${Math.min(100, Math.max(0, (n / of) * 100))}%`;
const UNIT_WORDS: Record<string, string> = { s: 'seconds', ms: 'milliseconds', min: 'minutes', h: 'hours' };

export function Clockwork(props: {
  budget: Budget;
  rows: Map<string, Row>;
  run: Run | null;
  onValue: (term: Term, n: number) => void;
  onSwitch: (change: string, on: boolean) => void;
}) {
  const { budget, rows, run } = props;
  const total = (ts: readonly Term[]) => ts.reduce((n, t) => n + t.size, 0);
  const needs = total(budget.needs);
  const has = total(budget.has);
  const messages = run ? messagesOf(run.trace) : [];
  const last = Math.max(0, ...messages.map((m) => m.got));
  // The axis only grows while a handle is held, so that the handle does not run away from the pointer.
  const [held, setHeld] = useState<number | null>(null);
  const natural = axis(Math.max(needs, has, last, 1));
  const { end, step } = held !== null && held > natural.end ? axis(held / 1.04) : natural;
  const clock = useClock(run, Math.max(last, has));
  const unit = UNIT_WORDS[budget.unit] ?? budget.unit;
  const ticks = Array.from({ length: Math.round(end / step) + 1 }, (_, i) => i * step);

  const row = (t: Term, from: number, side: 'needs' | 'has') => {
    const r = t.key === null ? undefined : rows.get(t.key);
    const name = t.key === null ? 'In the rule itself' : label(t.key);
    const id = `clock-${t.key ?? 'plus'}`;
    const change = r?.change ?? null;
    const on = r?.on ?? true;
    return (
      <div className={`clock-row${change && !on ? ' off' : ''}`} key={id}>
        <div className="clock-name">
          {change ? (
            <input
              type="checkbox"
              role="switch"
              className="clock-switch"
              checked={on}
              aria-label={`Release change ${change}, ${name.toLowerCase()}`}
              onChange={(e) => props.onSwitch(change, e.target.checked)}
            />
          ) : (
            <span className="clock-still" />
          )}
          <span>
            <b>{name}</b>
            <small>{r?.why ?? r?.owner ?? 'Always there'}</small>
          </span>
        </div>
        <div className="clock-lane">
          <span
            className={`clock-bar ${side}${change && on ? '' : ' still'}`}
            style={{ left: pct(from, end), width: pct(t.size, end) }}
          />
          {t.key !== null && r?.free && (!change || on) && (
            <input
              id={id}
              type="range"
              className={`clock-handle ${side}`}
              aria-label={`${name}, ${change ? 'proposed' : 'now'}`}
              min={0}
              max={Math.max(1, Math.round(end - from))}
              step={step >= 10 ? 1 : step / 10}
              value={t.size}
              aria-valuetext={t.words}
              style={{ '--from': pct(from, end), '--span': pct(end - from, end) } as CSSProperties}
              onPointerDown={() => setHeld(end)}
              onPointerUp={() => setHeld(null)}
              onBlur={() => setHeld(null)}
              onChange={(e) => props.onValue(t, Number(e.target.value))}
            />
          )}
        </div>
        <Value term={t} row={r} name={name} onValue={props.onValue} />
      </div>
    );
  };

  let from = 0;
  const waterfall = budget.needs.map((t) => {
    const at = from;
    from += t.size;
    return row(t, at, 'needs');
  });
  const over = !budget.held;
  return (
    <figure className="rel-clock" aria-labelledby="clock-h">
      <figcaption className="clock-head" id="clock-h">
        <span>
          {run
            ? 'How long a repeated payment message can take, against how long Payments remembers the first one'
            : `${budget.atom.rule.id}, drawn to scale`}
        </span>
        <span className="clock-unit">{unit}</span>
      </figcaption>
      <div className="clock-body">
        <div className="clock-grid" aria-hidden="true">
          {ticks.map((t) => (
            <i key={t} style={{ left: pct(t, end) }}>
              <span>{t.toLocaleString('en')}</span>
            </i>
          ))}
          {over && (
            <b
              className="clock-short"
              style={{ left: pct(Math.min(needs, has), end), width: pct(Math.abs(needs - has), end) }}
            />
          )}
          {run && clock.playing && <em className="clock-now" style={{ left: pct(clock.at, end) }} />}
        </div>
        {waterfall}
        {budget.has.map((t) => row(t, 0, 'has'))}
        <p className={`clock-sum ${over ? 'bad' : 'good'}`} role="status">
          {over ? (
            <>
              <Icon name="contradiction" size={16} /> {budget.slackWords} short:{' '}
              {budget.needs.map((t) => t.words).join(' + ')} is more than{' '}
              {budget.has.map((t) => t.words).join(' + ')}.
            </>
          ) : (
            <>
              <Icon name="executed" size={16} /> It fits
              {budget.slack > 0 ? `, with ${budget.slackWords} to spare` : ' exactly'}.
            </>
          )}
        </p>
        {run && (
          <Lanes run={run} messages={messages} end={end} clock={clock}>
            <Playback clock={clock} />
          </Lanes>
        )}
      </div>
    </figure>
  );
}

/** The number itself. Typing is allowed to be unfinished; only a whole number goes through. */
function Value({
  term,
  row,
  name,
  onValue,
}: {
  term: Term;
  row: Row | undefined;
  name: string;
  onValue: (t: Term, n: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const small = !row?.change ? null : row.on ? `was ${row.now}` : `${row.proposed} left out`;
  if (term.key === null || !row?.free || (row.change && !row.on))
    return (
      <div className="clock-value">
        <output>{term.words}</output>
        {small && <small>{small}</small>}
      </div>
    );
  return (
    <div className="clock-value">
      <input
        type="number"
        min={0}
        max={86_400}
        inputMode="numeric"
        aria-label={`${name} in full, ${row.change ? 'proposed' : 'now'}`}
        value={text ?? String(Math.round(term.size * 1000) / 1000)}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value.trim() && Number.isFinite(n) && n >= 0 && n <= 86_400) onValue(term, n);
        }}
        onBlur={() => setText(null)}
      />
      {small && <small>{small}</small>}
    </div>
  );
}

interface Clock {
  at: number;
  end: number;
  playing: boolean;
  set: (n: number) => void;
  play: () => void;
  step: () => void;
}
/** A clock for looking at a run again. The run itself is over in a blink. */
function useClock(run: Run | null, longest: number): Clock {
  const [at, setAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const from = useRef(0);
  const end = Math.max(longest, 1);
  // A new run starts from its end, where the outcome is.
  useEffect(() => {
    setAt(null);
    setPlaying(false);
  }, [run]);
  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    let id = requestAnimationFrame(function frame(now) {
      const t = from.current + ((now - start) / 5000) * end;
      if (t >= end) {
        setAt(null);
        setPlaying(false);
        return;
      }
      setAt(t);
      id = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(id);
  }, [playing, end]);
  const times = [...new Set(run?.trace.map((e) => e.at))].sort((a, b) => a - b);
  return {
    at: at ?? end,
    end,
    playing: playing || at !== null,
    set: (n) => {
      setPlaying(false);
      setAt(n >= end ? null : n);
    },
    play: () => {
      if (playing) return setPlaying(false);
      from.current = at ?? 0;
      if (prefersReducedMotion()) setAt(times[0] ?? 0);
      else setPlaying(true);
    },
    step: () => {
      setPlaying(false);
      const next = times.find((t) => t > (at ?? -1));
      setAt(next === undefined || next >= end ? null : next);
    },
  };
}

/** The first message arrives at once, so its label needs the line under it to itself. */
const laneAt = (i: number): number => (i ? i * 12 + 8 : 0);

function Playback({ clock }: { clock: Clock }) {
  return (
    <div className="clock-play">
      <button type="button" className="button subtle" onClick={clock.play}>
        <Icon name={clock.playing && clock.at < clock.end ? 'pause' : 'play'} size={14} /> Play it
      </button>
      <button type="button" className="button subtle" onClick={clock.step}>
        Next event
      </button>
      <label>
        <span>Clock: {Math.round(clock.at)} s</span>
        <input
          type="range"
          min={0}
          max={clock.end}
          step={1}
          value={Math.round(clock.at)}
          onChange={(e) => clock.set(Number(e.target.value))}
        />
      </label>
    </div>
  );
}

function Lanes(props: {
  run: Run;
  messages: ReturnType<typeof messagesOf>;
  end: number;
  clock: Clock;
  children: ReactNode;
}) {
  const { run, messages, end, clock } = props;
  const at = clock.at;
  const seen = messages.filter((m) => m.sent <= at);
  const gone = run.trace.find((e) => e.what === 'record expired');
  const arrived = messages.filter((m) => m.got <= at);
  const lastIn = arrived.at(-1);
  const s = (n: number) => `${Math.round(n * 10) / 10} s`;
  const say = !lastIn
    ? 'The payment has not arrived yet.'
    : lastIn.what === 'charged'
      ? `At ${s(lastIn.got)} the first message arrives and the card is charged. The reply gets lost, so Checkout keeps trying.`
      : lastIn.what === 'repeat refused'
        ? `At ${s(lastIn.got)} a repeat arrives. Payments still remembers the first one, so nothing is charged.`
        : `At ${s(lastIn.got)} a repeat arrives. Payments forgot the first one at ${s(gone?.at ?? 0)}, so the card is charged again.`;
  return (
    <>
      <div className="clock-row run">
        <div className="clock-name">
          <span className="clock-still" />
          <span>
            <b>One payment, run</b>
            <small>Sent until it arrives</small>
          </span>
        </div>
        <div className="clock-lane messages" style={{ height: messages.length * 12 + 14 }}>
          {seen.map((m, i) => {
            const got = Math.min(m.got, at);
            const twice = m.what === 'charged again' && m.got <= at;
            return (
              <span
                key={i}
                className={`msg${twice ? ' twice' : ''}${m.got > at ? ' on-its-way' : ''}`}
                style={{ left: pct(m.sent, end), width: pct(got - m.sent, end), top: laneAt(i) + 4 }}
              />
            );
          })}
          {messages.map((m, i) =>
            m.what.startsWith('charged') && m.got <= at ? (
              <span
                key={`c${i}`}
                className={`charge${m.what === 'charged again' ? ' twice' : ''}`}
                style={{ left: pct(m.got, end), top: laneAt(i) }}
              >
                {m.what === 'charged again' ? 'charged again' : 'charged'}
              </span>
            ) : null,
          )}
        </div>
        <div className="clock-value">
          <output className={run.twice.length ? 'bad' : ''}>
            {arrived.filter((m) => m.what.startsWith('charged')).length}×
          </output>
          <small>charged</small>
        </div>
      </div>
      <p className="clock-say">{say}</p>
      {props.children}
    </>
  );
}
