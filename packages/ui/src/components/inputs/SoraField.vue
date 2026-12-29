<script setup lang="ts" vapor>
import type { HTMLAttributes } from 'vue'
import { useFieldState } from '../../composables/use-field-state.ts'
import { useSoraDefaults } from '../../composables/use-sora-config.ts'
import type { SoraSize } from '../../types/common.ts'
import SoraFieldMessages from './internal/SoraFieldMessages.vue'

export interface SoraFieldProps extends /* @vue-ignore */ HTMLAttributes {
  label?: string | undefined
  /** Helper text, associated with the control through `aria-describedby`. */
  hint?: string | undefined
  /** Error message(s). A non-empty value also marks the field invalid. */
  error?: string | readonly string[] | null | undefined
  required?: boolean | undefined
  disabled?: boolean | undefined
  /** Mark invalid without showing a message. */
  invalid?: boolean | undefined
  size?: SoraSize | undefined
  /** Id for the control. Generated (and stable) when omitted. */
  id?: string | undefined
  /** `fieldset` renders a `<fieldset>` with a `<legend>` for groups of controls. */
  as?: 'div' | 'fieldset' | undefined
  /** Keep the label for assistive technology but hide it visually. */
  hideLabel?: boolean | undefined
  /** `horizontal` places the label beside the control when the container is wide enough. */
  orientation?: 'vertical' | 'horizontal' | undefined
}

/** Wiring a control needs to be labelled, described and marked invalid. */
export interface SoraFieldSlotProps {
  /** Put this on the control (`id`). The label's `for` points at it. */
  id: string
  labelId: string
  /** Ids of the hint and error elements that are currently rendered. */
  describedBy: string | undefined
  invalid: boolean
  required: boolean
  disabled: boolean
}

defineOptions({ name: 'SoraField' })

const {
  label,
  hint,
  error,
  required = false,
  disabled = false,
  invalid = false,
  size,
  id,
  as = 'div',
  hideLabel = false,
  orientation = 'vertical',
} = defineProps<SoraFieldProps>()

const slots = defineSlots<{
  /** The control. Bind `id`, `aria-describedby` and `aria-invalid` from the slot props. */
  default?(props: SoraFieldSlotProps): unknown
  label?(): unknown
  hint?(): unknown
  error?(props: { messages: readonly string[] }): unknown
}>()

const defaults = useSoraDefaults('control')
const field = useFieldState({
  id: () => id,
  hint: () => slots.hint ?? hint,
  error: () => error,
  invalid: () => invalid,
})
</script>

<template>
  <component
    :is="as"
    class="sora-field"
    :data-size="size ?? defaults().size"
    :data-orientation="orientation"
    :data-invalid="field.invalid ? '' : undefined"
    :data-disabled="disabled ? '' : undefined"
    :disabled="(as === 'fieldset' && disabled) || undefined"
    :aria-describedby="as === 'fieldset' ? field.describedBy : undefined"
  >
    <component
      :is="as === 'fieldset' ? 'legend' : 'label'"
      v-if="$slots.label || label"
      :id="field.labelId"
      class="sora-field__label"
      :for="as === 'fieldset' ? undefined : field.controlId"
      :data-visually-hidden="hideLabel ? '' : undefined"
    >
      <slot name="label">{{ label }}</slot>
      <!-- Decorative marker: the control itself carries `required`. -->
      <span v-if="required" class="sora-field__required" aria-hidden="true">*</span>
    </component>
    <div class="sora-field__control">
      <slot
        :id="field.controlId"
        :label-id="field.labelId"
        :described-by="field.describedBy"
        :invalid="field.invalid"
        :required="required"
        :disabled="disabled"
      />
    </div>
    <p v-if="field.hasHint" :id="field.hintId" class="sora-field__hint">
      <slot name="hint">{{ hint }}</slot>
    </p>
    <div v-if="field.messages.length" :id="field.errorId" class="sora-field__error">
      <slot name="error" :messages="field.messages">
        <SoraFieldMessages :messages="field.messages" />
      </slot>
    </div>
  </component>
</template>
