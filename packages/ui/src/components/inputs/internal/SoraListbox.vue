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
 *
 * The options are created when the list opens for the first time. Until then
 * a page full of pickers only pays for the fields it shows.
 */
import { computed, nextTick, useTemplateRef, watch } from 'vue'
import type { Listbox, ListboxRow } from '../../../composables/use-listbox.ts'
import { useOpened, usePopover } from '../../../composables/use-overlay.ts'
import { iconCheck } from '../../../internal/icons.ts'
import type { SoraOption } from '../../../types/common.ts'
import SoraIcon from '../../foundation/SoraIcon.vue'

export interface SoraListboxProps<TValue extends string | number> {
  /** The state shared with the owning control. The same object for the life of the field. */
  listbox: Listbox<TValue>
  /** Id of the element that names the listbox (the field label). */
  labelledby?: string | undefined
}

defineOptions({ name: 'SoraListbox' })

const { listbox, labelledby } = defineProps<SoraListboxProps<T>>()

const emit = defineEmits<{
  /** An enabled option was pressed. */
  choose: [option: SoraOption<T>]
}>()

const slots = defineSlots<{
  /** Content of one option. */
  option?(props: { option: SoraOption<T>; active: boolean; selected: boolean }): unknown
  /** Status line under the options (loading, empty, error). */
  status?(): unknown
}>()

const { id, optionId, sections, open, activeIndex, activeKey } = listbox
const selected = computed(() => listbox.selected())

const popup = useTemplateRef<HTMLElement>('popup')
const popover = usePopover({ element: () => popup.value, open })
const opened = useOpened(open)

/** Pointer and keyboard share one highlight. */
let pointed = -1
const point = ({ option, index }: ListboxRow<T>): void => {
  if (option.disabled || index === activeIndex.value) return
  pointed = index
  activeIndex.value = index
}

// The keyboard can move the highlight out of view. The pointer cannot, and
// scrolling would pull the option away from under it.
watch(activeIndex, async (index) => {
  const byPointer = index === pointed
  pointed = -1
  if (index < 0 || byPointer) return
  await nextTick()
  popup.value?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
})
</script>

<template>
  <!-- Manual popover: top layer without stealing focus from the control. -->
  <div
    ref="popup"
    class="sora-popover sora-listbox-popup"
    popover="manual"
    :style="{ 'position-anchor': listbox.anchor }"
    @beforetoggle="popover.onBeforetoggle"
    @toggle="popover.onToggle"
    @pointerdown.prevent
  >
    <ul :id="id" class="sora-listbox" role="listbox" :aria-labelledby="labelledby">
      <template v-if="opened">
        <li
          v-for="({ label, rows }, position) in sections"
          :key="position"
          :class="label && 'sora-listbox__group'"
          role="none"
        >
          <ul
            class="sora-listbox__group-list"
            :role="label ? 'group' : 'none'"
            :aria-labelledby="label && `${id}-group-${position}`"
          >
            <li
              v-if="label"
              :id="`${id}-group-${position}`"
              class="sora-listbox__group-label"
              role="presentation"
            >
              {{ label }}
            </li>
            <!-- The highlight is compared with the key, so that Vue updates two rows when it moves and not all. -->
            <li
              v-for="row in rows"
              :id="optionId(row.index)"
              :key="row.key"
              class="sora-listbox__option"
              role="option"
              :aria-selected="row.option.value === selected"
              :aria-disabled="row.option.disabled || undefined"
              :data-active="row.key === activeKey ? '' : null"
              @click="row.option.disabled || emit('choose', row.option)"
              @pointermove="point(row)"
            >
              <span class="sora-listbox__text">
                <!-- Every option with a slot depends on what is active, so only a custom one gets a slot. -->
                <slot
                  v-if="slots.option"
                  name="option"
                  :option="row.option"
                  :active="row.key === activeKey"
                  :selected="row.option.value === selected"
                />
                <template v-else>
                  <span>{{ row.option.label }}</span>
                  <span v-if="row.option.description" class="sora-listbox__description">
                    {{ row.option.description }}
                  </span>
                </template>
              </span>
              <SoraIcon v-if="row.option.value === selected" :icon="iconCheck" class="sora-listbox__check" />
            </li>
          </ul>
        </li>
      </template>
    </ul>
    <slot v-if="opened" name="status" />
  </div>
</template>
