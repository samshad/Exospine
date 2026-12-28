import { Switch } from '@/components/ui/switch';

import type { ScheduledSettingsState } from '../model/scheduled-settings';
import { SETTINGS_SWITCH_CLASS } from './settings-switch-class';

export interface SettingSwitchRowProps {
  readonly id: string;
  readonly label: string;
  readonly caption?: string | undefined;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly saved: boolean;
  readonly onCheckedChange: (next: boolean) => void;
}

/** One Settings switch row: label over caption, the "Saved" flash and a 44px switch target. */
export function SettingSwitchRow({
  id,
  label,
  caption,
  checked,
  disabled,
  saved,
  onCheckedChange,
}: SettingSwitchRowProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block text-sm font-medium">{label}</span>
        {caption ? (
          <span className="block text-xs break-words text-muted-foreground">{caption}</span>
        ) : null}
      </label>
      <div className="flex shrink-0 items-center gap-2">
        <span
          aria-live="polite"
          className="inline-block min-w-10 text-right text-xs font-medium text-primary"
        >
          {saved ? 'Saved' : ''}
        </span>
        <label
          htmlFor={id}
          className="inline-flex min-h-11 min-w-12 cursor-pointer items-center justify-end"
        >
          <Switch
            id={id}
            checked={checked}
            disabled={disabled}
            onCheckedChange={onCheckedChange}
            aria-label={label}
            className={SETTINGS_SWITCH_CLASS}
          />
        </label>
      </div>
    </div>
  );
}

/** The "Scheduled entries" group inside the Settings Entries card (plan §7 C-13). */
export function ScheduledEntriesRows({ state }: { readonly state: ScheduledSettingsState }) {
  return (
    <div className="mt-4 flex flex-col gap-3 border-t pt-4">
      <div>
        <h3 className="text-sm font-semibold">Scheduled entries</h3>
        <p className="text-xs text-muted-foreground">Synced across your devices</p>
      </div>
      {state.rows.map((row) => (
        <SettingSwitchRow
          key={row.key}
          id={`scheduled-${row.key}-switch`}
          label={row.label}
          caption={row.caption}
          checked={state.values[row.key]}
          disabled={state.isPending}
          saved={state.savedKey === row.key}
          onCheckedChange={(next) => {
            state.onToggle(row.key, next);
          }}
        />
      ))}
    </div>
  );
}
