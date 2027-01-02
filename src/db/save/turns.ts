import type { Statement } from '../client/db-client';
import { type SaveKey, triedOnce } from './save-keys';

type Copies = ReadonlyMap<SaveKey, readonly Statement[]>;

/**
 * A changed Account or Goal goes after all else that waits: its currency changes only while nothing
 * uses it, and what was typed meanwhile is in the old currency. So does a Kind switch or a level
 * move: it is checked against the filed returns with every Entry that waited (#738). A limit mode
 * switch too, so that it never lands ahead of a limit pressed before it (#700). A late link of an
 * Attachment goes last too, since it stamps its Entry and must not land ahead of a write that has
 * read the old stamp (#922).
 */
const goesLast = (key: SaveKey): boolean =>
  key.startsWith('attachment:') ||
  key.startsWith('account-update:') ||
  key.startsWith('goal-update:') ||
  key.startsWith('budget-limit-mode:') ||
  key.startsWith('category-kind:');

/** The changed Goal that a Delete must not overtake: the bin would hold the Goal as it was. */
const editOf = (key: SaveKey): string | undefined =>
  key.startsWith('goal-delete:') ? key.replace('goal-delete:', 'goal-update:') : undefined;

/**
 * The change to try next, in the order written but for the ones that go last; undefined when this
 * pass has tried all it may. Those are `goesLast`, and `goal-delete:<id>` while the changed Goal of
 * that id waits, which is tried before it. One that goes last waits for the next pass while another
 * is still unsaved: storage may recover between two tries of one pass. They never wait for each
 * other, and a `triedOnce` change neither waits nor holds anything up.
 */
export function nextTry(
  pending: Copies,
  tried: Copies,
): [SaveKey, readonly Statement[]] | undefined {
  const waiting = [...pending];
  const untried = ([key, copy]: [SaveKey, readonly Statement[]]) => tried.get(key) !== copy;
  const last = (key: SaveKey) => goesLast(key) || waiting.some(([one]) => one === editOf(key));
  const othersWait = waiting.some(([key]) => !last(key) && !triedOnce(key));
  const next = waiting.find((one) => untried(one) && !(othersWait && last(one[0])));
  return (next && waiting.find((one) => editOf(next[0]) === one[0] && untried(one))) ?? next;
}
