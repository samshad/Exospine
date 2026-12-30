import { useSyncStatus } from '@/db';
import { type Book, type BookScope } from '@/domain';
import { cn } from 'cn';
import { SettingsIcon, TriangleAlertIcon } from 'lucide-react';
import { Link } from 'react-router';

import { BookSwitcher } from '@/components/domain/BookSwitcher';
import { SETTINGS_TEXT } from '@/shared/lib/common-texts';
import { WORKSPACES_TEXT } from '../router/workspaces';
import { WorkspaceLinks } from './WorkspaceLinks';

interface TopBarProps {
  wide: boolean;
  /** Whether an active business Book exists; AppShell works it out once. */
  hasBusinessBook: boolean;
  books: readonly Book[];
  scope: BookScope;
  onScopeChange: (scope: BookScope) => void;
}

function Brand() {
  return (
    <Link to="/overview" className="flex min-h-11 items-center text-lg font-bold">
      Exospine
    </Link>
  );
}

/** An icon-only link of the bar. */
function IconLink({
  to,
  label,
  icon: Icon,
  colour,
}: {
  to: string;
  label: string;
  icon: typeof SettingsIcon;
  colour: string;
}) {
  return (
    <Link
      to={to}
      aria-label={label}
      className={cn(
        'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md hover:bg-accent',
        colour,
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </Link>
  );
}

/** The end of the bar. "Sync problem" shows while there is one; a restore or saved copy is only news. */
function EndLinks() {
  const { notices } = useSyncStatus();
  return (
    <div className="flex gap-2">
      {notices.some(({ kind }) => kind !== 'restored' && kind !== 'safety-saved') && (
        <IconLink
          to="/settings/data-backup"
          label="Sync problem"
          icon={TriangleAlertIcon}
          colour="text-warning"
        />
      )}
      <IconLink
        to="/settings"
        label={SETTINGS_TEXT}
        icon={SettingsIcon}
        colour="text-muted-foreground hover:text-accent-foreground"
      />
    </div>
  );
}

/** Wide: brand, Workspace tabs and Book switcher in one row. Narrow: brand row plus switcher row. */
export function TopBar({ wide, hasBusinessBook, books, scope, onScopeChange }: TopBarProps) {
  const switcher = (className?: string) => (
    <BookSwitcher books={books} scope={scope} onChange={onScopeChange} className={className} />
  );

  if (!wide) {
    return (
      <header aria-label="Top bar" className="border-b bg-background">
        <div className="flex items-center justify-between gap-2 px-4 py-1">
          <Brand />
          <EndLinks />
        </div>
        {hasBusinessBook && <div className="flex px-4 pb-2">{switcher('w-full')}</div>}
      </header>
    );
  }

  return (
    <header aria-label="Top bar" className="border-b bg-background">
      <div className="mx-auto flex max-w-[1472px] items-center gap-x-6 px-4 py-2">
        <Brand />
        <nav aria-label={WORKSPACES_TEXT} className="flex shrink-0 gap-1">
          <WorkspaceLinks variant="top" />
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          {switcher()}
          <EndLinks />
        </div>
      </div>
    </header>
  );
}
