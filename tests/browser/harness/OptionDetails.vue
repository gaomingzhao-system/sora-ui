<script setup lang="ts" vapor>
import type { SoraOption } from '@your-scope/ui'

/** Content of an option that keeps what it found out when it was created. */
const { option } = defineProps<{ option: SoraOption }>()
const found = option.label.toUpperCase()
</script>

<template>
  <span>{{ option.label }} {{ found }}</span>
</template>
