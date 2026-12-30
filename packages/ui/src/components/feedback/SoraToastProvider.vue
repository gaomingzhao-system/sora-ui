<script setup lang="ts" vapor>
import {
  computed,
  onBeforeUnmount,
  onMounted,
  provide,
  shallowRef,
  useTemplateRef,
  watch,
  type HTMLAttributes,
} from 'vue'
import {
  soraToastKey,
  type SoraToast,
  type SoraToastApi,
  type SoraToastInput,
} from '../../composables/use-toast.ts'
import { useSoraLocale } from '../../composables/use-sora-locale.ts'
import { iconClose } from '../../internal/icons.ts'
import { useSoraId } from '../../internal/ids.ts'
import SoraButton from '../actions/SoraButton.vue'
import SoraIconButton from '../actions/SoraIconButton.vue'

export interface SoraToastProviderProps extends /* @vue-ignore */ HTMLAttributes {
  /** Default lifetime of a toast in milliseconds (`0` = until dismissed). */
  duration?: number | undefined
  /** Toasts shown at once; the rest wait in the queue. */
  max?: number | undefined
  /** Corner (or edge) of the viewport, in logical terms. */
  placement?: 'top-start' | 'top' | 'top-end' | 'bottom-start' | 'bottom' | 'bottom-end' | undefined
  /** Accessible name of the notification region. */
  label?: string | undefined
}

// Two roots (the slot and the region): attributes go to the region.
defineOptions({ name: 'SoraToastProvider', inheritAttrs: false })

const { duration = 5000, max = 3, placement = 'bottom-end', label } = defineProps<SoraToastProviderProps>()

defineSlots<{
  /** Application content; anything inside can call `useToast()`. */
  default?(): unknown
}>()

const { t } = useSoraLocale()
const idPrefix = useSoraId()
let sequence = 0

const toasts = shallowRef<readonly SoraToast[]>([])
const visible = computed(() => toasts.value.slice(0, Math.max(1, max)))
// One pass sorts the visible toasts into the polite and the assertive live region.
const lanes = computed(() => {
  const { polite = [], urgent = [] } = Object.groupBy(visible.value, (toast) =>
    toast.urgent ? 'urgent' : 'polite',
  )
  return [
    { role: 'status', live: 'polite', toasts: polite },
    { role: 'alert', live: 'assertive', toasts: urgent },
  ] as const
})

const region = useTemplateRef<HTMLElement>('region')

// Auto-dismiss timers. `remaining` survives a pause.
interface Timer {
  remaining: number
  startedAt: number
  handle: ReturnType<typeof setTimeout> | undefined
}
const timers = new Map<string, Timer>()
let hovered = false
/**
 * No toast goes away while the pointer or the focus is inside the region. The
 * focus is looked up, because it can also leave without an event: together
 * with the toast that had it.
 */
const isPaused = (): boolean => hovered || region.value?.matches(':focus-within') === true

const start = (id: string): void => {
  const timer = timers.get(id)
  if (!timer || timer.handle !== undefined || timer.remaining <= 0 || isPaused()) return
  timer.startedAt = performance.now()
  timer.handle = setTimeout(() => dismiss(id), timer.remaining)
}

const stop = (id: string): void => {
  const timer = timers.get(id)
  if (timer?.handle === undefined) return
  clearTimeout(timer.handle)
  timer.handle = undefined
  // Never 0, which means "until dismissed": its time can be up while the page is busy.
  timer.remaining = Math.max(1, timer.remaining - (performance.now() - timer.startedAt))
}

const pause = (): void => {
  for (const id of timers.keys()) stop(id)
}

const resume = (): void => {
  for (const toast of visible.value) start(toast.id)
}

const onHover = (inside: boolean): void => {
  hovered = inside
  if (inside) pause()
  else resume()
}

const dismiss = (id: string): void => {
  stop(id)
  timers.delete(id)
  toasts.value = toasts.value.filter((toast) => toast.id !== id)
}

