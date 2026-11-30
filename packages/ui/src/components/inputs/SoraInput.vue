<script setup lang="ts" vapor>
import { computed, shallowRef, type InputHTMLAttributes } from 'vue'
import { useControl } from '../../composables/use-control.ts'
import { useSoraDefaults } from '../../composables/use-sora-config.ts'
import { useSoraLocale } from '../../composables/use-sora-locale.ts'
import { createMatcher, moveIndex } from '../../internal/collections.ts'
import { anchorName, useSoraId } from '../../internal/ids.ts'
import type { SoraControlAttrs, SoraOption, SoraSize } from '../../types/common.ts'
import SoraListbox, { type SoraListboxSection } from './internal/SoraListbox.vue'
import SoraField from './SoraField.vue'

export interface SoraInputProps
  extends /* @vue-ignore */ Omit<
    InputHTMLAttributes,
    'size' | 'type' | 'value' | 'disabled' | 'required' | 'id' | 'list'
  > {
  /** The text. `null`/`undefined` are shown as empty; updates are always strings. */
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
  /** Text-like native types. Use SoraNumberInput, SoraDateInput or SoraPasswordInput for the others. */
  type?: 'text' | 'email' | 'url' | 'tel' | 'search' | 'password' | undefined
  /**
   * Suggested values. The text stays free; a suggestion only fills it in.
   * Shown in the Sora dropdown, or in the browser's own list with `native`.
   */
  suggestions?: readonly string[] | undefined
  /**
   * Show `suggestions` in the browser's `<datalist>` instead of the Sora
   * dropdown. Defaults to the provider's `defaults.control.native`.
   */
  native?: boolean | undefined
  /**
   * Extra attributes, listeners and a `ref` callback for the native `<input>`,
   * e.g. a form library's field binding. Merged with fallthrough attributes.
   */
  controlAttrs?: SoraControlAttrs | undefined
}

defineOptions({ name: 'SoraInput', inheritAttrs: false })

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
  type = 'text',
  suggestions,
  native = undefined,
  controlAttrs,
} = defineProps<SoraInputProps>()

const emit = defineEmits<{
  /** The text changed. Always a string. */
  'update:modelValue': [value: string]
}>()

const model = computed({
  get: () => modelValue ?? '',
  set: (value: string) => emit('update:modelValue', value),
})

defineSlots<{
  /** Inside the field, before the text (icon, prefix). */
  leading?(): unknown
  /** Inside the field, after the text (icon, unit, button). */
  trailing?(): unknown
  label?(): unknown
  hint?(): unknown
}>()

const { t, locale, formatNumber } = useSoraLocale()
const defaults = useSoraDefaults('control')
const control = useControl<HTMLInputElement>(() => controlAttrs)
const baseId = useSoraId()
const listId = `${baseId}-suggestions`
const anchor = anchorName(`${baseId}-anchor`)
const optionId = (index: number): string => `${baseId}-suggestion-${index}`

/** Which suggestion UI applies: none, the browser's list, or the Sora dropdown. */
const mode = computed<'none' | 'native' | 'dropdown'>(() => {
  if (!suggestions || suggestions.length === 0) return 'none'
  return (native ?? defaults().native) ? 'native' : 'dropdown'
})

// ------------------------------------------------------------------- dropdown
const open = shallowRef(false)
const activeIndex = shallowRef(-1)
const matcher = computed(() => createMatcher(locale.value))
/** Suggestions containing the text (all of them while the field is empty). */
const matches = computed<readonly string[]>(() => {
  const text = model.value
  const contains = matcher.value
  return (suggestions ?? []).filter((suggestion) => contains(suggestion, text))
})
const sections = computed<SoraListboxSection<string>[]>(() => [
  {
    key: 'suggestions',
    items: matches.value.map((suggestion, index) => ({
      option: { value: suggestion, label: suggestion },
      index,
    })),
  },
])

const show = (): void => {
  if (disabled || matches.value.length === 0) return
  open.value = true
}

