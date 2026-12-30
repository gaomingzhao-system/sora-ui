<script setup lang="ts" vapor>
import { computed } from 'vue'
import { SoraDateInput, SoraDropdownMenu, SoraPopover } from '@your-scope/ui'

/** A trigger that holds controls of its own, and a popover with other overlays in it. */
export interface NestedState {
  /** What the custom trigger opens. */
  as: 'popover' | 'menu'
  open: boolean
  text: string
  removed: number
  day: string | null
}

const { state } = defineProps<{ state: NestedState }>()

const items = [{ id: 'edit', label: 'Edit' }]
const overlay = computed(() => (state.as === 'menu' ? SoraDropdownMenu : SoraPopover))
const own = computed(() => (state.as === 'menu' ? { items } : {}))
</script>

<template>
  <component :is="overlay" v-bind="own" v-model:open="state.open" label="Results">
    <template #custom-trigger="{ attrs, on }">
      <div v-bind="attrs" v-on="on">
        <input v-model="state.text" data-testid="text" aria-label="Search" />
        <button type="button" data-testid="remove" @click.stop="state.removed++">Remove</button>
      </div>
    </template>
  </component>

  <SoraPopover data-testid="outer" trigger-label="Filter" title="Filter">
    <SoraDropdownMenu data-testid="menu" trigger-label="Menu" :items="items" />
    <SoraDateInput v-model="state.day" data-testid="date" label="Day" />
    <SoraPopover data-testid="popover" trigger-label="Popover" label="Popover">
      <template #default="{ close }"><button type="button" @click="close">Done</button></template>
    </SoraPopover>
    <SoraPopover data-testid="manual" trigger-label="Manual" label="Manual" dismiss="manual">
      <template #default="{ close }"><button type="button" @click="close">Done</button></template>
    </SoraPopover>
  </SoraPopover>
</template>
