import type { ReactNode } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { VERSION_AND_BUILD } from '@/shared/lib/app-version';
import { COPY_FAILED_TEXT } from '@/shared/lib/copy-text';

import { copyDetails, errorText } from './error-details';

interface FailureLayoutProps {
  title: string;
  lines: ReactNode;
  /** Shown under the Technical details disclosure. */
  details: string;
  actions: ReactNode;
  /** `app` fills the screen; `page` sits inside the app frame. */
  frame: 'page' | 'app';
}

/** The shared look of a failure page: a title, lines, Technical details and an action row. */
export function FailureLayout({ title, lines, details, actions, frame }: FailureLayoutProps) {
  const className =
    frame === 'app'
      ? 'mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6'
      : 'mx-auto flex max-w-xl flex-col gap-4 py-6';
  const content = (
    <>
      <h1 className="text-2xl font-bold">{title}</h1>
      {lines}
      <details className="rounded-md border p-3 text-sm">
        <summary className="cursor-pointer font-medium">Technical details</summary>
        <pre className="mt-2 break-words whitespace-pre-wrap">{details}</pre>
      </details>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </>
  );
  return frame === 'app' ? (
    <main className={className}>{content}</main>
  ) : (
    <section className={className}>{content}</section>
  );
}

/** Reload and Copy details, shared by both error pages. */
function ErrorActions({ error }: { error: unknown }) {
  return (
    <>
      <Button
        type="button"
        onClick={() => {
          window.location.reload();
        }}
      >
        Reload
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          void copyDetails(error).then((ok) => {
            if (ok) toast('Copied details');
            else toast.error(COPY_FAILED_TEXT);
          });
        }}
      >
        Copy details
      </Button>
    </>
  );
}

interface ErrorViewProps {
  error: unknown;
  title: string;
  frame: 'page' | 'app';
}

/** An error page: title, "Your saved data is safe.", the version and build code, Technical details, Reload and Copy details. */
export function ErrorView({ error, title, frame }: ErrorViewProps) {
  return (
    <FailureLayout
      frame={frame}
      title={title}
      details={errorText(error)}
      lines={
        <>
          <p className="text-sm">Your saved data is safe.</p>
          <p className="text-sm wrap-anywhere text-muted-foreground">
            Exospine {VERSION_AND_BUILD}
          </p>
        </>
      }
      actions={<ErrorActions error={error} />}
    />
  );
}
