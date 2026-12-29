import { WORKSPACES_TEXT } from '../router/workspaces';
import { WorkspaceLinks } from './WorkspaceLinks';

/** Narrow layouts: the visible Workspaces along the bottom, clear of device safe areas. */
export function BottomTabBar() {
  return (
    <nav
      aria-label={WORKSPACES_TEXT}
      data-slot="bottom-bar"
      className="sticky bottom-0 border-t bg-background pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="flex flex-wrap">
        <WorkspaceLinks variant="bottom" />
      </ul>
    </nav>
  );
}
