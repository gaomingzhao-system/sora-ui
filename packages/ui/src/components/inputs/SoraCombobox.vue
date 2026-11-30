<script setup lang="ts" vapor generic="T extends string | number">
import { computed, onBeforeUnmount, shallowRef, watch, type InputHTMLAttributes } from 'vue'
import { useControl } from '../../composables/use-control.ts'
import { useSoraDefaults } from '../../composables/use-sora-config.ts'
import { useSoraLocale } from '../../composables/use-sora-locale.ts'
import { createMatcher, moveIndex } from '../../internal/collections.ts'
import { iconChevronDown, iconClose } from '../../internal/icons.ts'
import { anchorName, useSoraId } from '../../internal/ids.ts'
import type { SoraControlAttrs, SoraOption, SoraSize } from '../../types/common.ts'
import SoraIcon from '../foundation/SoraIcon.vue'
import SoraSpinner from '../feedback/SoraSpinner.vue'
import SoraListbox, { type SoraListboxSection } from './internal/SoraListbox.vue'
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
const baseId = useSoraId()
const listId = `${baseId}-listbox`
const anchor = anchorName(`${baseId}-anchor`)
const optionId = (index: number): string => `${baseId}-option-${index}`

const open = shallowRef(false)
const text = shallowRef('')
/** True once the user has typed since the popup opened: only then is the list filtered. */
const typed = shallowRef(false)
const activeIndex = shallowRef(-1)
const loading = shallowRef(false)
const failed = shallowRef(false)
const results = shallowRef<readonly SoraOption<T>[]>([])
/** Last chosen option, kept so its label survives when async results change. */
const chosen = shallowRef<SoraOption<T> | null>(null)

const matcher = computed(() => createMatcher(locale.value))
const visible = computed<readonly SoraOption<T>[]>(() => {
  if (search) return results.value
  if (!typed.value || text.value.trim() === '') return options
  const matches = matcher.value
  return options.filter((option) => (filter ? filter(option, text.value) : matches(option.label, text.value)))
})

// The dropdown shows one run of options; positions are the keyboard order.
const sections = computed<SoraListboxSection<T>[]>(() => [
  { key: 'options', items: visible.value.map((option, index) => ({ option, index })) },
])

// Lookups by value, rebuilt only when a list changes rather than scanned on every label.
const optionsByValue = computed(() => new Map(options.map((option) => [option.value, option])))
const resultsByValue = computed(() => new Map(results.value.map((option) => [option.value, option])))

const labelOf = (value: T | null | undefined): string => {
  if (value == null) return ''
  const known =
    (chosen.value?.value === value ? chosen.value : undefined) ??
    optionsByValue.value.get(value) ??
    resultsByValue.value.get(value)
  return known?.label ?? displayValue?.(value) ?? String(value)
}

// The model is the source of truth for the text whenever the user is not editing.
watch(
  () => modelValue,
  (value) => {
    if (!open.value || !typed.value) text.value = labelOf(value)
  },
  { immediate: true },
)

// ---------------------------------------------------------------- async source
let controller: AbortController | undefined
let requestId = 0
let debounceTimer: ReturnType<typeof setTimeout> | undefined

const cancelSearch = (): void => {
  if (debounceTimer !== undefined) clearTimeout(debounceTimer)
  debounceTimer = undefined
  controller?.abort()
  controller = undefined
}

const runSearch = async (query: string): Promise<void> => {
  if (!search) return
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  const current = ++requestId
  loading.value = true
  failed.value = false
  try {
    const found = await search(query, signal)
    // A newer request (or an abort) makes this response stale: drop it.
    if (current !== requestId || signal.aborted) return
    results.value = found
    activeIndex.value = firstEnabled(found)
  } catch {
    if (current !== requestId || signal.aborted) return
    results.value = []
    failed.value = true
  } finally {
    if (current === requestId) loading.value = false
  }
}