const hide = (): void => {
  open.value = false
  activeIndex.value = -1
}

const pick = (option: SoraOption<string>): void => {
  model.value = option.value
  hide()
}

const onInput = (): void => {
  activeIndex.value = -1
  // Typing shows what still matches; nothing matching closes the list.
  if (matches.value.length > 0) show()
  else hide()
}

const onKeydown = (event: KeyboardEvent): void => {
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      if (!open.value) show()
      else activeIndex.value = moveIndex(matches.value.length, activeIndex.value, 'next')
      break
    case 'ArrowUp':
      event.preventDefault()
      if (!open.value) show()
      else activeIndex.value = moveIndex(matches.value.length, activeIndex.value, 'previous')
      break
    case 'Enter': {
      const suggestion = open.value ? matches.value[activeIndex.value] : undefined
      if (suggestion === undefined) break
      // Enter takes the highlighted suggestion instead of submitting the form.
      event.preventDefault()
      pick({ value: suggestion, label: suggestion })
      break
    }
    case 'Escape':
      if (open.value) {
        // Close only the list, not a surrounding dialog.
        event.preventDefault()
        event.stopPropagation()
        hide()
      }
      break
    case 'Tab':
      hide()
      break
  }
}

// One polite announcement per open list.
const announcement = computed(() =>
  open.value ? t('combobox.count', { count: formatNumber(matches.value.length) }) : '',
)

defineExpose({
  focus: (options?: FocusOptions) => control.element.value?.focus(options),
  select: () => control.element.value?.select(),
  /** The native input element. */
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
        class="sora-input"
        :style="mode === 'dropdown' ? { 'anchor-name': anchor } : undefined"
        :data-invalid="field.invalid ? '' : undefined"
        :data-disabled="disabled ? '' : undefined"
      >
        <span v-if="$slots.leading" class="sora-input__affix"><slot name="leading" /></span>
        <input
          v-if="mode === 'dropdown'"
          v-bind="control.nativeAttrs.value"
          :id="field.id"
          :ref="control.setElement"
          v-model="model"
          class="sora-input__control"
          :type="type"
          role="combobox"
          autocomplete="off"
          aria-autocomplete="list"
          :disabled="disabled"
          :required="required"
          :aria-expanded="open ? 'true' : 'false'"
          :aria-controls="listId"
          :aria-activedescendant="open && activeIndex >= 0 ? optionId(activeIndex) : undefined"
          :aria-invalid="field.invalid ? 'true' : undefined"
          :aria-describedby="control.describedBy(field.describedBy)"
          @input="onInput"
          @keydown="onKeydown"
          @blur="hide"
        />
        <input
          v-else
          v-bind="control.nativeAttrs.value"
          :id="field.id"
          :ref="control.setElement"
          v-model="model"
          class="sora-input__control"
          :type="type"
          :list="mode === 'native' ? listId : undefined"
          :disabled="disabled"
          :required="required"
          :aria-invalid="field.invalid ? 'true' : undefined"
          :aria-describedby="control.describedBy(field.describedBy)"
        />
        <span v-if="$slots.trailing" class="sora-input__affix"><slot name="trailing" /></span>
      </div>
      <datalist v-if="mode === 'native'" :id="listId">
        <option v-for="suggestion in suggestions" :key="suggestion" :value="suggestion" />
      </datalist>
      <template v-else-if="mode === 'dropdown'">
        <SoraListbox
          v-model:open="open"
          class="sora-input__suggestions"
          :id="listId"
          :labelledby="field.labelId"
          :anchor="anchor"
          :sections="sections"
          :active-index="activeIndex"
          :is-selected="(option) => option.value === model"
          :option-id="optionId"
          @choose="pick"
          @activate="activeIndex = $event"
        />
        <span class="sora-sr-only" role="status" aria-live="polite">{{ announcement }}</span>
      </template>
    </template>
    <template v-if="$slots.label" #label><slot name="label" /></template>
    <template v-if="$slots.hint" #hint><slot name="hint" /></template>
  </SoraField>
</template>
