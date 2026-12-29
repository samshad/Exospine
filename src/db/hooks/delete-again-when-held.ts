import { StorageError } from '../client/storage-error';
import type { AfterStep } from '../save/after-steps';
import type { SaveTracker } from '../save/save-tracker';
import { saveThroughTracker } from '../save/save-write';
import type { UnaskedWrite } from './planned-write';
import { type ReadAgain, readUntilAnswered } from './read-again';

export const notDeleted = () => new StorageError(new Error('Not deleted: it is in use.'));

/**
 * The run of a delete whose guard also holds it back when the row changed after the read
 * (`unchangedSinceNow`): an edit the Save Tracker kept lands just before the delete, so the delete
 * is planned once more and the bin gets the edited row. A delete that is kept itself does the same
 * once it is tried again; a handover waits for that. `refresh` runs
 * after such a late delete.
 */
export function deleteAgainWhenHeld<Output>(
  tracker: SaveTracker,
  plan: () => Promise<UnaskedWrite<Output>>,
  heldBack: (result: Output) => Promise<boolean>,
  refresh: () => unknown,
): Promise<Output> {
  const attempt = async (step: AfterStep, again: ReadAgain, tries: number): Promise<Output> => {
    const { key, statements, result } = await again(plan);
    if (statements.length === 0) return result;
    const late = async (now: AfterStep) => {
      // Nobody waits on it, and the row still in the list is the only thing to tell.
      const how = readUntilAnswered(now, () => undefined);
      if (!(await how(() => heldBack(result)))) return;
      now.notWritten();
      await attempt(now, how, 2);
      void refresh();
    };
    await saveThroughTracker(tracker, key, statements, late, step);
    if (!(await again(() => heldBack(result)))) return result;
    step.notWritten();
    if (tries <= 1) throw notDeleted();
    return attempt(step, again, tries - 1);
  };
  return tracker.after((step) => attempt(step, (read) => read(), 2));
}
