/** The team sites this release is read from, and everything that crossed to them and back. */
import { useState } from 'react';
import type { Sites } from './sites';

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function SitesStrip({ sites }: { sites: Sites }) {
  const [fresh, setFresh] = useState<string | null>(null);
  const services = Object.keys(sites.list);
  if (!services.length) return null;
  return (
    <section className="rel-sites" aria-label="The sites this release is read from">
      <ul>
        {services.map((service) => {
          const s = sites.states?.find((x) => x.peer.service === service);
          const url = new URL(sites.list[service]!);
          const kept = s?.ok ? s.keeps.values + s.keeps.rules : 0;
          return (
            <li key={service} className={!s ? 'asking' : s.ok ? 'here' : 'away'}>
              <i aria-hidden="true" />
              <div>
                <span>
                  <b>{s?.ok ? s.part.team : service.charAt(0).toUpperCase() + service.slice(1)}</b>{' '}
                  <a href={url.href} target="_blank" rel="noreferrer">
                    {url.host + url.pathname.replace(/\/$/, '')}
                  </a>
                </span>
                <span>
                  {!s
                    ? 'Asking…'
                    : s.ok
                      ? `Answered in ${s.ms} ms.${kept ? ` Keeps ${count(kept, 'thing')} to itself.` : ''}`
                      : s.why}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <details>
        <summary>Change who is asked</summary>
        <ul>
          {services.map((service) => (
            <li key={service}>
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  className="clock-switch"
                  checked={!sites.skipped.has(service)}
                  aria-label={`Ask ${service}`}
                  onChange={(e) => sites.skip(service, !e.target.checked)}
                />
              </label>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sites.move(service, String(new FormData(e.currentTarget).get('url')));
                }}
              >
                <input
                  key={sites.list[service]}
                  name="url"
                  type="url"
                  required
                  pattern="https?://.+"
                  title="An address that starts with https:// or http://"
                  defaultValue={sites.list[service]}
                  aria-label={`Address of ${service}`}
                />
                <button className="link-button">Ask there</button>
              </form>
            </li>
          ))}
        </ul>
        <p>
          <button type="button" className="link-button" disabled={sites.asking} onClick={sites.ask}>
            Read all of them again
          </button>
          <button
            type="button"
            className="link-button"
            disabled={sites.asking || !sites.parts}
            onClick={() => {
              setFresh('Asking…');
              void sites
                .again()
                .then((c) =>
                  setFresh(
                    c.length
                      ? `Changed since it was read: ${c.join(', ')}.`
                      : 'Nothing changed since it was read.',
                  ),
                );
            }}
          >
            Has anything changed since?
          </button>
          <span role="status">{fresh}</span>
        </p>
      </details>
    </section>
  );
}

const DOES: Record<string, string> = {
  describe_release_part: 'asked what it shares',
  read_release_part: 'read its part of the release',
  consider_change: 'asked if it can live with a value',
};
export function Crossings({ sites }: { sites: Sites }) {
  if (!sites.crossings.length) return <p>Nothing has crossed yet.</p>;
  const size = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length.toLocaleString('en');
  return (
    <>
      <p>
        Each line is one call to another team’s site, through the bridge of its own agent network. This is all
        that was sent and all that came back. Nothing in it is hidden from the other side, and a site only
        sends what its team marked as shared.
      </p>
      <ol className="rel-crossings" reversed>
        {sites.crossings.map((c) => (
          <li key={c.n}>
            <details>
              <summary>
                <b>{c.service}</b> {DOES[c.action] ?? c.action}{' '}
                <span>
                  {c.failed ? String(c.got) : `${size(c.sent)} bytes out, ${size(c.got)} back, ${c.ms} ms`}
                </span>
              </summary>
              <pre>
                {JSON.stringify({ to: c.origin, action: c.action, sent: c.sent, got: c.got }, null, 2)}
              </pre>
            </details>
          </li>
        ))}
      </ol>
    </>
  );
}
