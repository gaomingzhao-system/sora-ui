import { computed, shallowRef, type ComputedRef, type Ref } from 'vue'
import { moveIndex, toGroups } from '../internal/collections.ts'
import type { NavigationIntent } from '../internal/events.ts'
import { anchorName, useSoraId } from '../internal/ids.ts'
import type { SoraOption, SoraOptionGroup } from '../types/common.ts'

/** One option and its position in the whole list, which is the keyboard order. */
export interface ListboxRow<T extends string | number> {
  readonly index: number
  readonly option: SoraOption<T>
  /** The value, so that a row stays with its option when the list changes. Different for one that is listed twice. */
  readonly key: T | string
}

/** A run of options on screen, under a label when it is a group. */
export interface ListboxSection<T extends string | number> {
  readonly label: string | undefined
  readonly rows: readonly ListboxRow<T>[]
}

/** Options between two groups are a group too, without a label. */
type Group<T extends string | number> = Omit<SoraOptionGroup<T>, 'label'> & { label?: string | undefined }

export interface ListboxOptions<T extends string | number> {
  /** What can be chosen: options, and labelled groups of options. */
  entries: () => readonly (SoraOption<T> | SoraOptionGroup<T>)[]
  /** The current value. */
  selected: () => T | null | undefined
  /** Whether arrow keys go around the ends of the list. Default `true`. */
  loop?: boolean
  /** Stay closed while there is nothing to choose, and open as soon as there is. */
  hideEmpty?: boolean
}

/** The option that is active when the list opens; `selected` falls back to the first one. */
export type ListboxStart = 'selected' | 'first' | 'last' | 'none'

export interface Listbox<T extends string | number> {
  /** Id of the `role="listbox"` element. */
  readonly id: string
  /** `anchor-name` of the field the list hangs from. */
  readonly anchor: string
  /** Id of the option at a position. */
  optionId(index: number): string
  readonly sections: ComputedRef<readonly ListboxSection<T>[]>
  /** Every option in keyboard order. An option of a disabled group is disabled itself. */
  readonly options: ComputedRef<readonly SoraOption<T>[]>
  readonly selected: () => T | null | undefined
  readonly open: Ref<boolean>
  /** Position of the option with virtual focus, or -1. */
  readonly activeIndex: Ref<number>
  readonly activeKey: ComputedRef<T | string | undefined>
  /** The option with virtual focus. Only an open list has one. */
  readonly activeOption: ComputedRef<SoraOption<T> | undefined>
  /** Combobox role and state, for the element that keeps DOM focus. */
  readonly attrs: ComputedRef<Readonly<Record<string, string | boolean | undefined>>>
  activate(start: ListboxStart): void
  show(start?: ListboxStart): void
  hide(): void
  /** Move virtual focus by `steps` enabled options, as far as the list goes. */
  move(intent: NavigationIntent, steps?: number): void
}

/**
 * The state behind a field's dropdown list: SoraSelect, SoraCombobox and the
 * suggestions of SoraInput. The control keeps DOM focus and binds `attrs`;
 * `components/inputs/internal/SoraListbox.vue` renders the list from the same object.
 */
export const useListbox = <T extends string | number>({
  entries,
  selected,
  loop = true,
  hideEmpty = false,
}: ListboxOptions<T>): Listbox<T> => {
  const base = useSoraId()
  const id = `${base}-listbox`
  const optionId = (index: number): string => `${base}-option-${index}`

  const sections = computed(() => {
    let index = 0
    const listed = new Set<T>()
    return toGroups<SoraOption<T>, Group<T>>(
      entries(),
      (entry) => 'options' in entry,
      (run) => ({ options: run }),
    ).map((group) => ({
      label: group.label,
      rows: group.options.map((option) => {
        const { value } = option
        const key = listed.has(value) ? `${index}:${value}` : value
        listed.add(value)
        return { index: index++, option: group.disabled ? { ...option, disabled: true } : option, key }
      }),
    }))
  })
  const rows = computed(() => sections.value.flatMap((section) => section.rows))
  const options = computed(() => rows.value.map(({ option }) => option))

  const requested = shallowRef(false)
  const open = computed({
    get: () => requested.value && !(hideEmpty && options.value.length === 0),
    set: (value) => {
      requested.value = value
    },
  })
  const activeIndex = shallowRef(-1)
  const activeKey = computed(() => rows.value[activeIndex.value]?.key)
  const activeOption = computed(() => (open.value ? options.value[activeIndex.value] : undefined))

  const seek = (intent: NavigationIntent): number =>
    moveIndex(
      options.value.length,
      // The options may have changed since: without an active one, the arrow keys start at an end.
      activeOption.value ? activeIndex.value : -1,
      intent,
      (index) => options.value[index]?.disabled === true,
      loop,
    )

  const activate = (start: ListboxStart): void => {
    const value = selected()
    const current = start === 'selected' ? options.value.findIndex((option) => option.value === value) : -1
    if (current >= 0) activeIndex.value = current
    else activeIndex.value = start === 'none' ? -1 : seek(start === 'last' ? 'last' : 'first')
  }

  return {
    id,
    anchor: anchorName(`${base}-anchor`),
    optionId,
    sections,
    options,
    selected,
    open,
    activeIndex,
    activeKey,
    activeOption,
    attrs: computed(() => ({
      role: 'combobox',
      'aria-expanded': open.value,
      'aria-controls': id,
      'aria-activedescendant': activeOption.value && optionId(activeIndex.value),
    })),
    activate,
    show: (start = 'selected') => {
      activate(start)
      open.value = true
    },
    hide: () => {
      open.value = false
      activeIndex.value = -1
    },
    move: (intent, steps = 1) => {
      for (let step = 0; step < steps; step++) {
        const next = seek(intent)
        // The end of the list, or nothing in it is enabled.
        if (next < 0) return
        activeIndex.value = next
      }
    },
  }
}
