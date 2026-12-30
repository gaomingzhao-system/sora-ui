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
import { dateFormat } from '../../../internal/intl.ts'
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
const root = useTemplateRef<HTMLElement>('root')

const minDate = computed(() => parseDate(min))
const maxDate = computed(() => parseDate(max))
const clamp = (date: PlainDate): PlainDate => clampDate(date, minDate.value, maxDate.value)
const isSelectable = (date: PlainDate): boolean => compareDates(date, clamp(date)) === 0

/** Where the calendar opens: the selected date, else today, kept inside min/max. */
const startDate = (): PlainDate => clamp(parseDate(modelValue) ?? today())

/** The day with the grid's single tab stop; its month is the one shown. */
const focusDate = shallowRef<PlainDate>(startDate())
const focusIso = computed(() => formatDate(focusDate.value))
const todayIso = shallowRef(formatDate(today()))

/** First day of the month shown. The same object until the month changes, so moving within it redraws no day. */
const month = computed<PlainDate>((shown) => {
  const first = { ...focusDate.value, day: 1 }
  return shown && compareDates(shown, first) === 0 ? shown : first
})
const hasPrevious = computed(() => !minDate.value || compareDates(minDate.value, month.value) < 0)
const hasNext = computed(() => !maxDate.value || compareDates(maxDate.value, addMonths(month.value, 1)) >= 0)

// ----------------------------------------------------------------- formatting
const format = (date: PlainDate, options: Intl.DateTimeFormatOptions): string =>
  dateFormat(locale.value, { ...options, timeZone: 'UTC' }).format(toUtc(date))

const title = computed(() => format(month.value, { month: 'long', year: 'numeric' }))
const firstDay = computed(() => firstDayOfWeek(locale.value))

/** Column headers in week order. 2024-01-01 was a Monday, so day `n` of that week is ISO weekday `n`. */
const weekdays = computed(() =>
  Array.from({ length: 7 }, (_, column) => {
    const date = { year: 2024, month: 1, day: ((firstDay.value - 1 + column) % 7) + 1 }
    return { short: format(date, { weekday: 'short' }), long: format(date, { weekday: 'long' }) }
  }),
)

const weeks = computed(() =>
  monthWeeks(month.value.year, month.value.month, firstDay.value).map((week) =>
    week.map(
      (date) =>
        date && {
          date,
          iso: formatDate(date),
          label: format(date, { dateStyle: 'full' }),
          disabled: !isSelectable(date),
        },
    ),
  ),
)

// ----------------------------------------------------------------- navigation
const focusCell = async (): Promise<void> => {
  await nextTick()
  root.value?.querySelector<HTMLElement>(`[data-date="${focusIso.value}"]`)?.focus()
}

const moveTo = (date: PlainDate): void => {
  focusDate.value = clamp(date)
  void focusCell()
}

/** Header buttons change the month; focus stays on the button (APG), also in the last one: neither is `disabled`. */
const shiftMonth = (delta: -1 | 1): void => {
  if (delta < 0 ? hasPrevious.value : hasNext.value)
    focusDate.value = clamp(addMonths(focusDate.value, delta))
}

const pick = (date: PlainDate): void => {
  if (!isSelectable(date)) return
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
      if (!event.repeat) pick(current)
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
    // The page may have been open since yesterday.
    todayIso.value = formatDate(today())
    moveTo(startDate())
  },
})
</script>

<template>
  <div ref="root" class="sora-calendar" @focusout="onFocusout">
    <div class="sora-calendar__header">
      <button
        type="button"
        class="sora-input__button sora-calendar__nav"
        :aria-label="t('date.previousMonth')"
        :aria-disabled="!hasPrevious || undefined"
        @click="shiftMonth(-1)"
      >
        <SoraIcon :icon="iconChevronLeft" />
      </button>
      <p :id="titleId" class="sora-calendar__title" aria-live="polite">{{ title }}</p>
      <button
        type="button"
        class="sora-input__button sora-calendar__nav"
        :aria-label="t('date.nextMonth')"
        :aria-disabled="!hasNext || undefined"
        @click="shiftMonth(1)"
      >
        <SoraIcon :icon="iconChevronRight" />
      </button>
    </div>
    <table class="sora-calendar__grid" role="grid" :aria-labelledby="titleId" @keydown="onKeydown">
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
        <!-- A new month gets new cells: one that is reused keeps the focus, and its new date is not announced. -->
        <tr v-for="(week, row) in weeks" :key="`${month.year}-${month.month}-${row}`">
          <template v-for="(day, column) in week" :key="column">
            <td v-if="day === null" class="sora-calendar__blank" />
            <td
              v-else
              class="sora-calendar__day"
              :data-date="day.iso"
              :tabindex="day.iso === focusIso ? 0 : -1"
              :aria-selected="day.iso === modelValue || undefined"
              :aria-current="day.iso === todayIso ? 'date' : undefined"
              :aria-disabled="day.disabled || undefined"
              :aria-label="day.label"
              @click="pick(day.date)"
            >
              <time :datetime="day.iso">{{ day.date.day }}</time>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>
