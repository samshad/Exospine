import { countedLabel, ENTRIES_USAGE_LABEL } from '../usage-message';

/** How many items that came back lost their link to a Budget or a Goal. */
export interface LostLinks {
  readonly budget: number;
  readonly goal: number;
}

/** '3 entries restored'; a Transfer is one. */
export function entriesRestoredText(count: number): string {
  return `${countedLabel(count, ENTRIES_USAGE_LABEL)} restored`;
}

/** What the one item that came back lost. */
function itsLinks({ budget, goal }: LostLinks): string {
  if (budget > 0 && goal > 0) return 'Its links to the budget and the goal were removed.';
  return `Its link to the ${budget > 0 ? 'budget' : 'goal'} was removed.`;
}

/** What several items that came back lost, one sentence for each kind. */
function theirLinks({ budget, goal }: LostLinks): string {
  return Object.entries({ budget, goal })
    .filter(([, count]) => count > 0)
    .map(
      ([kind, count]) =>
        `The link to a ${kind} was removed from ${countedLabel(count, ENTRIES_USAGE_LABEL)}.`,
    )
    .join(' ');
}

/** `message`, and after it what `back` restored items lost; `message` alone when nothing was lost. */
export function withLostLinks(message: string, back: number, lost: LostLinks | undefined): string {
  if (lost === undefined) return message;
  return `${message}. ${back === 1 ? itsLinks(lost) : theirLinks(lost)}`;
}
