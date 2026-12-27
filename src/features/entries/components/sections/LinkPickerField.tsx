import { SelectField } from '@/components/domain';
import { SelectItem } from '@/components/ui/select';

/** The sentinel of the unlinked picker value (a select item cannot be empty). */
const UNLINKED = '__none__';

/** A picker of the things an Entry links to, "none" first; a link that names none of them reads as none. */
export function LinkPickerField({
  id,
  label,
  noneText,
  linkedId,
  choices,
  disabled,
  error,
  onChange,
}: {
  /** The id of the wrapper the editor focuses. */
  id: string;
  label: string;
  noneText: string;
  linkedId: string | null;
  choices: readonly { id: string; name: string }[];
  disabled: boolean;
  error?: string | undefined;
  onChange: (id: string | null) => void;
}) {
  const linked = choices.find((choice) => choice.id === linkedId);
  return (
    <div id={id} tabIndex={-1} className="outline-none">
      <SelectField
        label={label}
        placeholder={noneText}
        value={linked?.id ?? UNLINKED}
        disabled={disabled}
        error={error}
        onValueChange={(value) => {
          onChange(value === UNLINKED ? null : value);
        }}
      >
        {[{ id: UNLINKED, name: noneText }, ...choices].map(({ id: value, name }) => (
          <SelectItem key={value} value={value}>
            {name}
          </SelectItem>
        ))}
      </SelectField>
    </div>
  );
}
