<script setup lang="ts" vapor>
import { computed, shallowRef, useTemplateRef, watch, type InputHTMLAttributes } from 'vue'
import { useControl, useHiddenControl } from '../../composables/use-control.ts'
import { useOpened } from '../../composables/use-overlay.ts'
import { useSoraDefaults } from '../../composables/use-sora-config.ts'
import { useSoraLocale } from '../../composables/use-sora-locale.ts'
import { splitFormAttrs } from '../../internal/attributes.ts'
import { parseDate, toUtc } from '../../internal/dates.ts'
import { isHeld, notifyChosen } from '../../internal/events.ts'
import { iconCalendar, iconClose } from '../../internal/icons.ts'
import { dateFormat } from '../../internal/intl.ts'
import type { SoraControlAttrs, SoraSize } from '../../types/common.ts'
import SoraIcon from '../foundation/SoraIcon.vue'
import SoraPopover from '../overlays/SoraPopover.vue'
import SoraCalendar from './internal/SoraCalendar.vue'
import SoraField from './SoraField.vue'

export interface SoraDateInputProps
  extends /* @vue-ignore */ Omit<
    InputHTMLAttributes,
    'size' | 'type' | 'value' | 'disabled' | 'required' | 'id' | 'min' | 'max'
  > {
  /**
   * A calendar date as `YYYY-MM-DD`, or `null` when empty. A plain string on
   * purpose: no `Date` object means no accidental time-zone shift.
   */
  modelValue: string | null | undefined
  label?: string | undefined
  hint?: string | undefined
  error?: string | readonly string[] | null | undefined
  required?: boolean | undefined
  disabled?: boolean | undefined
  invalid?: boolean | undefined
  size?: SoraSize | undefined
  id?: string | undefined
  hideLabel?: boolean | undefined
  /** `horizontal` puts the label beside the control when the container is wide enough. */
  orientation?: 'vertical' | 'horizontal' | undefined
  /** Earliest selectable date, `YYYY-MM-DD`. */
  min?: string | undefined
  /** Latest selectable date, `YYYY-MM-DD`. */
  max?: string | undefined
  /** Text shown while no date is chosen (dropdown mode). */
  placeholder?: string | undefined
  /**
   * Use the browser's date field and picker instead of the Sora calendar
   * dropdown. Defaults to the provider's `defaults.control.native`.
   */
  native?: boolean | undefined
  controlAttrs?: SoraControlAttrs | undefined
}

defineOptions({ name: 'SoraDateInput', inheritAttrs: false })

const {
  modelValue,
  label,
  hint,
  error,
  required = false,
  disabled = false,
  invalid = false,
  size,
  id,
  hideLabel = false,
  orientation = 'vertical',
  min,
  max,
  placeholder,
  native = undefined,
  controlAttrs,
} = defineProps<SoraDateInputProps>()

const emit = defineEmits<{
  /** The date changed: `YYYY-MM-DD`, or `null` when cleared. */
  'update:modelValue': [value: string | null]
}>()

const slots = defineSlots<{ label?(): unknown; hint?(): unknown }>()

const { t, locale } = useSoraLocale()
const defaults = useSoraDefaults('control')
const isNative = computed(() => native ?? defaults().native)
const control = useControl<HTMLElement>(() => controlAttrs)
/** Only the application changes the value of a disabled or read-only field. */
const locked = computed(() => disabled || control.readonly.value)

const read = (event: Event): void => {
  const value = (event.target as HTMLInputElement).value
  emit('update:modelValue', value === '' ? null : value)
}

// ------------------------------------------------------------------- dropdown
const attrs = computed(() =>
  splitFormAttrs(control.nativeAttrs.value, required || min !== undefined || max !== undefined),
)
const open = shallowRef(false)
const opened = useOpened(open)
const calendar = useTemplateRef<{ focus(): void }>('calendar')

useHiddenControl(useTemplateRef<HTMLInputElement>('hidden'), () => modelValue ?? '')

const selected = computed(() => parseDate(modelValue))
const display = computed(() =>
  selected.value
    ? dateFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }).format(toUtc(selected.value))
    : (placeholder ?? t('date.placeholder')),
)
const clearable = computed(() => !required && !locked.value && modelValue != null)

/** Commit a date, as the native field does: value, then `input` and `change` events. */
const commit = (value: string | null): void => {
  if (value === (modelValue ?? null)) return
  emit('update:modelValue', value)
  notifyChosen(control.element.value)
}

const choose = (value: string): void => {
  // A `<fieldset>` around the field may have been disabled since the calendar opened.
  if (!control.element.value?.matches(':disabled')) commit(value)
  // Closing the popover returns focus to the button that opened it.
  open.value = false
}

const clear = (): void => {
  commit(null)
  control.element.value?.focus()
}

