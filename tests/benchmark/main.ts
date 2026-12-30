/**
 * The page the benchmark measures in (`pnpm benchmark`, scripts/benchmark.ts).
 *
 * A sample is the time from an action to the end of the layout it causes:
 * script, Vue's flush, style and layout. Painting is not included.
 */
import '@your-scope/ui/styles.css'
import { createVaporApp, nextTick, shallowReactive } from 'vue'
import type { SoraOption } from '@your-scope/ui'
import Fixture, { type FixtureName } from './Fixture.vue'

/** Milliseconds one sample took, or `null` when this revision has nothing to measure. */
type Scenario = () => Promise<number | null>

export interface Benchmark {
  readonly scenarios: readonly string[]
  /** Run a scenario `warmup + samples` times and return the measured ones. */
  run(name: string, warmup: number, samples: number): Promise<number[] | null>
  /** Mount a fixture and leave it on the page (for memory measurements). */
  hold(name: FixtureName, count: number, optionCount: number): Promise<void>
}

declare global {
  interface Window {
    benchmark: Benchmark
  }
}

const optionsOf = (count: number): SoraOption[] =>
  Array.from({ length: count }, (_, index) => ({ value: `value-${index}`, label: `Option ${index}` }))

/** Reading a layout property makes the browser finish pending style and layout work now. */
const layout = (): number => document.documentElement.offsetHeight

/** Vue's flush, and what a watcher does after awaiting that flush. */
const flush = async (): Promise<void> => {
  await nextTick()
  await nextTick()
}

const time = async (action: () => void | Promise<void>): Promise<number> => {
  layout()
  const start = performance.now()
  await action()
  await flush()
  layout()
  return performance.now() - start
}

const mount = (name: FixtureName, count: number, options: readonly SoraOption[], value: string | null) => {
  const host = document.body.appendChild(document.createElement('div'))
  const values = shallowReactive<(string | null)[]>(Array.from({ length: count }, () => value))
  const app = createVaporApp(Fixture, { name, count, options, values })
  app.mount(host)
  return {
    host,
    values,
    unmount: (): void => {
      app.unmount()
      host.remove()
    },
  }
}

/** `feature` is an element that only a revision with the measured feature renders. */
const mounting =
  (name: FixtureName, count: number, optionCount = 0, value: string | null = null, feature = '*'): Scenario =>
  async () => {
    const options = optionsOf(optionCount)
    let view: ReturnType<typeof mount> | undefined
    const elapsed = await time(() => {
      view = mount(name, count, options, value)
    })
    const measured = view?.host.querySelector(feature) !== null
    view?.unmount()
    return measured ? elapsed : null
  }

const press = (element: Element, key: string): void => {
  element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
}

/** One picker on the page; `null` where the revision only has the platform's own picker. */
const picker =
  (
    name: FixtureName,
    optionCount: number,
    measure: (control: HTMLElement, host: HTMLElement) => Promise<number>,
  ): Scenario =>
  async () => {
    const view = mount(name, 1, optionsOf(optionCount), null)
    await flush()
    const control = view.host.querySelector<HTMLElement>('[role="combobox"]')
    const elapsed = control ? await measure(control, view.host) : null
    view.unmount()
    return elapsed
  }

const nextTask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve))

const open = (control: HTMLElement): void => {
  if (control instanceof HTMLInputElement) press(control, 'ArrowDown')
  else control.click()
}

/** Open the calendar. The browser reports it a task later, and only then a component may fill it. */
const openCalendar = async (control: HTMLElement, host: HTMLElement): Promise<void> => {
  const popover = host.querySelector('[popover]')
  const shown = new Promise((resolve) => popover?.addEventListener('toggle', resolve, { once: true }))
  open(control)
  await shown
  await flush()
}

