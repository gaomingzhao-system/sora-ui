/**
 * Calendar dates as plain `YYYY-MM-DD` strings, the value format of
 * `<input type="date">`. Arithmetic goes through UTC, so no time zone or
 * daylight-saving change can move a date.
 */

export interface PlainDate {
  readonly year: number
  /** 1 (January) to 12. */
  readonly month: number
  readonly day: number
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * A UTC `Date` at midnight of `date`. Overflowing months and days roll over
 * (day 32 is the 1st of the next month), and years 0-99 are not read as 19xx.
 */
export const toUtc = ({ year, month, day }: PlainDate): Date => {
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  return date
}

export const fromUtc = (date: Date): PlainDate => ({
  year: date.getUTCFullYear(),
  month: date.getUTCMonth() + 1,
  day: date.getUTCDate(),
})

/** The date in a `YYYY-MM-DD` string, or `undefined` when it is not a real calendar date. */
export const parseDate = (value: string | null | undefined): PlainDate | undefined => {
  const match = value ? ISO_DATE.exec(value) : null
  if (!match) return undefined
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
  const roundTrip = fromUtc(toUtc(date))
  return roundTrip.month === date.month && roundTrip.day === date.day ? date : undefined
}

const pad = (value: number, length: number): string => String(value).padStart(length, '0')

export const formatDate = ({ year, month, day }: PlainDate): string =>
  `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`

export const daysInMonth = (year: number, month: number): number =>
  fromUtc(toUtc({ year, month: month + 1, day: 0 })).day

export const addDays = (date: PlainDate, days: number): PlainDate =>
  fromUtc(toUtc({ ...date, day: date.day + days }))

/** Same day `months` later, clamped to the last day of a shorter month (Jan 31 + 1 month = Feb 28). */
export const addMonths = (date: PlainDate, months: number): PlainDate => {
  const first = fromUtc(toUtc({ year: date.year, month: date.month + months, day: 1 }))
  return { ...first, day: Math.min(date.day, daysInMonth(first.year, first.month)) }
}

export const compareDates = (a: PlainDate, b: PlainDate): number =>
  a.year - b.year || a.month - b.month || a.day - b.day

export const sameMonth = (a: PlainDate, b: PlainDate): boolean => a.year === b.year && a.month === b.month

/** `date` moved into `[min, max]`. */
export const clampDate = (date: PlainDate, min?: PlainDate, max?: PlainDate): PlainDate => {
  if (min && compareDates(date, min) < 0) return min
  if (max && compareDates(date, max) > 0) return max
  return date
}

/** Today in the user's time zone. */
export const today = (now = new Date()): PlainDate => ({
  year: now.getFullYear(),
  month: now.getMonth() + 1,
  day: now.getDate(),
})

/** ISO weekday: 1 (Monday) to 7 (Sunday). */
export const weekday = (date: PlainDate): number => toUtc(date).getUTCDay() || 7

interface WeekInfo {
  firstDay?: number
}

/** First day of the week for a locale (ISO weekday), from `Intl.Locale` week info; Monday otherwise. */
export const firstDayOfWeek = (locale: string): number => {
  try {
    const info = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?: () => WeekInfo
      weekInfo?: WeekInfo
    }
    const day = info.getWeekInfo?.().firstDay ?? info.weekInfo?.firstDay
    return day !== undefined && day >= 1 && day <= 7 ? day : 1
  } catch {
    return 1
  }
}

/**
 * The weeks of a month as rows of seven cells, starting on `firstDay`.
 * Cells outside the month are `null`.
 */
export const monthWeeks = (year: number, month: number, firstDay: number): (PlainDate | null)[][] => {
  const length = daysInMonth(year, month)
  const lead = (weekday({ year, month, day: 1 }) - firstDay + 7) % 7
  const cells: (PlainDate | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length }, (_, index) => ({ year, month, day: index + 1 })),
  ]
  while (cells.length % 7 !== 0) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7))
}
