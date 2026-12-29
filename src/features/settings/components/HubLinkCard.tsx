import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from 'cn';
import { ChevronRightIcon } from 'lucide-react';
import { type ReactNode } from 'react';
import { Link } from 'react-router';

/** What the app adds to a card. No parts at all gives the plain card. */
export interface HubCardParts {
  readonly badge?: ReactNode;
  readonly note?: ReactNode;
  /** Replaces the text of the card's link. */
  readonly linkText?: string;
  /** Stands beside the link. */
  readonly button?: ReactNode;
}

interface HubLinkCardProps extends HubCardParts {
  readonly title: string;
  readonly description: string;
  readonly to: string;
}

export function HubLinkCard({
  title,
  description,
  to,
  badge,
  note,
  linkText,
  button,
}: HubLinkCardProps) {
  const extended = linkText !== undefined || button !== undefined;
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        {badge !== undefined && <CardAction>{badge}</CardAction>}
        <CardDescription className="break-words">{description}</CardDescription>
        {note}
      </CardHeader>
      <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button
          asChild
          variant="outline"
          className={cn('w-full justify-between sm:w-auto', extended && 'min-h-11')}
        >
          <Link to={to}>
            <span>{linkText ?? title}</span>
            <ChevronRightIcon aria-hidden="true" className="size-4" />
          </Link>
        </Button>
        {button}
      </CardContent>
    </Card>
  );
}
