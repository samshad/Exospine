import { Fragment, type ReactNode } from 'react';

import { LoadError, TooLargeNotice } from '@/components/domain';
import { ALL_BOOKS_SCOPE, type BookScope } from '@/domain';

import { BalancesSection } from './components/BalancesSection';
import { CashFlowCard } from './components/CashFlowCard';
import { OverviewView } from './components/OverviewView';
import { WelcomeCard } from './components/WelcomeCard';
import { useOverviewScreen } from './hooks/use-overview-screen';
import { LOAD_FAILED_TEXT } from './model/overview-messages';
import { RecentActivity } from './RecentActivity';

/** What the app puts around Overview's own cards; a planning card with nothing to show hides under `hideWhenEmpty`. */
export interface OverviewSlots {
  readonly strip: ReactNode;
  main(hideWhenEmpty: boolean): ReactNode;
  side(hideWhenEmpty: boolean): ReactNode;
}

/** Route-level Overview: the header, Balances, then the welcome card or the activity cards. */
export function OverviewScreen({ scope, slots }: { scope: BookScope; slots: OverviewSlots }) {
  const { books, from, cards, header, status, retry, tooLarge, balances, cashFlow } =
    useOverviewScreen(scope);
  // A failed Overview shows no empty text next to its error; while loading, the cards keep their blank.
  const hideWhenEmpty = cards === 'welcome';
  if (status === 'error') {
    return (
      <OverviewView
        header={header}
        strip={slots.strip}
        main={
          <>
            <LoadError message={LOAD_FAILED_TEXT} onRetry={retry} />
            {/* The key keeps the card mounted across the error branch; a remount re-reads and loops. */}
            <Fragment key="main-slot">{slots.main(true)}</Fragment>
          </>
        }
        side={slots.side(true)}
      />
    );
  }
  return (
    <OverviewView
      header={header}
      strip={slots.strip}
      main={
        <>
          {tooLarge && <TooLargeNotice scope={ALL_BOOKS_SCOPE} />}
          {books !== undefined && <BalancesSection data={balances} />}
          {books !== undefined && cards === 'welcome' && <WelcomeCard />}
          {books !== undefined && cards === 'activity' && <CashFlowCard data={cashFlow} />}
          <Fragment key="main-slot">{slots.main(hideWhenEmpty)}</Fragment>
          {books !== undefined && cards === 'activity' && (
            <RecentActivity scope={scope} from={from} books={books} />
          )}
        </>
      }
      side={slots.side(hideWhenEmpty)}
    />
  );
}
