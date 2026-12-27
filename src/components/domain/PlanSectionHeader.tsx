import { Link } from 'react-router';

import type { ReactNode } from 'react';

/** A Plan section's heading with its optional "Edit" link on the right. */
export function PlanSectionHeader({
  title,
  editTo,
  editText,
}: {
  title: string;
  /** The Manage page; leave out to hide the link. */
  editTo?: string | undefined;
  editText: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {editTo !== undefined && (
        <Link to={editTo} className="text-sm font-medium underline-offset-4 hover:underline">
          {editText}
        </Link>
      )}
    </div>
  );
}

/** A Plan section's empty-state box: the message, an optional hint, then the action. */
export function PlanSectionEmpty({
  message,
  hint,
  children,
}: {
  message: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border p-4">
      <p className="font-medium">{message}</p>
      {hint !== undefined && <p className="text-sm text-muted-foreground">{hint}</p>}
      {children}
    </div>
  );
}
