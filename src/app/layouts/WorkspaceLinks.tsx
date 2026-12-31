import { cn } from 'cn';
import { NavLink, useLocation } from 'react-router';

import { VISIBLE_WORKSPACES } from '../router/workspaces';
import { tabTapState } from './use-page-place';

interface WorkspaceLinksProps {
  /** `top`: tabs in the top bar. `bottom`: equal-width tabs along the screen bottom. */
  variant: 'top' | 'bottom';
}

const LINK_CLASSES = {
  top: {
    base: 'flex min-h-11 items-center rounded-md px-3 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground',
    active: 'bg-accent font-bold text-accent-foreground underline underline-offset-8',
  },
  bottom: {
    // In px: a finger does not grow with the text, so two rows of large text stay low.
    base: 'flex min-h-[44px] min-w-[44px] items-center justify-center px-[2px] text-xs text-muted-foreground',
    active: 'bg-accent font-bold text-accent-foreground underline underline-offset-4',
  },
} as const;

/** The visible Workspace links, in order, shared by the top bar and the bottom tab bar. */
export function WorkspaceLinks({ variant }: WorkspaceLinksProps) {
  const classes = LINK_CLASSES[variant];
  const { key: fromKey } = useLocation();
  return VISIBLE_WORKSPACES.map((workspace) => {
    const link = (
      <NavLink
        key={workspace.id}
        to={workspace.path}
        state={tabTapState(fromKey)}
        className={({ isActive }) => cn(classes.base, isActive && classes.active)}
      >
        {workspace.label}
      </NavLink>
    );
    return variant === 'bottom' ? (
      <li key={workspace.id} className="flex-1">
        {link}
      </li>
    ) : (
      link
    );
  });
}
