import {
  LoadError,
  ManageEmpty,
  ManageHeader,
  ManageLists,
  ManageSearchField,
} from '@/components/domain';
import { reorderHandleText } from '@/shared/lib/manage-row-texts';
import { type ComponentType, type ReactNode } from 'react';

import type { ManageListData, ManageRow } from '../model/manage-rows';
import { NewItemLink } from './NewItemLink';

/** The words and the editor link of one kind of item on its Manage page. */
export interface ManageTexts {
  readonly title: string;
  readonly subtitle: string;
  readonly newText: string;
  readonly newTo: string;
  readonly loadFailed: string;
  readonly empty: string;
  readonly searchLabel: string;
  readonly activeTitle: string;
  readonly archivedTitle: string;
  readonly noMatch: (search: string) => string;
}

/** Manage: search, active rows to reorder, then the archived ones; one kind of item per page. */
export function ManageView<Id extends string, Item extends ManageRow<Id>, A>({
  page,
  actions,
  texts,
  tabs,
  renderBody,
  ActiveActions,
  ActiveBelow,
  ArchivedItem,
}: {
  page: ManageListData<Id, Item>;
  actions: A;
  texts: ManageTexts;
  /** The "Goals" | "Loans" switch, under the header (it stays while the page is empty). */
  tabs?: ReactNode;
  /** The name and status of an active row (a container reads its status). */
  renderBody: (item: Item) => ReactNode;
  ActiveActions: ComponentType<{ item: Item; actions: A }>;
  /** Under an active row. */
  ActiveBelow?: ComponentType<{ item: Item }>;
  ArchivedItem: ComponentType<{ item: Item; actions: A }>;
}) {
  const { model } = page;
  return (
    <section className="flex flex-col gap-6">
      <ManageHeader
        title={texts.title}
        subtitle={texts.subtitle}
        newText={texts.newText}
        newTo={texts.newTo}
      />
      {tabs}
      {page.status === 'error' && <LoadError message={texts.loadFailed} onRetry={page.retry} />}
      {model?.isEmpty === true && (
        <ManageEmpty title={texts.empty}>
          <NewItemLink to={texts.newTo} text={texts.newText} />
        </ManageEmpty>
      )}
      {model !== null && !model.isEmpty && (
        <>
          <ManageSearchField
            label={texts.searchLabel}
            search={page.search}
            onSearch={page.onSearch}
          />
          <ManageLists
            model={model}
            search={page.search}
            onSearch={page.onSearch}
            noMatchText={texts.noMatch}
            activeTitle={texts.activeTitle}
            handleLabel={reorderHandleText}
            onMoveTo={page.onMoveTo}
            renderRow={renderBody}
            actions={actions}
            ActiveActions={ActiveActions}
            ActiveBelow={ActiveBelow}
            archivedTitle={texts.archivedTitle}
            ArchivedItem={ArchivedItem}
          />
        </>
      )}
    </section>
  );
}
