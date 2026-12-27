import type { WaitingSession } from '@/shared/hooks/use-waiting-session';
import {
  isRetryingSave,
  RetryingSaveError,
  toastIfNotKept,
  UncheckedSaveError,
} from '@/shared/lib/retrying-save';
import { useState } from 'react';
import { toast } from 'sonner';

import { heldRows } from './held-rows';

/** What a change came to. `unchecked`: it was sent, but its check keeps failing. */
type Outcome<Result> = { readonly saved: Result } | 'unchecked';

/** Why a kept change that was sent does not count as saved: it wrote nothing, or nobody can tell. */
type NotLanded = 'failed' | 'unchecked';
type Late<Result> = Outcome<Result> | { readonly not: NotLanded };

/** The words of one Save. */
export interface CheckedUpdateTexts<Result> {
  /** Tells what the check after the write found. */
  readonly saved: (result: Result) => void;
  readonly unchecked: string;
  readonly failed: string;
}

/**
 * The Save of a stored row whose write is checked afterwards, through the session of its editor. A
 * change the Save Tracker kept has landed only once it has been checked too, or the check has given
 * up on answering. `useUpdate` is a mutation hook that takes `onLate` and `onUnchecked`; `plain` is
 * the result of a check that found nothing to tell. One whose check can also find that nothing was
 * written, or that ends without an answer, tells `onNotLanded`: the editor is then on again, with
 * the reason. `holds` is false for a new row (see `heldRows`).
 */
export function useCheckedUpdate<Row extends { readonly id: string }, Result>(
  useUpdate: (
    onLate: (result: Result) => void,
    onUnchecked: () => void,
    onNotLanded: (why: NotLanded) => void,
  ) => { readonly mutateAsync: (row: Row) => Promise<Result> },
  plain: Result,
  { holds = true }: { readonly holds?: boolean } = {},
) {
  /** Hands what the check of a kept change tells to the Save that waits; the first one counts. */
  const [late] = useState(() => {
    let listener: (outcome: Late<Result>) => void = () => undefined;
    return {
      listen: (next: (outcome: Late<Result>) => void) => {
        listener = next;
      },
      tell: (outcome: Late<Result>) => {
        listener(outcome);
      },
    };
  });
  const update = useUpdate(
    (result) => {
      late.tell({ saved: result });
    },
    () => {
      late.tell('unchecked');
    },
    (why) => {
      late.tell({ not: why });
    },
  );

  return (session: WaitingSession, row: Row, texts: CheckedUpdateTexts<Result>): void => {
    const say = (outcome: Outcome<Result>) => {
      if (outcome === 'unchecked') toast.error(texts.unchecked);
      else texts.saved(outcome.saved);
    };
    let kept: Outcome<Result> = { saved: plain };
    let notLanded: NotLanded | null = null;
    const checked = new Promise<Late<Result>>((resolve) => {
      late.listen(resolve);
    });
    const send = () =>
      update.mutateAsync(row).catch((error: unknown) => {
        if (!isRetryingSave(error)) throw error;
        const settled = error.settled.then(async (saved) => {
          // Refused, or this tab stopped: no check follows, and the reason is the one it has.
          if (!saved) return false;
          const outcome = await checked;
          if (outcome === 'unchecked' || 'saved' in outcome) {
            kept = outcome;
            return true;
          }
          notLanded = outcome.not;
          return false;
        });
        const whyNot = () => (notLanded === null ? error.whyNot() : texts[notLanded]);
        throw new RetryingSaveError(settled, whyNot, error.unchecked);
      });
    session.run(
      // Held around the check too: a form opened meanwhile waits for the whole result.
      () => (holds ? heldRows.hold([row.id], send()) : send()),
      texts.saved,
      (error) => {
        if (
          session.wait(error, () => {
            say(kept);
          })
        )
          return;
        if (error instanceof UncheckedSaveError) toast.error(texts.unchecked);
        else toastIfNotKept(error, texts.failed);
      },
    );
  };
}
