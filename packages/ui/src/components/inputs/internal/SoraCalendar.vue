<script setup lang="ts" vapor>
/**
 * A month grid for picking one date: the content of SoraDateInput's dropdown.
 * Internal, not exported.
 *
 * Follows the APG date picker grid: a `table` with `role="grid"`, one tab
 * stop (the focused day) and the arrow, Home/End and Page keys. Dates are
 * `YYYY-MM-DD` strings throughout, so no time zone can shift them.
 */
import { computed, nextTick, shallowRef, useTemplateRef } from 'vue'
import { useSoraLocale } from '../../../composables/use-sora-locale.ts'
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
  toUtc,
  weekday,
  type PlainDate,
} from '../../../internal/dates.ts'
import { iconChevronLeft, iconChevronRight } from '../../../internal/icons.ts'
import { useSoraId } from '../../../internal/ids.ts'
import SoraIcon from '../../foundation/SoraIcon.vue'

export interface SoraCalendarProps {
  /** The selected date, `YYYY-MM-DD`. */
  modelValue: string | null | undefined
  /** Earliest selectable date, `YYYY-MM-DD`. */
  min?: string | undefined
  /** Latest selectable date, `YYYY-MM-DD`. */
  max?: string | undefined
}

defineOptions({ name: 'SoraCalendar' })

const { modelValue, min, max } = defineProps<SoraCalendarProps>()

const emit = defineEmits<{
  /** A selectable day was chosen. */
  select: [value: string]
  /** Focus moved to an element outside the calendar. */
  leave: [next: Element]
}>()

const { t, locale } = useSoraLocale()
const titleId = `${useSoraId()}-title`
const grid = useTemplateRef<HTMLTableElement>('grid')
const root = useTemplateRef<HTMLElement>('root')

const minDate = computed(() => parseDate(min))
const maxDate = computed(() => parseDate(max))
const selected = computed(() => parseDate(modelValue))

/** Where the calendar opens: the selected date, else today, kept inside min/max. */
const startDate = (): PlainDate => clampDate(selected.value ?? today(), minDate.value, maxDate.value)

/** The day with the grid's single tab stop; its month is the one shown. */
const focusDate = shallowRef<PlainDate>(startDate())

const outOfRange = (date: PlainDate): boolean =>
  (minDate.value !== undefined && compareDates(date, minDate.value) < 0) ||
  (maxDate.value !== undefined && compareDates(date, maxDate.value) > 0)

const sameDay = (a: PlainDate | undefined, b: PlainDate): boolean =>
  a !== undefined && compareDates(a, b) === 0

