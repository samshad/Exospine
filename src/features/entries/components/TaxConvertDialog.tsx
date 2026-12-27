import { EditorDialog } from '@/components/domain';
import { NOT_EXPENSES_TEXT } from '@/domain';
import { useId, useRef } from 'react';

import {
  MAKE_TAX_PAYMENT_TEXT,
  NO_LONGER_EXPENSE_TEXT,
  PERIOD_LABEL,
  type TaxConvertWindow,
} from '../model/tax-convert';

/** The window of "Make it a tax payment". Render it only while open. */
export function TaxConvertDialog({ data }: { data: TaxConvertWindow }) {
  const formRef = useRef<HTMLFormElement>(null);
  const id = useId();
  const short = data.onlyText !== null;
  return (
    <EditorDialog
      title={MAKE_TAX_PAYMENT_TEXT}
      loadFailed={null}
      closeLabel="Close"
      readOnly={short}
      editor={data.editor}
      formRef={formRef}
      fallbackFocus="input"
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        data.returnFocus();
      }}
    >
      {short ? (
        <p>{data.onlyText}</p>
      ) : (
        <>
          <p className="wrap-anywhere">
            {data.amountText}
            <span className="text-muted-foreground"> · {data.dateText}</span>
          </p>
          <fieldset
            aria-describedby={data.error === null ? undefined : `${id}-error`}
            className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
          >
            <legend className="mb-2 text-sm font-medium">{PERIOD_LABEL}</legend>
            {data.periods.map((period) => (
              <label
                key={period.id}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3 has-checked:border-primary"
              >
                <input
                  type="radio"
                  name={`${id}-period`}
                  className="mt-1 accent-primary"
                  checked={data.picked === period.id}
                  aria-invalid={data.error !== null}
                  onChange={() => {
                    data.pick(period.id);
                  }}
                />
                <span className="flex min-w-0 flex-col wrap-anywhere">
                  <span>{period.name}</span>
                  <span className="text-sm text-muted-foreground">{period.bookName}</span>
                  {period.lines.map((line) => (
                    <span key={line} className="text-sm text-muted-foreground">
                      {line}
                    </span>
                  ))}
                </span>
              </label>
            ))}
          </fieldset>
          {data.error !== null && (
            <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
              {data.error}
            </p>
          )}
          <p className="text-sm text-muted-foreground">{NO_LONGER_EXPENSE_TEXT}</p>
          <p className="text-sm text-muted-foreground">{NOT_EXPENSES_TEXT}</p>
        </>
      )}
    </EditorDialog>
  );
}
