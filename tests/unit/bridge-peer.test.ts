/** Asking another team's site: where its bridge is, one frame for each call, and nothing left open. */
import { describe, expect, it, vi } from 'vitest';
import { bridgeOf, bridgePeer, type BridgeClient } from '../../src/agentic/bridgePeer';

type Get = typeof fetch;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** What a browser gives for another origin's page: that there is one, and nothing about it. */
const opaque = () => ({ type: 'opaque', ok: false }) as unknown as Response;
const web =
  (pages: Record<string, () => Response>): Get =>
  (url) => {
    const page = pages[String(url)];
    return page ? Promise.resolve(page()) : Promise.reject(new TypeError('Failed to fetch'));
  };
const SITE = 'https://checkout.example/app/';
const BRIDGE = `${SITE}bridge/action-bridge.html`;

describe('finding the bridge', () => {
  it('goes where the manifest says', async () => {
    const get = web({
      [`${SITE}agent-manifest.json`]: () => json({ actions: { bridge: './other/b.html' } }),
      [`${SITE}other/b.html`]: opaque,
    });
    expect(await bridgeOf(SITE, get)).toBe(`${SITE}other/b.html`);
    // A missing slash at the end is not a different site.
    expect(await bridgeOf(SITE.slice(0, -1), get)).toBe(`${SITE}other/b.html`);
  });
  it('goes to the usual place when the manifest may not be read', async () => {
    expect(await bridgeOf(SITE, web({ [BRIDGE]: opaque }))).toBe(BRIDGE);
    expect(
      await bridgeOf(SITE, web({ [`${SITE}agent-manifest.json`]: () => json({}, 404), [BRIDGE]: opaque })),
    ).toBe(BRIDGE);
  });
  it('does not follow a manifest to another site', async () => {
    const get = web({
      [`${SITE}agent-manifest.json`]: () => json({ actions: { bridge: 'https://else.example/b.html' } }),
    });
    await expect(bridgeOf(SITE, get)).rejects.toThrow('another site');
  });
  it('says at once that nothing is there', async () => {
    await expect(bridgeOf(SITE, web({}))).rejects.toThrow('Nothing answers at this address.');
    await expect(bridgeOf(SITE, web({ [BRIDGE]: () => json({}, 404) }))).rejects.toThrow('no agent bridge');
  });
  it('refuses an address that is not a web site', async () => {
    for (const bad of ['javascript:alert(1)//', 'file:///etc/passwd/', 'https://me:secret@checkout.example/'])
      await expect(bridgeOf(bad, web({}))).rejects.toThrow('starts with https://');
  });
});

describe('asking', () => {
  const client = (request: BridgeClient['request'] = () => Promise.resolve({ fine: true })) => ({
    connect: vi.fn(() => Promise.resolve()),
    request: vi.fn(request),
    dispose: vi.fn(),
  });
  const get = web({ [BRIDGE]: opaque });

  it('opens a frame for each call, and closes it again', async () => {
    const made: Array<ReturnType<typeof client>> = [];
    const peer = bridgePeer(
      'checkout',
      SITE,
      () => {
        const c = client();
        made.push(c);
        return c;
      },
      get,
    );
    expect(peer).toMatchObject({ service: 'checkout', origin: 'https://checkout.example' });
    const { signal } = new AbortController();
    expect(await peer.call('get_release_part', {}, signal)).toEqual({ fine: true });
    await peer.call('get_release_part', {}, signal);
    expect(made).toHaveLength(2);
    for (const c of made) expect(c.dispose).toHaveBeenCalledOnce();
    const ids = made.map((c) => c.request.mock.calls[0]![1] as { requestId: string });
    expect(ids[0]!.requestId).not.toBe(ids[1]!.requestId);
    expect(ids[0]).toMatchObject({ name: 'get_release_part', args: {}, slyData: {} });
  });
  it('closes it when the site fails, and passes the reason on', async () => {
    const c = client(() => Promise.reject(new Error('Not today.')));
    const peer = bridgePeer('checkout', SITE, () => c, get);
    await expect(peer.call('x', {}, new AbortController().signal)).rejects.toThrow('Not today.');
    expect(c.dispose).toHaveBeenCalled();
  });
  it('closes it the moment the question is cancelled', async () => {
    const c = client(() => new Promise(() => {}));
    const peer = bridgePeer('checkout', SITE, () => c, get);
    const stop = new AbortController();
    void peer.call('x', {}, stop.signal).catch(() => {});
    await vi.waitFor(() => expect(c.request).toHaveBeenCalled());
    expect(c.dispose).not.toHaveBeenCalled();
    stop.abort();
    expect(c.dispose).toHaveBeenCalled();
  });
  it('looks for the bridge again after it was not found', async () => {
    let up = false;
    const peer = bridgePeer(
      'checkout',
      SITE,
      () => client(),
      (u) => (up && String(u) === BRIDGE ? Promise.resolve(opaque()) : Promise.reject(new TypeError('no'))),
    );
    const { signal } = new AbortController();
    await expect(peer.call('x', {}, signal)).rejects.toThrow('Nothing answers');
    up = true;
    expect(await peer.call('x', {}, signal)).toEqual({ fine: true });
  });
});
