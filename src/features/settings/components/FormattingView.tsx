import { CurrencyPicker, SettingsPageHeader } from '@/components/domain';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { type PercentPrecision, type TimeFormat, WEEKDAY_NAMES } from '@/domain';
import { FORMATTING_HINT, FORMATTING_TEXT } from '@/shared/lib/settings-texts';
import { cn } from 'cn';
import { Check } from 'lucide-react';
import { useId } from 'react';

import {
  activeNumberFormatChip,
  customChipLabel,
  type FormattingPageState,
  formatPreviewSamples,
  NUMBER_FORMAT_PRESETS,
  SYSTEM_TEXT,
} from '../model/formatting-view-model';
import { CustomCurrenciesSection, type CustomCurrencyItem } from './CustomCurrenciesSection';
import { CustomCurrencyDialog, type CustomCurrencyDraft } from './CustomCurrencyDialog';
import { CustomSeparatorDialog } from './CustomSeparatorDialog';
import { NumberFormatChip } from './NumberFormatChip';
import { SETTINGS_SWITCH_CLASS } from './settings-switch-class';

export interface FormattingViewProps extends FormattingPageState {
  readonly customCurrencies: readonly CustomCurrencyItem[];
  readonly customCurrencyDialogOpen: boolean;
  readonly editingCustomCurrency: CustomCurrencyItem | null;
  readonly editingCurrencyInUse: boolean;
  readonly customCurrencyError: string | null;
  /** Grows when a save was held back: the dialog then starts again from the stored row. */
  readonly customCurrencyFormVersion: number;
  readonly customCurrencyKept: boolean;
  readonly customCurrencyUnsavedCount: number;
  readonly customCurrencySaveError: string | null;
  readonly openAddCustomCurrency: () => void;
  readonly openEditCustomCurrency: (currency: CustomCurrencyItem) => void;
  readonly closeCustomCurrencyDialog: () => void;
  readonly onSaveCustomCurrency: (draft: CustomCurrencyDraft) => void;
  readonly onDeleteCustomCurrency: (id: string) => void;
}

/** Pure View for `/settings/formatting`. */
export function FormattingView(state: FormattingViewProps) {
  const { settings, previewCurrency, detectedDay, isSaving, savedFlash } = state;
  const activeChip = activeNumberFormatChip(settings);
  const customLabel = customChipLabel(settings);
  const preview = formatPreviewSamples(settings, previewCurrency);
  const shortNumbersId = useId();
  const previewHeadingId = useId();

  return (
    <div className="space-y-6">
      <SettingsPageHeader
        title={FORMATTING_TEXT}
        subtitle={FORMATTING_HINT}
        actions={
          <span
            aria-live="polite"
            className="inline-flex h-6 min-w-16 items-center justify-end gap-1 text-sm font-medium text-primary"
          >
            {savedFlash && (
              <>
                <Check className="size-4 shrink-0" aria-hidden="true" />
                <span>Saved</span>
              </>
            )}
          </span>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Main Currency</CardTitle>
          <p className="text-sm text-muted-foreground">
            Display order only — existing accounts and entries stay in their own currencies.
          </p>
        </CardHeader>
        <CardContent>
          <CurrencyPicker
            currencies={state.currencies}
            value={state.mainCurrency}
            onChange={state.onSelectMainCurrency}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Number format</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {NUMBER_FORMAT_PRESETS.map((preset) => (
              <NumberFormatChip
                key={preset.id}
                label={preset.label}
                chosen={activeChip === preset.id}
                saving={isSaving}
                onClick={() => {
                  state.onSelectNumberPreset(preset.id);
                }}
              />
            ))}
            <NumberFormatChip
              label={customLabel}
              chosen={activeChip === 'custom'}
              saving={isSaving}
              onClick={state.openCustomDialog}
            />
          </div>

          <section aria-labelledby={previewHeadingId} className="rounded-lg border bg-muted/30 p-4">
            <h2
              id={previewHeadingId}
              className="text-xs font-medium text-muted-foreground uppercase"
            >
              Preview
            </h2>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-4">
              <span className="text-xl font-semibold tabular-nums">{preview.amountText}</span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {preview.percentText}
              </span>
            </div>
          </section>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-6 pt-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium">Symbol position</span>
            <SegmentedControl
              label="Symbol position"
              saving={isSaving}
              value={settings.symbolFirst ? 'before' : 'after'}
              onChange={state.onChangeSymbolPosition}
              options={[
                { value: 'before', label: 'Before' },
                { value: 'after', label: 'After' },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <label htmlFor={shortNumbersId} className="text-sm font-medium">
              Short numbers
            </label>
            <label
              htmlFor={shortNumbersId}
              className="inline-flex min-h-11 min-w-12 cursor-pointer items-center justify-center"
            >
              <Switch
                id={shortNumbersId}
                checked={settings.shortNumbers === 'compact'}
                aria-label="Short numbers"
                aria-disabled={isSaving ? true : undefined}
                className={cn(
                  SETTINGS_SWITCH_CLASS,
                  'aria-disabled:cursor-default aria-disabled:opacity-50',
                )}
                onCheckedChange={state.onChangeShortNumbers}
              />
            </label>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium">Percentage precision</span>
            <SegmentedControl
              label="Percentage precision"
              saving={isSaving}
              value={String(settings.percentPrecision)}
              onChange={(value) => {
                state.onChangePercentPrecision(Number(value) as PercentPrecision);
              }}
              options={[
                { value: '0', label: '0 decimals' },
                { value: '1', label: '1 decimal' },
                { value: '2', label: '2 decimals' },
              ]}
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium">Time format</span>
            <SegmentedControl<TimeFormat>
              label="Time format"
              saving={isSaving}
              value={settings.timeFormat}
              onChange={state.onChangeTimeFormat}
              options={[
                { value: 'system', label: SYSTEM_TEXT },
                { value: '12-hour', label: '12-hour' },
                { value: '24-hour', label: '24-hour' },
              ]}
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium">First day of week</span>
            <SegmentedControl
              label="First day of week"
              saving={isSaving}
              value={String(settings.firstDayOfWeek)}
              onChange={(value) => {
                state.onChangeFirstDayOfWeek(Number(value));
              }}
              options={[
                { value: '-1', label: `${SYSTEM_TEXT} (${detectedDay})` },
                { value: '0', label: WEEKDAY_NAMES[0] },
                { value: '1', label: WEEKDAY_NAMES[1] },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      <CustomCurrenciesSection
        currencies={state.customCurrencies}
        saving={isSaving}
        error={state.customCurrencyError}
        onAdd={state.openAddCustomCurrency}
        onEdit={state.openEditCustomCurrency}
        onDelete={state.onDeleteCustomCurrency}
      />

      {state.customDialogOpen && (
        <CustomSeparatorDialog
          open={state.customDialogOpen}
          settings={settings}
          previewCurrency={previewCurrency}
          saving={isSaving}
          onClose={state.closeCustomDialog}
          onSave={state.onSaveCustomSeparators}
        />
      )}

      {state.customCurrencyDialogOpen && (
        <CustomCurrencyDialog
          key={state.customCurrencyFormVersion}
          open={state.customCurrencyDialogOpen}
          editing={state.editingCustomCurrency}
          existingCurrencies={state.customCurrencies}
          inUse={state.editingCurrencyInUse}
          saving={isSaving}
          kept={state.customCurrencyKept}
          unsavedCount={state.customCurrencyUnsavedCount}
          saveError={state.customCurrencySaveError}
          onClose={state.closeCustomCurrencyDialog}
          onSave={state.onSaveCustomCurrency}
        />
      )}
    </div>
  );
}
