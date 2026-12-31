import { Fragment, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/** One selection action as the bar shows it: a button, or a menu item inside "More". */
export interface BarAction {
  name: string;
  run: (() => void) | undefined;
  /** The id of the hint line that explains why it is disabled, when it is. */
  describedBy: string | undefined;
  /** That hint's text; the menu shows it under the disabled item (D28). */
  hint: string | null;
  disabled: boolean;
}

/** The actions that do not fit a narrow bar (D27); disabled ones keep their hint link. */
export function SelectionMoreMenu({ actions }: { actions: readonly BarAction[] }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  // A box opens after its rows are read, while the menu is closing: it would take the focused item,
  // soon gone, as its opener and lose the focus on Cancel.
  useEffect(() => {
    if (!open && content.current?.contains(document.activeElement)) {
      trigger.current?.focus({ preventScroll: true });
    }
  }, [open]);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button ref={trigger} type="button" variant="outline" size="sm">
          More
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent ref={content} align="end">
        {actions.map((action) => (
          <Fragment key={action.name}>
            <DropdownMenuItem
              disabled={action.disabled}
              aria-describedby={action.describedBy}
              onSelect={action.run}
            >
              {action.name}
            </DropdownMenuItem>
            {action.describedBy !== undefined && action.hint !== null ? (
              <p id={action.describedBy} className="px-2 pb-1 text-xs text-muted-foreground">
                {action.hint}
              </p>
            ) : null}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
