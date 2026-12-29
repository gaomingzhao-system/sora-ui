<script setup lang="ts" vapor>
import { useForm } from '@formisch/vue'
import * as v from 'valibot'
import { SoraIconButton, SoraInput, iconClose } from '@your-scope/ui'
import { useSoraFormField } from '@your-scope/ui/forms'
import { useT } from '../i18n.ts'

/**
 * Owns the Formisch field of one `links` item. Each row is its own component
 * (keyed by the item id), so `useField()` registers and cleans up per row
 * when items are inserted or removed.
 */
const linksSchema = v.object({ links: v.array(v.string()) })
type LinksForm = ReturnType<typeof useForm<typeof linksSchema>>

const { form, index } = defineProps<{
  /** Any form whose schema has a `links: string[]` field. */
  form: unknown
  index: number
}>()
defineEmits<{ remove: [] }>()

const t = useT()
// The path is a getter, so the row follows its item when earlier rows are removed.
const link = useSoraFormField(form as LinksForm, () => ({ path: ['links', index] as const }))
</script>

<template>
  <div class="flex items-start gap-2">
    <SoraInput
      v-bind="link.props"
      class="min-w-0 flex-1"
      type="url"
      inputmode="url"
      placeholder="https://"
      hide-label
      :label="t('profile.link', { index: index + 1 })"
    />
    <SoraIconButton
      :label="t('profile.link.remove', { index: index + 1 })"
      :icon="iconClose"
      variant="ghost"
      @click="$emit('remove')"
    />
  </div>
</template>
