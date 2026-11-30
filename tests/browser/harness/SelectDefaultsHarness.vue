<script setup lang="ts" vapor>
import { shallowRef } from 'vue'
import { SoraProvider, SoraSelect } from '@your-scope/ui'

/** `defaults.control.native` from a provider decides the mode of every picker below it. */
const { native } = defineProps<{ native: boolean }>()
const value = shallowRef<string | null>(null)
const options = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
]
</script>

<template>
  <SoraProvider :defaults="{ control: { native } }">
    <SoraSelect v-model="value" data-testid="defaults-select" :options="options" label="Letter" />
  </SoraProvider>
</template>
