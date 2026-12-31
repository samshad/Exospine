import { LoadError } from './LoadError';

/** A report's failed read: a bordered card with a title over the message and Retry. */
export function TitledLoadError({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-md border px-4 py-6">
      <p className="font-medium">{title}</p>
      <LoadError message={message} onRetry={onRetry} />
    </div>
  );
}
