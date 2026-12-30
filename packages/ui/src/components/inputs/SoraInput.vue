<script setup lang="ts" vapor>
import { computed, nextTick, shallowRef, watch, type InputHTMLAttributes } from 'vue'
import { useControl } from '../../composables/use-control.ts'
import { useListbox } from '../../composables/use-listbox.ts'
import { useSoraDefaults } from '../../composables/use-sora-config.ts'
import { useSoraLocale } from '../../composables/use-sora-locale.ts'
import { createMatcher } from '../../internal/collections.ts'
import { isComposing, notifyChange } from '../../internal/events.ts'
import type { SoraControlAttrs, SoraOption, SoraSize } from '../../types/common.ts'
import SoraListbox from './internal/SoraListbox.vue'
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

/** True until the application has answered what was typed: it may accept, rewrite or refuse it. */
let typing = false

const model = computed({
  get: () => modelValue ?? '',
  set: (value: string) => {
    emit('update:modelValue', value)
    onText(value)
    typing = true
    void nextTick(() => {
      typing = false
    })
  },
})
/** What the field shows. The model gets the text of an input method only when the composition has ended. */
const text = shallowRef(model.value)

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

/** Which suggestion UI applies: none, the browser's list, or the Sora dropdown. */
const mode = computed<'none' | 'native' | 'dropdown'>(() => {
  if (!suggestions || suggestions.length === 0) return 'none'
  return (native ?? defaults().native) ? 'native' : 'dropdown'
})

const matcher = computed(() => createMatcher(locale.value))
/** The suggestions that contain what the field shows (all of them while it is empty). */
const listbox = useListbox<string>({
  entries: () => {
    if (mode.value !== 'dropdown') return []
    const contains = matcher.value
    const query = text.value
    return (suggestions ?? [])
      .filter((suggestion) => contains(suggestion, query))
      .map((suggestion) => ({ value: suggestion, label: suggestion }))
  },
  selected: () => model.value,
  hideEmpty: true,
})
const { open, activeOption } = listbox
const datalistId = `${listbox.id}-native`

/**
 * One `<input>` whatever the mode, because suggestions may arrive while
 * someone is typing: a second element would take the focus and the caret away.
 */
const inputAttrs = computed(() => {
  const attrs = control.nativeAttrs.value
  if (mode.value === 'none') return attrs
  if (mode.value === 'native') return { ...attrs, list: datalistId }
  return { ...attrs, ...listbox.attrs.value, autocomplete: 'off', 'aria-autocomplete': 'list' as const }
})

// The browser takes the focus from a disabled control only with its next frame, and from a read-only one never.
watch(() => disabled || control.readonly.value, listbox.hide)

/** Escape empties a search field, which is not typing. */
let escaping = false

const onText = (value: string): void => {
  if (value === text.value) return
  text.value = value
  // Typing shows what matches, now or once suggestions arrive. Nothing is highlighted before an arrow key.
  if (!escaping) listbox.show('none')
}

/** The suggestion the form has heard of. */
let reported: string | undefined

// The application can also set another text (it sent the form and cleared the field), which shows nothing.
watch(model, (value) => {
  if (!typing && value !== control.element.value?.value) {
    listbox.hide()
    reported = undefined
  }
  text.value = value
})

/** As the browser does with its own list: the field has the text, then the model and the form hear of it. */
const choose = (option: SoraOption<string>): void => {
  const element = control.element.value
  if (!element) return
  element.value = option.value
  notifyChange(element)
  reported = option.value
  listbox.hide()
}

/** When the field is left, the browser reports what was typed, although a suggestion has replaced it. */
const onChange = (event: Event): void => {
  if (!event.isTrusted) return
  if ((event.target as HTMLInputElement).value === reported) event.stopImmediatePropagation()
  else reported = undefined
}

const onKeydown = (event: KeyboardEvent): void => {
  escaping = event.key === 'Escape'
  if (control.readonly.value || isComposing(event)) return
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      if (mode.value !== 'dropdown') return
      if (!open.value) listbox.show('none')
      else listbox.move(event.key === 'ArrowDown' ? 'next' : 'previous')
      break
    case 'Enter':
      // Held down since it took a suggestion, it must not submit the form.
      if (event.repeat && mode.value === 'dropdown') break
      // Enter takes the highlighted suggestion. Without one the text stands, and the form may be submitted.
      if (!activeOption.value) {
        listbox.hide()
        return
      }
      choose(activeOption.value)
      break
    case 'Escape': {
      const wasOpen = open.value
      listbox.hide()
      if (!wasOpen) return
      // Close only the list, not a surrounding dialog.
      event.stopPropagation()
      break
    }
    case 'Tab':
      listbox.hide()
      return
    default:
      return
  }
  event.preventDefault()
}

// One polite announcement per open list.
const announcement = computed(() =>
  open.value ? t('combobox.count', { count: formatNumber(listbox.options.value.length) }) : '',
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
        :style="mode === 'dropdown' ? { 'anchor-name': listbox.anchor } : undefined"
        :data-invalid="field.invalid ? '' : undefined"
        :data-disabled="disabled ? '' : undefined"
      >
        <span v-if="$slots.leading" class="sora-input__affix"><slot name="leading" /></span>
        <input
          v-bind="inputAttrs"
          :id="field.id"
          :ref="control.setElement"
          v-model="model"
          class="sora-input__control"
          :type="type"
          :disabled="disabled"
          :required="required"
          :aria-invalid="field.invalid || undefined"
          :aria-describedby="control.describedBy(field.describedBy)"
          @input="onText(($event.target as HTMLInputElement).value)"
          @change.capture="onChange"
          @keydown="onKeydown"
          @blur="listbox.hide"
        />
        <span v-if="$slots.trailing" class="sora-input__affix"><slot name="trailing" /></span>
      </div>
      <datalist v-if="mode === 'native'" :id="datalistId">
        <option v-for="suggestion in suggestions" :key="suggestion" :value="suggestion" />
      </datalist>
      <template v-else-if="mode === 'dropdown'">
        <SoraListbox
          class="sora-input__suggestions"
          :listbox="listbox"
          :labelledby="label || $slots.label ? field.labelId : undefined"
          @choose="choose"
        />
        <span class="sora-sr-only" role="status" aria-live="polite">{{ announcement }}</span>
      </template>
    </template>
    <template v-if="$slots.label" #label><slot name="label" /></template>
    <template v-if="$slots.hint" #hint><slot name="hint" /></template>
  </SoraField>
</template>
