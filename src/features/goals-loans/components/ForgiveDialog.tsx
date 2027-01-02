import { CategoryPicker, EditorDialog } from '@/components/domain';
import { KeptLine } from '@/components/domain/KeptLine';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { LOAN_SETTLED_TEXT, NO_CATEGORY_HELP } from '@/domain';
import { LOAN_LOAD_FAILED_TEXT } from '@/domain/loans/loan-pay-text';
import { useRef } from 'react';

import {
  COUNT_QUESTION_TEXT,
  DONT_COUNT_TEXT,
  FORGIVE_BODY_TEXT,
  FORGIVE_TITLE_TEXT,
  type ForgiveCounting,
  type ForgiveData,
} from '../model/forgive-form';

const NOTE = 'text-sm text-muted-foreground';
// Below 360 px the segments stack full width; nothing is hidden (owner decision 4).
const STACK =
  '[&>[role=radiogroup]]:flex max-[359px]:[&>[role=radiogroup]]:flex-col max-[359px]:[&_[role=radio]]:w-full';

/**
 * The Forgive remaining dialog over a Loan page (03 §2.5.10, stories 86, 87), in the editor shell
 * its twin uses: while the Loan loads it shows the title and a Cancel, never an empty sheet.
 */
export function ForgiveDialog({ data }: { data: ForgiveData }) {
  const { view, form } = data;
  const formRef = useRef<HTMLFormElement>(null);
  const options: readonly { value: ForgiveCounting; label: string }[] = [
    { value: 'none', label: DONT_COUNT_TEXT },
    { value: 'count', label: view?.countLabel ?? '' },
  ];
  return (
    <EditorDialog
      title={FORGIVE_TITLE_TEXT}
      loadFailed={data.loadFailed ? LOAN_LOAD_FAILED_TEXT : null}
      closeLabel="Cancel"
      readOnly={view?.settled === true}
      editor={{ ...data, save: data.submit }}
      saveBlocked={data.kept || !view?.canSubmit}
      submitLabel={FORGIVE_TITLE_TEXT}
      formRef={formRef}
      fallbackFocus="[role=radio]"
    >
      {view !== null && <p className={NOTE}>{view.name}</p>}
      {view?.settled === true && <p>{LOAN_SETTLED_TEXT}</p>}
      {view !== null && !view.settled && (
        <>
          <div className="flex flex-col gap-1">
            <p>{view.hint}</p>
            <p className={NOTE}>{FORGIVE_BODY_TEXT}</p>
          </div>
          <div className={STACK}>
            <SegmentedControl
              label={COUNT_QUESTION_TEXT}
              options={options}
              value={form.counting}
              disabled={data.saving}
              onChange={(counting) => {
                data.change({ counting });
              }}
            />
          </div>
          {form.counting === 'count' &&
            (view.noCategory === null ? (
              <CategoryPicker
                categories={view.categories}
                kind={view.kind}
                value={view.categoryId}
                help={NO_CATEGORY_HELP}
                level="main"
                onChange={(categoryId) => {
                  data.change({ categoryId });
                }}
              />
            ) : (
              <p className={NOTE}>{view.noCategory}</p>
            ))}
          {data.error !== null && (
            <p
              role="alert"
              className="rounded-md border border-destructive p-2 text-sm text-destructive"
            >
              {data.error}
            </p>
          )}
          <KeptLine kept={data.kept} unsavedCount={data.unsavedCount} />
        </>
      )}
    </EditorDialog>
  );
}
