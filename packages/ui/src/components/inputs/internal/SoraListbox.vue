<script setup lang="ts" vapor generic="T extends string | number">
/**
 * The dropdown list shared by the non-native pickers: SoraSelect, SoraCombobox
 * and SoraInput suggestions. Internal, not exported.
 *
 * A manual popover in the top layer, anchored to the field (CSS anchor
 * positioning), styled and animated like every other Sora dropdown. Focus
 * never moves into it: the owning control keeps DOM focus and points at the
 * active option with `aria-activedescendant`, so pressing an option must not
 * blur that control (`pointerdown` is prevented).
 */
import { nextTick, useTemplateRef, watch } from 'vue'
import { usePopover } from '../../../composables/use-overlay.ts'
import type { SoraOption } from '../../../types/common.ts'
import SoraListboxOption from './SoraListboxOption.vue'

/** One option with its position in the flat, keyboard-navigable order. */
export interface SoraListboxItem<TValue extends string | number> {
  option: SoraOption<TValue>
  index: number
}

/** A run of options, optionally under a group label (`role="group"`). */
export interface SoraListboxSection<TValue extends string | number> {
  /** Stable key (and id suffix) of the section. */
  key: string
  label?: string | undefined
  items: readonly SoraListboxItem<TValue>[]
}

export interface SoraListboxProps<TValue extends string | number> {
  /** Id of the `role="listbox"` element (the owner's `aria-controls`). */
  id: string
  /** Id of the element that names the listbox (the field label). */
  labelledby?: string | undefined
  /** `anchor-name` of the field the list hangs from. */
  anchor: string
  sections: readonly SoraListboxSection<TValue>[]
  /** Flat index of the option with virtual focus, or -1. */
  activeIndex: number
  isSelected: (option: SoraOption<TValue>) => boolean
  /** Id of the option at a flat index (the owner's `aria-activedescendant`). */
  optionId: (index: number) => string
}

defineOptions({ name: 'SoraListbox' })

const { id, labelledby, anchor, sections, activeIndex, isSelected, optionId } =
  defineProps<SoraListboxProps<T>>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  /** An enabled option was pressed. */
  choose: [option: SoraOption<T>]
  /** The pointer moved onto an enabled option. */
  activate: [index: number]
}>()

defineSlots<{
  /** Content of one option. */
  option?(props: { option: SoraOption<T>; active: boolean; selected: boolean }): unknown
  /** Status line under the options (loading, empty, error). */
  status?(): unknown
}>()

const popup = useTemplateRef<HTMLElement>('popup')
const popover = usePopover({ element: () => popup.value, open })

// Keep the active option in view while navigating with the keyboard.
watch(
  () => activeIndex,
  async (index) => {
    if (index < 0 || !open.value) return
    await nextTick()
    popup.value?.querySelector(`#${CSS.escape(optionId(index))}`)?.scrollIntoView({ block: 'nearest' })
  },
)
</script>

<template>
  <!-- Manual popover: top layer without stealing focus from the control. -->
  <div
    ref="popup"
    class="sora-popover sora-listbox-popup"
    popover="manual"
    :style="{ 'position-anchor': anchor }"
    @beforetoggle="popover.onBeforetoggle"
    @toggle="popover.onToggle"
    @pointerdown.prevent
  >
    <ul :id="id" class="sora-listbox" role="listbox" :aria-labelledby="labelledby">
      <template v-for="section in sections" :key="section.key">
        <li v-if="section.label" class="sora-listbox__group" role="none">
          <ul class="sora-listbox__group-list" role="group" :aria-labelledby="`${id}-${section.key}`">
            <li :id="`${id}-${section.key}`" class="sora-listbox__group-label" role="presentation">
              {{ section.label }}
            </li>
            <SoraListboxOption
              v-for="{ option, index } in section.items"
              :id="optionId(index)"
              :key="option.value"
              :option="option"
              :active="index === activeIndex"
              :selected="isSelected(option)"
              @choose="emit('choose', $event)"
              @activate="emit('activate', index)"
            >
              <slot
                name="option"
                :option="option"
                :active="index === activeIndex"
                :selected="isSelected(option)"
              >
                <span>{{ option.label }}</span>
                <span v-if="option.description" class="sora-listbox__description">{{
                  option.description
                }}</span>
              </slot>
            </SoraListboxOption>
          </ul>
        </li>
        <template v-else>
          <SoraListboxOption
            v-for="{ option, index } in section.items"
            :id="optionId(index)"
            :key="option.value"
            :option="option"
            :active="index === activeIndex"
            :selected="isSelected(option)"
            @choose="emit('choose', $event)"
            @activate="emit('activate', index)"
          >
            <slot
              name="option"
              :option="option"
              :active="index === activeIndex"
              :selected="isSelected(option)"
            >
              <span>{{ option.label }}</span>
              <span v-if="option.description" class="sora-listbox__description">{{
                option.description
              }}</span>
            </slot>
          </SoraListboxOption>
        </template>
      </template>
    </ul>
    <slot name="status" />
  </div>
</template>
