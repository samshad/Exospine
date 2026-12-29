/** A write held in flight that says when the app's write has reached the hold (#850). */
import type { controlledStart } from './controlled-start';

export function holdWrite(controlled: ReturnType<typeof controlledStart>) {
  const release = controlled.holdWrites();
  const held = controlled.control.holdWrites;
  let waiting = false;
  let refusal: Error | null = null;
  controlled.control.holdWrites = {
    then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
      waiting = true;
      void held?.then(() => {
        if (refusal === null) resolve(undefined);
        else reject(refusal);
      });
    },
  } as Promise<unknown>;
  return {
    reached: () => waiting,
    release,
    /** Lets the held write go, and the storage turns it down with `error`. */
    refuse: (error: Error) => {
      refusal = error;
      release();
    },
  };
}
