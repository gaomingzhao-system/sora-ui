<script setup lang="ts" vapor generic="T extends string | number">
import { computed, shallowRef, type SelectHTMLAttributes } from 'vue'
import { useControl } from '../../composables/use-control.ts'
import { useSoraDefaults } from '../../composables/use-sora-config.ts'
import { useSoraLocale } from '../../composables/use-sora-locale.ts'
import { useTypeahead } from '../../composables/use-typeahead.ts'
import { moveIndex } from '../../internal/collections.ts'
import { iconChevronDown } from '../../internal/icons.ts'
import { anchorName, useSoraId } from '../../internal/ids.ts'
import type { SoraControlAttrs, SoraOption, SoraOptionGroup, SoraSize } from '../../types/common.ts'
import SoraIcon from '../foundation/SoraIcon.vue'
import SoraListbox, { type SoraListboxSection } from './internal/SoraListbox.vue'
import SoraField from './SoraField.vue'

export interface SoraSelectProps<TValue extends string | number = string>
  extends /* @vue-ignore */ Omit<
    SelectHTMLAttributes,
    'size' | 'value' | 'disabled' | 'required' | 'id' | 'multiple'
  > {
  /** The selected option's typed value; `null`/`undefined` select the empty option. */
  modelValue: TValue | null | undefined
  /** Options, optionally grouped (`<optgroup>` natively, labelled groups in the dropdown). */
  options: readonly (SoraOption<TValue> | SoraOptionGroup<TValue>)[]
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
  /** Text of the empty option shown while nothing is selected. */
  placeholder?: string | undefined
  /**
   * Render the platform's `<select>` (its own picker and keyboard, styled as
   * a Sora field) instead of the Sora dropdown. Defaults to the provider's
   * `defaults.control.native`.
   */
  native?: boolean | undefined
  controlAttrs?: SoraControlAttrs | undefined
}

defineOptions({ name: 'SoraSelect', inheritAttrs: false })

const {
  modelValue,
  options,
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
  placeholder,
  native = undefined,
  controlAttrs,
} = defineProps<SoraSelectProps<T>>()

const emit = defineEmits<{
  /** The typed value of the chosen option, or `null` for the empty option. */
  'update:modelValue': [value: T | null]
}>()

const slots = defineSlots<{
  label?(): unknown
  hint?(): unknown
  /** Content of one option in the dropdown (native options are plain text). */
  option?(props: { option: SoraOption<T>; active: boolean; selected: boolean }): unknown
}>()

const { t, locale } = useSoraLocale()
const defaults = useSoraDefaults('control')
const isNative = computed(() => native ?? defaults().native)
const control = useControl<HTMLElement>(() => controlAttrs)
const baseId = useSoraId()
const listId = `${baseId}-listbox`
const anchor = anchorName(`${baseId}-anchor`)
const optionId = (index: number): string => `${baseId}-option-${index}`

const isGroup = (entry: SoraOption<T> | SoraOptionGroup<T>): entry is SoraOptionGroup<T> => 'options' in entry

/** Every option in order; an option of a disabled group is disabled itself. */
const flat = computed<readonly SoraOption<T>[]>(() =>
  options.flatMap((entry) =>
    isGroup(entry)
      ? entry.options.map((option) => (entry.disabled ? { ...option, disabled: true } : option))
      : [entry],
  ),
)
// Native values are strings: one map from that string back to the typed option.
const byValue = computed(() => new Map(flat.value.map((option) => [String(option.value), option])))
const selected = computed(() => (modelValue == null ? undefined : byValue.value.get(String(modelValue))))
// The empty option exists whenever "nothing" is a possible or current state.
const showEmpty = computed(() => placeholder !== undefined || modelValue == null)
const placeholderText = computed(() => placeholder ?? t('select.placeholder'))

/** Consecutive plain options form an unnamed run; groups keep their label. */
const sections = computed<SoraListboxSection<T>[]>(() => {
  const result: SoraListboxSection<T>[] = []
  let index = 0
  let loose: { option: SoraOption<T>; index: number }[] | undefined
  options.forEach((entry, position) => {
    if (isGroup(entry)) {
      loose = undefined
      result.push({
        key: `group-${position}`,
        label: entry.label,
        items: entry.options.map((option) => ({
          option: entry.disabled ? { ...option, disabled: true } : option,
          index: index++,
        })),
      })
    } else {
      if (!loose) {
        loose = []
        result.push({ key: `run-${position}`, items: loose })
      }
      loose.push({ option: entry, index: index++ })
    }
  })
  return result
})

