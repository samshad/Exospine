import { type CivilDate, todayIn, utcMillis } from '@/domain';
import { deviceNow, deviceTimeZone } from '@/shared/lib/device-clock';

/** Today's date in the device's own time zone. */
export function deviceToday(): CivilDate {
  return todayIn(utcMillis(deviceNow()), deviceTimeZone());
}
