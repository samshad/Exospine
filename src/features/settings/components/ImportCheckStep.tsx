import { KeptLine } from '@/components/domain/KeptLine';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  accountLabel,
  type Account,
  type AccountId,
  type CsvFormat,
  type ImportOverrides,
  type ImportPlan,
  missingDuplicateChoices,
} from '@/domain';
import { useKeptFocus } from '@/shared/hooks/use-kept-focus';
import type { KeptState } from '@/shared/lib/kept-state';
import { useId, useRef } from 'react';

import { confirmNoteText } from '../model/import-saved-text';
import { ImportCheckDetails } from './ImportCheckDetails';
import { ImportDuplicates } from './ImportDuplicates';

/** What the page's container gives Import Check, handed through `ImportPage` as one object. */
export interface ImportCheckProps {
  readonly plan: ImportPlan | null;
  readonly existingAccounts: readonly Account[];
  readonly isContextLoading: boolean;
  readonly contextError: string | null;
  readonly isSaving: boolean;
  /** An import is not surely settled, of this file or another: Confirm is off. */
  readonly isHeld: boolean;
  readonly kept: KeptState;
  readonly isReadingAgain: boolean;
  readonly saveError: string | null;
  readonly onUpdateOverrides: (patch: ImportOverrides) => void;
  readonly onBackToMap: () => void;
  readonly onConfirmImport: () => void;
}

interface ImportCheckStepProps extends ImportCheckProps {
  readonly fileName: string;
  readonly format: CsvFormat | null;
  readonly onReset: () => void;
}

const COUNT_ITEMS = [
  { key: 'entriesToSave', label: 'Entries to save', testId: 'count-entries-to-save' },
  { key: 'alreadyPresent', label: 'Already present', testId: 'count-already-present' },
  { key: 'intoClosedAccounts', label: 'Into closed accounts', testId: 'count-into-closed' },
  { key: 'archivedCategories', label: 'Archived categories', testId: 'count-archived-categories' },
  { key: 'archivedBooks', label: 'Archived Books', testId: 'count-archived-books' },
  {
    key: 'oneSidedTransfers',
    label: 'Transfers missing a half',
    testId: 'count-one-sided-transfers',
  },
  { key: 'rowsSkipped', label: 'Skipped rows', testId: 'count-rows-skipped' },
] as const;

function FailureText({ text }: { readonly text: string | null }) {
  if (!text) return null;
  return (
    <div
      role="alert"
      className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      {text}
    </div>
  );
}

/** Interactive Import Check step: counts, Account remapping, new Categories/Books, notes, and skip list. */
export function ImportCheckStep({
  fileName,
  format,
  plan,
  existingAccounts,
  isContextLoading,
  contextError,
  isSaving,
  isHeld,
  kept,
  isReadingAgain,
  saveError,
  onUpdateOverrides,
  onBackToMap,
  onConfirmImport,
  onReset,
}: ImportCheckStepProps) {
  const baseId = useId();
  const missing = plan === null ? 0 : missingDuplicateChoices(plan.possibleDuplicates);
  const note = plan === null ? null : confirmNoteText(missing, plan.counts.entriesToSave);
  const noteId = `${baseId}-note`;
  const confirm = useRef<HTMLButtonElement>(null);
  // Confirm goes off under the focus: the kept line takes it, and Confirm gets it back.
  const keptLine = useKeptFocus(isSaving || isHeld || isReadingAgain, kept.kept, () => {
    confirm.current?.focus();
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>
            <h2>Import Check</h2>
          </CardTitle>
          {format && <Badge variant="secondary">Format: {format}</Badge>}
        </div>
        <CardDescription>{fileName} — review summary before saving to your ledger.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <FailureText text={contextError} />

        {isContextLoading || plan === null ? (
          <p className="text-sm text-muted-foreground">Preparing import plan…</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {COUNT_ITEMS.map((item) => (
                <div key={item.key} className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">{item.label}</dt>
                  <dd data-testid={item.testId} className="text-xl font-semibold">
                    {/* As the summary after the import counts them. */}
                    {plan.counts[item.key] +
                      (item.key === 'rowsSkipped' ? plan.counts.duplicatesSkipped : 0)}
                  </dd>
                </div>
              ))}
            </dl>

            {plan.accountMappings.length > 0 && (
              <div className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold">Accounts</h3>
                {plan.accountMappings.map((item, idx) => {
                  const selectId = `${baseId}-acc-${String(idx)}`;
                  const value = item.matchedAccountId ?? 'new';
                  return (
                    <div
                      key={item.key}
                      className="flex flex-col gap-1.5 rounded-md border p-3 sm:grid sm:grid-cols-[1fr_16rem] sm:items-center sm:gap-4"
                    >
                      <label
                        htmlFor={selectId}
                        className="flex flex-wrap items-center gap-2 text-sm font-medium"
                      >
                        <span className="min-w-0 wrap-anywhere">{item.label}</span>
                        <span className="text-xs text-muted-foreground">
                          ({accountLabel({ name: item.currency, last4: item.last4 })} ·{' '}
                          {item.rowCount} {item.rowCount === 1 ? 'row' : 'rows'})
                        </span>
                        {item.isClosedMatch && <Badge variant="secondary">(Closed)</Badge>}
                      </label>
                      <Select
                        value={value}
                        onValueChange={(next) => {
                          onUpdateOverrides({
                            accountMappings: {
                              [item.key]: next === 'new' ? 'new' : (next as AccountId),
                            },
                          });
                        }}
                      >
                        <SelectTrigger
                          id={selectId}
                          aria-label={`Account mapping for ${accountLabel({ name: item.label, last4: item.last4 })}`}
                          className="min-h-11 w-full text-left wrap-anywhere whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="new">
                            Create new Account: {item.label} (
                            {accountLabel({ name: item.currency, last4: item.last4 })})
                          </SelectItem>
                          {existingAccounts.map((acc) => (
                            <SelectItem key={acc.id} value={acc.id}>
                              {acc.name} ({accountLabel({ name: acc.currency, last4: acc.last4 })})
                              {acc.isClosed ? ' (Closed)' : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  );
                })}
              </div>
            )}

            <ImportDuplicates
              found={plan.possibleDuplicates}
              onUpdateOverrides={onUpdateOverrides}
            />

            <ImportCheckDetails plan={plan} onUpdateOverrides={onUpdateOverrides} />
          </>
        )}

        {/* By the button that was pressed: on a phone the top of the card is off the screen. */}
        <FailureText text={saveError} />
        <KeptLine {...kept} ref={keptLine} />

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" className="min-h-11" onClick={onReset}>
              Choose another file
            </Button>
            {format === 'bank' && (
              <Button type="button" variant="outline" className="min-h-11" onClick={onBackToMap}>
                Back to column mapping
              </Button>
            )}
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            {note !== null && (
              <p id={noteId} className="text-sm text-muted-foreground">
                {note}
              </p>
            )}
            <Button
              ref={confirm}
              type="button"
              className="min-h-11"
              disabled={
                isSaving ||
                isHeld ||
                isReadingAgain ||
                plan === null ||
                missing > 0 ||
                plan.counts.entriesToSave === 0
              }
              onClick={onConfirmImport}
              aria-describedby={note === null ? undefined : noteId}
            >
              {isSaving ? 'Importing…' : 'Confirm Import'}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
