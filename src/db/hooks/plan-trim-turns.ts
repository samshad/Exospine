import type { Entry } from '@/domain';

import { takesFromPlan } from '../repositories/loan-plan-trim';
import { useDatabase } from './database-context';

const lastOf = new WeakMap<object, Promise<void>>();
const earlierOf = new WeakMap<object, Promise<void>>();
const ended = () => undefined;

/** Resolves once the delete before this one has ended; at once when it need not wait. */
export const earlierTrimEnded = (input: object): Promise<void> =>
  earlierOf.get(input) ?? Promise.resolve();

/** A delete that takes its turn. No `mutate`: it would go around the turn. */
export interface DeleteInTurn<Output, Input> {
  readonly mutateAsync: (input: Input) => Promise<Output>;
  readonly isPending: boolean;
}

/**
 * Lets the deletes of this open database that can trim a payment plan read it one after the
 * other: two that read the same plan would both take the same part of it (#663). The next one
 * goes on however the one before it ended. Any other delete runs at once. The press itself is
 * never put off: only its plan waits, with `earlierTrimEnded`.
 */
export function useTrimTurn<Output, Input extends object>(
  { mutateAsync, isPending }: DeleteInTurn<Output, Input>,
  deletedOf: (input: Input) => readonly Entry[],
): DeleteInTurn<Output, Input> {
  const { tracker } = useDatabase();
  return {
    isPending,
    mutateAsync: (input) => {
      if (!takesFromPlan(deletedOf(input))) return mutateAsync(input);
      // A copy, so that the same input pressed twice never waits for itself.
      const own = { ...input };
      const earlier = lastOf.get(tracker);
      if (earlier !== undefined) earlierOf.set(own, earlier);
      const result = mutateAsync(own);
      lastOf.set(tracker, result.then(ended, ended));
      return result;
    },
  };
}