const add = (input: SoraToastInput): string => {
  const id = input.id ?? `${idPrefix}-toast-${++sequence}`
  const toast: SoraToast = {
    id,
    title: input.title,
    description: input.description,
    color: input.color ?? 'neutral',
    duration: input.duration ?? duration,
    urgent: input.urgent ?? false,
    action: input.action,
  }
  stop(id)
  timers.set(id, { remaining: toast.duration, startedAt: 0, handle: undefined })
  const existing = toasts.value.findIndex((entry) => entry.id === id)
  toasts.value = existing < 0 ? [...toasts.value, toast] : toasts.value.with(existing, toast)
  return id
}

const clear = (): void => {
  for (const id of timers.keys()) stop(id)
  timers.clear()
  toasts.value = []
}

const api: SoraToastApi = {
  add,
  dismiss,
  clear,
  get toasts() {
    return toasts.value
  },
}
provide(soraToastKey, api)

// The region is a manual popover that stays open: it lives in the top layer
// (above dialog backdrops) and its live regions exist before any toast is
// inserted, which is what makes insertions announce reliably.
const toggleRegion = (shown: boolean): void => {
  const element = region.value
  if (element?.isConnected) element.togglePopover(shown)
}

watch(
  visible,
  (current) => {
    for (const toast of current) start(toast.id)
    // Re-enter the top layer so a toast raised while a dialog (or another
    // popover) is open is not covered by it. When nothing else is in the top
    // layer the region is left alone, so its live regions are never disturbed.
    if (current.length === 0) return
    const covered = [...document.querySelectorAll(':modal, :popover-open')].some(
      (element) => element !== region.value,
    )
    if (covered) {
      toggleRegion(false)
      toggleRegion(true)
    }
  },
  { flush: 'post' },
)

onMounted(() => toggleRegion(true))
onBeforeUnmount(() => {
  clear()
  toggleRegion(false)
})

const runAction = (toast: SoraToast): void => {
  toast.action?.onClick()
  dismiss(toast.id)
}

const onFocusout = (event: FocusEvent): void => {
  if (!region.value?.contains(event.relatedTarget as Node | null)) resume()
}
</script>

<template>
  <slot />
  <section
    v-bind="$attrs"
    ref="region"
    class="sora-toast-region"
    popover="manual"
    :aria-label="label ?? t('toast.region')"
    :data-placement="placement"
    :data-empty="visible.length === 0 ? '' : undefined"
    @pointerenter="onHover(true)"
    @pointerleave="onHover(false)"
    @focusin="pause"
    @focusout="onFocusout"
  >
    <!--
      Two persistent live regions: polite status messages and exceptional
      assertive alerts. Plain containers on purpose: the status and alert
      roles are not allowed on list elements.
    -->
    <div
      v-for="lane in lanes"
      :key="lane.role"
      class="sora-toast-region__list"
      :role="lane.role"
      :aria-live="lane.live"
      aria-relevant="additions text"
    >
      <div
        v-for="toast in lane.toasts"
        :key="toast.id"
        class="sora-toast"
        :data-color="toast.color"
        :data-urgent="toast.urgent ? '' : undefined"
      >
        <div class="sora-toast__content">
          <p class="sora-toast__title">{{ toast.title }}</p>
          <p v-if="toast.description" class="sora-toast__description">{{ toast.description }}</p>
        </div>
        <SoraButton
          v-if="toast.action"
          class="sora-toast__action"
          size="sm"
          variant="outline"
          color="neutral"
          @click="runAction(toast)"
        >
          {{ toast.action.label }}
        </SoraButton>
        <SoraIconButton
          :label="t('toast.dismiss')"
          :icon="iconClose"
          size="sm"
          variant="ghost"
          color="neutral"
          @click="dismiss(toast.id)"
        />
      </div>
    </div>
  </section>
</template>
