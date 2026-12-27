import { Fragment } from 'react';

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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          More
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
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
