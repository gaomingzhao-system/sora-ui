<script setup lang="ts" vapor generic="T extends string | number">
import { computed, onBeforeUnmount, shallowRef, watch, type InputHTMLAttributes } from 'vue'
import { useControl } from '../../composables/use-control.ts'
import { useListbox, type ListboxStart } from '../../composables/use-listbox.ts'
import { useSoraDefaults } from '../../composables/use-sora-config.ts'
import { useSoraLocale } from '../../composables/use-sora-locale.ts'
import { createMatcher } from '../../internal/collections.ts'
import { isComposing, notifyChosen } from '../../internal/events.ts'
import { iconChevronDown, iconClose } from '../../internal/icons.ts'
import { collator } from '../../internal/intl.ts'
import type { SoraControlAttrs, SoraOption, SoraSize } from '../../types/common.ts'
import SoraIcon from '../foundation/SoraIcon.vue'
import SoraSpinner from '../feedback/SoraSpinner.vue'
import SoraListbox from './internal/SoraListbox.vue'
import SoraField from './SoraField.vue'

export interface SoraComboboxProps<TValue extends string | number = string>
  extends /* @vue-ignore */ Omit<
    InputHTMLAttributes,
    'size' | 'type' | 'value' | 'disabled' | 'required' | 'id' | 'role' | 'placeholder' | 'onSelect'
  > {
  /** The selected option's value, or `null`/`undefined`. Free text is never a value. */
  modelValue: TValue | null | undefined
  /** Options to filter locally. Ignored while `search` is provided. */
  options?: readonly SoraOption<TValue>[] | undefined
  /**
   * Asynchronous source. Called (debounced) with the typed text and an
   * `AbortSignal` that fires when the request is superseded. Results that
   * arrive out of order are discarded.
   */
  search?: ((query: string, signal: AbortSignal) => Promise<readonly SoraOption<TValue>[]>) | undefined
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
  placeholder?: string | undefined
  /** Show a button that clears the selection. */
  clearable?: boolean | undefined
  /** Custom local filter. Default: case- and accent-insensitive "contains" on the label. */
  filter?: ((option: SoraOption<TValue>, query: string) => boolean) | undefined
  /** Text for a selected value that is not among the current options (async sources). */
  displayValue?: ((value: TValue) => string) | undefined
  /** Milliseconds to wait after typing before calling `search`. */
  debounce?: number | undefined
  /**
   * Use the browser's own suggestion list (`<datalist>`) instead of the Sora
   * dropdown. Typing a label exactly selects that option; anything else is
   * put back to the selected label when the field is left. Defaults to the
   * provider's `defaults.control.native`.
   */
  native?: boolean | undefined
  controlAttrs?: SoraControlAttrs | undefined
}

defineOptions({ name: 'SoraCombobox', inheritAttrs: false })

const {
  modelValue,
  options = [],
  search,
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
  clearable = true,
  filter,
  displayValue,
  debounce = 200,
  native = undefined,
  controlAttrs,
} = defineProps<SoraComboboxProps<T>>()

const emit = defineEmits<{
  /** The value of the chosen option, or `null` when cleared. */
  'update:modelValue': [value: T | null]
  /** An option was chosen (`null` when cleared). */
  select: [option: SoraOption<T> | null]
}>()

defineSlots<{
  label?(): unknown
  hint?(): unknown
  /** Content of one option. */
  option?(props: { option: SoraOption<T>; active: boolean; selected: boolean }): unknown
  /** Shown when nothing matches. */
  empty?(props: { query: string }): unknown
}>()

const { t, locale, formatNumber } = useSoraLocale()
const defaults = useSoraDefaults('control')
const isNative = computed(() => native ?? defaults().native)
const control = useControl<HTMLInputElement>(() => controlAttrs)
/** Only the application changes the value of a disabled or read-only field. */
const locked = computed(() => disabled || control.readonly.value)
const canClear = computed(() => clearable && !locked.value && modelValue != null)

const text = shallowRef('')
/** True while the user is editing the text: only then is the list filtered, and the text left alone. */
const typed = shallowRef(false)
const loading = shallowRef(false)
const failed = shallowRef(false)
const results = shallowRef<readonly SoraOption<T>[]>([])
/** What there is to choose from, before any filtering. */
const source = computed(() => (search ? results.value : options))

const matcher = computed(() => createMatcher(locale.value))
const listbox = useListbox<T>({
  entries: () => {
    const query = text.value
    if (search || !typed.value || query.trim() === '') return source.value
    const contains = matcher.value
    return options.filter((option) => (filter ? filter(option, query) : contains(option.label, query)))
  },
  selected: () => modelValue,
})
const { open, activeOption } = listbox

// Lookups by value, rebuilt only when a list changes rather than scanned on every label.
const optionsByValue = computed(() => new Map(options.map((option) => [option.value, option])))
const resultsByValue = computed(() => new Map(results.value.map((option) => [option.value, option])))

