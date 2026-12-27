const SUNDAY_FIRST_REGIONS = new Set(['US', 'CA', 'JP', 'BR', 'MX', 'AU', 'NZ', 'PH', 'TW', 'IL']);

interface LocaleWithWeekInfo {
  readonly region?: string;
  readonly getWeekInfo?: () => { readonly firstDay?: number };
}

/** The locale's first day of week, 0 for Sunday to 6 for Saturday; Sunday when the locale is unknown. */
export function localeFirstDayOfWeek(localeTag?: string): number {
  if (!localeTag) return 0;
  try {
    const locale = new Intl.Locale(localeTag) as unknown as LocaleWithWeekInfo;
    const firstDay = locale.getWeekInfo?.().firstDay;
    if (firstDay !== undefined && firstDay >= 1 && firstDay <= 7) return firstDay % 7;
    if (locale.region !== undefined && SUNDAY_FIRST_REGIONS.has(locale.region)) return 0;
    return 1;
  } catch {
    return 0;
  }
}

/** The device's locale tag, or undefined where there is no navigator. */
export function deviceLocaleTag(): string | undefined {
  return typeof navigator !== 'undefined' ? navigator.language : undefined;
}

/**
 * The day weeks start on, 0 for Sunday to 6 for Saturday: the First day of week preference, or for
 * "System" (-1) the locale's day, the one Settings shows as "System (<detected day>)".
 */
export function weekStartFor(firstDayOfWeek: number, localeTag = deviceLocaleTag()): number {
  return firstDayOfWeek < 0 ? localeFirstDayOfWeek(localeTag) : firstDayOfWeek;
}
