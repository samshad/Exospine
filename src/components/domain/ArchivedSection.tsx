import { ChevronRightIcon } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

/** The collapsed "Archived (N)" list of a manage page: one `<li>` per row, keyed by its id. */
export function ArchivedRowList<T extends { id: string }>({
  items,
  renderRow,
}: {
  items: readonly T[];
  renderRow: (item: T) => ReactNode;
}) {
  return (
    <ArchivedSection count={items.length}>
      <ul className="flex flex-col gap-1">
        {items.map((item) => (
          <li key={item.id}>{renderRow(item)}</li>
        ))}
      </ul>
    </ArchivedSection>
  );
}

/** "Archived (N)", or the given `title`: collapsed by default; nothing when nothing is archived. */
export function ArchivedSection({
  count,
  title,
  children,
}: {
  count: number;
  title?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (count === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        className="flex items-center gap-1 self-start rounded text-sm font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={() => {
          setOpen((current) => !current);
        }}
      >
        <ChevronRightIcon aria-hidden="true" className={open ? 'size-4 rotate-90' : 'size-4'} />
        {title ?? `Archived (${String(count)})`}
      </button>
      <div id={panelId} hidden={!open}>
        {open && children}
      </div>
    </section>
  );
}
