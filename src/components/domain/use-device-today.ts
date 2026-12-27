import { type CivilDate, msUntilMidnight, todayIn, utcMillis } from '@/domain';
import { type DayTick, useDayTick } from '@/shared/hooks/use-day-tick';
import { useState } from 'react';

function untilNextDay({ now, timeZone }: DayTick): number {
  return msUntilMidnight(utcMillis(now), timeZone);
}

/**
 * The device clock tick and today from it. `tick` is a new object at open, at local midnight and when the tab
 * returns (and at each hourly re-check before midnight), so a caller can run something once per tick (a runner)
 * without a timer of its own.
 */
export function useDeviceTick(): { tick: DayTick; today: CivilDate } {
  const tick = useDayTick(untilNextDay);
  return { tick, today: todayIn(utcMillis(tick.now), tick.timeZone) };
}

/** Today's date and the zone it was read in, from one tick so the two never disagree. */
export function useDeviceClock(): { today: CivilDate; timeZone: string } {
  const { tick, today } = useDeviceTick();
  return { today, timeZone: tick.timeZone };
}

/** Today's date in the device's own time zone, kept current across midnight and tab returns. */
export function useDeviceToday(): CivilDate {
  return useDeviceClock().today;
}

/**
 * Today, plus the day this editor opened on. A new Entry or Transfer keeps `openedOn` as its default date, so an
 * open form never changes under the user at midnight; only the Today/Yesterday labels follow `today`.
 */
export function useOpenedOnToday(): { today: CivilDate; openedOn: CivilDate } {
  const today = useDeviceToday();
  const [openedOn] = useState(today);
  return { today, openedOn };
}
