import { type Category, type CategoryId, type CategoryKind, mainCategoryChoices } from '@/domain';
import { useId, useState } from 'react';

import { Button } from '../ui/button';
import { CategoryMoreDialog } from './CategoryMoreDialog';
import { chipCategories } from './category-choices';
import { ChoiceChip } from './ChoiceChip';

interface CategoryPickerProps {
  categories: readonly Category[];
  kind: CategoryKind;
  value: CategoryId | null;
  onChange: (id: CategoryId) => void;
  error?: string;
  /** Defaults to "Category". */
  label?: string;
  /** When given, pressing the chosen chip again clears the choice; More never does. */
  onClear?: () => void;
}

/** The first eight Categories of a kind as toggle chips; `More` opens the full list. */
export function CategoryPicker({
  categories,
  kind,
  value,
  onChange,
  error,
  label = 'Category',
  onClear,
}: CategoryPickerProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const labelId = useId();
  const errorId = useId();
  const pickable = mainCategoryChoices(categories, kind, value);
  const chips = chipCategories(pickable, value);

  return (
    <div className="space-y-1.5">
      <span id={labelId} className="text-sm font-medium">
        {label}
      </span>
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={error ? errorId : undefined}
        className="flex flex-wrap gap-2"
      >
        {chips.map((category) => (
          <ChoiceChip
            key={category.id}
            pressed={category.id === value}
            onPick={() => {
              if (category.id === value && onClear !== undefined) onClear();
              else onChange(category.id);
            }}
          >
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
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
      <CategoryMoreDialog
        open={moreOpen}
        onOpenChange={setMoreOpen}
        categories={pickable}
        value={value}
        onPick={(id) => {
          onChange(id);
          setMoreOpen(false);
        }}
      />
    </div>
  );
}
