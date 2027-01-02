import {
  type BookId,
  type Category,
  type CategoryHelp,
  type CategoryId,
  type CategoryKind,
  firstChoices,
  formCategories,
  hiddenCategories,
  leadCategory,
  mainCategoryChoices,
} from '@/domain';
import type { CategoryMatch } from '@/domain/categories/ready-made/search';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Button } from '../ui/button';
import { CategoryPictureMark } from './CategoryIcon';
import { CategoryMoreDialog } from './CategoryMoreDialog';
import { onlyMainKeptText } from './category-search-texts';
import { CategorySearch } from './CategorySearch';
import { ChoiceChip } from './ChoiceChip';

interface CategoryPickerProps {
  /** All of them. */
  categories: readonly Category[];
  kind: CategoryKind;
  /** A main Category. */
  value: CategoryId | null;
  /** The chosen Subcategory, where the place keeps one. */
  subcategoryId?: CategoryId | null;
  onChange: (categoryId: CategoryId, subcategoryId: CategoryId | null) => void;
  help: CategoryHelp;
  /** 'main': the place keeps only main Categories. */
  level: 'main' | 'both';
  /** Only where the form has one Book. */
  bookId?: BookId | null;
  error?: string;
  /** Defaults to "Category". */
  label?: string;
  /** When given, pressing the chosen chip again clears the choice; More never does. */
  onClear?: () => void;
  /** Stay on offer besides the value: a new picker does not know what the form opened with. */
  keep?: readonly (CategoryId | null)[];
}

const NO_KEPT: readonly CategoryId[] = [];

/** What the "only the main category" line speaks of. */
interface MainKeptNote {
  value: CategoryId;
  kind: CategoryKind;
  text: string;
}

/** Search and the first choices of a Kind as toggle chips; `More` opens the full list. */
export function CategoryPicker({
  categories,
  kind,
  value,
  subcategoryId = null,
  onChange,
  help,
  level,
  bookId = null,
  error,
  label = 'Category',
  onClear,
  keep = NO_KEPT,
}: CategoryPickerProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [note, setNote] = useState<MainKeptNote | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  // The choices must not move, and a stored one must stay on offer, while the form is open.
  const [stored] = useState(() => [value, subcategoryId]);
  const [recent] = useState(() => help.recent);
  const chipGroup = useRef<HTMLDivElement>(null);
  const pickedInMore = useRef(false);
  const labelId = useId();
  const errorId = useId();

  const hidden = useMemo(() => {
    const kept = [value, subcategoryId, ...stored, ...keep].filter((id) => id !== null);
    return hiddenCategories(categories, help, { keep: kept, filter: false });
  }, [categories, help, value, subcategoryId, stored, keep]);
  const pickable = mainCategoryChoices(
    formCategories(categories, help, [value, subcategoryId, ...stored, ...keep]),
    kind,
    value,
  );
  const lead = leadCategory(pickable, kind, bookId);
  const chips = firstChoices(pickable, value, { recent, lead });

  if (note && (note.value !== value || note.kind !== kind)) setNote(null);

  // The chosen Category is the only pressed chip.
  const chosenChip = (): HTMLElement | null =>
    chipGroup.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? null;
  // After the commit: by then the results are gone and the chip is drawn.
  useEffect(() => {
    if (focusRequest === 0) return;
    // A key still held must not press the chip: that can clear the choice or its Subcategory.
    spendHeldKeys();
    chosenChip()?.focus();
  }, [focusRequest]);

  const pick = ({ category, parent }: CategoryMatch): void => {
    setNote(null);
    if (!parent) onChange(category.id, null);
    else if (level === 'both') onChange(parent.id, category.id);
    else {
      setNote({ value: parent.id, kind, text: onlyMainKeptText(parent.name, category.name) });
      onChange(parent.id, null);
    }
  };
  // A plain press on a main Category: the chosen one keeps its Subcategory.
  const press = (category: Category): void => {
    setNote(null);
    onChange(category.id, category.id === value ? subcategoryId : null);
  };
  const closeMoreAfterPick = (): void => {
    pickedInMore.current = true;
    setMoreOpen(false);
  };
  const search = { categories, kind, level, hidden, notSureKind: kind };
  const chosen = subcategoryId ?? value;

  return (
    <div className="min-w-0">
      <div className="space-y-1.5">
        <span id={labelId} className="text-sm font-medium">
          {label}
        </span>
        <div role="group" aria-labelledby={labelId} aria-describedby={error ? errorId : undefined}>
          <CategorySearch
            {...search}
            value={chosen}
            onPick={(match) => {
              pick(match);
              setFocusRequest((count) => count + 1);
            }}
            whenEmpty={() => (
              <div ref={chipGroup} className="flex flex-wrap gap-2">
                {chips.map((category) => (
                  <ChoiceChip
                    key={category.id}
                    pressed={category.id === value}
                    onPick={() => {
                      if (category.id === value && onClear !== undefined) {
                        setNote(null);
                        onClear();
                      } else press(category);
                    }}
                  >
                    <CategoryPictureMark
                      category={category}
                      {...(category.id === value && { className: 'text-primary-foreground' })}
                    />
                    {category.name}
                  </ChoiceChip>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setMoreOpen(true);
                  }}
                >
                  More
                </Button>
              </div>
            )}
          />
        </div>
        {error && (
          <p id={errorId} className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      {/* Always in the page, so that a screen reader hears it. */}
      {level === 'main' && (
        <p role="status" className="mt-1.5 text-sm wrap-anywhere text-muted-foreground empty:mt-0">
          {note?.text}
        </p>
      )}
      <CategoryMoreDialog
        open={moreOpen}
        onOpenChange={setMoreOpen}
        search={search}
        pickable={pickable}
        value={chosen}
        onPick={(match) => {
          pick(match);
          closeMoreAfterPick();
        }}
        onPress={(category) => {
          press(category);
          closeMoreAfterPick();
        }}
        onCloseAutoFocus={(event) => {
          if (!pickedInMore.current) return;
          pickedInMore.current = false;
          // Without a chip (the form did not take the pick) the focus goes back to "More".
          const chip = chosenChip();
          if (!chip) return;
          event.preventDefault();
          chip.focus();
        }}
      />
    </div>
  );
}
