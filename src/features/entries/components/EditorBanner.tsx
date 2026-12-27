import type { EditorView } from '../model/entry-editor-mode';

/** One status line under the dialog title. */
function StatusNote({ children }: { children: string }) {
  return (
    <p
      role="status"
      className="rounded-md bg-muted px-3 py-2 text-sm wrap-anywhere text-muted-foreground"
    >
      {children}
    </p>
  );
}

/** The notice under the dialog title for a Balance Correction or a Closed Account Entry. */
export function EditorBanner({ view }: { view: EditorView }) {
  if (view.banner === null) return null;
  return <StatusNote>{view.banner}</StatusNote>;
}

/** The sections' notices (a dropped link) and context chips (row 2), under the banner. */
export function EditorNotices({
  notices,
  chips,
}: {
  notices: readonly string[];
  chips: readonly string[];
}) {
  return (
    <>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <span key={chip} className="rounded-full bg-muted px-3 py-1 text-sm">
              {chip}
            </span>
          ))}
        </div>
      )}
      {notices.map((notice) => (
        <StatusNote key={notice}>{notice}</StatusNote>
      ))}
    </>
  );
}
