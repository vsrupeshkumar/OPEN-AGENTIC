/** Where the team sites are, and how this page reaches them. */
import type { BridgeMaker } from './bridgePeer';

const base = () => new URL('./', document.baseURI).href;
/** The runtime is served as it is, beside the app, and is not part of its bundle. */
export const make: BridgeMaker = async (url, brand) => {
  const at = new URL('runtime/action-transport.js', base()).href;
  const { ActionBridgeClient } = (await import(/* @vite-ignore */ at)) as {
    ActionBridgeClient: new (url: string, brand: string) => Awaited<ReturnType<BridgeMaker>>;
  };
  return new ActionBridgeClient(url, brand);
};

/** A host that puts the sites elsewhere changes this one file. */
export async function listed(): Promise<Record<string, string>> {
  const res = await fetch(new URL('release-sites.json', base()));
  if (!res.ok) throw new Error('The list of sites could not be read.');
  const list = (await res.json()) as Record<string, string>;
  return Object.fromEntries(Object.entries(list).map(([k, v]) => [k, new URL(v, base()).href]));
}
