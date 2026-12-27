import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from 'cn';
import { ArchiveIcon, Trash2Icon } from 'lucide-react';
import type { RowActions } from '@/shared/lib/row-actions';
import type { ReactNode } from 'react';

import { OwnPressButton } from './SteadyButton';

/** The touch-sized square of a row's icon button. */
export const ROW_ICON_TOUCH = 'size-11';

/** A tooltip around one icon control of a Manage row. */
export function RowIconTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

interface RowIconButtonProps {
  /** The tooltip and accessible name, e.g. "Archive goal". */
  label: string;
  busy: boolean;
  /** Off while something else holds the row; it keeps the focus. */
  off?: boolean;
  onClick: () => void;
}

function RowIconButton({
  label,
  busy,
  off,
  onClick,
  className,
  children,
}: RowIconButtonProps & { className: string; children: ReactNode }) {
  return (
    <RowIconTip label={label}>
      <OwnPressButton
        variant="ghost"
        size="icon"
        className={className}
        aria-label={label}
        disabled={busy}
        off={off ?? false}
        onClick={onClick}
      >
        {children}
      </OwnPressButton>
    </RowIconTip>
  );
}

/** The Archive icon of a Manage row. */
export function ArchiveIconButton(props: RowIconButtonProps) {
  return (
    <RowIconButton {...props} className={ROW_ICON_TOUCH}>
      <ArchiveIcon aria-hidden="true" />
    </RowIconButton>
  );
}

/** The Delete icon of a Manage row. */
export function DeleteIconButton(props: RowIconButtonProps) {
  return (
    <RowIconButton
      {...props}
      className={cn(
        ROW_ICON_TOUCH,
        'text-destructive hover:text-destructive aria-disabled:hover:text-destructive',
      )}
    >
      <Trash2Icon aria-hidden="true" />
    </RowIconButton>
  );
}

/** The icons of an active Manage row: any `leading` ones (e.g. Edit), then Archive and Delete. */
export function ActiveRowActions<Item>({
  item,
  actions,
  archiveLabel,
  deleteLabel,
  leading,
  deleteOff = false,
}: {
  item: Item;
  actions: RowActions<Item>;
  archiveLabel: string;
  deleteLabel: string;
  leading?: ReactNode;
  deleteOff?: boolean;
}) {
  return (
    <>
      {leading}
      {actions.canArchive !== false && (
        <ArchiveIconButton
          label={archiveLabel}
          busy={actions.busy}
          onClick={() => {
            actions.archive(item);
          }}
        />
      )}
      <DeleteIconButton
        label={deleteLabel}
        busy={actions.busy}
        off={deleteOff}
        onClick={() => {
          actions.remove(item);
        }}
      />
    </>
  );
}