// Focus enters the calendar once the dropdown is open.
watch(
  open,
  (isOpen) => {
    if (isOpen) calendar.value?.focus()
  },
  { flush: 'post' },
)
// The calendar has the focus then, so disabling the field does not take it away.
watch(locked, () => {
  open.value = false
})

const onTriggerKeydown = (event: KeyboardEvent): void => {
  if (locked.value) return
  if (isHeld(event)) {
    event.preventDefault()
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    open.value = true
  } else if ((event.key === 'Delete' || event.key === 'Backspace') && clearable.value) {
    event.preventDefault()
    clear()
  }
}

/** Tabbing (or clicking) out of the calendar closes it, as leaving a native picker does. */
const onCalendarLeave = (next: Element): void => {
  if (next !== control.element.value) open.value = false
}

defineExpose({
  focus: (options?: FocusOptions) => control.element.value?.focus(options),
  /** Open the date picker: the Sora calendar, or the browser's where supported. */
  showPicker: (): void => {
    if (locked.value) return
    if (!isNative.value) open.value = true
    else (control.element.value as HTMLInputElement | null)?.showPicker?.()
  },
  get element() {
    return control.element.value
  },
})
</script>

<template>
  <SoraField
    v-bind="control.rootAttrs.value"
    :id="id"
    :label="label"
    :hint="hint"
    :error="error"
    :required="required"
    :disabled="disabled"
    :invalid="invalid"
    :size="size"
    :hide-label="hideLabel"
    :orientation="orientation"
  >
    <template #default="field">
      <!-- Native: the browser's segmented date field and its own picker, in a Sora field. -->
      <div
        v-if="isNative"
        class="sora-input"
        :data-invalid="field.invalid ? '' : undefined"
        :data-disabled="disabled ? '' : undefined"
      >
        <input
          v-bind="control.nativeAttrs.value"
          :id="field.id"
          :ref="control.setElement"
          class="sora-input__control"
          type="date"
          :value="modelValue ?? ''"
          :min="min"
          :max="max"
          :disabled="disabled"
          :required="required"
          :aria-invalid="field.invalid || undefined"
          :aria-describedby="control.describedBy(field.describedBy)"
          @input="read"
        />
      </div>
      <!--
        Dropdown: the APG date picker combobox. A button named by the field's <label for>,
        whose value is the date it shows, opening the Sora calendar in the library's popover.
      -->
      <SoraPopover v-else v-model:open="open" :label="t('date.choose')" :disabled="locked">
        <template #custom-trigger="trigger">
          <div
            class="sora-input sora-date"
            :data-invalid="field.invalid ? '' : undefined"
            :data-disabled="disabled ? '' : undefined"
          >
            <!-- Form participation (submission, `required`, `min`/`max`): never seen, never tabbed to. -->
            <input
              v-if="attrs.form"
              ref="hidden"
              v-bind="attrs.form"
              class="sora-date__form-control"
              type="date"
              aria-hidden="true"
              tabindex="-1"
              :data-sora-control="field.id"
              :value="modelValue ?? ''"
              :min="min"
              :max="max"
              :disabled="disabled"
              :required="required"
              @change="read"
              @focus="control.element.value?.focus()"
            />
            <button
              v-bind="{ ...attrs.visible, ...trigger.attrs }"
              :id="field.id"
              :ref="control.setElement"
              type="button"
              role="combobox"
              class="sora-input__control sora-date__trigger"
              :disabled="disabled"
              :aria-required="required || undefined"
              :aria-readonly="control.readonly.value || undefined"
              :aria-invalid="field.invalid || undefined"
              :aria-describedby="control.describedBy(field.describedBy)"
              @click="opened ||= !locked"
              @keydown="onTriggerKeydown"
            >
              <time v-if="selected" class="sora-date__value" :datetime="modelValue ?? undefined">
                {{ display }}
              </time>
              <span v-else class="sora-date__value" data-placeholder>{{ display }}</span>
            </button>
            <span class="sora-input__affix">
              <!-- A pointer convenience; from the keyboard, Delete or Backspace on the field clears it. -->
              <button
                v-if="clearable"
                type="button"
                class="sora-input__button"
                tabindex="-1"
                :aria-label="t('date.clear')"
                @click="clear"
              >
                <SoraIcon :icon="iconClose" />
              </button>
              <SoraIcon :icon="iconCalendar" class="sora-date__icon" />
            </span>
          </div>
        </template>
        <SoraCalendar
          v-if="opened"
          ref="calendar"
          :model-value="modelValue"
          :min="min"
          :max="max"
          @select="choose"
          @leave="onCalendarLeave"
        />
      </SoraPopover>
    </template>
    <template v-if="slots.label" #label><slot name="label" /></template>
    <template v-if="slots.hint" #hint><slot name="hint" /></template>
  </SoraField>
</template>
