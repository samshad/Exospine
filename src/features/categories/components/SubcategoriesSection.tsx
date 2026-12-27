import { ReorderList } from '@/components/domain';
import { OwnPressButton } from '@/components/domain/SteadyButton';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { backgroundOf } from '@/shared/lib/modal-route';
import { Trash2Icon } from 'lucide-react';
import { Link, useLocation } from 'react-router';

import type { CategoryDeleteData } from '../model/category-delete-data';
import type { CategoryEditorData } from '../model/category-editor-data';
import { deleteSubcategoryLabel } from '../model/category-messages';

/** A saved main Category's Subcategories: reorder them here, or add one over the list. */
export function SubcategoriesSection({
  subcategories,
  remove,
}: {
  subcategories: CategoryEditorData['subcategories'];
  remove: CategoryDeleteData;
}) {
  const location = useLocation();
  const { items, canAdd, parentId } = subcategories;
  return (
    <section aria-labelledby="subcategories-heading" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 id="subcategories-heading" className="text-sm font-medium">
          Subcategories
        </h3>
        {canAdd && (
          <Button asChild variant="outline" size="sm">
            <Link
              to={`/settings/categories/new?parent=${parentId ?? ''}`}
              state={{ background: backgroundOf(location.state) ?? '/settings/categories' }}
            >
              Add subcategory
            </Link>
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No subcategories yet.</p>
      ) : (
        <ReorderList
          items={items}
          handleLabel={(name) => `Drag to reorder ${name}`}
          onMoveTo={subcategories.moveTo}
          renderActions={(item) => (
            <Tooltip>
              <TooltipTrigger asChild>
                <OwnPressButton
                  variant="ghost"
                  size="sm"
                  className="text-destructive aria-disabled:hover:text-destructive"
                  aria-label={deleteSubcategoryLabel(item.name)}
                  disabled={remove.busy}
                  onClick={() => {
                    remove.runRow(item);
                  }}
                >
                  <Trash2Icon aria-hidden="true" />
                </OwnPressButton>
              </TooltipTrigger>
              <TooltipContent>{deleteSubcategoryLabel(item.name)}</TooltipContent>
            </Tooltip>
          )}
          renderRow={(item) => <span className="font-medium">{item.name}</span>}
        />
      )}
    </section>
  );
}
