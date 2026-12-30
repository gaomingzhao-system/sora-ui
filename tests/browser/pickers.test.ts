import { reactive, watch } from 'vue'
import { describe, expect, it, onTestFinished } from 'vitest'
import { cdp, userEvent } from 'vitest/browser'
import { mountVapor } from '../helpers/mount-vapor.ts'
import PickersHarness, { type PickersState } from './harness/PickersHarness.vue'
import { $, all, flush, hold, press, q } from './support.ts'

const fruits = [
  { value: 'apple', label: 'Apple' },
  { value: 'cherry', label: 'Cherry' },
  { value: 'grape', label: 'Grape' },
]

const setup = (overrides: Partial<PickersState> = {}) => {
  const state = reactive<PickersState>({
    shown: true,
    frozen: false,
    native: false,
    fruit: null,
    options: fruits,
    placeholder: undefined,
    details: false,
    date: null,
    text: '',
    type: 'text',
    late: false,
    asked: '',
    ...overrides,
  })
  mountVapor(PickersHarness, { props: { state } })
  const form = q<HTMLFormElement>('form')
  const sent = (name: string): string => String(new FormData(form).get(name))
  return { state, form, sent }
}

const isOpen = (testId: string): boolean => q(testId).getAttribute('aria-expanded') === 'true'
/** What the open list offers. */
const offered = (): string[] =>
  all(':popover-open [role="option"]').map((option) => option.textContent?.trim() ?? '')

/** Text of an input method that is not confirmed yet. */
const compose = async (text: string): Promise<void> => {
  await cdp().send('Input.imeSetComposition', {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  })
  await flush()
}

const choices = [
  { field: 'select', keys: '{ArrowDown}{ArrowDown}{Enter}', value: 'cherry' },
  // The field of a combobox is a text field, and submits the text.
  { field: 'combobox', keys: '{ArrowDown}{ArrowDown}{Enter}', value: 'Cherry' },
  { field: 'input', keys: '{ArrowDown}{ArrowDown}{ArrowDown}{Enter}', value: 'Cherry' },
  { field: 'date', keys: '{ArrowDown}{ArrowRight}{Enter}', value: '2026-07-22' },
]

describe('a choice in a dropdown', () => {
  it.each(choices)('$field: the form hears of it and holds the new value then', async (choice) => {
    const { form, sent } = setup({ date: '2026-07-21' })
    const heard: string[] = []
    for (const type of ['input', 'change']) {
      form.addEventListener(type, () => heard.push(`${type} ${sent(choice.field)}`))
    }
    q(choice.field).focus()
    await press(choice.keys)
    expect(heard).toEqual([`input ${choice.value}`, `change ${choice.value}`])
    expect(isOpen(choice.field)).toBe(false)
  })

  it.each(choices)('$field: the form hears of it even if the field is gone by then', async (choice) => {
    const { state, form } = setup({ date: '2026-07-21' })
    let changes = 0
    form.addEventListener('change', () => changes++)
    // A choice that leads to the next step.
    watch(
      () => [state.fruit, state.text, state.date],
      () => {
        state.shown = false
      },
      { flush: 'sync' },
    )
    q(choice.field).focus()
    await press(choice.keys)
    expect(all('.sora-field')).toEqual([])
    expect(changes).toBe(1)
  })
})

describe('a choice after typing', () => {
  /** What the form holds in `field` each time it hears of a change. */
  const listen = (form: HTMLFormElement, sent: () => string): string[] => {
    const heard: string[] = []
    form.addEventListener('change', () => heard.push(sent()))
    return heard
  }

  it('combobox: the form hears of it once, and never of text that is no choice', async () => {
    const { form, sent } = setup({ fruit: 'apple' })
    const heard = listen(form, () => sent('combobox'))
    await userEvent.fill(q('combobox'), 'che')
    await press('{Enter}')
    // The browser reports typed text when the field is left.
    await press('{Tab}')
    expect(heard).toEqual(['Cherry'])
    await userEvent.fill(q('combobox'), 'app')
    // The field above: the open list covers those below.
    await userEvent.click(q('select'))
    await flush()
    expect([heard, sent('combobox')]).toEqual([['Cherry'], 'Cherry'])
  })

  it('input: the form hears of it once, and of any other text when the field is left', async () => {
    const { state, form, sent } = setup()
    const heard = listen(form, () => sent('input'))
    const type = async (text: string, keys = ''): Promise<void> => {
      await userEvent.fill(q('input'), text)
      await press(`${keys}{Tab}`)
    }
    await type('che', '{ArrowDown}{Enter}')
    expect(heard).toEqual(['Cherry'])
    await type('Kiwi')
    expect(heard).toEqual(['Cherry', 'Kiwi'])
    // The same text again, but the form has held another one since.
    await type('che', '{ArrowDown}{Enter}')
    state.text = ''
    await flush()
    await type('Cherry')
    expect(heard).toEqual(['Cherry', 'Kiwi', 'Cherry', 'Cherry'])
  })
})

