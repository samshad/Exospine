import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { Category } from '@/domain';

const KINDS = [
  { kind: 'expense', title: 'Expense' },
  { kind: 'income', title: 'Income' },
] as const;

/** "Select parent category": the active main Categories of both Kinds. */
export function ParentPickerDialog({
  open,
  choices,
  selectedId,
  onPick,
  onClose,
}: {
  open: boolean;
  choices: readonly Category[];
  selectedId: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Select parent category</DialogTitle>
          <DialogDescription>Choose the main category for this subcategory</DialogDescription>
        </DialogHeader>
        {KINDS.map(({ kind, title }) => {
          const group = choices
            .filter((choice) => choice.kind === kind)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          if (group.length === 0) return null;
          return (
            <div key={kind} className="flex flex-col gap-1">
              <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
              {group.map((choice) => (
                <Button
                  key={choice.id}
                  type="button"
                  variant={choice.id === selectedId ? 'secondary' : 'ghost'}
                  className="h-auto min-h-9 shrink justify-start text-left wrap-anywhere whitespace-normal"
                  aria-pressed={choice.id === selectedId}
                  onClick={() => {
                    onPick(choice.id);
                  }}
                >
                  {choice.name}
                </Button>
              ))}
            </div>
          );
        })}
      </DialogContent>
    </Dialog>
  );
}