// ------------------------------------------------------------------ attributes
/** Form participation belongs to the native `<select>`; everything else to the visible control. */
const FORM_KEYS = new Set(['name', 'form', 'autocomplete'])
const triggerAttrs = computed(() =>
  Object.fromEntries(Object.entries(control.nativeAttrs.value).filter(([key]) => !FORM_KEYS.has(key))),
)
const formAttrs = computed(() =>
  Object.fromEntries(Object.entries(control.nativeAttrs.value).filter(([key]) => FORM_KEYS.has(key))),
)

// --------------------------------------------------------------- native select
const onNativeChange = (event: Event): void => {
  const raw = (event.target as HTMLSelectElement).value
  emit('update:modelValue', byValue.value.get(raw)?.value ?? null)
}

// ------------------------------------------------------------------- dropdown
const open = shallowRef(false)
const activeIndex = shallowRef(-1)

const isDisabledAt = (index: number): boolean => flat.value[index]?.disabled === true
const selectedIndex = (): number => flat.value.findIndex((option) => option.value === modelValue)

const typeahead = useTypeahead({
  labels: () => flat.value.map((option) => option.label),
  current: () => activeIndex.value,
  isDisabled: isDisabledAt,
  locale: () => locale.value,
  onMatch: (index) => {
    if (!open.value) show('none')
    activeIndex.value = index
  },
})

const show = (active: 'selected' | 'first' | 'last' | 'none' = 'selected'): void => {
  if (disabled || open.value) return
  open.value = true
  const count = flat.value.length
  if (active === 'first') activeIndex.value = moveIndex(count, -1, 'first', isDisabledAt)
  else if (active === 'last') activeIndex.value = moveIndex(count, -1, 'last', isDisabledAt)
  else if (active === 'none') activeIndex.value = -1
  else {
    const current = selectedIndex()
    activeIndex.value = current >= 0 ? current : moveIndex(count, -1, 'first', isDisabledAt)
  }
}

const hide = (): void => {
  if (!open.value) return
  open.value = false
  activeIndex.value = -1
  typeahead.reset()
}

/** Commit a choice, as a native `<select>` does: value, then `input` and `change` events. */
const choose = (option: SoraOption<T> | undefined): void => {
  hide()
  if (!option || option.disabled || option.value === modelValue) return
  emit('update:modelValue', option.value)
  const element = control.element.value
  element?.dispatchEvent(new Event('input', { bubbles: true }))
  element?.dispatchEvent(new Event('change', { bubbles: true }))
}

const move = (intent: 'next' | 'previous' | 'first' | 'last', by = 1): void => {
  let index = activeIndex.value
  for (let step = 0; step < by; step++) {
    const next = moveIndex(flat.value.length, index, intent, isDisabledAt, false)
    if (next < 0) break
    index = next
    if (intent === 'first' || intent === 'last') break
  }
  activeIndex.value = index
}

/** Keyboard model of the APG select-only combobox. */
const onKeydown = (event: KeyboardEvent): void => {
  if (disabled) return
  if (!open.value) {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Enter':
      case ' ':
        event.preventDefault()
        show()
        return
      case 'Home':
        event.preventDefault()
        show('first')
        return
      case 'End':
        event.preventDefault()
        show('last')
        return
    }
    typeahead.onKeydown(event)
    return
  }
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      move('next')
      return
    case 'ArrowUp':
      event.preventDefault()
      if (event.altKey) choose(flat.value[activeIndex.value])
      else move('previous')
      return
    case 'Home':
      event.preventDefault()
      move('first')
      return
    case 'End':
      event.preventDefault()
      move('last')
      return
    case 'PageDown':
      event.preventDefault()
      move('next', 10)
      return
    case 'PageUp':
      event.preventDefault()
      move('previous', 10)
      return
    case 'Escape':
      // Close only the list, not a surrounding dialog.
      event.preventDefault()
      event.stopPropagation()
      hide()
      return
    case 'Tab':
      // The active option is taken, then focus moves on as usual.
      choose(flat.value[activeIndex.value])
      return
  }
  if (typeahead.onKeydown(event)) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    choose(flat.value[activeIndex.value])
  }
}

const toggle = (): void => {
  if (open.value) hide()
  else show()
}

