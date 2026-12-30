import { OwnPressButton } from '@/components/domain/SteadyButton';
import { TextField } from '@/components/domain/TextField';

import type { DeviceNameField } from '../model/device-name-texts';

/** "Device name" with "Save". */
export function DeviceNameForm({ field }: { readonly field: DeviceNameField }) {
  return (
    <form
      noValidate
      className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        field.onSave();
      }}
    >
      <div className="min-w-0 flex-1">
        <TextField
          id="sync-device-name"
          label="Device name"
          value={field.value}
          error={field.error}
          className="min-h-11"
          onChange={field.onChange}
        />
      </div>
      {/* The form's submit saves; the margin is the height of the label. */}
      <OwnPressButton
        type="submit"
        variant="outline"
        className="min-h-11 w-full sm:mt-6.5 sm:w-auto"
        disabled={field.busy || field.loading}
        onClick={() => undefined}
      >
        Save
      </OwnPressButton>
    </form>
  );
}
