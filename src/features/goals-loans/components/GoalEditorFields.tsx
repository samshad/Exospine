import {
  CivilDateInput,
  ColourSwatches,
  MoreOptions,
  SwitchRow,
  TouchedAmountField,
} from '@/components/domain';
import { IconPicker } from '@/components/domain/IconPicker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { CURRENCY_TEXT } from '@/shared/lib/common-texts';
import { SHOW_ON_OVERVIEW_TEXT } from '@/shared/lib/field-texts';

import type { GoalEditorData } from '../model/goal-editor';
import { CURRENCY_LOCKED_TEXT, RECURRING_CONTRIBUTION_TEXT } from '../model/goal-text';
import { TARGET_DATE_LABEL } from '../model/loan-messages';

/** The Recurring contribution action; it waits for a clean form. */
export function RecurringContributionAction({ data }: { data: GoalEditorData }) {
  return (
    <Button
      type="button"
      variant="outline"
      disabled={data.saving || data.dirty}
      onClick={data.contribute}
    >
      {RECURRING_CONTRIBUTION_TEXT}
    </Button>
  );
}

/** Icon, name, target, currency and target date with the pace hint. */
export function GoalBasicsFields({ data }: { data: GoalEditorData }) {
  const { form, change, errors, currency } = data;
  return (
    <>
      <IconPicker
        value={form.icon}
        onChoose={(icon) => {
          change({ icon: icon === form.icon ? null : icon });
        }}
      />
      <div className="space-y-1.5">
        <label htmlFor="goal-name" className="text-sm font-medium">
          Goal name
        </label>
        <Input
          id="goal-name"
          autoFocus
          autoCapitalize="words"
          maxLength={100}
          placeholder="e.g. Emergency fund"
          value={form.name}
          aria-invalid={errors.name === undefined ? undefined : true}
          aria-describedby={errors.name === undefined ? undefined : 'goal-name-error'}
          onChange={(event) => {
            change({ name: event.target.value });
          }}
          onBlur={() => {
            data.touch('name');
          }}
        />
        {errors.name !== undefined && (
          <p id="goal-name-error" className="text-sm text-destructive">
            {errors.name}
          </p>
        )}
      </div>
      {currency !== null && (
        <TouchedAmountField
          id="goal-target"
          label="Target amount"
          value={form.targetText}
          currency={currency}
          error={errors.amount}
          onChange={(targetText) => {
            change({ targetText });
          }}
          onTouch={() => {
            data.touch('amount');
          }}
        />
      )}
      {data.currencies.length > 1 && form.currency !== null && (
        <div className="space-y-1.5">
          <SegmentedControl
            label={CURRENCY_TEXT}
            options={data.currencies.map((code) => ({ value: code, label: code }))}
            value={form.currency}
            disabled={data.currencyLocked}
            onChange={(code) => {
              change({ currency: code });
            }}
          />
          {(data.currencyLocked || errors.currency !== undefined) && (
            <p className="text-sm text-muted-foreground">{CURRENCY_LOCKED_TEXT}</p>
          )}
        </div>
      )}
      <CivilDateInput
        id="goal-date"
        label={TARGET_DATE_LABEL}
        value={form.targetDate}
        error={errors.date}
        onChange={(targetDate) => {
          change({ targetDate });
        }}
      >
        {data.pace !== null && <p className="text-sm text-muted-foreground">{data.pace}</p>}
      </CivilDateInput>
    </>
  );
}

/** The folded "More options": Colour and Show on Overview. */
export function GoalMoreOptions({ data }: { data: GoalEditorData }) {
  const { form, change } = data;
  return (
    <MoreOptions id="goal-more-options">
      <div className="space-y-1.5">
        <span className="text-sm font-medium">Colour</span>
        <ColourSwatches
          value={form.colour}
          disabled={data.saving}
          onChange={(colour) => {
            change({ colour });
          }}
        />
      </div>
      <SwitchRow
        id="goal-show-overview"
        label={SHOW_ON_OVERVIEW_TEXT}
        checked={form.isPinned}
        onChange={(isPinned) => {
          change({ isPinned });
        }}
      />
    </MoreOptions>
  );
}