defineExpose({
  focus: (focusOptions?: FocusOptions) => control.element.value?.focus(focusOptions),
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
      <div
        class="sora-input sora-select"
        :style="isNative ? undefined : { 'anchor-name': anchor }"
        :data-native="isNative ? '' : undefined"
        :data-open="open ? '' : undefined"
        :data-invalid="field.invalid ? '' : undefined"
        :data-disabled="disabled ? '' : undefined"
      >
        <!-- Native: the platform's own select, picker and keyboard, in Sora's field and picker styles. -->
        <select
          v-if="isNative"
          v-bind="control.nativeAttrs.value"
          :id="field.id"
          :ref="control.setElement"
          class="sora-input__control sora-select__control"
          :disabled="disabled"
          :required="required"
          :data-placeholder="modelValue == null ? '' : undefined"
          :aria-invalid="field.invalid ? 'true' : undefined"
          :aria-describedby="control.describedBy(field.describedBy)"
          @change="onNativeChange"
        >
          <option v-if="showEmpty" value="" :selected="modelValue == null" :disabled="required">
            {{ placeholderText }}
          </option>
          <template v-for="entry in options" :key="isGroup(entry) ? `group:${entry.label}` : entry.value">
            <optgroup v-if="isGroup(entry)" :label="entry.label" :disabled="entry.disabled">
              <option
                v-for="option in entry.options"
                :key="option.value"
                :value="String(option.value)"
                :selected="option.value === modelValue"
                :disabled="option.disabled"
              >
                {{ option.label }}
              </option>
            </optgroup>
            <option
              v-else
              :value="String(entry.value)"
              :selected="entry.value === modelValue"
              :disabled="entry.disabled"
            >
              {{ entry.label }}
            </option>
          </template>
        </select>
        <template v-else>
          <!--
            The APG select-only combobox: a button that keeps focus and points into the list.
            Its name comes from the field's <label for> (a button is labelable); an
            aria-labelledby back to that same label crashes Firefox's name computation.
          -->
          <button
            v-bind="triggerAttrs"
            :id="field.id"
            :ref="control.setElement"
            type="button"
            role="combobox"
            class="sora-input__control sora-select__control sora-select__trigger"
            aria-haspopup="listbox"
            :disabled="disabled"
            :aria-expanded="open ? 'true' : 'false'"
            :aria-controls="listId"
            :aria-activedescendant="open && activeIndex >= 0 ? optionId(activeIndex) : undefined"
            :aria-required="required ? 'true' : undefined"
            :aria-invalid="field.invalid ? 'true' : undefined"
            :aria-describedby="control.describedBy(field.describedBy)"
            @click="toggle"
            @keydown="onKeydown"
            @blur="hide"
          >
            <!-- The combobox's value is its content (APG select-only combobox). -->
            <span class="sora-select__value" :data-placeholder="selected ? undefined : ''">
              {{ selected?.label ?? placeholderText }}
            </span>
          </button>
          <!-- Form participation (submission, `required`, autofill): never seen, never tabbed to. -->
          <select
            v-bind="formAttrs"
            class="sora-select__form-control"
            aria-hidden="true"
            tabindex="-1"
            :data-sora-control="field.id"
            :disabled="disabled"
            :required="required"
            @change="onNativeChange"
            @focus="control.element.value?.focus()"
          >
            <option value="" :selected="modelValue == null" />
            <option
              v-for="option in flat"
              :key="option.value"
              :value="String(option.value)"
              :selected="option.value === modelValue"
            >
              {{ option.label }}
            </option>
          </select>
        </template>
        <SoraIcon :icon="iconChevronDown" class="sora-select__chevron" />
      </div>
      <SoraListbox
        v-if="!isNative"
        v-model:open="open"
        class="sora-select__popup"
        :id="listId"
        :labelledby="label || slots.label ? field.labelId : undefined"
        :anchor="anchor"
        :sections="sections"
        :active-index="activeIndex"
        :is-selected="(option) => option.value === modelValue"
        :option-id="optionId"
        @choose="choose"
        @activate="activeIndex = $event"
      >
        <template v-if="slots.option" #option="slotProps">
          <slot name="option" v-bind="slotProps" />
        </template>
      </SoraListbox>
    </template>
    <template v-if="slots.label" #label><slot name="label" /></template>
    <template v-if="slots.hint" #hint><slot name="hint" /></template>
  </SoraField>
</template>
