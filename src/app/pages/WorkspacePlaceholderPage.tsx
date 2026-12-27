import { useMatches } from 'react-router';

import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import { WORKSPACES } from '../router/workspaces';

/** Stand-in for a Workspace until its feature module is built. */
export function WorkspacePlaceholderPage() {
  const matches = useMatches();
  const pathname = matches.at(-1)?.pathname ?? '';
  const workspace = WORKSPACES.find((candidate) => candidate.path === pathname);
  const title = workspace?.label ?? 'Workspace';

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-2xl">{title}</h1>
        </CardTitle>
        <CardDescription>This Workspace has not been built yet.</CardDescription>
      </CardHeader>
    </Card>
  );
}
