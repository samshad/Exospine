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
import {
  cloneElement,
  type ComponentProps,
  type KeyboardEvent,
  type ReactElement,
  useRef,
} from 'react';

import { useBusinessMenu } from './use-business-menu';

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

interface BusinessPartProps {
  choices: readonly BookChoice[];
  scope: BookScope;
  onChange: (scope: BookScope) => void;
  button: ReactElement<ComponentProps<'button'>>;
}

/** The Business part with a menu: a plain button until the first press has loaded the menu. */
function BusinessPart({ choices, scope, onChange, button }: BusinessPartProps) {
  const { opened, press } = useBusinessMenu();
  if (!opened) {
    // What the menu's trigger sets while closed, so nothing changes when the menu arrives.
    const closed = {
      'data-state': 'closed',
      'aria-haspopup': 'menu',
      'aria-expanded': false,
      onClick: press,
    } as const;
    return cloneElement(button, closed);
  }
  const { Menu, byKeyboard } = opened;
  return (
    <Menu
      choices={choices}
      value={isBusinessScope(scope) ? choiceKey(scope) : ''}
      choiceKey={choiceKey}
      onChange={onChange}
      byKeyboard={byKeyboard}
      trigger={button}
    />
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
          <BusinessPart
            key={option.key}
            choices={option.menu}
            scope={scope}
            onChange={onChange}
            button={button}
          />
        );
      })}
    </div>
  );
}
