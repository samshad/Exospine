import { LoadError, SettingsPageHeader } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { RECENTLY_DELETED_TEXT } from '@/shared/lib/settings-texts';
import type { ReactNode } from 'react';

import { LOAD_FAILED_LIST_TEXT } from '../model/restore-messages';
import { emptyText, introText } from '../model/deleted-groups';
import type { RecentlyDeletedPageData } from '../model/page-data';
import { DeletedGroupSection } from './DeletedGroupSection';
import { PageDialogs } from './PageDialogs';

interface RecentlyDeletedViewProps {
  page: RecentlyDeletedPageData;
  /** Where the "Keep for" picker goes. */
  retentionPicker: ReactNode;
}

/** The Recently Deleted page: header, "Keep for" slot, groups or the empty state. Blank until loaded. */
export function RecentlyDeletedView({ page, retentionPicker }: RecentlyDeletedViewProps) {
  if (page.status === 'loading') return null;
  if (page.status === 'error') {
    return <LoadError message={LOAD_FAILED_LIST_TEXT} onRetry={page.retry} />;
  }
  const empty = page.groups.length === 0;
  return (
    <section className="flex flex-col gap-6">
      <SettingsPageHeader
        kicker="Workspace Tool"
        title={RECENTLY_DELETED_TEXT}
        subtitle={introText(page.days)}
        actions={
          empty ? undefined : (
            <Button type="button" variant="outline" disabled={page.busy} onClick={page.onEmpty}>
              Empty now
            </Button>
          )
        }
      />
      {retentionPicker}
      {empty ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        page.groups.map((group) => (
          <DeletedGroupSection
            key={group.groupId}
            group={group}
            busy={page.busy}
            onRestore={page.onRestore}
            onRestoreAll={() => {
              page.onRestoreAll(group.groupId);
            }}
            onDeleteForever={page.onDeleteForever}
            onOpenContents={page.onOpenContents}
          />
        ))
      )}
      <PageDialogs dialog={page.dialog} busy={page.busy} />
    </section>
  );
}
