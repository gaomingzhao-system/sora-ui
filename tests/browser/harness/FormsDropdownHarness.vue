<script setup lang="ts" vapor>
import { useForm } from '@formisch/vue'
import * as v from 'valibot'
import { SoraButton, SoraDateInput, SoraSelect } from '@your-scope/ui'
import { SoraForm, SoraFormErrorSummary, useSoraFormField } from '@your-scope/ui/forms'

/** The dropdown pickers (not native) bound to Formisch through `useSoraFormField`. */
const { outputs } = defineProps<{ outputs: unknown[] }>()

const schema = v.object({
  plan: v.picklist(['free', 'pro'], 'Choose a plan.'),
  start: v.pipe(v.string('Choose a start date.'), v.isoDate('Choose a start date.')),
})
const form = useForm({ schema })
const plan = useSoraFormField(form, { path: ['plan'] })
const start = useSoraFormField(form, { path: ['start'] })

const plans = [
  { value: 'free', label: 'Free' },
  { value: 'pro', label: 'Pro' },
]
</script>

<template>
  <SoraForm :of="form" :submit="(output) => void outputs.push(output)" data-testid="dropdown-form">
    <SoraFormErrorSummary data-testid="dropdown-summary" />
    <SoraSelect v-bind="plan.props" label="Plan" :options="plans" required data-testid="dropdown-plan" />
    <SoraDateInput v-bind="start.props" label="Start" required data-testid="dropdown-start" />
    <SoraButton type="submit" data-testid="dropdown-submit">Save</SoraButton>
  </SoraForm>
</template>