describe('a key that is held down', () => {
  it.each(['select', 'date'])('opens the dropdown and takes nothing from it (%s)', async (field) => {
    const { state } = setup({ date: '2026-07-21' })
    for (const key of ['Enter', ' '] as const) {
      q(field).focus()
      await hold(key)
      expect([isOpen(field), state.fruit, state.date], key).toEqual([true, null, '2026-07-21'])
      await press('{Escape}')
    }
  })

  it.each(choices)('$field: takes one option, and does not send the form', async (choice) => {
    const { form, sent } = setup({ date: '2026-07-21' })
    let submits = 0
    form.addEventListener('submit', () => submits++)
    q(choice.field).focus()
    await press(choice.keys.replace('{Enter}', ''))
    await hold('Enter')
    expect([isOpen(choice.field), sent(choice.field), submits]).toEqual([false, choice.value, 0])
  })
})

describe('the hidden control of a dropdown', () => {
  // Chromium gives a control back what it held when the user returns to a page, and fires nothing.
  it.each([
    ['select', 'cherry'],
    ['date', '2026-07-21'],
  ])('submits what the field shows after a return to the page (%s)', (field, value) => {
    const { form, sent } = setup()
    ;(form.elements.namedItem(field) as HTMLInputElement).value = value
    expect(sent(field)).toBe(value)
    window.dispatchEvent(new PageTransitionEvent('pageshow'))
    expect(sent(field)).toBe('')
  })
})

describe('the options of a dropdown', () => {
  it.each(['select', 'combobox'])('keep their own content when the list changes (%s)', async (field) => {
    const { state } = setup({ details: true })
    q(field).focus()
    await press('{ArrowDown}')
    expect(offered()).toEqual(['Apple APPLE', 'Cherry CHERRY', 'Grape GRAPE'])
    state.options = state.options.toReversed()
    await flush()
    expect(offered()).toEqual(['Grape GRAPE', 'Cherry CHERRY', 'Apple APPLE'])
    state.options = state.options.slice(1)
    await flush()
    expect(offered()).toEqual(['Cherry CHERRY', 'Apple APPLE'])
  })

  it('may be in the list twice', async () => {
    const { state } = setup({ options: [...fruits, { value: 'apple', label: 'Apple again' }] })
    q('select').focus()
    await press('{ArrowDown}')
    expect(offered()).toEqual(['Apple', 'Cherry', 'Grape', 'Apple again'])
    state.options = state.options.toReversed()
    await flush()
    expect(offered()).toEqual(['Apple again', 'Grape', 'Cherry', 'Apple'])
    await press('{End}')
    expect(all('[data-active]').map((row) => row.textContent?.trim())).toEqual(['Apple'])
  })
})

describe('suggestions of a text field', () => {
  it('follow an input method while it composes', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('input')
    input.focus()
    await compose('p')
    expect([input.value, isOpen('input'), offered()]).toEqual(['p', true, ['Apple', 'Grape']])
    await compose('pp')
    expect(offered()).toEqual(['Apple'])
    // As with `v-model`, the application gets the text once it is confirmed.
    expect(state.text).toBe('')
    await cdp().send('Input.insertText', { text: 'pp' })
    await flush()
    expect([state.text, input.value, offered()]).toEqual(['pp', 'pp', ['Apple']])
  })

  it('can be taken in the middle of a composition', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('input')
    input.focus()
    await compose('ap')
    await userEvent.click($(':popover-open [role="option"]'))
    await flush()
    expect([input.value, state.text, isOpen('input')]).toEqual(['Apple', 'Apple', false])
    input.blur()
    await flush()
    expect([input.value, state.text]).toEqual(['Apple', 'Apple'])
  })

  it('match what is typed, also before the application has taken it over', async () => {
    const { state } = setup({ late: true })
    const input = q<HTMLInputElement>('input')
    await userEvent.type(input, 'ch')
    expect(input.value).toBe('ch')
    expect(offered()).toEqual(['Cherry'])
    state.text = state.asked
    await flush()
    expect([input.value, isOpen('input'), offered()]).toEqual(['ch', true, ['Cherry']])
  })

  it('close when nothing matches, and on an Enter that takes none', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('input')
    await userEvent.type(input, 'a')
    expect(offered()).toEqual(['Apple', 'Grape'])
    await press('{Enter}')
    expect([state.text, isOpen('input'), offered()]).toEqual(['a', false, []])
    await userEvent.type(input, 'p')
    await press('{ArrowDown}{Enter}')
    expect(state.text).toBe('Apple')
    await userEvent.type(input, 's')
    expect([state.text, isOpen('input'), all(':popover-open')]).toEqual(['Apples', false, []])
  })

  it('stay closed when Escape empties the field, and are all there when it is emptied by typing', async () => {
    const { state } = setup({ type: 'search' })
    const input = q<HTMLInputElement>('input')
    await userEvent.type(input, 'ch')
    expect(offered()).toEqual(['Cherry'])
    await press('{Escape}')
    expect([isOpen('input'), state.text]).toEqual([false, 'ch'])
    // The browser empties a search field on Escape.
    await press('{Escape}')
    expect([isOpen('input'), state.text]).toEqual([false, ''])
    await userEvent.type(input, 'c')
    expect(offered()).toEqual(['Cherry'])
    await press('{Backspace}')
    expect([state.text, isOpen('input'), offered()]).toEqual(['', true, ['Apple', 'Cherry', 'Grape']])
  })
})

