import { Button } from '@/components/ui/button';
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon } from 'lucide-react';
import { type ReactNode, useRef } from 'react';

interface ReorderListProps<T extends { id: string; name: string }> {
  items: readonly T[];
  /** The drag handle's accessible name, e.g. "Reorder Cash". */
  handleLabel: (name: string) => string;
  /** Drop `id` into the place of the row at `index`. Drag, keys and buttons all call it. */
  onMoveTo: (id: T['id'], index: number) => void;
  renderRow: (item: T, index: number) => ReactNode;
  /** Extra controls after the Move buttons, e.g. an Edit link. */
  renderActions?: (item: T) => ReactNode;
  /** Under the whole row; it takes the full width itself (`basis-full`). */
  renderBelow?: ((item: T) => ReactNode) | undefined;
}

/** Rows arranged by dragging the handle, ArrowUp / ArrowDown on it, or Move up / Move down. */
export function ReorderList<T extends { id: string; name: string }>({
  items,
  handleLabel,
  onMoveTo,
  renderRow,
  renderActions,
  renderBelow,
}: ReorderListProps<T>) {
  const dragging = useRef<T['id'] | null>(null);
  const last = items.length - 1;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item, index) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
          onDragOver={(event) => {
            if (dragging.current !== null) event.preventDefault();
          }}
          onDrop={(event) => {
            event.preventDefault();
            const id = dragging.current;
            dragging.current = null;
            if (id !== null) onMoveTo(id, index);
          }}
        >
          <button
            type="button"
            draggable
            aria-label={handleLabel(item.name)}
            className="cursor-grab rounded p-1 text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            onDragStart={(event) => {
              // Firefox only starts a drag that carries data.
              event.dataTransfer.setData('text/plain', item.id);
              event.dataTransfer.effectAllowed = 'move';
              dragging.current = item.id;
            }}
            onDragEnd={() => {
              dragging.current = null;
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                onMoveTo(item.id, index - 1);
              } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                onMoveTo(item.id, index + 1);
              }
            }}
          >
            <GripVerticalIcon aria-hidden="true" className="size-4" />
          </button>
          {renderRow(item, index)}
          <div className="ml-auto flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={index === 0}
              aria-label="Move up"
              onClick={() => {
                onMoveTo(item.id, index - 1);
              }}
            >
              <ArrowUpIcon aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={index === last}
              aria-label="Move down"
              onClick={() => {
                onMoveTo(item.id, index + 1);
              }}
            >
              <ArrowDownIcon aria-hidden="true" />
            </Button>
            {renderActions?.(item)}
          </div>
          {renderBelow?.(item)}
        </li>
      ))}
    </ul>
  );
}
