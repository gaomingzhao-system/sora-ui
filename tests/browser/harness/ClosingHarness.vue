<script setup lang="ts" vapor>
import { computed } from 'vue'
import { SoraDialog, SoraDrawer, SoraProvider, SoraSelect, type SoraCloseReason } from '@your-scope/ui'

/** An editor in an overlay, with an owner that has a say in whether it closes. */
export interface ClosingState {
  as: 'dialog' | 'drawer' | 'non-modal drawer'
  open: boolean
  /** What the owner does with `update:open`: follow it, only take note of it, or ask the user first. */
  answer: 'follow' | 'note' | 'ask'
  asked: boolean[]
  closes: SoraCloseReason[]
  /** The question of an owner that asks. */
  question: boolean
  /** The editor exists only while it is open. */
  removed: boolean
  /** The application prevents `cancel`. */
  prevented: boolean
  motion: 'none' | 'subtle'
}

const { state } = defineProps<{ state: ClosingState }>()

const overlay = computed(() => (state.as === 'dialog' ? SoraDialog : SoraDrawer))
const own = computed(() => (state.as === 'dialog' ? {} : { modal: state.as === 'drawer' }))
/** Vue's types do not know these attributes yet. */
const invoker = { commandfor: 'editor', command: 'show-modal' }
const fruits = [
  { value: 'apple', label: 'Apple' },
  { value: 'cherry', label: 'Cherry' },
]

const onUpdate = (open: boolean): void => {
  state.asked.push(open)
  if (state.answer === 'follow') state.open = open
  if (state.answer === 'ask') state.question = true
}
const onCancel = (event: Event): void => {
  if (state.prevented) event.preventDefault()
}
const discard = (): void => {
  state.question = false
  state.open = false
}
</script>

<template>
  <SoraProvider :motion="state.motion">
    <button type="button" data-testid="trigger" @click="state.open = true">Edit</button>
    <button type="button" data-testid="command" v-bind="invoker">Edit</button>
    <component
      :is="overlay"
      v-if="state.open || !state.removed"
      v-bind="own"
      id="editor"
      :open="state.open"
      data-testid="editor"
      title="Edit"
      @update:open="onUpdate"
      @close="state.closes.push($event)"
      @cancel="onCancel"
    >
      <input data-testid="text" value="unsaved" aria-label="Text" />
      <input data-testid="search" type="search" value="typed" aria-label="Search" />
      <SoraSelect data-testid="native-select" :model-value="null" :options="fruits" label="Fruit" native />
      <form method="dialog"><button data-testid="submit">OK</button></form>
      <dialog data-testid="inner-dialog"><button type="button">Inside</button></dialog>
    </component>
    <SoraDialog v-model:open="state.question" data-testid="question" title="Discard the changes?">
      <button type="button" data-testid="discard" @click="discard">Discard</button>
    </SoraDialog>
  </SoraProvider>
</template>
