// What other agent sites can call, through this site's bridge, on this site's origin.
import { registerFrom } from '../team-site.js';
export const registerActions = registerFrom(new URL('../team.json', import.meta.url), true);
