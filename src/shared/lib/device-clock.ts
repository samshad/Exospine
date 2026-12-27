/** The only place the device clock and time zone are read. Callers pass the values on. */

export function deviceNow(): number {
  return Date.now();
}

/** The device clock as an ISO 8601 UTC string, for copied error details. */
export function deviceNowIso(): string {
  return new Date(deviceNow()).toISOString();
}

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The device's current time of day in whole minutes since midnight. */
export function deviceNowMinutes(): number {
  const now = new Date(deviceNow());
  return now.getHours() * 60 + now.getMinutes();
}

/** The plain name of a time zone on a date written YYYY-MM-DD, such as "Atlantic Time"; null when it has none. */
export function timeZoneName(timeZone: string, on: string): string | null {
  return (
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longGeneric' })
      .formatToParts(new Date(`${on}T12:00:00Z`))
      .find((part) => part.type === 'timeZoneName')?.value ?? null
  );
}
