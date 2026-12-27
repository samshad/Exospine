import { periodParam } from '@/components/domain/period/period-param';
import { addMonths, type CivilDate, periodOf } from '@/domain';
import type { Location, NavigateFunction } from 'react-router';

interface MonthNavPage {
  readonly today: CivilDate;
  readonly location: Location;
  readonly navigate: NavigateFunction;
  readonly readOnly: boolean;
}

/** The month stepper and picker of a report: each replaces the address with `?month=`, and does nothing while read-only. */
export function monthNav(page: MonthNavPage, month: CivilDate) {
  const { today, location, navigate, readOnly } = page;
  const goTo = (next: CivilDate) => {
    if (readOnly) return;
    const param = periodParam(periodOf('month', next), today);
    void navigate(
      { pathname: location.pathname, search: `?month=${param}` },
      { replace: true, state: location.state as unknown },
    );
  };
  return {
    previousMonth: () => {
      goTo(addMonths(month, -1));
    },
    nextMonth: () => {
      goTo(addMonths(month, 1));
    },
    pickMonth: goTo,
  };
}
