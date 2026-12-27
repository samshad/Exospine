import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-sm text-muted-foreground">
        This address does not match any page.{' '}
        <Link to="/overview" className="underline">
          Go to Overview
        </Link>
      </p>
    </div>
  );
}