const scheduleSearch = (query: string, immediate = false): void => {
  if (!search) return
  if (debounceTimer !== undefined) clearTimeout(debounceTimer)
  if (immediate || debounce <= 0) void runSearch(query)
  else debounceTimer = setTimeout(() => void runSearch(query), debounce)
}

onBeforeUnmount(cancelSearch)

// -------------------------------------------------------------- popup and keys
const firstEnabled = (list: readonly SoraOption<T>[]): number => list.findIndex((option) => !option.disabled)

const isDisabledAt = (index: number): boolean => visible.value[index]?.disabled === true

const show = (active: 'selected' | 'first' | 'last' | 'none' = 'selected'): void => {
  if (disabled || open.value) return
  typed.value = false
  open.value = true
  if (search) scheduleSearch('', true)
  const list = visible.value
  if (active === 'none') activeIndex.value = -1
  else if (active === 'last') activeIndex.value = moveIndex(list.length, -1, 'last', isDisabledAt)
  else {
    const selected = list.findIndex((option) => option.value === modelValue)
    activeIndex.value = active === 'selected' && selected >= 0 ? selected : firstEnabled(list)
  }
}

const hide = (): void => {
  if (!open.value) return
  open.value = false
  activeIndex.value = -1
  typed.value = false
  cancelSearch()
  loading.value = false
  // Only an option can be a value: put the selected label back.
  text.value = labelOf(modelValue)
}

const choose = (option: SoraOption<T>): void => {
  if (option.disabled) return
  chosen.value = option
  emit('update:modelValue', option.value)
  text.value = option.label
  emit('select', option)
  hide()
}

const clear = (): void => {
  chosen.value = null
  emit('update:modelValue', null)
  text.value = ''
  emit('select', null)
  control.element.value?.focus()
}

// The native list follows the async results; the local list is static.
const nativeOptions = computed(() => (search ? results.value : options).filter((option) => !option.disabled))

const onInput = (event: Event): void => {
  text.value = (event.target as HTMLInputElement).value
  typed.value = true
  if (!open.value) {
    open.value = true
  }
  if (search) scheduleSearch(text.value)
  else activeIndex.value = firstEnabled(visible.value)
}

const move = (intent: 'next' | 'previous' | 'first' | 'last'): void => {
  activeIndex.value = moveIndex(visible.value.length, activeIndex.value, intent, isDisabledAt)
}

const onKeydown = (event: KeyboardEvent): void => {
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      if (!open.value) show(event.altKey ? 'none' : 'selected')
      else if (!event.altKey) move('next')
      break
    case 'ArrowUp':
      event.preventDefault()
      if (event.altKey) hide()
      else if (!open.value) show('last')
      else move('previous')
      break
    case 'Enter': {
      if (!open.value) break
      // The popup is open: Enter belongs to it, not to form submission.
      event.preventDefault()
      const option = visible.value[activeIndex.value]
      if (option) choose(option)
      else hide()
      break
    }
    case 'Escape':
      if (open.value) {
        // Close only the popup, not a surrounding dialog.
        event.preventDefault()
        event.stopPropagation()
        hide()
      } else if (clearable && modelValue != null) {
        clear()
      }
      break
    case 'Tab':
      hide()
      break
  }
}

const onBlur = (): void => {
  hide()
}

// ------------------------------------------------------------------ native mode
/** The enabled option whose label is exactly `entered` (case- and accent-insensitive). */
const optionNamed = (entered: string): SoraOption<T> | undefined => {
  const needle = entered.trim()
  if (needle === '') return undefined
  const collator = new Intl.Collator(locale.value, { sensitivity: 'base' })
  const list = search ? results.value : options
  return list.find((option) => !option.disabled && collator.compare(option.label, needle) === 0)
}

const onNativeInput = (event: Event): void => {
  text.value = (event.target as HTMLInputElement).value
  if (search) scheduleSearch(text.value)
  // Picking a suggestion (or typing a label in full) selects that option at once.
  const option = optionNamed(text.value)
  if (option && option.value !== modelValue) choose(option)
}

