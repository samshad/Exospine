import { LoadError, SettingsPageHeader } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { SAVED_TITLES_TEXT } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { useId } from 'react';
import { Link, useLocation } from 'react-router';

import {
  EMPTY_TEXT,
  LOAD_FAILED_LIST_TEXT,
  noMatchText,
  SEARCH_LABEL,
  SWITCH_HINT,
  SWITCH_LABEL,
} from '../model/saved-title-messages';
import type { SavedTitlesPageData } from '../model/saved-titles-data';
import { SavedTitleRow } from './SavedTitleRow';

/** Saved Titles: the "Automatically Add Titles" switch, a search box and every rule A to Z. */
export function SavedTitlesView({ page }: { page: SavedTitlesPageData }) {
  const location = useLocation();
  const switchId = useId();
  const hintId = useId();
  const searching = page.search.trim() !== '';
  return (
    <section className="flex flex-col gap-6">
      <SettingsPageHeader
        title={SAVED_TITLES_TEXT}
        subtitle="Fill in the Category from an Entry's title"
      />
      <div className="flex items-start gap-3">
        <Switch
          id={switchId}
          checked={page.autoAdd}
          disabled={!page.autoAddLoaded}
          aria-describedby={hintId}
          onCheckedChange={page.setAutoAdd}
        />
        <div className="flex flex-col">
          <label htmlFor={switchId} className="text-sm font-medium">
            {SWITCH_LABEL}
          </label>
          <span id={hintId} className="text-sm text-muted-foreground">
            {SWITCH_HINT}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Input
          type="search"
          aria-label={SEARCH_LABEL}
          placeholder={SEARCH_LABEL}
          value={page.search}
          onChange={(event) => {
            page.setSearch(event.target.value);
          }}
        />
        <Button asChild>
          <Link to="/settings/saved-titles/new" state={modalState(location)}>
            Add title
          </Link>
        </Button>
      </div>
      {page.status === 'error' && (
        <LoadError message={LOAD_FAILED_LIST_TEXT} onRetry={page.retry} />
      )}
      {page.status === 'ready' && (
        <>
          <ul className="flex flex-col gap-1">
            {page.rows.map((row) => (
              <li key={row.id}>
                <SavedTitleRow row={row} />
              </li>
            ))}
          </ul>
          {page.empty && <p className="text-sm text-muted-foreground">{EMPTY_TEXT}</p>}
          {!page.empty && searching && page.rows.length === 0 && (
            <p className="text-sm wrap-anywhere text-muted-foreground">
              {noMatchText(page.search)}
            </p>
          )}
        </>
      )}
    </section>
  );
}
