import { NO_ENTRIES_MATCH_TEXT } from '../model/custom-report-texts';

/**
 * The empty box: a title ("No entries match." unless given) and, under it, why: deleted picks, a
 * currency no chosen Account uses (stories 43, 124, 125).
 */
export function ReportEmpty({
  title = NO_ENTRIES_MATCH_TEXT,
  lines,
}: {
  title?: string;
  lines: readonly string[];
}) {
  return (
    <div className="flex flex-col gap-1 rounded-md border px-4 py-6 text-center">
      <p className="text-sm font-medium wrap-anywhere">{title}</p>
      {lines.map((line) => (
        <p key={line} className="text-sm text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  );
}