const scenarios: Readonly<Record<string, Scenario>> = {
  'Mount 100 SoraButton': mounting('button', 100),
  'Mount SoraTable, 100 rows': mounting('table', 100),
  'Mount 20 SoraInput': mounting('input', 20),
  'Mount 20 SoraInput, 50 suggestions each': mounting('suggestions', 20, 50, '', '[aria-autocomplete]'),
  'Mount 20 SoraSelect, 50 options each': mounting('select', 20, 50, 'value-7'),
  'Mount 20 SoraSelect `native`, 50 options each': mounting('select-native', 20, 50, 'value-7'),
  'Mount 20 SoraCombobox, 50 options each': mounting('combobox', 20, 50, 'value-7'),
  'Mount 20 SoraDateInput': mounting('date', 20, 0, '2026-11-15'),
  'Mount 20 SoraDateInput `native`': mounting('date-native', 20, 0, '2026-11-15'),
  'Change the value of 20 SoraSelect': async () => {
    const view = mount('select', 20, optionsOf(50), 'value-7')
    await flush()
    const elapsed = await time(() => {
      for (let index = 0; index < 20; index++) view.values[index] = 'value-30'
    })
    view.unmount()
    return elapsed
  },
  'SoraSelect, 1,000 options: open': picker('select', 1000, (control) => time(() => open(control))),
  'SoraSelect, 1,000 options: open again': picker('select', 1000, async (control, host) => {
    open(control)
    await flush()
    press(control, 'Escape')
    await flush()
    // Closing is animated: opening in the middle of that would be another measurement.
    await Promise.all(host.getAnimations({ subtree: true }).map(({ finished }) => finished))
    return time(() => open(control))
  }),
  'SoraSelect, 1,000 options: 20 arrow keys': picker('select', 1000, async (control) => {
    open(control)
    await flush()
    return time(async () => {
      for (let count = 0; count < 20; count++) {
        press(control, 'ArrowDown')
        await flush()
        layout()
      }
    })
  }),
  'SoraCombobox, 1,000 options: open': picker('combobox', 1000, (control) => time(() => open(control))),
  'SoraCombobox, 1,000 options: type "123"': picker('combobox', 1000, async (control) => {
    open(control)
    await flush()
    const input = control as HTMLInputElement
    return time(async () => {
      for (const text of ['1', '12', '123']) {
        input.value = text
        input.dispatchEvent(new InputEvent('input', { bubbles: true, data: text.at(-1) ?? '' }))
        await flush()
        layout()
      }
    })
  }),
  'SoraDateInput: open the calendar': picker('date', 0, (control, host) =>
    time(() => openCalendar(control, host)),
  ),
  'SoraDateInput: page through 12 months': picker('date', 0, async (control, host) => {
    await openCalendar(control, host)
    const grid = host.querySelector('[role="grid"]')
    if (!grid) throw new Error('the calendar did not open')
    return time(async () => {
      for (let month = 0; month < 12; month++) {
        press(grid, 'PageDown')
        await flush()
        layout()
      }
    })
  }),
  'Switch the colour scheme of 20 SoraSelect and a table': async () => {
    const views = [mount('select', 20, optionsOf(50), 'value-7'), mount('table', 100, [], null)]
    await flush()
    const elapsed = await time(() => {
      document.documentElement.dataset['soraTheme'] = 'dark'
    })
    delete document.documentElement.dataset['soraTheme']
    for (const view of views) view.unmount()
    return elapsed
  },
}

window.benchmark = {
  scenarios: Object.keys(scenarios),
  run: async (name, warmup, samples) => {
    const scenario = scenarios[name]
    if (!scenario) throw new Error(`unknown scenario "${name}"`)
    const results: number[] = []
    for (let index = 0; index < warmup + samples; index++) {
      const elapsed = await scenario()
      if (elapsed === null) return null
      if (index >= warmup) results.push(elapsed)
      // Let the browser render and collect garbage between samples, not during one.
      await nextTask()
    }
    return results
  },
  hold: async (name, count, optionCount) => {
    mount(name, count, optionsOf(optionCount), name === 'date' ? '2026-11-15' : 'value-7')
    await flush()
    layout()
  },
}
