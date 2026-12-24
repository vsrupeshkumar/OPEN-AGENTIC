/**
 * Another team's site as something to ask: its action bridge, in a hidden frame
 * on that site's own origin. The frame is the runtime's; nothing here reads
 * another origin's page or files.
 */
import type { Peer } from '../release/exchange';

/** The part of the runtime's action-transport.js that is used. */
export interface BridgeClient {
  connect(popup?: boolean, signal?: AbortSignal): Promise<void>;
  request(type: 'execute', payload: Record<string, unknown>): Promise<unknown>;
  dispose(): void;
}
export type BridgeMaker = (url: string, brand: string) => BridgeClient | Promise<BridgeClient>;

/** Where a site's bridge is: where its manifest says, or where the site builder puts it when no other origin may read that. */
export async function bridgeOf(
  site: string,
  get: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<string> {
  const base = new URL(site.endsWith('/') ? site : `${site}/`);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password)
    throw new Error('A site’s address starts with https:// or http://.');
  let path = './bridge/action-bridge.html';
  try {
    const res = await get(new URL('agent-manifest.json', base), {
      credentials: 'omit',
      signal: signal ?? null,
    });
    const m = res.ok ? ((await res.json()) as { actions?: { bridge?: unknown } }) : null;
    if (typeof m?.actions?.bridge === 'string') path = m.actions.bridge;
  } catch {
    // The host does not let other origins read files. The bridge does not need it to.
  }
  const url = new URL(path, base);
  if (url.origin !== base.origin) throw new Error('Its bridge is on another site’s address.');
  await there(url.href, get, signal);
  return url.href;
}

/** A frame that cannot load says nothing, so find out first whether anything is there. */
async function there(url: string, get: typeof fetch, signal?: AbortSignal): Promise<void> {
  let res: Response;
  try {
    // Another origin's answer cannot be read this way, only that there is one.
    res = await get(url, { mode: 'no-cors', credentials: 'omit', signal: signal ?? null });
  } catch {
    throw new Error(signal?.aborted ? 'No answer in time.' : 'Nothing answers at this address.');
  }
  if (res.type !== 'opaque' && !res.ok) throw new Error('There is no agent bridge at this address.');
}

/** A site to ask. Each call has a frame of its own, so one that hangs holds up nothing else. */
export function bridgePeer(
  service: string,
  site: string,
  make: BridgeMaker,
  get: typeof fetch = fetch,
): Peer {
  let bridge: Promise<string> | undefined;
  return {
    id: service,
    origin: new URL(site).origin,
    service,
    call: async (action, args, signal) => {
      bridge ??= bridgeOf(site, get, signal);
      const url = await bridge.catch((e: unknown) => {
        bridge = undefined;
        throw e;
      });
      const client = await make(url, service);
      const stop = () => client.dispose();
      signal.addEventListener('abort', stop, { once: true });
      try {
        if (signal.aborted) throw new Error('Cancelled.');
        await client.connect(false, signal);
        return await client.request('execute', {
          name: action,
          args,
          requestId: crypto.randomUUID(),
          slyData: {},
        });
      } finally {
        signal.removeEventListener('abort', stop);
        client.dispose();
      }
    },
  };
}
