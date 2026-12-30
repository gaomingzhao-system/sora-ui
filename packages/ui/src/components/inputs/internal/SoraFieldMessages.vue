<script setup lang="ts" vapor>
import { iconError } from '../../../internal/icons.ts'
import SoraIcon from '../../foundation/SoraIcon.vue'

export interface SoraFieldMessagesProps {
  messages: readonly string[]
}

defineOptions({ name: 'SoraFieldMessages' })

const { messages } = defineProps<SoraFieldMessagesProps>()
</script>

<template>
  <p v-for="message in messages" :key="message" class="sora-field__message">
    <SoraIcon :icon="iconError" class="sora-field__error-icon" />
    <span>{{ message }}</span>
  </p>
</template>