// ----------------------------------------------------------------- formatting
const firstDay = computed(() => firstDayOfWeek(locale.value))
const formatters = computed(() => ({
  title: new Intl.DateTimeFormat(locale.value, { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  short: new Intl.DateTimeFormat(locale.value, { weekday: 'short', timeZone: 'UTC' }),
  long: new Intl.DateTimeFormat(locale.value, { weekday: 'long', timeZone: 'UTC' }),
  full: new Intl.DateTimeFormat(locale.value, { dateStyle: 'full', timeZone: 'UTC' }),
}))

const title = computed(() => formatters.value.title.format(toUtc({ ...focusDate.value, day: 1 })))

/** Column headers in week order. 2024-01-01 was a Monday, so day `n` of that week is ISO weekday `n`. */
const weekdays = computed(() =>
  Array.from({ length: 7 }, (_, column) => {
    const date = toUtc({ year: 2024, month: 1, day: ((firstDay.value - 1 + column) % 7) + 1 })
    return { short: formatters.value.short.format(date), long: formatters.value.long.format(date) }
  }),
)

const weeks = computed(() => monthWeeks(focusDate.value.year, focusDate.value.month, firstDay.value))

const todayDate = today()

// ----------------------------------------------------------------- navigation
const focusCell = async (): Promise<void> => {
  await nextTick()
  grid.value?.querySelector<HTMLElement>(`[data-date="${formatDate(focusDate.value)}"]`)?.focus()
}

const moveTo = (date: PlainDate): void => {
  focusDate.value = clampDate(date, minDate.value, maxDate.value)
  void focusCell()
}

/** Whether the month `delta` away still has a selectable day. */
const canShift = (delta: -1 | 1): boolean => {
  const { year, month } = addMonths({ ...focusDate.value, day: 1 }, delta)
  const edge = delta < 0 ? { year, month, day: daysInMonth(year, month) } : { year, month, day: 1 }
  return !outOfRange(edge)
}

/** Header buttons change the month; focus stays on the button (APG). */
const shiftMonth = (delta: -1 | 1): void => {
  if (canShift(delta))
    focusDate.value = clampDate(addMonths(focusDate.value, delta), minDate.value, maxDate.value)
}

const pick = (date: PlainDate): void => {
  if (outOfRange(date)) return
  focusDate.value = date
  emit('select', formatDate(date))
}

const onKeydown = (event: KeyboardEvent): void => {
  const current = focusDate.value
  const column = (weekday(current) - firstDay.value + 7) % 7
  let next: PlainDate | undefined
  switch (event.key) {
    case 'ArrowLeft':
      next = addDays(current, -1)
      break
    case 'ArrowRight':
      next = addDays(current, 1)
      break
    case 'ArrowUp':
      next = addDays(current, -7)
      break
    case 'ArrowDown':
      next = addDays(current, 7)
      break
    case 'Home':
      next = addDays(current, -column)
      break
    case 'End':
      next = addDays(current, 6 - column)
      break
    case 'PageUp':
      next = addMonths(current, event.shiftKey ? -12 : -1)
      break
    case 'PageDown':
      next = addMonths(current, event.shiftKey ? 12 : 1)
      break
    case 'Enter':
    case ' ':
      event.preventDefault()
      pick(current)
      return
    default:
      return
  }
  event.preventDefault()
  moveTo(next)
}

/**
 * Focus moved to an element outside the calendar (Tab, Shift+Tab). A focusout
 * without a target is not a departure: it is the focused day being replaced
 * when the month changes, or a click on nothing, which light dismiss handles.
 */
const onFocusout = (event: FocusEvent): void => {
  const next = event.relatedTarget
  if (next instanceof Element && !root.value?.contains(next)) emit('leave', next)
}

defineExpose({
  /** Show the selected (or today's) month and focus its day. */
  focus: (): void => {
    focusDate.value = startDate()
    void focusCell()
  },
})
</script>

<template>
  <div ref="root" class="sora-calendar" @focusout="onFocusout">
    <div class="sora-calendar__header">
      <button
        type="button"
        class="sora-calendar__nav"
        :aria-label="t('date.previousMonth')"
        :disabled="!canShift(-1)"
        @click="shiftMonth(-1)"
      >
        <SoraIcon :icon="iconChevronLeft" />
      </button>
      <p :id="titleId" class="sora-calendar__title" aria-live="polite">{{ title }}</p>
      <button
        type="button"
        class="sora-calendar__nav"
        :aria-label="t('date.nextMonth')"
        :disabled="!canShift(1)"
        @click="shiftMonth(1)"
      >
        <SoraIcon :icon="iconChevronRight" />
      </button>
    </div>
    <table ref="grid" class="sora-calendar__grid" role="grid" :aria-labelledby="titleId" @keydown="onKeydown">
      <thead>
        <tr>
          <th
            v-for="day in weekdays"
            :key="day.long"
            class="sora-calendar__weekday"
            scope="col"
            :abbr="day.long"
          >
            {{ day.short }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(week, row) in weeks" :key="`${focusDate.year}-${focusDate.month}-${row}`">
          <template v-for="(date, column) in week" :key="column">
            <td v-if="date === null" class="sora-calendar__blank" />
            <td
              v-else
              class="sora-calendar__day"
              :data-date="formatDate(date)"
              :tabindex="sameDay(focusDate, date) ? 0 : -1"
              :aria-selected="sameDay(selected, date) ? 'true' : undefined"
              :aria-current="sameDay(todayDate, date) ? 'date' : undefined"
              :aria-disabled="outOfRange(date) ? 'true' : undefined"
              :aria-label="formatters.full.format(toUtc(date))"
              @click="pick(date)"
            >
              <time :datetime="formatDate(date)">{{ date.day }}</time>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>
