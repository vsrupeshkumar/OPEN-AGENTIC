/** The ruling someone sent in a link, held from the moment the page opens until the visitor closes it. */
import { journalFromLink, openJournal } from '../../agentic/backtest';
import { sentInHash } from '../../agentic/share';

let text: string | null = null;
const listeners = new Set<() => void>();

const put = (next: string | null): void => {
  text = next;
  for (const l of listeners) l();
};

export function takeSharedRuling(): void {
  const found = sentInHash(location.hash, 'ruling');
  if (found !== null) put(found);
  const journal = sentInHash(location.hash, 'journal');
  if (journal !== null) {
    const file = journalFromLink(journal);
    if (file) openJournal.set(file);
    else openJournal.fail('That link does not hold a whole journal. Ask for it again.');
  }
}
export const sharedRuling = {
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  snapshot: () => text,
  close: () => put(null),
};
