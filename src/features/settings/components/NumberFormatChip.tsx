import { Button } from '@/components/ui/button';
import { cn } from 'cn';

/** While off, the pointer changes nothing: a chip keeps its look at rest. */
const OFF_HOVER = {
  chosen: 'aria-disabled:hover:bg-primary',
  other:
    'aria-disabled:hover:bg-background aria-disabled:hover:text-inherit dark:aria-disabled:hover:bg-input/30',
};

interface NumberFormatChipProps {
  label: string;
  chosen: boolean;
  /** A save is running: a press does nothing, and the chip keeps the focus. */
  saving: boolean;
  onClick: () => void;
}

/** One number format to choose. One button for both looks, so that choosing it keeps the focus. */
export function NumberFormatChip({ label, chosen, saving, onClick }: NumberFormatChipProps) {
  return (
    <Button
      type="button"
      variant={chosen ? 'default' : 'outline'}
      aria-pressed={chosen}
      aria-disabled={saving ? true : undefined}
      className={cn(
        'aria-disabled:cursor-default aria-disabled:opacity-50',
        chosen ? OFF_HOVER.chosen : OFF_HOVER.other,
      )}
      onClick={saving ? undefined : onClick}
    >
      {label}
    </Button>
  );
}
