import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { BookChoice, BookScope } from '@/domain';
import { type ReactNode, useRef } from 'react';

interface BusinessMenuProps {
  choices: readonly BookChoice[];
  /** The key of the viewed choice, empty when no Business choice is viewed. */
  value: string;
  choiceKey: (scope: BookScope) => string;
  onChange: (scope: BookScope) => void;
  /** Whether the keyboard made the press that mounts this menu. */
  byKeyboard: boolean;
  trigger: ReactNode;
}

/** The menu of Business choices. Loaded on first use, and only ever mounted by a press: it starts open. */
export function BusinessMenu({
  choices,
  value,
  choiceKey,
  onChange,
  byKeyboard,
  trigger,
}: BusinessMenuProps) {
  // Radix did not see the key press that opened the menu, so the first item takes focus itself, once.
  const focusFirst = useRef(byKeyboard);
  function takeFocus(node: HTMLDivElement | null) {
    if (!node || !focusFirst.current) return;
    focusFirst.current = false;
    node.focus();
  }

  return (
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      {/* A long Book name wraps inside the space there is instead of running off the screen. */}
      <DropdownMenuContent
        align="end"
        className="max-w-(--radix-dropdown-menu-content-available-width)"
      >
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(key) => {
            const choice = choices.find((c) => choiceKey(c.scope) === key);
            if (choice) onChange(choice.scope);
          }}
        >
          {choices.map((choice, index) => (
            <DropdownMenuRadioItem
              key={choiceKey(choice.scope)}
              {...(index === 0 ? { ref: takeFocus } : {})}
              value={choiceKey(choice.scope)}
              className="wrap-anywhere"
            >
              {choice.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
