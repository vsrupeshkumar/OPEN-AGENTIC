/**
 * What makes a team's page an agent site others can put a release together with.
 *
 * Built into one file, team-site.js, that a team serves beside its team.json.
 * The page and the action bridge both register these; through the bridge they run
 * on the team's own origin, in a frame that has no page.
 */
import {
  CALLS,
  PROTOCOL,
  consider,
  fromSettings,
  namedTwice,
  hello,
  partOf,
  type Setting,
  type TeamFile,
} from '../release/exchange';
import { object, text, type ActionDefinition, type ActionRegistryFacade } from './define';

export { runPayments } from '../release/simulate';
export { hello, partOf } from '../release/exchange';

export function teamActions(t: TeamFile, shared: boolean): ActionDefinition[] {
  const bridge = shared ? { availability: 'bridge' as const, callerOrigins: ['*'] } : {};
  return [
    {
      ...bridge,
      name: CALLS.hello,
      description: `Say which release protocols this site speaks, for which service, and how much it shares and keeps to itself. Changes nothing.`,
      effect: 'read',
      inputSchema: object({}),
      execute: () => hello(t),
    },
    {
      ...bridge,
      name: CALLS.part,
      description: `Read what ${t.team} shares about the ${t.service} service: its values, its rules and the changes its agent wants to make. Changes nothing.`,
      effect: 'read',
      inputSchema: object({
        protocol: { type: 'string', enum: [PROTOCOL], description: 'The protocol version.' },
      }),
      execute: () => partOf(t),
    },
    {
      ...bridge,
      name: CALLS.ask,
      description: `Ask whether ${t.team} could live with one of its shared values being set otherwise. The answer comes from its own rules, some of which it does not share. It changes nothing and is no promise: the team decides.`,
      effect: 'read',
      inputSchema: object(
        {
          set: {
            type: 'array',
            minItems: 1,
            maxItems: 20,
            description: 'Shared values, and what each would be.',
            items: object({ name: text('The value.', 200), value: text('Such as 20s.', 500) }, [
              'name',
              'value',
            ]),
          },
        },
        ['set'],
      ),
      // Two values for one name is nothing to say yes or no to.
      execute: (a: { set: Setting[] }) =>
        consider(t, namedTwice(a.set) === undefined ? fromSettings(t, a.set) : {}),
    },
  ];
}

/** registerActions for a site whose team.json is at this address. */
export const registerFrom =
  (teamUrl: URL, shared: boolean) =>
  async (actions: ActionRegistryFacade): Promise<void> => {
    const res = await fetch(teamUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`team.json could not be read: ${res.status}`);
    for (const a of teamActions((await res.json()) as TeamFile, shared)) actions.register(a);
  };
