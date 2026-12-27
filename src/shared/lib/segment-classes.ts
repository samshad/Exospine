/** The track of a segmented switch. Parts that do not fit beside each other go to a next row. */
export const SEGMENT_GROUP_CLASS =
  'inline-flex max-w-full min-w-0 flex-wrap rounded-3xl border bg-muted p-0.5';

/**
 * One part of a segmented switch: as wide as its label, so a label breaks only when it alone is
 * wider than the switch. The radius is half the least height: round on one line, and small enough
 * to leave the corners of a label of more lines alone.
 *
 * The chosen label is bold, so every part keeps room for its bold label and none moves when
 * another is chosen. An unseen bold copy, which screen readers skip, lies in the same cell as the
 * label: give the button `data-label` with the label, and put the label itself in a `span`.
 */
export const SEGMENT_CLASS =
  'grid min-h-9 max-w-full min-w-0 flex-auto items-center rounded-[18px] px-3 py-1 text-sm wrap-anywhere text-muted-foreground outline-none *:[grid-area:1/1] after:invisible after:font-bold after:content-[attr(data-label)] after:[grid-area:1/1] focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50';
