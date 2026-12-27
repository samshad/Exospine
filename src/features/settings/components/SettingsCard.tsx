import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { type ReactNode } from 'react';

export interface SettingsCardProps {
  /** The card heading, rendered as the section `h2`. */
  readonly title: ReactNode;
  readonly description: ReactNode;
  /** Classes for the content area, e.g. how the rows are spaced. */
  readonly contentClassName?: string;
  readonly children: ReactNode;
}

/** The shell of a Settings hub card: an `h2` title, a description and the card's rows. */
export function SettingsCard({
  title,
  description,
  contentClassName,
  children,
}: SettingsCardProps) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        <CardDescription className="break-words">{description}</CardDescription>
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  );
}
