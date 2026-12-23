<script setup lang="ts" vapor generic="T extends string | number">
/** One option of SoraListbox. Internal, not exported. */
import { iconCheck } from '../../../internal/icons.ts'
import type { SoraOption } from '../../../types/common.ts'
import SoraIcon from '../../foundation/SoraIcon.vue'

export interface SoraListboxOptionProps<TValue extends string | number> {
  option: SoraOption<TValue>
  id: string
  active: boolean
  selected: boolean
}

defineOptions({ name: 'SoraListboxOption' })

const { option, id, active, selected } = defineProps<SoraListboxOptionProps<T>>()

const emit = defineEmits<{
  choose: [option: SoraOption<T>]
  activate: []
}>()

defineSlots<{
  /** The option's content; SoraListbox supplies the label and description by default. */
  default?(): unknown
}>()
</script>

<template>
  <li
    :id="id"
    class="sora-listbox__option"
    role="option"
    :aria-selected="selected ? 'true' : 'false'"
    :aria-disabled="option.disabled ? 'true' : undefined"
    :data-active="active ? '' : undefined"
    @click="!option.disabled && emit('choose', option)"
    @pointermove="!option.disabled && !active && emit('activate')"
  >
    <span class="sora-listbox__text"><slot /></span>
    <SoraIcon v-if="selected" :icon="iconCheck" class="sora-listbox__check" />
  </li>
</template>
