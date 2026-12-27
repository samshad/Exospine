import { MoneyAmount } from '@/components/domain';
import { entryTagLabel } from '@/components/domain/loan-tag';
import { Button } from '@/components/ui/button';
import {
  type DuplicateChoice,
  entryDescription,
  formatCivilDate,
  type ImportOverrides,
  type PossibleDuplicate,
  signedAmount,
  SKIP_TEXT,
} from '@/domain';
import { isFocusLost } from '@/shared/hooks/use-kept-focus';
import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

/** How many rows are drawn at a time, so a long file never freezes the page. */
const PAGE = 50;

const CHOICES = [
  ['skip', SKIP_TEXT],
  ['save', 'Save'],
] as const;

interface ImportDuplicatesProps {
  readonly found: readonly PossibleDuplicate[];
  readonly onUpdateOverrides: (patch: ImportOverrides) => void;
}

/** A row or a saved Entry by its title, else by what it is, else by its Category. */
function duplicateName(
  { title, kind, categoryName }: PossibleDuplicate['saved'],
  direction: PossibleDuplicate['direction'],
): string {
  return entryDescription({ title }, entryTagLabel({ kind, direction }) ?? categoryName);
}

/** The rows that look like saved Entries, each with Skip or Save; nothing is chosen beforehand. */
export function ImportDuplicates({ found, onUpdateOverrides }: ImportDuplicatesProps) {
  const baseId = useId();
  const [shown, setShown] = useState(PAGE);
  const list = useRef<HTMLUListElement>(null);
  // The last "Show more" goes away under the focus: the first of its rows takes it.
  useEffect(() => {
    if (shown === PAGE || !isFocusLost()) return;
    list.current?.children[shown - PAGE]?.querySelector('button')?.focus();
  }, [shown]);
  if (found.length === 0) return null;
  const rest = found.length - shown;

  const choose = (rows: readonly PossibleDuplicate[], choice: DuplicateChoice) => {
    onUpdateOverrides({
      duplicateChoices: Object.fromEntries(rows.map((row) => [row.key, choice])),
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">Possible duplicates</h3>
      <p className="text-sm text-muted-foreground">
        {found.length === 1
          ? '1 row looks like an entry you already have: same account, date, amount and direction. Skip it or save it anyway.'
          : `${String(found.length)} rows look like entries you already have: same account, date, amount and direction. Skip them or save them anyway.`}
      </p>
      {found.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {CHOICES.map(([choice, label]) => (
            <Button
              key={choice}
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                choose(found, choice);
              }}
            >
              {label} all
            </Button>
          ))}
        </div>
      )}
      <ul ref={list} className="flex flex-col gap-3">
        {found.slice(0, shown).map((row) => {
          const textId = `${baseId}-${String(row.rowNumber)}`;
          return (
            <li
              key={row.key}
              className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div id={textId} className="flex min-w-0 flex-col gap-1">
                <span className="text-sm font-medium wrap-anywhere">
                  {duplicateName(row, row.direction)}
                </span>
                <span className="flex flex-wrap gap-x-2 text-xs wrap-anywhere text-muted-foreground">
                  <span>{formatCivilDate(row.date)}</span>
                  <span>{row.accountName}</span>
                  <MoneyAmount
                    value={signedAmount(row, row.direction).amount}
                    currency={row.currency}
                    plusSign
                  />
                </span>
                <span className="text-xs wrap-anywhere text-muted-foreground">
                  Already saved as: {duplicateName(row.saved, row.direction)}
                </span>
              </div>
              <div role="group" aria-labelledby={textId} className="flex shrink-0 gap-2">
                {CHOICES.map(([choice, label]) => (
                  <Button
                    key={choice}
                    type="button"
                    size="sm"
                    variant={row.choice === choice ? 'default' : 'outline'}
                    aria-pressed={row.choice === choice}
                    className="min-h-11"
                    onClick={() => {
                      choose([row], choice);
                    }}
                  >
                    {row.choice === choice && <Check aria-hidden="true" />}
                    {label}
                  </Button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      {rest > 0 && (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          onClick={() => {
            setShown(shown + PAGE);
          }}
        >
          Show {Math.min(rest, PAGE)} more
        </Button>
      )}
    </div>
  );
}
