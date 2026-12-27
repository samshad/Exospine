import type { ReactNode } from 'react';

/**
 * The top of a detail page: kicker, title (with any badge) and optional line under it on the left,
 * the action buttons on the right; both wrap on a narrow screen.
 */
export function DetailHeader({
  kicker,
  title,
  titleClassName,
  below,
  actions,
}: {
  kicker: string;
  title: ReactNode;
  /** The classes of the title line, so a long name can break or a badge can sit beside it. */
  titleClassName: string;
  below?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm text-muted-foreground">{kicker}</p>
        <h1 className={titleClassName}>{title}</h1>
        {below}
      </div>
      <div className="flex flex-wrap gap-2 max-[359px]:w-full max-[359px]:flex-col">{actions}</div>
    </header>
  );
}
