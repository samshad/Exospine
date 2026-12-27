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
        <li key={suggestion.id}>
          <Button
            type="button"
            variant="outline"
            size="sm"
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