/** Chosen last. The application may accept it late, when other results have taken its place. */
let chosen: SoraOption<T> | undefined
/** The option of the model, remembered while the value stays: a reload or another search may lack it. */
const selectedOption = computed<SoraOption<T> | undefined>((previous) => {
  if (modelValue == null) return undefined
  const known = optionsByValue.value.get(modelValue) ?? resultsByValue.value.get(modelValue)
  return known ?? [previous, chosen].find((option) => option?.value === modelValue)
})
const selectedLabel = computed(() =>
  modelValue == null ? '' : (selectedOption.value?.label ?? displayValue?.(modelValue) ?? String(modelValue)),
)

// Whenever the user is not editing, the text is the label of the model, which
// can also change without it: the options may load after the value.
watch(
  selectedLabel,
  (current) => {
    if (!typed.value) text.value = current
  },
  { immediate: true },
)

// ---------------------------------------------------------------- async source
let request: AbortController | undefined
let debounceTimer: ReturnType<typeof setTimeout> | undefined

const cancelSearch = (): void => {
  clearTimeout(debounceTimer)
  request?.abort()
  loading.value = false
}

/** Ask for the options that match, and highlight one of them when they are there. */
const runSearch = async (query: string, start: ListboxStart): Promise<void> => {
  if (!search) return
  cancelSearch()
  request = new AbortController()
  const { signal } = request
  loading.value = true
  failed.value = false
  try {
    const found = await search(query, signal)
    // A newer request, or closing the popup, makes this answer stale: drop it.
    if (signal.aborted) return
    results.value = found
    listbox.activate(start)
  } catch {
    if (signal.aborted) return
    results.value = []
    failed.value = true
  }
  loading.value = false
}

const scheduleSearch = (query: string): void => {
  cancelSearch()
  // From the first letter on, the results on screen are the answer to another question.
  loading.value = true
  if (debounce <= 0) void runSearch(query, 'first')
  else debounceTimer = setTimeout(() => void runSearch(query, 'first'), debounce)
}

onBeforeUnmount(cancelSearch)

// -------------------------------------------------------------- popup and keys
const show = (start: ListboxStart = 'selected'): void => {
  if (locked.value || open.value) return
  typed.value = false
  // Results of an earlier search stay until the new ones arrive, but none of them is offered.
  listbox.show(search ? 'none' : start)
  void runSearch('', start)
}

const hide = (): void => {
  if (open.value) {
    listbox.hide()
    cancelSearch()
  }
  // The editing is over. Only an option can be a value: show the label of the model again.
  typed.value = false
  text.value = selectedLabel.value
}

// The browser takes the focus from a disabled control only with its next frame, and from a read-only one never.
watch(locked, hide)

// The application may load its options after the text that looks for them was typed.
watch(
  () => open.value && listbox.options.value,
  () => {
    if (typed.value && !search && !activeOption.value) listbox.activate('first')
  },
)

const commit = (option: SoraOption<T> | null): void => {
  chosen = option ?? undefined
  emit('update:modelValue', option?.value ?? null)
  emit('select', option)
}

const choose = (option: SoraOption<T>): void => {
  if (option.disabled) return
  commit(option)
  hide()
  // With `native` it is the browser that reports the choice, and this follows it.
  if (!isNative.value) notifyChosen(control.element.value)
}

const clear = (): void => {
  commit(null)
  text.value = ''
  if (open.value) void runSearch('', 'first')
  notifyChosen(control.element.value)
  control.element.value?.focus()
}

const onInput = (event: Event): void => {
  const { value } = event.target as HTMLInputElement
  // Nothing new: a choice is reported to the form.
  if (value === text.value) return
  text.value = value
  typed.value = true
  if (search) scheduleSearch(text.value)
  if (isNative.value) {
    // Picking a suggestion (or typing a label in full) selects that option at once.
    const option = optionNamed(text.value)
    if (option && option.value !== modelValue) choose(option)
    return
  }
  // The first match is highlighted, of a search once it has been answered.
  listbox.show(search ? 'none' : 'first')
}

const onKeydown = (event: KeyboardEvent): void => {
  if (isNative.value || isComposing(event)) return
  switch (event.key) {
    case 'ArrowDown':
      if (!open.value) show(event.altKey ? 'none' : 'selected')
      else if (!event.altKey) listbox.move('next')
      break
    case 'ArrowUp':
      if (event.altKey) hide()
      else if (!open.value) show('last')
      else listbox.move('previous')
      break
    case 'Enter':
      // Held down since it took an option, it must not submit the form.
      if (event.repeat) break
      // While the popup is open, Enter belongs to it and not to form submission.
      if (!open.value) return
      if (activeOption.value) choose(activeOption.value)
      // Nor does it throw the text away while the answer to it is on its way.
      else if (!loading.value) hide()
      break
    case 'Escape':
      // One step at a time: the popup, then the selection, and only then a surrounding dialog.
      if (open.value) hide()
      else if (canClear.value) clear()
      else return
      event.stopPropagation()
      break
    case 'Tab':
      hide()
      return
    default:
      return
  }
  event.preventDefault()
}

