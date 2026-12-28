// The page's own agent uses the same three reads that other sites can call.
import { registerFrom } from './team-site.js';
export const registerActions = registerFrom(new URL('./team.json', import.meta.url), false);
