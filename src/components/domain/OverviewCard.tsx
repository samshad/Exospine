import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';

interface CardLink {
  to: string;
  text: string;
}

/**
 * An Overview card: a named region with its title, an optional link beside the title, the rows
 * and an optional overflow link. Import by path, not through the barrel, so it stays out of the
 * main chunk.
 */
export function OverviewCard({
  title,
  link,
  overflow,
  children,
}: {
  title: string;
  link?: CardLink | undefined;
  overflow?: CardLink | undefined;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        {link !== undefined && <CardAnchor {...link} />}
      </div>
      {children}
      {overflow !== undefined && <CardAnchor {...overflow} />}
    </section>
  );
}

function CardAnchor({ to, text }: CardLink): ReactNode {
  return (
    <Link to={to} className="text-sm font-medium underline-offset-4 hover:underline">
      {text}
    </Link>
  );
}
