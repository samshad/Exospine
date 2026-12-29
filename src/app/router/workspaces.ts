import { ACCOUNTS_TEXT, OVERVIEW_TEXT, PLAN_TEXT, REPORTS_TEXT } from '@/shared/lib/common-texts';
import { PLAN_PATH } from '@/shared/lib/new-entry-address';

/** The name of the Workspace bars' navigation. */
export const WORKSPACES_TEXT = 'Workspaces';

/** One main area of the app. `visible` false keeps it out of the bars and the routes. */
export interface Workspace {
  readonly id: string;
  readonly label: string;
  readonly path: string;
  readonly visible: boolean;
}

/**
 * The five main areas of the app, in navigation order (docs/srs/03 §1.3). Plan and Reports
 * are both live; Alt+4 and Alt+5 keep their numbers (#23).
 */
export const WORKSPACES: readonly Workspace[] = [
  { id: 'overview', label: OVERVIEW_TEXT, path: '/overview', visible: true },
  { id: 'entries', label: 'Entries', path: '/entries', visible: true },
  { id: 'accounts', label: ACCOUNTS_TEXT, path: '/accounts', visible: true },
  { id: 'plan', label: PLAN_TEXT, path: PLAN_PATH, visible: true },
  { id: 'reports', label: REPORTS_TEXT, path: '/reports', visible: true },
];

/** The one list the bars, routes and any later command palette or Alt shortcuts read. */
export const VISIBLE_WORKSPACES = WORKSPACES.filter((workspace) => workspace.visible);
