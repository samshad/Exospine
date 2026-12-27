import { SettingsPageHeader } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from 'cn';
import { CheckCircle2Icon, UploadIcon } from 'lucide-react';
import { type ChangeEvent, type DragEvent, useId, useState } from 'react';
import { Link } from 'react-router';

import type { BankColumnMap } from '@/domain';
import { isFocusLost } from '@/shared/hooks/use-kept-focus';
import { IMPORT_COMPLETE_TITLE, importSavedText } from '../model/import-saved-text';
import type { CsvImportState } from '../model/import-state';
import { BankMappingStep } from './BankMappingStep';
import { type ImportCheckProps, ImportCheckStep } from './ImportCheckStep';

interface ImportPageProps {
  readonly state: CsvImportState;
  readonly check: ImportCheckProps;
  readonly onPickFile: (file: File) => Promise<void>;
  readonly onUpdateBankMap: (patch: Partial<BankColumnMap>) => void;
  readonly onContinueFromMap: () => void;
  readonly onReset: () => void;
}

/** "Import Complete" replaces the button that had the focus: its heading takes a lost one. */
function takeLostFocus(heading: HTMLHeadingElement | null) {
  if (heading !== null && isFocusLost()) heading.focus();
}

/** View for `/settings/data-backup/import`: file picker, bank column mapper, check summary, and done state. */
export function ImportPage({
  state,
  check,
  onPickFile,
  onUpdateBankMap,
  onContinueFromMap,
  onReset,
}: ImportPageProps) {
  const fileInputId = useId();
  const [isDragging, setIsDragging] = useState(false);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void onPickFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void onPickFile(file);
  };

  return (
    <section className="flex flex-col gap-6">
      <SettingsPageHeader
        title="Import CSV"
        subtitle="Import Entries from an Exospine v1 export, legacy CSV, or bank statement."
        actions={
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/settings/data-backup">Back to Data & Backup</Link>
          </Button>
        }
      />

      {state.step === 'pick' && (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Select a CSV File</h2>
            </CardTitle>
            <CardDescription>
              Up to 50 MB and 200,000 rows. Exospine v1 and pre-v1 files skip straight to Import
              Check; bank statements open the column mapper.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {state.error && (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {state.error}
              </div>
            )}
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => {
                setIsDragging(false);
              }}
              onDrop={handleDrop}
              className={cn(
                'flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-8 text-center transition-colors',
                isDragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/25',
              )}
            >
              <UploadIcon className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">
                Drag and drop a <code>.csv</code> file here, or choose one from your Device.
              </p>
              <input
                id={fileInputId}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={handleFileChange}
              />
              <Button asChild className="min-h-11">
                <label htmlFor={fileInputId} className="cursor-pointer">
                  Choose CSV file
                </label>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {state.step === 'map' && state.table !== null && state.bankMap !== null && (
        <BankMappingStep
          fileName={state.fileName ?? 'bank.csv'}
          headers={state.table.headers}
          table={state.table}
          rowCount={state.table.rows.length}
          bankMap={state.bankMap}
          error={state.error}
          onUpdateBankMap={onUpdateBankMap}
          onContinue={onContinueFromMap}
          onReset={onReset}
        />
      )}

      {state.step === 'check' && (
        <ImportCheckStep
          {...check}
          fileName={state.fileName ?? 'Selected file'}
          format={state.format}
          onReset={onReset}
        />
      )}

      {state.step === 'done' && state.savedSummary !== null && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CheckCircle2Icon className="size-5 text-emerald-600" aria-hidden="true" />
              <CardTitle>
                <h2 ref={takeLostFocus} tabIndex={-1} className="outline-none">
                  {IMPORT_COMPLETE_TITLE}
                </h2>
              </CardTitle>
            </div>
            <CardDescription>{importSavedText(state.savedSummary)}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 sm:flex-row">
            <Button asChild className="min-h-11">
              <Link to="/entries">View Entries</Link>
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={onReset}>
              Import another file
            </Button>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
