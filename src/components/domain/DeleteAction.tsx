import { Trash2Icon } from 'lucide-react';

import { OwnPressButton } from './SteadyButton';

interface DeleteActionProps {
  disabled: boolean;
  onDelete: () => void;
  /** `ghost` is the red text button of an editor footer; `outline` sits among an editor's other actions. */
  variant?: 'ghost' | 'outline';
  size?: 'default' | 'sm';
  /** Draws the trash icon before the label. */
  withIcon?: boolean;
}

/** The red Delete button of an editor (Entry, Transfer, Saved Title, Book, Category). */
export function DeleteAction({
  disabled,
  onDelete,
  variant = 'ghost',
  size = 'default',
  withIcon = false,
}: DeleteActionProps) {
  return (
    <OwnPressButton
      variant={variant}
      size={size}
      className="text-destructive hover:text-destructive aria-disabled:hover:text-destructive"
      disabled={disabled}
      onClick={onDelete}
    >
      {withIcon && <Trash2Icon aria-hidden="true" />}
      Delete
    </OwnPressButton>
  );
}
