import { cn } from 'cn';
import type { TileText } from '../model/category-view';

/** The three tiles: one column under 640 px, three across above (D14). */
export function CategoryTiles({ tiles }: { tiles: readonly TileText[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {tiles.map((tile) => (
        <div key={tile.title} className="flex flex-col gap-0.5 rounded-md border px-3 py-2">
          <p className="text-xs font-medium text-muted-foreground">{tile.title}</p>
          <p
            className={cn(
              'text-sm break-words tabular-nums',
              tile.strong === true ? 'font-semibold' : 'font-medium',
            )}
          >
            {tile.value}
          </p>
          {tile.detail !== null && (
            <p className="text-sm text-muted-foreground tabular-nums">{tile.detail}</p>
          )}
        </div>
      ))}
    </div>
  );
}
