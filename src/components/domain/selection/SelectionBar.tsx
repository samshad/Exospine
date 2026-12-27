import { Button } from '@/components/ui/button';
import { useId, useState } from 'react';

import { useElementWidth } from '@/shared/hooks/use-element-width';

import type { SelectionActions, SelectionBarState } from '@/domain';
import { SelectionMoreMenu, type BarAction } from './SelectionMoreMenu';

interface SelectionBarProps {
  state: SelectionBarState;
  /** "Book" shows only when a Business Book exists (Q21). */
  showBook?: boolean;
  /** `entries` is the Entries bar; `goal` is the Goal page bar: count, Select all, Remove, Clear. */
  tools?: 'entries' | 'goal';
  /** A bulk action is running: "Saving…". */
  saving?: boolean;
  actions?: SelectionActions;
  onSelectAll: () => void;
  onEdit?: (id: string) => void;
  onClear: () => void;
}

const EDIT_HINT = 'Select 1 entry to edit';

/** One row of bar buttons, in order; "Clear" is the quiet (ghost) one. */
function BarButtons({ items }: { items: readonly BarAction[] }) {
  return items.map((item) => (
    <Button
      key={item.name}
      type="button"
      variant={item.name === 'Clear' ? 'ghost' : 'outline'}
      size="sm"
      disabled={item.disabled}
      aria-describedby={item.describedBy}
      onClick={item.run}
    >
      {item.name}
    </Button>
  ));
}

/** The bar above the list while rows are selected (03 §2.3.1). */
export function SelectionBar({
  state,
  showBook = false,
  tools = 'entries',
  saving = false,
  actions = {},
  onSelectAll,
  onEdit,
  onClear,
}: SelectionBarProps) {
  const { editId } = state;
  const goal = tools === 'goal';
  const hintId = useId();
  const hints = (
    goal
      ? []
      : [
          { key: 'edit', text: state.count >= 2 && editId === null ? EDIT_HINT : null },
          { key: 'copy', text: state.canCopy ? (actions.hints?.copy ?? null) : null },
          { key: 'account', text: actions.hints?.account ?? null },
        ]
  ).filter((hint): hint is { key: string; text: string } => hint.text !== null);
  // The reason a button is disabled shows as a line under the count (a tooltip on a disabled
  // button never shows on touch, and the button ignores the pointer), tied by aria-describedby.
  const action = (
    name: string,
    run: (() => void) | undefined,
    hint?: 'edit' | 'copy' | 'account',
  ): BarAction => {
    const described = hints.some((h) => h.key === hint) ? `${hintId}-${hint ?? ''}` : undefined;
    return {
      name,
      run,
      describedBy: described,
      hint: hints.find((h) => h.key === hint)?.text ?? null,
      disabled: saving || run === undefined || described !== undefined,
    };
  };
  // Edit, Copy, Category, Account and Book go into "More" when the bar is narrow (D27);
  // the count, Select all, Delete and Clear always stay on the bar.
  const goalTools = [action('Remove from this goal', actions.removeGoal)];
  const entryTools = [
    action(
      'Edit',
      editId === null || onEdit === undefined
        ? undefined
        : () => {
            onEdit(editId);
          },
      'edit',
    ),
    ...(state.canCopy ? [action('Copy to account…', actions.copy, 'copy')] : []),
    action('Category', actions.category),
    action('Account', actions.account, 'account'),
    ...(showBook ? [action('Book', actions.book)] : []),
    ...(actions.removeBudget === undefined
      ? []
      : [action('Remove from this budget', actions.removeBudget)]),
  ];
  const middle = goal ? goalTools : entryTools;
  const countText = `${String(state.count)} selected${state.readOnlyArchive ? ' · Includes closed accounts' : ''}`;
  const selectAll = action('Select all', onSelectAll);
  const end = [...(goal ? [] : [action('Delete', actions.delete)]), action('Clear', onClear)];
  // Every action stays on the bar exactly while the count (with its hint lines) plus one row of
  // all the buttons fits its width. The row is measured from a hidden copy that never changes
  // with the mode, so the choice cannot flip back and forth (D27). In narrow mode the hints move
  // into the More menu under their disabled items (D28), so the bar is just one line.
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  const barWidth = useElementWidth(bar);
  const rowWidth = useElementWidth(row);
  const narrow = barWidth !== null && rowWidth !== null && rowWidth > barWidth;
  return (
    <div
      ref={setBar}
      role="toolbar"
      aria-label="Selection"
      className="relative flex flex-wrap items-center gap-2 rounded-md border bg-muted px-3 py-2"
    >
      <div className="mr-auto grid gap-0.5">
        <p className="text-sm font-medium">{countText}</p>
        {/* Hints sit under the count, beside the buttons, so they add no row to the bar (D26). */}
        {narrow
          ? null
          : hints.map((hint) => (
              <p
                key={hint.key}
                id={`${hintId}-${hint.key}`}
                className="text-xs text-muted-foreground"
              >
                {hint.text}
              </p>
            ))}
      </div>
      {saving ? <span className="text-sm text-muted-foreground">Saving…</span> : null}
      <BarButtons items={[selectAll]} />
      {narrow ? <SelectionMoreMenu actions={middle} /> : <BarButtons items={middle} />}
      <BarButtons items={end} />
      <div aria-hidden inert className="invisible absolute top-0 left-0 h-0 w-full overflow-hidden">
        <div ref={setRow} className="flex w-max items-center gap-2">
          {/* The text comes from CSS so the copy adds no second copy of it to the page text. */}
          <div className="grid gap-0.5">
            <p
              data-text={countText}
              className="text-sm font-medium before:content-[attr(data-text)]"
            />
            {hints.map((hint) => (
              <p
                key={hint.key}
                data-text={hint.text}
                className="text-xs before:content-[attr(data-text)]"
              />
            ))}
          </div>
          {saving ? <span className="text-sm">Saving…</span> : null}
          <BarButtons items={[selectAll, ...middle, ...end]} />
        </div>
      </div>
    </div>
  );
}