describe('SoraSelect', () => {
  /** Safari does not focus a button that is pressed, and takes the focus from whatever has it. */
  const likeSafari = (): void => {
    const onMousedown = (event: MouseEvent): void => {
      if (event.defaultPrevented) return
      event.preventDefault()
      ;(document.activeElement as HTMLElement).blur()
    }
    window.addEventListener('mousedown', onMousedown)
    onTestFinished(() => window.removeEventListener('mousedown', onMousedown))
  }

  it('takes the focus when a click opens it, also where the browser does not give it', async () => {
    likeSafari()
    setup()
    const select = q('select')
    await userEvent.click(select)
    expect([isOpen('select'), document.activeElement]).toEqual([true, select])
    q('input').focus()
    await flush()
    expect(isOpen('select')).toBe(false)
  })

  it('closes with the next click, also there', async () => {
    likeSafari()
    setup()
    const seen: boolean[] = []
    for (let click = 0; click < 4; click++) {
      await userEvent.click(q('select'))
      await flush()
      seen.push(isOpen('select'))
    }
    expect(seen).toEqual([true, false, true, false])
  })

  it.each([false, true])(
    'shows and submits nothing for a value it has no option for (native: %s)',
    async (native) => {
      const { state, sent } = setup({ native, fruit: 'retired' })
      const select = q('select')
      const shown = (): string | undefined =>
        (select instanceof HTMLSelectElement ? select.selectedOptions[0] : select)?.textContent?.trim()
      expect([shown(), sent('select')]).toEqual(['Select an option', ''])
      state.fruit = 'cherry'
      await flush()
      expect([shown(), sent('select')]).toEqual(['Cherry', 'cherry'])
      // The options can shrink too.
      state.options = state.options.slice(0, 1)
      await flush()
      expect([shown(), sent('select'), state.fruit]).toEqual(['Select an option', '', 'cherry'])
    },
  )

  it('tells the native placeholder from an option whose value is empty', async () => {
    const { state } = setup({
      native: true,
      placeholder: 'Choose',
      options: [
        { value: '', label: 'Any' },
        { value: 'apple', label: 'Apple' },
      ],
    })
    const select = q<HTMLSelectElement>('select')
    const taken: (string | null)[] = []
    for (const index of [2, 1, 0]) {
      select.selectedIndex = index
      select.dispatchEvent(new Event('change', { bubbles: true }))
      await flush()
      taken.push(state.fruit)
      expect(select.selectedIndex).toBe(index)
    }
    expect(taken).toEqual(['apple', '', null])
  })
})

describe('SoraDateInput', () => {
  it('opens with a click anywhere in the field, and clears only with the clear button', async () => {
    const { state } = setup({ date: '2026-07-21' })
    const field = $('.sora-date')
    const at = (element: Element): { x: number; y: number } => {
      const from = field.getBoundingClientRect()
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x: x + width / 2 - from.x, y: y + height / 2 - from.y }
    }
    await userEvent.click(field, { position: at($('.sora-date__icon', field)) })
    await flush()
    expect(isOpen('date')).toBe(true)
    await press('{Escape}')
    expect([isOpen('date'), document.activeElement]).toEqual([false, q('date')])

    await userEvent.click(field, { position: at($('.sora-input__button', field)) })
    await flush()
    expect([isOpen('date'), state.date]).toEqual([false, null])
  })

  it('keeps its date when the form is disabled while the calendar is open', async () => {
    const { state } = setup({ date: '2026-07-21' })
    await userEvent.click(q('date'))
    await flush()
    state.frozen = true
    await flush()
    await userEvent.click($('[data-date="2026-07-23"]'))
    await flush()
    expect([state.date, isOpen('date')]).toEqual(['2026-07-21', false])
  })

  it('has its calendar by the time the browser shows the dropdown', async () => {
    setup()
    const calendars: number[] = []
    // The first to hear of it, before the library does.
    const look = (event: Event): number =>
      calendars.push(all('.sora-calendar', event.target as HTMLElement).length)
    window.addEventListener('toggle', look, { capture: true, once: true })
    await userEvent.click(q('date'))
    await flush()
    expect(calendars).toEqual([1])
  })

  it('takes over a date that the browser fills in', async () => {
    const { state } = setup()
    const hidden = $<HTMLInputElement>('input[type="date"]')
    expect(hidden.autocomplete).toBe('bday')
    hidden.value = '1990-01-02'
    hidden.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()
    expect(state.date).toBe('1990-01-02')
    expect(q('date').textContent?.trim()).toBe('Jan 2, 1990')
  })

  it('keeps its hidden form control where the field is', () => {
    setup()
    // The browser scrolls to an invalid control. Placed elsewhere, it would scroll a dialog out of view.
    expect($<HTMLInputElement>('input[type="date"]').offsetParent).toBe($('.sora-date'))
    expect($('.sora-select select').offsetParent).toBe($('.sora-select'))
  })
})
