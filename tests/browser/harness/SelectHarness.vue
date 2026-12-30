<script setup lang="ts" vapor>
import { SoraSelect, type SoraOption, type SoraOptionGroup } from '@your-scope/ui'

export interface SelectState {
  value: string | null
  options: readonly (SoraOption | SoraOptionGroup)[]
  /** Makes the select take part in a form. */
  name: string | undefined
  required: boolean
}

const { state } = defineProps<{ state: SelectState }>()
</script>

<template>
  <form data-testid="any-form" @submit.prevent>
    <SoraSelect
      v-model="state.value"
      data-testid="any-select"
      :options="state.options"
      :name="state.name"
      :required="state.required"
      label="Country"
    />
  </form>
</template>
