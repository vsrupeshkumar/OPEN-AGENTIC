/** The ruling someone sent in a link, held from the moment the page opens until the visitor closes it. */
import { rulingInHash } from '../../agentic/share';

let text: string | null = null;
const listeners = new Set<() => void>();

const put = (next: string | null): void => {
  text = next;
  for (const l of listeners) l();
};

export function takeSharedRuling(): void {
  const found = rulingInHash(location.hash);
  if (found !== null) put(found);
}
export const sharedRuling = {
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  snapshot: () => text,
  close: () => put(null),
};
