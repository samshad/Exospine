import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ALL_BOOKS_SCOPE,
  type Book,
  type BookChoice,
  type BookScope,
  HOME_BOOK_ID,
  businessChoices,
  scopeLabel,
} from '@/domain';
import { BOOK_TEXT } from '@/shared/lib/common-texts';
import { SEGMENT_CLASS, SEGMENT_GROUP_CLASS } from '@/shared/lib/segment-classes';
import { nextSegmentIndex } from '@/shared/lib/segment-keys';
import { cn } from 'cn';
import { type KeyboardEvent, useRef } from 'react';

interface BookSwitcherProps {
  books: readonly Book[];
  scope: BookScope;
  onChange: (scope: BookScope) => void;
  className?: string | undefined;
}

const HOME: BookScope = { kind: 'one', bookId: HOME_BOOK_ID };
const ALL_BUSINESS_KEY = 'all-business';

function choiceKey(scope: BookScope): string {
  return scope.kind === 'one' ? scope.bookId : ALL_BUSINESS_KEY;
}

function isBusinessScope(scope: BookScope): boolean {
  return scope.kind === 'all-except' || (scope.kind === 'one' && scope.bookId !== HOME_BOOK_ID);
}

interface Segment {
  key: string;
  label: string;
  value: BookScope;
  selected: boolean;
  menu?: readonly BookChoice[];
}

interface BusinessMenuProps {
  choices: readonly BookChoice[];
  scope: BookScope;
  onChange: (scope: BookScope) => void;
  trigger: React.ReactNode;
}

function BusinessMenu({ choices, scope, onChange, trigger }: BusinessMenuProps) {
  return (
    <DropdownMenu>
      {trigger}
      {/* A long Book name wraps inside the space there is instead of running off the screen. */}
      <DropdownMenuContent
        align="end"
        className="max-w-(--radix-dropdown-menu-content-available-width)"
      >
        <DropdownMenuRadioGroup
          value={isBusinessScope(scope) ? choiceKey(scope) : ''}
          onValueChange={(key) => {
            const choice = choices.find((c) => choiceKey(c.scope) === key);
            if (choice) onChange(choice.scope);
          }}
        >
          {choices.map((choice) => (
            <DropdownMenuRadioItem
              key={choiceKey(choice.scope)}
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

/** Segmented control for the viewed Book. Renders nothing without a business Book. */
export function BookSwitcher({ books, scope, onChange, className }: BookSwitcherProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const choices = businessChoices(books);
  const [firstChoice] = choices;
  if (!firstChoice) return null;

  const options: Segment[] = [
    { key: 'all', label: 'All Books', value: ALL_BOOKS_SCOPE, selected: scope.kind === 'all' },
    {
      key: 'home',
      label: 'Home',
      value: HOME,
      selected: scope.kind === 'one' && scope.bookId === HOME_BOOK_ID,
    },
    {
      key: 'business',
      label: scopeLabel(isBusinessScope(scope) ? scope : firstChoice.scope, books),
      value: firstChoice.scope,
      selected: isBusinessScope(scope),
      ...(choices.length > 1 ? { menu: choices } : {}),
    },
  ];
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.selected),
  );

  function move(event: KeyboardEvent, index: number) {
    const next = nextSegmentIndex(event.key, index, options.length);
    if (next === null) return;
    event.preventDefault();
    const target = options[next];
    if (target) onChange(target.value);
    refs.current[next]?.focus();
  }

  return (
    <div role="radiogroup" aria-label={BOOK_TEXT} className={cn(SEGMENT_GROUP_CLASS, className)}>
      {options.map((option, index) => {
        const button = (
          <button
            key={option.key}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            data-label={option.label}
            aria-checked={option.selected}
            tabIndex={index === selectedIndex ? 0 : -1}
            onClick={
              option.menu
                ? undefined
                : () => {
                    onChange(option.value);
                  }
            }
            onKeyDown={(event) => {
              move(event, index);
            }}
            className={cn(
              SEGMENT_CLASS,
              option.selected && 'bg-accent font-bold text-accent-foreground',
            )}
          >
            <span>{option.label}</span>
          </button>
        );
        if (!option.menu) return button;
        return (
          <BusinessMenu
            key={option.key}
            choices={option.menu}
            scope={scope}
            onChange={onChange}
            trigger={<DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>}
          />
        );
      })}
    </div>
  );
}
