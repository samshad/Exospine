import { SEARCH_CATEGORIES_TEXT } from '@/shared/lib/field-texts';
import { type KeyboardEvent, useEffect, useRef } from 'react';

import { Input } from '../ui/input';

interface CategorySearchFieldProps {
  text: string;
  onText: (text: string) => void;
  /** What the search found, said aloud; '' for nothing. */
  status: string;
}

/**
 * The "Search categories" field and its status line. Enter does not save the form around it, and
 * Escape empties a field with text before it closes anything.
 */
export function CategorySearchField({ text, onText, status }: CategorySearchFieldProps) {
  const field = useRef<HTMLInputElement>(null);
  const hasText = text !== '';

  const holdEnter = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
  };

  // Radix closes a dialog from a capture listener on `document`, so only `window` is early enough.
  useEffect(() => {
    if (!hasText) return;
    const onEscape = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.target !== field.current || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      onText('');
    };
    window.addEventListener('keydown', onEscape, { capture: true });
    return () => {
      window.removeEventListener('keydown', onEscape, { capture: true });
    };
  }, [hasText, onText]);

  return (
    <>
      <Input
        ref={field}
        type="search"
        aria-label={SEARCH_CATEGORIES_TEXT}
        placeholder={SEARCH_CATEGORIES_TEXT}
        autoComplete="off"
        value={text}
        onChange={(event) => {
          onText(event.target.value);
        }}
        onKeyDown={holdEnter}
      />
      <p role="status" className="text-sm wrap-anywhere text-muted-foreground empty:m-0">
        {status}
      </p>
    </>
  );
}
