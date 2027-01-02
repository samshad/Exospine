import { CategoryPicker } from '@/components/domain';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  type CategoryId,
  type CategoryKind,
  EXPENSE_TEXT,
  INCOME_TEXT,
  NO_CATEGORY_HELP,
  subcategoryChoices,
} from '@/domain';
import { useState } from 'react';

import { bulkCategoryTitle, refundsText } from '../model/bulk-category';
import type { BulkCategoryDialogData } from '../model/bulk-category-dialog';
import { SubcategoryChips } from './SubcategoryChips';

const KINDS = [
  { value: 'expense', label: EXPENSE_TEXT },
  { value: 'income', label: INCOME_TEXT },
] as const;

/**
 * "Change category · N of M": Kind, Category, Subcategory, then "Make refunds?" when it applies.
 * Cancel on "Make refunds?" goes back to the pick, which stays as chosen.
 */
export function BulkCategoryDialog({ data }: { data: BulkCategoryDialogData }) {
  const { categories } = data;
  const [kind, setKind] = useState<CategoryKind>(data.initialKind);
  const [categoryId, setCategoryId] = useState<CategoryId | null>(null);
  const [subcategoryId, setSubcategoryId] = useState<CategoryId | null>(null);
  const [confirming, setConfirming] = useState(false);
  const category = categories.find((c) => c.id === categoryId);
  const refunds = data.refundsFor(kind);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) data.onCancel();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {confirming ? 'Make refunds?' : bulkCategoryTitle(data.eligible, data.selected)}
          </DialogTitle>
          <DialogDescription className={confirming ? undefined : 'sr-only'}>
            {confirming
              ? refundsText(refunds, category?.name ?? '')
              : 'Pick a category for the selected entries.'}
          </DialogDescription>
        </DialogHeader>
        {!confirming && (
          <div className="space-y-4">
            <SegmentedControl
              label="Kind"
              options={KINDS}
              value={kind}
              onChange={(next) => {
                setKind(next);
                setCategoryId(null);
                setSubcategoryId(null);
              }}
            />
            <CategoryPicker
              categories={categories}
              kind={kind}
              value={categoryId}
              subcategoryId={subcategoryId}
              help={NO_CATEGORY_HELP}
              level="both"
              onChange={(id, sub) => {
                setCategoryId(id);
                setSubcategoryId(sub);
              }}
            />
            <SubcategoryChips
              choices={subcategoryChoices(categories, categoryId, subcategoryId)}
              value={subcategoryId}
              onChange={setSubcategoryId}
            />
          </div>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={data.saving}
            onClick={() => {
              if (confirming) setConfirming(false);
              else data.onCancel();
            }}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={categoryId === null || data.saving}
            onClick={() => {
              if (!confirming && refunds > 0) setConfirming(true);
              else if (categoryId !== null) data.onChange({ categoryId, subcategoryId, kind });
            }}
          >
            Change
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
