import { Link } from 'react-router';

/** What an item's page shows for a missing or binned item, with its way back (story 30). */
export function ItemNotFound({
  text,
  backTo,
  backText,
}: {
  text: string;
  backTo: string;
  backText: string;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="min-w-0 wrap-anywhere">{text}</p>
      <Link to={backTo} className="text-primary underline">
        {backText}
      </Link>
    </div>
  );
}
