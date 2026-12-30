<script setup lang="ts" vapor>
import { useForm } from '@formisch/vue'
import * as v from 'valibot'
import { SoraButton, SoraFileInput } from '@your-scope/ui'
import { SoraForm, useSoraFormField } from '@your-scope/ui/forms'

/** A file field that starts with files, in a form that can be reset. */
const { initial } = defineProps<{ initial: File[] }>()

const form = useForm({ schema: v.object({ files: v.array(v.file()) }), initialInput: { files: initial } })
const files = useSoraFormField(form, { path: ['files'] })
</script>

<template>
  <SoraForm v-slot="{ isDirty }" :of="form" :submit="() => {}" data-testid="files-form">
    <SoraFileInput v-bind="files.props" label="Files" multiple data-testid="form-files" />
    <SoraButton type="reset" data-testid="files-reset">Reset</SoraButton>
    <output data-testid="files-dirty">{{ isDirty }}</output>
  </SoraForm>
</template>
