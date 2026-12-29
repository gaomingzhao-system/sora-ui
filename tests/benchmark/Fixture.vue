<script setup lang="ts" vapor>
/**
 * What the benchmark mounts: `count` instances of one component family.
 *
 * It runs against every compared revision of the library. A prop that one of
 * them does not know (`native`, `suggestions`) is just an attribute on its
 * native control; main.ts skips the scenarios that would measure nothing then.
 */
import {
  SoraButton,
  SoraCombobox,
  SoraDateInput,
  SoraInput,
  SoraSelect,
  SoraTable,
  type SoraOption,
} from '@your-scope/ui'

export type FixtureName =
  | 'button'
  | 'input'
  | 'suggestions'
  | 'select'
  | 'select-native'
  | 'combobox'
  | 'date'
  | 'date-native'
  | 'table'

export interface FixtureProps {
  name: FixtureName
  /** Instances to render (rows, for the table). */
  count: number
  options: readonly SoraOption[]
  /** The model of every instance, by position. */
  values: (string | null)[]
}

const { name, count, options, values } = defineProps<FixtureProps>()

const suggestions = options.map((option) => option.label)
const rows = Array.from({ length: name === 'table' ? count : 0 }, (_, index) => ({
  id: index,
  name: `Member ${index}`,
  role: index % 3 === 0 ? 'Owner' : 'Editor',
  seats: index % 17,
}))
const columns = [
  { key: 'name', header: 'Name', rowHeader: true, sortable: true },
  { key: 'role', header: 'Role' },
  { key: 'seats', header: 'Seats', align: 'end' as const },
]
</script>

<template>
  <template v-if="name === 'button'">
    <SoraButton v-for="n in count" :key="n">Save</SoraButton>
  </template>
  <template v-else-if="name === 'input'">
    <SoraInput
      v-for="n in count"
      :key="n"
      v-model="values[n - 1]"
      label="Name"
      hint="As on your passport"
      name="name"
    />
  </template>
  <template v-else-if="name === 'suggestions'">
    <SoraInput
      v-for="n in count"
      :key="n"
      v-model="values[n - 1]"
      label="City"
      name="city"
      :suggestions="suggestions"
    />
  </template>
  <template v-else-if="name === 'select'">
    <SoraSelect
      v-for="n in count"
      :key="n"
      v-model="values[n - 1]"
      label="Country"
      name="country"
      :options="options"
    />
  </template>
  <template v-else-if="name === 'select-native'">
    <SoraSelect
      v-for="n in count"
      :key="n"
      v-model="values[n - 1]"
      label="Country"
      name="country"
      :options="options"
      native
    />
  </template>
  <template v-else-if="name === 'combobox'">
    <SoraCombobox v-for="n in count" :key="n" v-model="values[n - 1]" label="Country" :options="options" />
  </template>
  <template v-else-if="name === 'date'">
    <SoraDateInput v-for="n in count" :key="n" v-model="values[n - 1]" label="Arrival" name="arrival" />
  </template>
  <template v-else-if="name === 'date-native'">
    <SoraDateInput
      v-for="n in count"
      :key="n"
      v-model="values[n - 1]"
      label="Arrival"
      name="arrival"
      native
    />
  </template>
  <SoraTable v-else :columns="columns" :rows="rows" row-key="id" caption="Members" />
</template>