const onNativeChange = (): void => {
  if (text.value.trim() === '') {
    if (modelValue != null) clear()
    return
  }
  const option = optionNamed(text.value)
  if (option) {
    if (option.value !== modelValue) choose(option)
    text.value = option.label
  } else {
    // Free text is never a value: put the selected label back.
    text.value = labelOf(modelValue)
  }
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

// One polite announcement per settled result set.
const announcement = computed(() => {
  if (!open.value) return ''
  if (loading.value) return t('combobox.loading')
  if (failed.value) return t('combobox.error')
  if (visible.value.length === 0) return t('combobox.empty')
  return t('combobox.count', { count: formatNumber(visible.value.length) })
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
        :style="{ 'anchor-name': anchor }"
        :data-native="isNative ? '' : undefined"
        :data-invalid="field.invalid ? '' : undefined"
        :data-disabled="disabled ? '' : undefined"
      >
        <!-- Native mode: `list` makes the browser expose and drive this input as a combobox itself. -->
        <input
          v-if="isNative"
          v-bind="control.nativeAttrs.value"
          :id="field.id"
          :ref="control.setElement"
          class="sora-input__control"
          type="text"
          :list="`${listId}-suggestions`"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          :value="text"
          :placeholder="placeholder"
          :disabled="disabled"
          :required="required"
          :aria-invalid="field.invalid ? 'true' : undefined"
          :aria-describedby="control.describedBy(field.describedBy)"
          @input="onNativeInput"
          @change="onNativeChange"
        />
        <input
          v-else
          v-bind="control.nativeAttrs.value"
          :id="field.id"
          :ref="control.setElement"
          class="sora-input__control"
          type="text"
          role="combobox"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          aria-autocomplete="list"
          :value="text"
          :placeholder="placeholder"
          :disabled="disabled"
          :required="required"
          :aria-expanded="open ? 'true' : 'false'"
          :aria-controls="listId"
          :aria-activedescendant="open && activeIndex >= 0 ? optionId(activeIndex) : undefined"
          :aria-invalid="field.invalid ? 'true' : undefined"
          :aria-describedby="control.describedBy(field.describedBy)"
          @input="onInput"
          @keydown="onKeydown"
          @blur="onBlur"
        />
        <span class="sora-input__affix">
          <SoraSpinner v-if="loading" size="sm" decorative />
          <!-- Pointer conveniences; the keyboard path is the input itself (Escape clears, arrows open). -->
          <button
            v-if="clearable && modelValue != null && !disabled"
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
            :disabled="disabled"
            :aria-label="t('combobox.toggle')"
            @pointerdown.prevent
            @click="isNative ? showNativePicker() : open ? hide() : (show(), control.element.value?.focus())"
          >
            <SoraIcon :icon="iconChevronDown" />
          </button>
        </span>
      </div>
      <datalist v-if="isNative" :id="`${listId}-suggestions`">
        <option
          v-for="option in nativeOptions"
          :key="option.value"
          :value="option.label"
          :label="option.description"
        />
      </datalist>
      <template v-else>
        <SoraListbox
          v-model:open="open"
          class="sora-combobox__popup"
          :id="listId"
          :labelledby="field.labelId"
          :anchor="anchor"
          :sections="sections"
          :active-index="activeIndex"
          :is-selected="(option) => option.value === modelValue"
          :option-id="optionId"
          @choose="choose"
          @activate="activeIndex = $event"
        >
          <template v-if="$slots.option" #option="slotProps">
            <slot name="option" v-bind="slotProps" />
          </template>
          <template #status>
            <p v-if="loading && visible.length === 0" class="sora-combobox__status">
              {{ t('combobox.loading') }}
            </p>
            <p v-else-if="failed" class="sora-combobox__status" data-tone="error">
              {{ t('combobox.error') }}
            </p>
            <p v-else-if="visible.length === 0" class="sora-combobox__status">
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
