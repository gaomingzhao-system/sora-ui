<script setup lang="ts" vapor generic="T extends string | number">
import { computed, useTemplateRef, watch, type SelectHTMLAttributes } from 'vue'
import { useControl, useHiddenControl } from '../../composables/use-control.ts'
import { useListbox } from '../../composables/use-listbox.ts'
import { useSoraDefaults } from '../../composables/use-sora-config.ts'
import { useSoraLocale } from '../../composables/use-sora-locale.ts'
import { useTypeahead } from '../../composables/use-typeahead.ts'
import { splitFormAttrs } from '../../internal/attributes.ts'
import { isHeld, notifyChosen } from '../../internal/events.ts'
import { iconChevronDown } from '../../internal/icons.ts'
import type { SoraControlAttrs, SoraOption, SoraOptionGroup, SoraSize } from '../../types/common.ts'
import SoraIcon from '../foundation/SoraIcon.vue'
import SoraListbox from './internal/SoraListbox.vue'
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
const attrs = computed(() => splitFormAttrs(control.nativeAttrs.value, required))

const isGroup = (entry: SoraOption<T> | SoraOptionGroup<T>): entry is SoraOptionGroup<T> => 'options' in entry

const listbox = useListbox<T>({ entries: () => options, selected: () => modelValue, loop: false })
const { open, activeIndex, activeOption } = listbox

// Native values are strings: one map from that string back to the typed option.
const byValue = computed(
  () => new Map(listbox.options.value.map((option) => [String(option.value), option] as const)),
)
/** Not `''` for "nothing": that can be the value of an option. */
const selectedValue = computed(() => (modelValue == null ? undefined : String(modelValue)))
const selected = computed(() =>
  selectedValue.value === undefined ? undefined : byValue.value.get(selectedValue.value),
)
useHiddenControl(useTemplateRef<HTMLSelectElement>('hidden'), () =>
  selected.value ? String(selected.value.value) : '',
)
// The empty option exists whenever "nothing" is a possible or current state. A value without an option
// counts as that: the browser would show the first option instead, and submit it.
const showEmpty = computed(() => placeholder !== undefined || !selected.value)
const placeholderText = computed(() => placeholder ?? t('select.placeholder'))

// --------------------------------------------------------------- native select
const onNativeChange = (event: Event): void => {
  const { value, selectedIndex } = event.target as HTMLSelectElement
  // The empty option is the first one. By its value it could be an option of the caller.
  const empty = selectedIndex === 0 && (showEmpty.value || !isNative.value)
  emit('update:modelValue', empty ? null : (byValue.value.get(value)?.value ?? null))
}

// ------------------------------------------------------------------- dropdown
const typeahead = useTypeahead({
  labels: () => listbox.options.value.map((option) => option.label),
  current: () => activeIndex.value,
  isDisabled: (index) => listbox.options.value[index]?.disabled === true,
  locale: () => locale.value,
  onMatch: (index) => {
    open.value = true
    activeIndex.value = index
  },
})

const hide = (): void => {
  listbox.hide()
  typeahead.reset()
}

// The browser takes the focus from a disabled control only with its next frame.
watch(() => disabled, hide)

/** Commit a choice, as a native `<select>` does: value, then `input` and `change` events. */
const choose = (option: SoraOption<T> | undefined): void => {
  hide()
  if (!option || option.disabled || option.value === modelValue) return
  emit('update:modelValue', option.value)
  notifyChosen(control.element.value)
}

/** Keyboard model of the APG select-only combobox. */
const onKeydown = (event: KeyboardEvent): void => {
  if (disabled) return
  if (isHeld(event)) event.preventDefault()
  else if (open.value) onOpenKeydown(event)
  else onClosedKeydown(event)
}

const onClosedKeydown = (event: KeyboardEvent): void => {
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
    case 'Enter':
    case ' ':
      listbox.show()
      break
    case 'Home':
      listbox.show('first')
      break
    case 'End':
      listbox.show('last')
      break
    default:
      typeahead.onKeydown(event)
      return
  }
  event.preventDefault()
}

const onOpenKeydown = (event: KeyboardEvent): void => {
  switch (event.key) {
    case 'ArrowDown':
      listbox.move('next')
      break
    case 'ArrowUp':
      if (event.altKey) choose(activeOption.value)
      else listbox.move('previous')
      break
    case 'Home':
      listbox.move('first')
      break
    case 'End':
      listbox.move('last')
      break
    case 'PageDown':
      listbox.move('next', 10)
      break
    case 'PageUp':
      listbox.move('previous', 10)
      break
    case 'Escape':
      // Close only the list, not a surrounding dialog.
      event.stopPropagation()
      hide()
      break
    case 'Tab':
      // The active option is taken, then focus moves on as usual.
      choose(activeOption.value)
      return
    default:
      // A space can be part of what is being typed ("New Y…").
      if (typeahead.onKeydown(event)) return
      if (event.key !== 'Enter' && event.key !== ' ') return
      choose(activeOption.value)
  }
  event.preventDefault()
}

// The list closes when its button loses the focus. In Safari a click does not give a button the focus, but
// takes it away, so the click that closes the list would find it closed.
const onMousedown = (event: MouseEvent): void => {
  if (open.value) event.preventDefault()
}

const toggle = (): void => {
  if (open.value) {
    hide()
    return
  }
  listbox.show()
  control.element.value?.focus()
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
        :style="isNative ? undefined : { 'anchor-name': listbox.anchor }"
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
          :data-placeholder="selected ? undefined : ''"
          :aria-invalid="field.invalid || undefined"
          :aria-describedby="control.describedBy(field.describedBy)"
          @change="onNativeChange"
        >
          <option v-if="showEmpty" value="" :selected="!selected" :disabled="required">
            {{ placeholderText }}
          </option>
          <template v-for="entry in options" :key="isGroup(entry) ? `group:${entry.label}` : entry.value">
            <optgroup v-if="isGroup(entry)" :label="entry.label" :disabled="entry.disabled">
              <option
                v-for="option in entry.options"
                :key="option.value"
                :value="String(option.value)"
                :selected="String(option.value) === selectedValue"
                :disabled="option.disabled"
              >
                {{ option.label }}
              </option>
            </optgroup>
            <option
              v-else
              :value="String(entry.value)"
              :selected="String(entry.value) === selectedValue"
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
            v-bind="{ ...attrs.visible, ...listbox.attrs.value }"
            :id="field.id"
            :ref="control.setElement"
            type="button"
            class="sora-input__control sora-select__control sora-select__trigger"
            aria-haspopup="listbox"
            :disabled="disabled"
            :aria-required="required || undefined"
            :aria-invalid="field.invalid || undefined"
            :aria-describedby="control.describedBy(field.describedBy)"
            @mousedown="onMousedown"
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
            v-if="attrs.form"
            ref="hidden"
            v-bind="attrs.form"
            class="sora-select__form-control"
            aria-hidden="true"
            tabindex="-1"
            :data-sora-control="field.id"
            :disabled="disabled"
            :required="required"
            @change="onNativeChange"
            @focus="control.element.value?.focus()"
          >
            <option value="" :selected="!selected" />
            <option
              v-for="[value, option] in byValue"
              :key="value"
              :value="value"
              :selected="value === selectedValue"
            >
              {{ option.label }}
            </option>
          </select>
        </template>
        <SoraIcon :icon="iconChevronDown" class="sora-select__chevron" />
      </div>
      <SoraListbox
        v-if="!isNative"
        class="sora-select__popup"
        :listbox="listbox"
        :labelledby="label || slots.label ? field.labelId : undefined"
        @choose="choose"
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
