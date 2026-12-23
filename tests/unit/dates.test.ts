import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  clampDate,
  compareDates,
  daysInMonth,
  firstDayOfWeek,
  formatDate,
  monthWeeks,
  parseDate,
  today,
  weekday,
} from '../../packages/ui/src/internal/dates.ts'

describe('plain dates', () => {
  it('parses only real calendar dates in YYYY-MM-DD form', () => {
    expect(parseDate('2026-11-30')).toEqual({ year: 2026, month: 11, day: 30 })
    expect(parseDate('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 })
    expect(parseDate('2026-02-29')).toBeUndefined()
    expect(parseDate('2026-13-01')).toBeUndefined()
    expect(parseDate('26-11-30')).toBeUndefined()
    expect(parseDate('')).toBeUndefined()
    expect(parseDate(null)).toBeUndefined()
  })

  it('formats with zero padding, including years before 1000', () => {
    expect(formatDate({ year: 2026, month: 1, day: 5 })).toBe('2026-01-05')
    expect(formatDate({ year: 33, month: 12, day: 31 })).toBe('0033-12-31')
    expect(parseDate('0033-12-31')).toEqual({ year: 33, month: 12, day: 31 })
  })

  it('does day and month arithmetic without time-zone drift', () => {
    expect(addDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({ year: 2027, month: 1, day: 1 })
    expect(addDays({ year: 2026, month: 3, day: 1 }, -1)).toEqual({ year: 2026, month: 2, day: 28 })
    // A month later clamps to the shorter month.
    expect(addMonths({ year: 2026, month: 1, day: 31 }, 1)).toEqual({ year: 2026, month: 2, day: 28 })
    expect(addMonths({ year: 2026, month: 1, day: 15 }, -13)).toEqual({ year: 2024, month: 12, day: 15 })
    expect(daysInMonth(2028, 2)).toBe(29)
    expect(daysInMonth(2026, 4)).toBe(30)
  })

  it('compares and clamps', () => {
    const min = { year: 2026, month: 11, day: 3 }
    const max = { year: 2027, month: 1, day: 20 }
    expect(compareDates(min, max)).toBeLessThan(0)
    expect(clampDate({ year: 2026, month: 1, day: 1 }, min, max)).toBe(min)
    expect(clampDate({ year: 2027, month: 5, day: 1 }, min, max)).toBe(max)
    expect(clampDate({ year: 2026, month: 12, day: 24 }, min, max)).toEqual({
      year: 2026,
      month: 12,
      day: 24,
    })
  })

  it('knows weekdays, the locale week start and the month grid', () => {
    // 2026-11-30 is a Monday; 2026-11-01 a Sunday.
    expect(weekday({ year: 2026, month: 11, day: 30 })).toBe(1)
    expect(weekday({ year: 2026, month: 11, day: 1 })).toBe(7)
    expect(firstDayOfWeek('en-GB')).toBe(1)
    expect(firstDayOfWeek('not a locale')).toBe(1)

    const mondayFirst = monthWeeks(2026, 11, 1)
    expect(mondayFirst).toHaveLength(6)
    expect(mondayFirst[0]?.slice(0, 6)).toEqual([null, null, null, null, null, null])
    expect(mondayFirst[0]?.[6]).toEqual({ year: 2026, month: 11, day: 1 })
    expect(mondayFirst.every((week) => week.length === 7)).toBe(true)

    const sundayFirst = monthWeeks(2026, 11, 7)
    expect(sundayFirst).toHaveLength(5)
    expect(sundayFirst[0]?.[0]).toEqual({ year: 2026, month: 11, day: 1 })
  })

  it('reads today from the local clock', () => {
    expect(today(new Date(2026, 10, 30, 23, 59))).toEqual({ year: 2026, month: 11, day: 30 })
  })
})
