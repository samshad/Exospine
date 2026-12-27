import { NOTE_MAX, withoutSignJoiner } from '@/domain';

/** A note textarea and its label, for any feature; the label and placeholder can be changed. */
export function NoteField({
  id,
  value,
  onChange,
  label = 'Note (optional)',
  placeholder = 'Add a note',
}: {
  id: string;
  value: string;
  onChange: (note: string) => void;
  label?: string;
  /** Null: the box has no placeholder. */
  placeholder?: string | null;
}) {
  return (
    <>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        maxLength={NOTE_MAX}
        rows={3}
        placeholder={placeholder ?? undefined}
        value={value}
        onChange={(event) => {
          onChange(withoutSignJoiner(event.target.value));
        }}
        className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
      />
    </>
  );
}
