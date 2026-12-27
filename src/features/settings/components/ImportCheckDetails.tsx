import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { type CategoryKind, type ImportOverrides, type ImportPlan, nameKey } from '@/domain';
import { useState } from 'react';

interface ImportCheckDetailsProps {
  readonly plan: ImportPlan;
  readonly onUpdateOverrides: (patch: ImportOverrides) => void;
}

/** New Categories (with Kind toggles), New Business Books, Notes, and expandable skipped rows. */
export function ImportCheckDetails({ plan, onUpdateOverrides }: ImportCheckDetailsProps) {
  const [showSkipped, setShowSkipped] = useState(false);
  const parentCategories = plan.newCategories.filter((c) => c.parentId === null);

  return (
    <>
      {parentCategories.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">New Categories</h3>
          {parentCategories.map((cat) => {
            const subs = plan.newCategories.filter((s) => s.parentId === cat.id);
            return (
              <div
                key={cat.id}
                className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-medium wrap-anywhere">{cat.name}</span>
                  {subs.length > 0 && (
                    <span className="text-xs wrap-anywhere text-muted-foreground">
                      Subcategories: {subs.map((s) => `${s.name} (${s.kind})`).join(', ')}
                    </span>
                  )}
                </div>
                <div
                  role="group"
                  aria-label={`Category kind for ${cat.name}`}
                  className="flex gap-2"
                >
                  {(['expense', 'income'] as const).map((kind: CategoryKind) => (
                    <Button
                      key={kind}
                      type="button"
                      size="sm"
                      variant={cat.kind === kind ? 'default' : 'outline'}
                      aria-pressed={cat.kind === kind}
                      className="min-h-11 capitalize"
                      onClick={() => {
                        onUpdateOverrides({ categoryKinds: { [nameKey(cat.name)]: kind } });
                      }}
                    >
                      {kind}
                    </Button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {plan.newBooks.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">New Business Books</h3>
          <div className="flex flex-wrap gap-2">
            {plan.newBooks.map((book) => (
              <Badge
                key={book.id}
                variant="outline"
                className="max-w-full min-w-0 shrink rounded-lg wrap-anywhere whitespace-normal"
              >
                {book.name}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {plan.notes.length > 0 && (
        <div className="rounded-md border bg-muted/40 p-3 text-sm">
          <h3 className="mb-1 font-semibold">Notes</h3>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {plan.notes.map((note, idx) => (
              <li key={idx} className="break-words">
                {note}
              </li>
            ))}
          </ul>
        </div>
      )}

      {plan.skippedRows.length > 0 && (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 self-start"
            aria-expanded={showSkipped}
            onClick={() => {
              setShowSkipped((prev) => !prev);
            }}
          >
            {showSkipped ? 'Hide' : 'Show'} skipped rows ({plan.skippedRows.length})
          </Button>
          {showSkipped && (
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-3 text-xs text-muted-foreground">
              {plan.skippedRows.map((reason, idx) => (
                <li key={idx} className="break-words">
                  {reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
