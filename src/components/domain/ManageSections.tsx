import { Button } from '@/components/ui/button';
import { PLAN_TEXT, REORDER_HINT } from '@/shared/lib/common-texts';
import { modalState } from '@/shared/lib/modal-route';
import { type ComponentType, Fragment, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import { ArchivedSection } from './ArchivedSection';
import { ManageNoMatch } from './ManageSearch';
import { ReorderList } from './ReorderList';
import { SettingsPageHeader } from './SettingsPageHeader';

/** The Manage page's header: the Plan kicker, title, subtitle and the "New …" link to the editor. */
export function ManageHeader({
  title,
  subtitle,
  newText,
  newTo,
}: {
  title: string;
  subtitle: string;
  newText: string;
  newTo: string;
}) {
  const location = useLocation();
  return (
    <SettingsPageHeader
      kicker={PLAN_TEXT}
      title={title}
      subtitle={subtitle}
      actions={
        <Button asChild>
          <Link to={newTo} state={modalState(location)}>
            {newText}
          </Link>
        </Button>
      }
    />
  );
}

/** The empty Manage page: a title and what to do next (`children`: a hint or a button). */
export function ManageEmpty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col items-center gap-2 py-10 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** The active rows under their title and the drag hint, as a {@link ReorderList}. */
export function ManageActiveSection<T extends { id: string; name: string }>({
  title,
  items,
  handleLabel,
  onMoveTo,
  renderRow,
  renderActions,
  renderBelow,
}: {
  title: string;
  items: readonly T[];
  handleLabel: (name: string) => string;
  onMoveTo: (id: T['id'], index: number) => void;
  renderRow: (item: T) => ReactNode;
  renderActions: (item: T) => ReactNode;
  /** As `ReorderList`'s. */
  renderBelow?: ((item: T) => ReactNode) | undefined;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{REORDER_HINT}</p>
      </div>
      <ReorderList
        items={items}
        handleLabel={handleLabel}
        onMoveTo={onMoveTo}
        renderRow={renderRow}
        renderActions={renderActions}
        renderBelow={renderBelow}
      />
    </div>
  );
}

/** The collapsed archived rows under their title; nothing when none are archived. */
export function ManageArchivedList<T extends { id: string }>({
  title,
  items,
  renderItem,
}: {
  title: string;
  items: readonly T[];
  /** One archived row (an `<li>`, e.g. {@link ArchivedRowItem}); the list supplies the key. */
  renderItem: (item: T) => ReactNode;
}) {
  return (
    <ArchivedSection count={items.length} title={title}>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <Fragment key={item.id}>{renderItem(item)}</Fragment>
        ))}
      </ul>
    </ArchivedSection>
  );
}

/**
 * The lists under the search field: the no-match block while a search finds nothing, else the
 * active rows to reorder and the collapsed archived ones. `model` is the page's shown rows.
 */
export function ManageLists<T extends { id: string; name: string }, A>({
  model,
  search,
  onSearch,
  noMatchText,
  activeTitle,
  handleLabel,
  onMoveTo,
  renderRow,
  actions,
  ActiveActions,
  ActiveBelow,
  archivedTitle,
  ArchivedItem,
}: {
  model: { noMatch: boolean; active: readonly T[]; archived: readonly T[] };
  search: string;
  onSearch: (search: string) => void;
  /** The no-match message for the current `search`. */
  noMatchText: (search: string) => string;
  activeTitle: string;
  handleLabel: (name: string) => string;
  onMoveTo: (id: T['id'], index: number) => void;
  renderRow: (item: T) => ReactNode;
  /** The page's row actions, handed to `ActiveActions` and `ArchivedItem`. */
  actions: A;
  /** The icons after the Move buttons of an active row. */
  ActiveActions: ComponentType<{ item: T; actions: A }>;
  /** Under an active row, e.g. why one of its buttons is off. */
  ActiveBelow?: ComponentType<{ item: T }> | undefined;
  archivedTitle: string;
  /** One archived row (an `<li>`, e.g. {@link ArchivedRowItem}). */
  ArchivedItem: ComponentType<{ item: T; actions: A }>;
}) {
  if (model.noMatch) {
    return (
      <ManageNoMatch
        message={noMatchText(search)}
        onClear={() => {
          onSearch('');
        }}
      />
    );
  }
  return (
    <>
      <ManageActiveSection
        title={activeTitle}
        items={model.active}
        handleLabel={handleLabel}
        onMoveTo={onMoveTo}
        renderRow={renderRow}
        renderActions={(item) => <ActiveActions item={item} actions={actions} />}
        renderBelow={ActiveBelow && ((item) => <ActiveBelow item={item} />)}
      />
      <ManageArchivedList
        title={archivedTitle}
        items={model.archived}
        renderItem={(item) => <ArchivedItem item={item} actions={actions} />}
      />
    </>
  );
}
