/**
 * The standalone gate: landing → sign-in → dashboard. The guard is the only
 * way into the app stage, so these properties are the gate's contract.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VIEW, entryView, guard, parseHash, toHash, type Route } from '../../src/frontend/gate/route';
import { ADMIN_PERSONA, isPersonaId, LABS_PERSONAS } from '../../src/frontend/sandbox/personas';
import { OS_ADMIN_PERSONA } from '../../src/frontend/sandbox/osSandbox';

const VIEWS = ['overview', 'web', 'review', 'operate', 'cases'];

describe('parseHash', () => {
  it('reads the three stages', () => {
    expect(parseHash('', VIEWS)).toEqual({ stage: 'landing' });
    expect(parseHash('#/', VIEWS)).toEqual({ stage: 'landing' });
    expect(parseHash('#/sign-in', VIEWS)).toEqual({ stage: 'sign-in', next: null });
    expect(parseHash('#/sign-in?next=web', VIEWS)).toEqual({ stage: 'sign-in', next: 'web' });
    expect(parseHash('#/app', VIEWS)).toEqual({ stage: 'app', view: DEFAULT_VIEW });
    expect(parseHash('#/app/web', VIEWS)).toEqual({ stage: 'app', view: 'web' });
    expect(parseHash('#/verify', VIEWS)).toEqual({ stage: 'verify' });
  });

  it('never trusts a name it does not know', () => {
    expect(parseHash('#/app/admin-console', VIEWS)).toEqual({ stage: 'app', view: DEFAULT_VIEW });
    expect(parseHash('#/sign-in?next=javascript:alert(1)', VIEWS)).toEqual({ stage: 'sign-in', next: null });
    expect(parseHash('#/app/web/extra', VIEWS)).toEqual({ stage: 'landing' });
    expect(parseHash('#/elsewhere', VIEWS)).toEqual({ stage: 'landing' });
    expect(parseHash('#detectors-h', VIEWS)).toEqual({ stage: 'landing' });
  });

  it('opens a release example by its name, and never an odd one', () => {
    const views = [...VIEWS, 'release'];
    expect(parseHash('#/app/release/order', views)).toEqual({ stage: 'app', view: 'release', item: 'order' });
    expect(parseHash('#/app/release', views)).toEqual({ stage: 'app', view: 'release' });
    for (const odd of ['<b>', 'a', 'ORDER', 'x'.repeat(40)])
      expect(parseHash(`#/app/release/${odd}`, views)).toEqual({ stage: 'app', view: 'release' });
    expect(guard({ stage: 'app', view: 'release' }, false)).toEqual({ stage: 'app', view: 'release' });
  });

  it('round-trips every route it produces', () => {
    const routes: Route[] = [
      { stage: 'landing' },
      { stage: 'verify' },
      { stage: 'sign-in', next: null },
      { stage: 'sign-in', next: 'review' },
      ...VIEWS.map((view) => ({ stage: 'app' as const, view })),
    ];
    for (const r of routes) expect(parseHash(toHash(r), VIEWS)).toEqual(r);
  });
});

describe('guard', () => {
  it('sends an app route without a seat to sign-in, remembering the view', () => {
    expect(guard({ stage: 'app', view: 'web' }, false)).toEqual({ stage: 'sign-in', next: 'web' });
  });

  it('lets a seated reader in, and leaves landing and sign-in alone', () => {
    expect(guard({ stage: 'app', view: 'web' }, true)).toEqual({ stage: 'app', view: 'web' });
    for (const seated of [true, false]) {
      expect(guard({ stage: 'landing' }, seated)).toEqual({ stage: 'landing' });
      expect(guard({ stage: 'verify' }, seated)).toEqual({ stage: 'verify' });
      expect(guard({ stage: 'sign-in', next: null }, seated)).toEqual({ stage: 'sign-in', next: null });
    }
  });

  it('opens the Meko Court to anyone: a judge needs no seat to read a ruling', () => {
    expect(guard({ stage: 'app', view: 'meko' }, false)).toEqual({ stage: 'app', view: 'meko' });
  });

  it('no other view opens without a seat', () => {
    const hashes = [
      '',
      '#/',
      '#/app',
      '#/app/web',
      '#/app/nope',
      '#/sign-in?next=web',
      '#//app',
      '#/APP/web',
    ];
    for (const h of hashes) {
      const r = guard(parseHash(h, VIEWS), false);
      if (r.stage === 'app') expect(r.view).toBe('meko');
    }
  });
});

describe('entryView', () => {
  it('honours where the reader was headed', () => {
    expect(entryView('sandbox-lead', 'web', { pending: 3 })).toBe('web');
  });
  it('starts each seat where its work is', () => {
    expect(entryView('sandbox-reviewer', null, { pending: 2 })).toBe('review');
    expect(entryView('sandbox-reviewer', null, { pending: 0 })).toBe(DEFAULT_VIEW);
    expect(entryView('sandbox-lead', null, { pending: 0 })).toBe('operate');
    expect(entryView('sandbox-analyst', null, { pending: 5 })).toBe(DEFAULT_VIEW);
  });
});

describe('seats', () => {
  it('the gate and the engine agree on who administers', () => {
    expect(OS_ADMIN_PERSONA).toBe(ADMIN_PERSONA);
    expect(isPersonaId(ADMIN_PERSONA)).toBe(true);
    expect(LABS_PERSONAS.map((p) => p.id)).toEqual(['sandbox-analyst', 'sandbox-reviewer', 'sandbox-lead']);
    expect(isPersonaId('sandbox-root')).toBe(false);
  });
});

describe('seat store', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
    vi.resetModules();
  });

  const fakeSession = () => {
    const m = new Map<string, string>();
    return {
      m,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  };

  it('keeps the seat for the session, notifies, and signs out', async () => {
    const ss = fakeSession();
    (globalThis as { window?: unknown }).window = { sessionStorage: ss };
    const { seatStore } = await import('../../src/frontend/gate/seat');
    const seen: Array<string | null> = [];
    const stop = seatStore.subscribe(() => seen.push(seatStore.get()));
    expect(seatStore.get()).toBeNull();
    seatStore.set('sandbox-reviewer');
    expect(ss.m.get('contextcourt.seat.v1')).toBe('sandbox-reviewer');
    seatStore.clear();
    expect(ss.m.has('contextcourt.seat.v1')).toBe(false);
    stop();
    seatStore.set('sandbox-lead');
    expect(seen).toEqual(['sandbox-reviewer', null]);
  });

  it('ignores a tampered stored seat and refuses unknown ids', async () => {
    const ss = fakeSession();
    ss.m.set('contextcourt.seat.v1', 'sandbox-root');
    (globalThis as { window?: unknown }).window = { sessionStorage: ss };
    const { seatStore } = await import('../../src/frontend/gate/seat');
    expect(seatStore.get()).toBeNull();
    expect(() => seatStore.set('sandbox-root' as never)).toThrow(/unknown seat/);
  });

  it('works in memory when storage is refused', async () => {
    (globalThis as { window?: unknown }).window = {
      get sessionStorage(): Storage {
        throw new Error('denied');
      },
    };
    const { seatStore } = await import('../../src/frontend/gate/seat');
    seatStore.set('sandbox-analyst');
    expect(seatStore.get()).toBe('sandbox-analyst');
  });
});
