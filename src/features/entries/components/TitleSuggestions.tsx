import type { SavedTitle } from '@/domain';

import { Button } from '@/components/ui/button';

/** Saved Titles that fit what is being typed; picking one sets the title and fills the Category. */
export function TitleSuggestions({
  suggestions,
  onPick,
}: {
  suggestions: readonly SavedTitle[];
  onPick: (title: string) => void;
}) {
  if (suggestions.length === 0) return null;
  return (
    <ul aria-label="Saved titles" className="flex flex-wrap gap-1.5">
      {suggestions.map((suggestion) => (
        <li key={suggestion.id} className="max-w-full">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-auto min-h-8 max-w-full text-left wrap-anywhere whitespace-normal"
            onClick={() => {
              onPick(suggestion.pattern);
            }}
          >
            {suggestion.pattern}
          </Button>
        </li>
      ))}
    </ul>
  );
}