const toggle = (): void => {
  if (isNative.value) showNativePicker()
  else if (open.value) hide()
  else {
    show()
    control.element.value?.focus()
  }
}

// ------------------------------------------------------------------ native mode
/** What the browser suggests, and what typing a label in full selects. */
const offered = computed(() => source.value.filter((option) => !option.disabled))

/** The option whose label is exactly `entered` (case- and accent-insensitive). */
const optionNamed = (entered: string): SoraOption<T> | undefined => {
  const needle = entered.trim()
  if (needle === '') return undefined
  const { compare } = collator(locale.value, { sensitivity: 'base' })
  return offered.value.find((option) => compare(option.label, needle) === 0)
}

const onChange = (event: Event): void => {
  if (!isNative.value) {
    // The browser reports typed text when the field is left. That is no value, or one the form knows already.
    if (event.isTrusted) event.stopImmediatePropagation()
    return
  }
  const option = optionNamed(text.value)
  if (option && option.value !== modelValue) choose(option)
  else if (text.value.trim() === '' && modelValue != null) commit(null)
  hide()
}

const showNativePicker = (): void => {
  const element = control.element.value
  element?.focus()
  try {
    element?.showPicker()
  } catch {
    // No picker to show (empty list, or not supported): focusing the field is enough.
  }
}

/** Natively, `list` makes the browser expose and drive the input as a combobox itself. */
const datalistId = `${listbox.id}-native`
const inputAttrs = computed(() => ({
  ...control.nativeAttrs.value,
  ...(isNative.value
    ? { list: datalistId }
    : { ...listbox.attrs.value, 'aria-autocomplete': 'list' as const }),
}))

// One polite announcement per settled result set.
const announcement = computed(() => {
  if (!open.value) return ''
  if (loading.value) return t('combobox.loading')
  if (failed.value) return t('combobox.error')
  const count = listbox.options.value.length
  return count === 0 ? t('combobox.empty') : t('combobox.count', { count: formatNumber(count) })
})

defineExpose({
  focus: (focusOptions?: FocusOptions) => control.element.value?.focus(focusOptions),
  /** Clear the selection. */
  clear,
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
        class="sora-input sora-combobox"
        :style="{ 'anchor-name': listbox.anchor }"
        :data-native="isNative ? '' : undefined"
        :data-invalid="field.invalid ? '' : undefined"
        :data-disabled="disabled ? '' : undefined"
      >
        <input
          v-bind="inputAttrs"
          :id="field.id"
          :ref="control.setElement"
          class="sora-input__control"
          type="text"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          :value="text"
          :placeholder="placeholder"
          :disabled="disabled"
          :required="required"
          :aria-invalid="field.invalid || undefined"
          :aria-describedby="control.describedBy(field.describedBy)"
          @input="onInput"
          @change.capture="onChange"
          @keydown="onKeydown"
          @blur="hide"
        />
        <span class="sora-input__affix">
          <SoraSpinner v-if="loading" size="sm" decorative />
          <!-- Pointer conveniences; the keyboard path is the input itself (Escape clears, arrows open). -->
          <button
            v-if="canClear"
            type="button"
            class="sora-input__button"
            tabindex="-1"
            :aria-label="t('combobox.clear')"
            @pointerdown.prevent
            @click="clear"
          >
            <SoraIcon :icon="iconClose" />
          </button>
          <button
            type="button"
            class="sora-input__button"
            tabindex="-1"
            :disabled="locked"
            :aria-label="t('combobox.toggle')"
            @pointerdown.prevent
            @click="toggle"
          >
            <SoraIcon :icon="iconChevronDown" />
          </button>
        </span>
      </div>
      <datalist v-if="isNative" :id="datalistId">
        <option
          v-for="option in offered"
          :key="option.value"
          :value="option.label"
          :label="option.description"
        />
      </datalist>
      <template v-else>
        <SoraListbox
          class="sora-combobox__popup"
          :listbox="listbox"
          :labelledby="label || $slots.label ? field.labelId : undefined"
          @choose="choose"
        >
          <template v-if="$slots.option" #option="slotProps">
            <slot name="option" v-bind="slotProps" />
          </template>
          <template #status>
            <p v-if="loading && listbox.options.value.length === 0" class="sora-combobox__status">
              {{ t('combobox.loading') }}
            </p>
            <p v-else-if="failed" class="sora-combobox__status" data-tone="error">
              {{ t('combobox.error') }}
            </p>
            <p v-else-if="listbox.options.value.length === 0" class="sora-combobox__status">
              <slot name="empty" :query="text">{{ t('combobox.empty') }}</slot>
            </p>
          </template>
        </SoraListbox>
        <span class="sora-sr-only" role="status" aria-live="polite">{{ announcement }}</span>
      </template>
    </template>
    <template v-if="$slots.label" #label><slot name="label" /></template>
    <template v-if="$slots.hint" #hint><slot name="hint" /></template>
  </SoraField>
</template>
