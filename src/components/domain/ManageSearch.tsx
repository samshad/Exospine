import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CLEAR_SEARCH_TEXT, NO_MATCH_HINT } from '@/shared/lib/common-texts';
import { SearchIcon, XIcon } from 'lucide-react';

/** The search box of a Manage page, with a clear button once something is typed. */
export function ManageSearchField({
  label,
  search,
  onSearch,
}: {
  /** The box's accessible name and placeholder. */
  label: string;
  search: string;
  onSearch: (search: string) => void;
}) {
  return (
    <div className="relative">
      <SearchIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="text"
        aria-label={label}
        placeholder={label}
        value={search}
        onChange={(event) => {
          onSearch(event.target.value);
        }}
        className="px-9"
      />
      {search !== '' && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={CLEAR_SEARCH_TEXT}
          onClick={() => {
            onSearch('');
          }}
          className="absolute top-1/2 right-2 -translate-y-1/2"
        >
          <XIcon aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

/** What a Manage page shows when a search matches nothing: the message, the hint and "Clear search". */
export function ManageNoMatch({
  message,
  onClear,
}: {
  /** The page's own "No <things> match ..." line. */
  message: string;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border p-4">
      <p className="font-medium">{message}</p>
      <p className="text-sm text-muted-foreground">{NO_MATCH_HINT}</p>
      <Button type="button" variant="outline" onClick={onClear}>
        {CLEAR_SEARCH_TEXT}
      </Button>
    </div>
  );
}
