/** The team sites this page asks, and everything that crosses to them and back. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { bridgePeer, type BridgeMaker } from '../../agentic/bridgePeer';
import {
  askOwners,
  changedSince,
  gather,
  together,
  type Peer,
  type PeerState,
  type Reply,
  type Together,
} from '../../release/exchange';
import type { Raw } from '../../release/model';

export interface Crossing {
  n: number;
  service: string;
  origin: string;
  action: string;
  sent: unknown;
  got: unknown;
  ms: number;
  failed: boolean;
}
export type Answer = { state: 'asking' } | { state: Reply['answer'] | 'no answer'; why: string[] };

const base = () => new URL('./', document.baseURI).href;
/** The runtime is served as it is, beside the app, and is not part of its bundle. */
const make: BridgeMaker = async (url, brand) => {
  const at = new URL('runtime/action-transport.js', base()).href;
  const { ActionBridgeClient } = (await import(/* @vite-ignore */ at)) as {
    ActionBridgeClient: new (url: string, brand: string) => Awaited<ReturnType<BridgeMaker>>;
  };
  return new ActionBridgeClient(url, brand);
};

/** Where the sites are. A host that puts them elsewhere changes this one file. */
async function listed(): Promise<Record<string, string>> {
  const res = await fetch(new URL('release-sites.json', base()));
  if (!res.ok) throw new Error('The list of sites could not be read.');
  const list = (await res.json()) as Record<string, string>;
  return Object.fromEntries(Object.entries(list).map(([k, v]) => [k, new URL(v, base()).href]));
}

export interface Sites {
  list: Record<string, string>;
  skipped: ReadonlySet<string>;
  states: PeerState[] | null;
  parts: Together | null;
  asking: boolean;
  crossings: Crossing[];
  answers: ReadonlyMap<string, Answer>;
  move: (service: string, url: string) => void;
  skip: (service: string, skipped: boolean) => void;
  ask: () => void;
  askAbout: (sets: ReadonlyArray<Record<string, Raw>>) => void;
  /** The services whose part is no longer what this page has. */
  again: () => Promise<string[]>;
}
export const about = (set: Record<string, Raw>): string => JSON.stringify(set);

export function useSites(active: boolean): Sites {
  const [list, setList] = useState<Record<string, string>>({});
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [states, setStates] = useState<PeerState[] | null>(null);
  const [asking, setAsking] = useState(active);
  const [crossings, setCrossings] = useState<Crossing[]>([]);
  const [answers, setAnswers] = useState<ReadonlyMap<string, Answer>>(new Map());
  const going = useRef<AbortController | null>(null);
  const n = useRef(0);

  const peers = useCallback(
    (): Peer[] =>
      Object.entries(list).flatMap(([service, url]) => {
        if (skipped.has(service)) return [];
        let peer: Peer;
        try {
          peer = bridgePeer(service, url, make);
        } catch {
          return [];
        }
        return [
          {
            ...peer,
            call: async (action, args, signal) => {
              const start = performance.now();
              const note = (got: unknown, failed: boolean) =>
                setCrossings((all) =>
                  [
                    {
                      n: ++n.current,
                      service,
                      origin: peer.origin,
                      action,
                      sent: args,
                      got,
                      ms: Math.round(performance.now() - start),
                      failed,
                    },
                    ...all,
                  ].slice(0, 40),
                );
              try {
                const got = await peer.call(action, args, signal);
                note(got, false);
                return got;
              } catch (e) {
                note(e instanceof Error ? e.message : String(e), true);
                throw e;
              }
            },
          },
        ];
      }),
    [list, skipped],
  );

  const ask = useCallback(() => {
    going.current?.abort();
    const mine = new AbortController();
    going.current = mine;
    setAsking(true);
    setAnswers(new Map());
    const all = peers();
    setStates([]);
    void gather(all, {
      signal: mine.signal,
      timeoutMs: 6000,
      onState: (s) => {
        if (!mine.signal.aborted) setStates((l) => [...(l ?? []), s]);
      },
    }).then((got) => {
      if (mine.signal.aborted) return;
      const away = Object.keys(list)
        .filter((s) => !all.some((p) => p.service === s))
        .map((service): PeerState => ({
          peer: { id: service, service, origin: '', call: () => Promise.reject(new Error('Not asked.')) },
          ok: false,
          why: skipped.has(service) ? 'You left this site out.' : 'Its address cannot be read.',
          ms: 0,
          tries: 0,
        }));
      setStates([...got, ...away].sort((a, b) => (a.peer.service < b.peer.service ? -1 : 1)));
      setAsking(false);
    });
  }, [peers, list, skipped]);

  useEffect(() => {
    if (active)
      void listed().then(setList, () => {
        setStates([]);
        setAsking(false);
      });
  }, [active]);
  useEffect(() => {
    if (active && Object.keys(list).length) ask();
    return () => going.current?.abort();
  }, [active, list, ask]);

  const askAbout = useCallback(
    (sets: ReadonlyArray<Record<string, Raw>>) => {
      const all = peers();
      for (const set of sets) {
        const id = about(set);
        setAnswers((m) => new Map(m).set(id, { state: 'asking' }));
        void askOwners(all, set).then((got) => {
          const worst = (['no answer', 'refuses', 'ask a person', 'agrees'] as const).find((a) =>
            got.some((g) => g.answer === a),
          )!;
          const why = got.filter((g) => g.answer === worst).flatMap((g) => g.why);
          setAnswers((m) => new Map(m).set(id, { state: worst, why }));
        });
      }
    },
    [peers],
  );

  const again = useCallback(async () => {
    const live = peers();
    return changedSince(
      (states ?? []).flatMap((s) => {
        const peer = live.find((p) => p.service === s.peer.service);
        return s.ok && peer ? [{ ...s, peer }] : [];
      }),
    );
  }, [peers, states]);

  // Only once each has answered or run out of time: a part that is still on its way is not a missing one.
  const parts = useMemo(
    () => (!asking && states?.some((s) => s.ok) ? together(states, 'Three teams, one release') : null),
    [states, asking],
  );
  return {
    list,
    skipped,
    states,
    parts,
    asking,
    crossings,
    answers,
    move: (service, url) => {
      if (/^https?:\/\/[^\s]+$/i.test(url)) setList((l) => ({ ...l, [service]: url }));
    },
    skip: (service, yes) =>
      setSkipped((s) => {
        const next = new Set(s);
        if (yes) next.add(service);
        else next.delete(service);
        return next;
      }),
    ask,
    askAbout,
    again,
  };
}
