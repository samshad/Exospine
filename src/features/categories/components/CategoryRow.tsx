import { ColourDot } from '@/components/domain';
import { argbToCss, type Category } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import { CategoryIcon } from '@/components/domain/CategoryIcon';

/** One Category as a link to its editor; `label` overrides the name (Archived shows the path). */
export function CategoryRow({ category, label }: { category: Category; label?: string }) {
  const location = useLocation();
  return (
    <Link
      to={`/settings/categories/${category.id}`}
      state={modalState(location)}
      className="flex items-center gap-3 rounded-md px-3 py-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center">
        {category.emoji ?? (
          <CategoryIcon name={category.icon} className="size-4 text-muted-foreground" />
        )}
      </span>
      <ColourDot colour={category.colour === null ? null : argbToCss(category.colour)} />
      <span className="min-w-0 font-medium wrap-anywhere">{label ?? category.name}</span>
    </Link>
  );
}
