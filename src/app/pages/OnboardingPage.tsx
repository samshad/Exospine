import { Button } from '@/components/ui/button';
import { APP_NAME } from '@/shared/lib/app-name';

interface OnboardingPageProps {
  /** `first-run` shows "Get Started"; `review` (the /onboarding address) shows "Done". */
  mode: 'first-run' | 'review';
  onDone: () => void;
}

const VALUE_ROWS = [
  {
    title: 'Private by default',
    text: ': your Accounts and Entries stay on this device.',
  },
  {
    title: 'Every currency, exact to the last unit',
    text: ': nothing is converted or rounded.',
  },
  {
    title: 'Home and business in one place',
    text: ', kept apart by Books.',
  },
] as const;

function AppIcon() {
  return (
    <svg
      role="img"
      aria-label={APP_NAME}
      viewBox="0 0 48 48"
      className="size-16 text-primary"
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
    >
      <path d="M14 8v32M14 8h20M14 24h16M14 40h20" />
    </svg>
  );
}

export function OnboardingPage({ mode, onDone }: OnboardingPageProps) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 p-6">
      <AppIcon />
      <h1 className="text-3xl font-bold">Welcome to Exospine</h1>
      <ul className="space-y-3">
        {VALUE_ROWS.map((row) => (
          <li key={row.title} className="text-base">
            <strong>{row.title}</strong>
            {row.text}
          </li>
        ))}
      </ul>
      <div>
        <Button type="button" size="lg" onClick={onDone}>
          {mode === 'first-run' ? 'Get Started' : 'Done'}
        </Button>
      </div>
    </main>
  );
}
