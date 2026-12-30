<script setup lang="ts" vapor>
import { SoraCombobox, SoraDateInput, SoraInput, SoraSelect, type SoraOption } from '@your-scope/ui'
import OptionDetails from './OptionDetails.vue'

/** The four fields with a dropdown, together in one form. */
export interface PickersState {
  shown: boolean
  /** Disables the fields through the `<fieldset>` around them. */
  frozen: boolean
  native: boolean
  fruit: string | null
  options: SoraOption[]
  placeholder: string | undefined
  /** Fill the `option` slot with a component. */
  details: boolean
  date: string | null
  text: string
  type: 'text' | 'search'
  /** The owner notes a new text, but takes it over only later. */
  late: boolean
  asked: string
}

const { state } = defineProps<{ state: PickersState }>()

const onText = (value: string): void => {
  state.asked = value
  if (!state.late) state.text = value
}
</script>

<template>
  <form data-testid="form" @submit.prevent>
    <fieldset v-if="state.shown" :disabled="state.frozen" style="display: contents">
      <SoraSelect
        v-model="state.fruit"
        data-testid="select"
        label="Fruit"
        name="select"
        :options="state.options"
        :placeholder="state.placeholder"
        :native="state.native"
      >
        <template v-if="state.details" #option="{ option }"><OptionDetails :option="option" /></template>
      </SoraSelect>
      <SoraCombobox
        v-model="state.fruit"
        data-testid="combobox"
        label="Fruit, by name"
        name="combobox"
        :options="state.options"
        :native="state.native"
      >
        <template v-if="state.details" #option="{ option }"><OptionDetails :option="option" /></template>
      </SoraCombobox>
      <SoraInput
        :model-value="state.text"
        data-testid="input"
        label="Favourite"
        name="input"
        :type="state.type"
        :suggestions="state.options.map((option) => option.label)"
        :native="state.native"
        @update:model-value="onText"
      />
      <SoraDateInput
        v-model="state.date"
        data-testid="date"
        label="Day"
        name="date"
        autocomplete="bday"
        :native="state.native"
      />
    </fieldset>
    <button>Send</button>
  </form>
</template>
