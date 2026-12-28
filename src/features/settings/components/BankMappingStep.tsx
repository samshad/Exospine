import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  type BankColumnMap,
  CSV_DATE_FORMATS,
  type CsvDateFormat,
  hasRequiredBankColumns,
  type ParsedCsvTable,
} from '@/domain';
import { useId } from 'react';
import { ColumnSelectRow } from './ColumnSelectRow';
import { UnsignedAmountsChoice } from './UnsignedAmountsChoice';

interface BankMappingStepProps {
  readonly fileName: string;
  readonly headers: readonly string[];
  readonly rowCount: number;
  readonly bankMap: BankColumnMap;
  /** The file's rows, which say whether its amounts need the "without a minus" question. */
  readonly table?: ParsedCsvTable | null;
  readonly error: string | null;
  readonly onUpdateBankMap: (patch: Partial<BankColumnMap>) => void;
  readonly onContinue: () => void;
  readonly onReset: () => void;
}

/** Bank/generic CSV column mapping step with in-place split Debit/Credit toggle and Date Format. */
export function BankMappingStep({
  fileName,
  headers,
  rowCount,
  bankMap,
  table = null,
  error,
  onUpdateBankMap,
  onContinue,
  onReset,
}: BankMappingStepProps) {
  const splitId = useId();
  const decimalId = useId();
  const dateFormatId = useId();
  const canContinue = hasRequiredBankColumns(bankMap);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Map Bank Columns</h2>
        </CardTitle>
        <CardDescription>
          {fileName} ({rowCount.toLocaleString()} {rowCount === 1 ? 'row' : 'rows'}). Match your CSV
          columns to Exospine fields.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <ColumnSelectRow
          label="Date"
          value={bankMap.dateColumn}
          headers={headers}
          onChange={(dateColumn) => {
            onUpdateBankMap({ dateColumn });
          }}
        />

        <div className="flex min-h-11 items-center justify-between gap-4 rounded-md border px-3 py-2">
          <label htmlFor={splitId} className="text-sm font-medium">
            Separate Debit & Credit columns
          </label>
          <Switch
            id={splitId}
            checked={bankMap.amountMode === 'split'}
            onCheckedChange={(checked) => {
              onUpdateBankMap({ amountMode: checked ? 'split' : 'single' });
            }}
          />
        </div>

        {bankMap.amountMode === 'split' ? (
          <div className="flex flex-col gap-4 border-l-2 border-muted pl-4">
            <ColumnSelectRow
              label="Debit"
              value={bankMap.debitColumn}
              headers={headers}
              optional
              onChange={(debitColumn) => {
                onUpdateBankMap({ debitColumn });
              }}
            />
            <ColumnSelectRow
              label="Credit"
              value={bankMap.creditColumn}
              headers={headers}
              optional
              onChange={(creditColumn) => {
                onUpdateBankMap({ creditColumn });
              }}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-4 border-l-2 border-muted pl-4">
            <ColumnSelectRow
              label="Amount"
              value={bankMap.amountColumn}
              headers={headers}
              onChange={(amountColumn) => {
                onUpdateBankMap({ amountColumn });
              }}
            />
            <ColumnSelectRow
              label="Direction (Debit / Credit)"
              value={bankMap.directionColumn}
              headers={headers}
              optional
              onChange={(directionColumn) => {
                onUpdateBankMap({ directionColumn });
              }}
            />
            <UnsignedAmountsChoice
              bankMap={bankMap}
              table={table}
              onUpdateBankMap={onUpdateBankMap}
            />
          </div>
        )}

        <ColumnSelectRow
          label="Category"
          value={bankMap.categoryColumn}
          headers={headers}
          optional
          onChange={(categoryColumn) => {
            onUpdateBankMap({ categoryColumn });
          }}
        />
        <ColumnSelectRow
          label="Title"
          value={bankMap.titleColumn}
          headers={headers}
          optional
          onChange={(titleColumn) => {
            onUpdateBankMap({ titleColumn });
          }}
        />
        <ColumnSelectRow
          label="Note"
          value={bankMap.noteColumn}
          headers={headers}
          optional
          onChange={(noteColumn) => {
            onUpdateBankMap({ noteColumn });
          }}
        />
        <ColumnSelectRow
          label="Account"
          value={bankMap.accountColumn}
          headers={headers}
          optional
          onChange={(accountColumn) => {
            onUpdateBankMap({ accountColumn });
          }}
        />

        <div className="flex flex-col gap-1.5 sm:grid sm:grid-cols-[13rem_1fr] sm:items-center sm:gap-4">
          <label htmlFor={dateFormatId} className="text-sm font-medium">
            Date Format
          </label>
          <Select
            value={bankMap.dateFormat}
            onValueChange={(value) => {
              onUpdateBankMap({ dateFormat: value as CsvDateFormat });
            }}
          >
            <SelectTrigger id={dateFormatId} className="min-h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CSV_DATE_FORMATS.map((fmt) => (
                <SelectItem key={fmt} value={fmt}>
                  {fmt === 'auto' ? 'Auto-detect' : fmt}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-h-11 items-center justify-between gap-4 rounded-md border px-3 py-2">
          <label htmlFor={decimalId} className="text-sm font-medium">
            Decimal comma (e.g. 1.234,56)
          </label>
          <Switch
            id={decimalId}
            checked={bankMap.decimalComma}
            onCheckedChange={(decimalComma) => {
              onUpdateBankMap({ decimalComma });
            }}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" className="min-h-11" onClick={onReset}>
            Choose another file
          </Button>
          <Button type="button" className="min-h-11" disabled={!canContinue} onClick={onContinue}>
            Continue to Import Check
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
