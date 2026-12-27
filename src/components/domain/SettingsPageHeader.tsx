import type { ReactNode } from 'react';

interface SettingsPageHeaderProps {
  title: string;
  subtitle: ReactNode;
  actions?: ReactNode;
  /** The small line above the title; Settings pages keep the default. */
  kicker?: string;
}

/** The top of a Settings page: kicker ("Settings" unless given), title, subtitle and actions on the right. */
export function SettingsPageHeader({
  title,
  subtitle,
  actions,
  kicker = 'Settings',
}: SettingsPageHeaderProps) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {kicker}
        </p>
        <h1 className="text-[28px] leading-tight font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
