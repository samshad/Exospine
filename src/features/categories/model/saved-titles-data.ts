import type { LoadStatus } from '@/shared/lib/load-status';
import type { SavedTitleRowData } from './saved-title-rows';

export interface SavedTitlesPageData {
  readonly status: LoadStatus;
  readonly retry: () => void;
  readonly rows: readonly SavedTitleRowData[];
  /** True when there are no Saved Titles at all (not just no match). */
  readonly empty: boolean;
  readonly search: string;
  readonly setSearch: (text: string) => void;
  readonly autoAdd: boolean;
  /** False until the stored setting has been read, so the switch never flashes the wrong way. */
  readonly autoAddLoaded: boolean;
  readonly setAutoAdd: (on: boolean) => void;
}
