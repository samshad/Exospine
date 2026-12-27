import { cn } from 'cn';

import { CategoryIcon } from './CategoryIcon';
import { CATEGORY_ICONS } from './icon-choices';

/** "Choose icon": a grid of icons; the chosen one is pressed, pressing it again clears it. */
export function IconPicker({
  value,
  onChoose,
}: {
  value: string | null;
  onChoose: (name: string) => void;
}) {
  return (
    <div role="group" aria-label="Choose icon" className="flex flex-wrap gap-1.5">
      {CATEGORY_ICONS.map(({ name, suggestion }) => (
        <button
          key={name}
          type="button"
          aria-label={`${suggestion} icon`}
          aria-pressed={value === name}
          onClick={() => {
            onChoose(name);
          }}
          className={cn(
            'flex size-9 items-center justify-center rounded-md border text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
            value === name && 'border-primary bg-accent text-accent-foreground',
          )}
        >
          <CategoryIcon name={name} className="size-4" />
        </button>
      ))}
    </div>
  );
}
