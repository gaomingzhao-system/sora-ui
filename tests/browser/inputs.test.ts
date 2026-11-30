import { nextTick, reactive } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { mountVapor } from '../helpers/mount-vapor.ts'
import InputsHarness, { type InputsState } from './harness/InputsHarness.vue'
import SelectDefaultsHarness from './harness/SelectDefaultsHarness.vue'
import { $, all, description, flush, press, q, referenced, until, wait } from './support.ts'

interface Exposed {
  input(): { focus(): void; select(): void; element: HTMLInputElement | null } | null
  number(): { focus(): void; element: HTMLInputElement | null } | null
  radios(): { focus(): void } | null
  files(): { clear(): void; focus(): void; element: HTMLInputElement | null } | null
}

const setup = (overrides: Partial<InputsState> = {}) => {
  const state = reactive<InputsState>({
    text: 'Ada',
    error: null,
    hint: 'As shown on your profile',
    disabled: false,
    describedBy: undefined,
    controlAttrs: undefined,
    events: [],
    showInput: true,
    textarea: '',
    password: 'secret',
    revealed: false,
    amount: 3,
    date: '2026-11-15',
    checked: false,
    mixed: false,
    selected: ['ts'],
    plan: null,
    on: false,
    country: null,
    countryPick: null,
    pickedDate: null,
    city: '',
    volume: 20,
    files: [],
    previews: false,
    showFiles: true,
    resets: 0,
    ...overrides,
  })
  const view = mountVapor(InputsHarness, { props: { state } })
  const exposed = view.app._instance?.exposed as Exposed
  /** The native control inside a component root located by test id. */
  const control = <T extends HTMLElement = HTMLInputElement>(
    testId: string,
    selector = 'input, textarea, select',
  ): T => $<T>(selector, q(testId).closest('.sora-field, .sora-check, .sora-switch') ?? document)
  return { state, view, exposed, control }
}

// `data-testid` falls through to the native control, so q() returns the control itself.
const root = (control: Element): HTMLElement => {
  const element = control.closest<HTMLElement>('.sora-field, .sora-check, .sora-switch')
  if (!element) throw new Error('no component root')
  return element
}

describe('SoraField', () => {
  it('wires a label, hint and error to any control through slot props', async () => {
    const { state } = setup({ error: 'Too short' })
    const field = q('field')
    const controlEl = q<HTMLInputElement>('field-control')
    const label = $<HTMLLabelElement>('label', field)
    expect(label.htmlFor).toBe(controlEl.id)
    expect(controlEl.labels?.[0]).toBe(label)
    expect(description(controlEl)).toBe('Field hint | Too short')
    expect(controlEl.getAttribute('aria-invalid')).toBe('true')
    expect(field.hasAttribute('data-invalid')).toBe(true)
    // The asterisk is decoration; the control is what carries `required`.
    expect($('.sora-field__required', label).getAttribute('aria-hidden')).toBe('true')
    // Errors pair the colour with an icon and text.
    expect($('.sora-field__error svg', field)).not.toBeNull()

    state.error = ['First problem', 'Second problem']
    await nextTick()
    expect(all('.sora-field__message', field).map((line) => line.textContent?.trim())).toEqual([
      'First problem',
      'Second problem',
    ])

    state.error = null
    await nextTick()
    expect(description(controlEl)).toBe('Field hint')
    expect(controlEl.hasAttribute('aria-invalid')).toBe(false)
    expect(field.querySelector('.sora-field__error')).toBeNull()
  })

  it('renders fieldset/legend for groups and disables the group natively', () => {
    setup()
    const fieldset = q<HTMLFieldSetElement>('fieldset')
    expect(fieldset.tagName).toBe('FIELDSET')
    expect($('legend', fieldset).textContent?.trim()).toBe('Group')
    expect(description(fieldset)).toBe('Group hint')
    expect(fieldset.disabled).toBe(true)
    expect(q<HTMLInputElement>('fieldset-control').matches(':disabled')).toBe(true)
  })
})

describe('SoraInput', () => {
  it('binds v-model in both directions on a labelled native input', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('input')
    expect(input.tagName).toBe('INPUT')
    expect(input.type).toBe('text')
    expect(input.value).toBe('Ada')
    expect(input.labels?.[0]?.textContent).toContain('Full name')

    await userEvent.fill(input, 'Grace')
    expect(state.text).toBe('Grace')
    state.text = 'Alan'
    await nextTick()
    expect(input.value).toBe('Alan')
    // null and undefined are shown as empty.
    state.text = null
    await nextTick()
    expect(input.value).toBe('')
    state.text = undefined
    await nextTick()
    expect(input.value).toBe('')
  })

  it('routes class/style to the root and every other attribute to the native input', () => {
    setup()
    const input = q<HTMLInputElement>('input')
    const field = root(input)
    expect(field.classList.contains('from-caller')).toBe(true)
    expect(field.style.marginBlock).toBe('3px')
    expect(input.classList.contains('from-caller')).toBe(false)
    expect(input.name).toBe('fullname')
    expect(input.getAttribute('autocomplete')).toBe('name')
    expect(input.getAttribute('inputmode')).toBe('text')
    expect(input.getAttribute('enterkeyhint')).toBe('next')
    expect(input.getAttribute('form')).toBe('some-form')
    expect(input.placeholder).toBe('Ada')
    expect(input.required).toBe(true)
    for (const attribute of ['name', 'autocomplete', 'form', 'placeholder', 'data-testid']) {
      expect(field.hasAttribute(attribute), attribute).toBe(false)
    }
    expect(q('leading').closest('.sora-input')).not.toBeNull()
  })

  it('merges generated hint/error ids with a caller-supplied aria-describedby', async () => {
    const { state } = setup({ describedBy: 'external-a external-b' })
    const input = q<HTMLInputElement>('input')
    const ids = (): string[] => (input.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids()).toHaveLength(3)
    expect(ids().slice(1)).toEqual(['external-a', 'external-b'])
    expect(document.getElementById(ids()[0] ?? '')?.textContent).toBe('As shown on your profile')

    state.error = 'Required'
    await nextTick()
    expect(ids()).toHaveLength(4)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(ids()[1] ?? '')?.textContent?.trim()).toBe('Required')

    state.hint = undefined
    state.error = null
    state.describedBy = undefined
    await nextTick()
    expect(input.hasAttribute('aria-describedby')).toBe(false)
    expect(input.hasAttribute('aria-invalid')).toBe(false)
  })

  it('keeps generated ids stable across updates', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('input')
    const before = [input.id, input.getAttribute('aria-describedby')]
    state.text = 'x'
    state.error = 'e'
    await nextTick()
    state.error = null
    await nextTick()
    expect([input.id, input.getAttribute('aria-describedby')]).toEqual(before)
    expect(input.id).not.toBe('')
  })

  it('gives controlAttrs.ref the native element (and null on unmount) and composes listeners', async () => {
    const refs: (Element | null)[] = []
    const { state } = setup({
      controlAttrs: {
        name: 'from-control',
        'data-control': 'yes',
        'aria-describedby': 'control-help',
        ref: (element: Element | null) => refs.push(element),
        onBlur: () => state.events.push('control:blur'),
        onFocus: () => state.events.push('control:focus'),
      },
    })
    const input = q<HTMLInputElement>('input')
    // The same native element the component itself references: never a component instance.
    expect(refs).toEqual([input])
    expect(input.name).toBe('from-control')
    expect(input.dataset['control']).toBe('yes')
    expect(input.getAttribute('aria-describedby')).toContain('control-help')

    input.focus()
    input.blur()
    // Neither handler replaced the other.
    expect(state.events).toEqual(['control:focus', 'attr:blur', 'control:blur'])

    state.showInput = false
    await nextTick()
    expect(refs).toEqual([input, null])
  })

  it('exposes focus(), select() and the element; disabled is native', async () => {
    const { state, exposed } = setup()
    const input = q<HTMLInputElement>('input')
    exposed.input()?.focus()
    expect(document.activeElement).toBe(input)
    exposed.input()?.select()
    expect(input.selectionEnd).toBe(3)
    expect(exposed.input()?.element).toBe(input)
    await press('x')
    expect(state.events).toContain('key:x')

    state.disabled = true
    await nextTick()
    expect(input.disabled).toBe(true)
    expect(root(input).hasAttribute('data-disabled')).toBe(true)
  })
})

describe('SoraTextarea', () => {
  it('is a native textarea that grows with its content up to maxRows', async () => {
    const { state } = setup()
    const textarea = q<HTMLTextAreaElement>('textarea')
    expect(textarea.tagName).toBe('TEXTAREA')
    expect(textarea.name).toBe('bio')
    expect(textarea.rows).toBe(2)
    await userEvent.fill(textarea, 'one')
    expect(state.textarea).toBe('one')

    // field-sizing: content, bounded by min/max block size.
    expect(getComputedStyle(textarea).getPropertyValue('field-sizing')).toBe('content')
    const short = textarea.getBoundingClientRect().height
    state.textarea = 'one\ntwo\nthree'
    await flush()
    const taller = textarea.getBoundingClientRect().height
    expect(taller).toBeGreaterThan(short)
    state.textarea = Array.from({ length: 30 }, (_, index) => `line ${index}`).join('\n')
    await flush()
    const capped = textarea.getBoundingClientRect().height
    expect(capped).toBeGreaterThan(taller)
    // Capped: it scrolls instead of growing without limit.
    expect(textarea.scrollHeight).toBeGreaterThan(textarea.clientHeight)
    expect(capped).toBeLessThan(short * 3)
  })
})

describe('SoraPasswordInput', () => {
  it('toggles visibility with a button whose state is aria-pressed', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('password')
    expect(input.type).toBe('password')
    // The caller's autocomplete replaces the default.
    expect(input.getAttribute('autocomplete')).toBe('new-password')
    const toggle = $<HTMLButtonElement>('button', root(input))
    expect(toggle.type).toBe('button')
    expect(toggle.getAttribute('aria-label')).toBe('Show password')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')

    await userEvent.click(toggle)
    expect(state.revealed).toBe(true)
    expect(input.type).toBe('text')
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(toggle.getAttribute('aria-label')).toBe('Show password')

    await userEvent.fill(input, 'changed')
    expect(state.password).toBe('changed')
  })
})

describe('SoraNumberInput', () => {
  it('emits numbers, and null (never 0) for an empty field', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('number')
    expect(input.type).toBe('number')
    expect(input.getAttribute('inputmode')).toBe('decimal')
    expect(input.value).toBe('3')
    expect([input.min, input.max, input.step]).toEqual(['0', '10', '0.5'])

    await userEvent.fill(input, '7.5')
    expect(state.amount).toBe(7.5)
    await userEvent.clear(input)
    expect(state.amount).toBeNull()
    expect(state.amount).not.toBe(0)
  })

  it('does not rewrite what the user is typing when the number is unchanged', async () => {
    const { state } = setup({ amount: null })
    const input = q<HTMLInputElement>('number')
    input.focus()
    await press('1.50')
    expect(state.amount).toBe(1.5)
    // The text keeps its trailing zero instead of being replaced by "1.5".
    expect(input.value).toBe('1.50')
  })

  it('follows the parent, including null and undefined', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('number')
    state.amount = 9
    await flush()
    expect(input.value).toBe('9')
    state.amount = null
    await flush()
    expect(input.value).toBe('')
    state.amount = 2
    await flush()
    state.amount = undefined
    await flush()
    expect(input.value).toBe('')
  })

  it('treats unparsable text as null and marks the field invalid with a message', async () => {
    const { state } = setup({ amount: 4 })
    const input = q<HTMLInputElement>('number')
    input.focus()
    await userEvent.clear(input)
    // "e" alone is accepted by number inputs but is not a number.
    await press('e')
    expect(input.validity.badInput).toBe(true)
    expect(state.amount).toBeNull()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(description(input)).toBe('Enter a valid number.')
    await userEvent.clear(input)
    await userEvent.fill(input, '5')
    expect(state.amount).toBe(5)
    expect(input.hasAttribute('aria-invalid')).toBe(false)
  })

  it('steps with the optional buttons, respecting step, min and max', async () => {
    const { state } = setup({ amount: 9.5 })
    const input = q<HTMLInputElement>('number')
    const [decrement, increment] = all<HTMLButtonElement>('.sora-input__steppers button', root(input))
    expect([decrement?.getAttribute('aria-label'), increment?.getAttribute('aria-label')]).toEqual([
      'Decrease',
      'Increase',
    ])
    // Pointer conveniences: the field already steps with the arrow keys.
    expect(increment?.tabIndex).toBe(-1)
    await userEvent.click(increment as HTMLButtonElement)
    expect(state.amount).toBe(10)
    await userEvent.click(increment as HTMLButtonElement)
    expect(state.amount).toBe(10)
    await userEvent.click(decrement as HTMLButtonElement)
    expect(state.amount).toBe(9.5)
    input.focus()
    await press('{ArrowDown}')
    expect(state.amount).toBe(9)
  })
})

describe('SoraDateInput', () => {
  it('is a native date input whose value is a date-only string, or null', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('date')
    expect(input.type).toBe('date')
    expect(input.value).toBe('2026-11-15')
    expect(input.min).toBe('2026-01-01')

    await userEvent.fill(input, '2026-12-31')
    // Exactly the calendar date that was entered: no Date object, no time zone.
    expect(state.date).toBe('2026-12-31')
    expect(typeof state.date).toBe('string')
    await userEvent.clear(input)
    expect(state.date).toBeNull()
    state.date = '2027-01-02'
    await nextTick()
    expect(input.value).toBe('2027-01-02')
  })
})

describe('SoraDateInput: dropdown mode', () => {
  const picker = () => {
    const trigger = q<HTMLButtonElement>('date-picker')
    const field = trigger.closest<HTMLElement>('.sora-field') as HTMLElement
    const dialog = $('[role="dialog"]', field)
    const grid = $('[role="grid"]', dialog)
    const focusedDay = (): string | undefined => (document.activeElement as HTMLElement).dataset['date']
    const isOpen = (): boolean => dialog.matches(':popover-open')
    return { trigger, field, dialog, grid, focusedDay, isOpen }
  }

  it('is a combobox button that opens a named calendar dialog and shows the date as its value', async () => {
    const { state } = setup()
    const { trigger, field, dialog, isOpen } = picker()
    expect(trigger.tagName).toBe('BUTTON')
    expect(trigger.getAttribute('role')).toBe('combobox')
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.getAttribute('aria-controls')).toBe(dialog.id)
    expect(dialog.getAttribute('aria-label')).toBe('Choose a date')
    // Named by its <label for> alone (no aria-labelledby back to the label); the date is its content.
    expect(trigger.hasAttribute('aria-labelledby')).toBe(false)
    expect(trigger.labels?.[0]?.textContent).toContain('Arrival')
    expect(trigger.textContent?.trim()).toBe('Select a date')
    state.pickedDate = '2026-12-15'
    await nextTick()
    expect(trigger.textContent?.trim()).toBe('Dec 15, 2026')
    // Form participation through a hidden date input with the same constraints.
    const hidden = $<HTMLInputElement>('input[type="date"]', field)
    expect([hidden.name, hidden.value, hidden.min, hidden.max]).toEqual([
      'arrival',
      '2026-12-15',
      '2026-11-03',
      '2027-01-20',
    ])
    expect(hidden.getAttribute('aria-hidden')).toBe('true')
    expect(hidden.tabIndex).toBe(-1)
    expect(isOpen()).toBe(false)
  })

  it('opens on the selected month with focus on the selected day, and follows the APG grid keys', async () => {
    const { state } = setup({ pickedDate: '2026-12-15' })
    const { trigger, dialog, grid, focusedDay, isOpen } = picker()
    await userEvent.click(trigger)
    await until(() => focusedDay() === '2026-12-15')
    expect(isOpen()).toBe(true)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect($('.sora-calendar__title', dialog).textContent).toBe('December 2026')
    const selected = $('[aria-selected="true"]', grid)
    expect(selected.dataset['date']).toBe('2026-12-15')
    expect(selected.tabIndex).toBe(0)
    // Each day carries its date in machine-readable form, as does the field.
    expect($<HTMLTimeElement>('time', selected).dateTime).toBe('2026-12-15')
    expect($<HTMLTimeElement>('time.sora-date__value', trigger).dateTime).toBe('2026-12-15')
    // Column headers carry the full weekday names.
    expect(all('th', grid).every((header) => (header.getAttribute('abbr') ?? '').length > 3)).toBe(true)

    await press('{ArrowRight}')
    expect(focusedDay()).toBe('2026-12-16')
    await press('{ArrowDown}')
    expect(focusedDay()).toBe('2026-12-23')
    await press('{ArrowUp}{ArrowLeft}')
    expect(focusedDay()).toBe('2026-12-15')
    // A month later is past `max`: the focus stops at the last selectable day.
    await press('{PageDown}')
    expect(focusedDay()).toBe('2027-01-15')
    expect($('.sora-calendar__title', dialog).textContent).toBe('January 2027')
    await press('{PageDown}')
    expect(focusedDay()).toBe('2027-01-20')

    await press('{Enter}')
    expect(state.pickedDate).toBe('2027-01-20')
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })

  it('keeps days outside min and max unselectable', async () => {
    const { state } = setup({ pickedDate: '2026-11-05' })
    const { trigger, dialog, grid, focusedDay } = picker()
    await userEvent.click(trigger)
    await until(() => focusedDay() === '2026-11-05')
    const before = $('[data-date="2026-11-02"]', grid)
    expect(before.getAttribute('aria-disabled')).toBe('true')
    // A plain DOM click: Playwright itself refuses to click an `aria-disabled` element.
    before.click()
    await flush()
    expect(state.pickedDate).toBe('2026-11-05')
    // There is nothing selectable before November 2026.
    const previous = $<HTMLButtonElement>('.sora-calendar__nav', dialog)
    expect(previous.getAttribute('aria-label')).toBe('Previous month')
    expect(previous.disabled).toBe(true)
  })

  it('picks with the pointer, closes on Escape and clears from the keyboard', async () => {
    const { state } = setup({ pickedDate: '2026-12-15' })
    const { trigger, grid, focusedDay, isOpen } = picker()
    await userEvent.click(trigger)
    await until(() => focusedDay() === '2026-12-15')
    await userEvent.click($('[data-date="2026-12-24"]', grid))
    await flush()
    expect(state.pickedDate).toBe('2026-12-24')
    expect(isOpen()).toBe(false)

    await userEvent.click(trigger)
    await until(() => focusedDay() === '2026-12-24')
    await press('{Escape}')
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(state.pickedDate).toBe('2026-12-24')

    await press('{Delete}')
    expect(state.pickedDate).toBeNull()
  })
})

describe('SoraInput: suggestions', () => {
  it('suggests matching values in the Sora dropdown while the text stays free', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('suggest')
    const field = input.closest<HTMLElement>('.sora-field') as HTMLElement
    const listbox = $('[role="listbox"]', field)
    const popup = listbox.closest<HTMLElement>('[popover]') as HTMLElement
    const labels = (): string[] =>
      all('[role="option"]', listbox).map((option) => option.textContent?.trim() ?? '')
    expect(input.getAttribute('role')).toBe('combobox')
    expect(input.getAttribute('aria-autocomplete')).toBe('list')
    expect(input.getAttribute('aria-controls')).toBe(listbox.id)
    expect(input.hasAttribute('list')).toBe(false)

    await userEvent.type(input, 'to')
    await flush()
    expect(popup.matches(':popover-open')).toBe(true)
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(labels()).toEqual(['Kyoto', 'Tokyo', 'Toulouse'])
    await press('{ArrowDown}{ArrowDown}')
    expect(
      document.getElementById(input.getAttribute('aria-activedescendant') ?? '')?.textContent?.trim(),
    ).toBe('Tokyo')
    await press('{Enter}')
    expect(state.city).toBe('Tokyo')
    expect(popup.matches(':popover-open')).toBe(false)

    // Anything else is still a valid value: nothing matches, so the list just closes.
    await userEvent.clear(input)
    await userEvent.type(input, 'Nara')
    await flush()
    expect(state.city).toBe('Nara')
    expect(popup.matches(':popover-open')).toBe(false)
  })

  it('uses the browser list with `native`', () => {
    setup()
    const input = q<HTMLInputElement>('suggest-native')
    expect(input.hasAttribute('role')).toBe(false)
    const list = input.list as HTMLDataListElement
    expect(list.tagName).toBe('DATALIST')
    expect([...list.options].map((option) => option.value)).toEqual([
      'Kyoto',
      'Kobe',
      'Osaka',
      'Tokyo',
      'Toulouse',
    ])
  })
})

describe('SoraCheckbox', () => {
  it('is a native checkbox inside its label, with hint wiring and form attributes', async () => {
    const { state } = setup()
    const checkbox = q<HTMLInputElement>('checkbox')
    expect(checkbox.type).toBe('checkbox')
    expect(checkbox.closest('label')).not.toBeNull()
    expect([checkbox.name, checkbox.value]).toEqual(['all', 'yes'])
    expect(description(checkbox)).toBe('Applies to every row')

    // Clicking the label text toggles it.
    await userEvent.click($('.sora-check__label', root(checkbox)))
    expect(state.checked).toBe(true)
    expect(checkbox.checked).toBe(true)
    checkbox.focus()
    await press(' ')
    expect(state.checked).toBe(false)
    state.checked = null
    await nextTick()
    expect(checkbox.checked).toBe(false)
  })

  it('sets the native indeterminate property and clears it on the next user toggle', async () => {
    const { state } = setup({ mixed: true })
    const checkbox = q<HTMLInputElement>('checkbox')
    await flush()
    expect(checkbox.indeterminate).toBe(true)
    expect(checkbox.matches(':indeterminate')).toBe(true)
    await userEvent.click(checkbox)
    expect(state.mixed).toBe(false)
    expect(state.checked).toBe(true)
    expect(checkbox.indeterminate).toBe(false)
    state.mixed = true
    await flush()
    expect(checkbox.indeterminate).toBe(true)
  })

  it('reports an error with aria-invalid, a description and required', () => {
    setup()
    const checkbox = q<HTMLInputElement>('checkbox-invalid')
    expect(checkbox.getAttribute('aria-invalid')).toBe('true')
    expect(checkbox.required).toBe(true)
    expect(description(checkbox)).toBe('You must accept.')
  })
})

describe('SoraCheckboxGroup', () => {
  it('is a fieldset whose checkboxes update an array in option order', async () => {
    const { state } = setup()
    const group = q<HTMLFieldSetElement>('checkbox-group')
    expect(group.tagName).toBe('FIELDSET')
    expect($('legend', group).textContent?.trim()).toBe('Languages')
    expect(description(group)).toBe('Pick some')
    const boxes = all<HTMLInputElement>('input[type="checkbox"]', group)
    expect(boxes.map((box) => [box.name, box.value, box.checked, box.disabled])).toEqual([
      ['lang', 'ts', true, false],
      ['lang', 'rs', false, false],
      ['lang', 'go', false, true],
    ])
    // An option's description describes that option.
    expect(description(boxes[1] as HTMLInputElement)).toBe('Systems programming')

    await userEvent.click(boxes[1] as HTMLInputElement)
    expect(state.selected).toEqual(['ts', 'rs'])
    await userEvent.click(boxes[0] as HTMLInputElement)
    expect(state.selected).toEqual(['rs'])
    state.selected = ['rs', 'ts']
    await nextTick()
    expect(boxes.map((box) => box.checked)).toEqual([true, true, false])
  })
})

describe('SoraRadioGroup', () => {
  it('uses native radios with one name, so arrow keys select within the group', async () => {
    const { state, exposed } = setup()
    const group = q<HTMLFieldSetElement>('radio-group')
    expect($('legend', group).textContent).toContain('Plan')
    const radios = all<HTMLInputElement>('input[type="radio"]', group)
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1)
    expect(radios[0]?.name).not.toBe('')
    expect(radios.map((radio) => radio.required)).toEqual([true, true, true])
    expect(radios.map((radio) => radio.checked)).toEqual([false, false, false])
    expect(description(radios[0] as HTMLInputElement)).toBe('For individuals')

    exposed.radios()?.focus()
    expect(document.activeElement).toBe(radios[0])
    await press(' ')
    expect(state.plan).toBe(1)
    // Native radio behaviour: the arrow moves focus and selection, skipping the disabled option.
    await press('{ArrowDown}')
    expect(state.plan).toBe(2)
    expect(document.activeElement).toBe(radios[1])
    await press('{ArrowDown}')
    expect(state.plan).toBe(1)

    state.plan = 2
    await nextTick()
    expect(radios.map((radio) => radio.checked)).toEqual([false, true, false])
    exposed.radios()?.focus()
    expect(document.activeElement).toBe(radios[1])
  })
})

describe('SoraSwitch', () => {
  it('is a native checkbox with the switch role and no mixed state', async () => {
    const { state } = setup()
    const control = q<HTMLInputElement>('switch')
    expect(control.type).toBe('checkbox')
    expect(control.getAttribute('role')).toBe('switch')
    expect(control.name).toBe('notify')
    expect(description(control)).toBe('Weekly')

    await userEvent.click(control)
    expect(state.on).toBe(true)
    control.focus()
    await press(' ')
    expect(state.on).toBe(false)

    // Something sets the DOM property: the next toggle clears it again.
    control.indeterminate = true
    await userEvent.click(control)
    expect(control.indeterminate).toBe(false)
    expect(state.on).toBe(true)
    // The thumb position, not only the colour, shows the state (wait out the short transition).
    const thumb = $('.sora-switch__thumb', root(control))
    await wait(250)
    const onPosition = thumb.getBoundingClientRect().left
    state.on = false
    await flush()
    await wait(250)
    expect(thumb.getBoundingClientRect().left).toBeLessThan(onPosition)
  })
})

describe('SoraSelect', () => {
  it('is a native select that maps string option values back to typed values', async () => {
    const { state } = setup()
    const select = q<HTMLSelectElement>('select')
    expect(select.tagName).toBe('SELECT')
    expect(select.name).toBe('country')
    // null selects the empty option.
    expect(select.value).toBe('')
    expect(select.options[0]?.textContent?.trim()).toBe('Choose')
    expect($('optgroup', select).getAttribute('label')).toBe('Americas')
    expect([...select.options].map((option) => option.value)).toEqual(['', '81', '33', '1', '55'])
    expect(select.options[4]?.disabled).toBe(true)

    await userEvent.selectOptions(select, '33')
    expect(state.country).toBe(33)
    expect(typeof state.country).toBe('number')
    await userEvent.selectOptions(select, '')
    expect(state.country).toBeNull()

    state.country = 1
    await nextTick()
    expect(select.value).toBe('1')
    expect(select.selectedOptions[0]?.textContent?.trim()).toBe('United States')
  })

  it('styles the native picker as a Sora dropdown (customizable select)', () => {
    setup()
    const select = q<HTMLSelectElement>('select')
    expect(getComputedStyle(select).appearance).toBe('base-select')
  })
})

describe('SoraSelect: dropdown mode', () => {
  const dropdown = () => {
    const trigger = q<HTMLButtonElement>('select-dropdown')
    const field = trigger.closest<HTMLElement>('.sora-field') as HTMLElement
    const listbox = $('[role="listbox"]', field)
    const popup = listbox.closest<HTMLElement>('[popover]') as HTMLElement
    const options = (): HTMLElement[] => all('[role="option"]', listbox)
    const active = (): string | undefined => {
      const id = trigger.getAttribute('aria-activedescendant')
      return id ? (document.getElementById(id)?.textContent?.trim() ?? undefined) : undefined
    }
    const isOpen = (): boolean => popup.matches(':popover-open')
    return { trigger, field, listbox, popup, options, active, isOpen }
  }

  it('is the APG select-only combobox: a labelled button that controls a listbox', () => {
    setup()
    const { trigger, field, listbox, popup, isOpen } = dropdown()
    expect(trigger.tagName).toBe('BUTTON')
    expect(trigger.type).toBe('button')
    expect(trigger.getAttribute('role')).toBe('combobox')
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.getAttribute('aria-controls')).toBe(listbox.id)
    // Named by its <label for> alone; the chosen option is its content.
    expect(trigger.hasAttribute('aria-labelledby')).toBe(false)
    expect(trigger.labels?.[0]?.textContent).toContain('Destination')
    expect(description(trigger)).toBe('Where to ship')
    expect(trigger.textContent?.trim()).toBe('Choose')
    // The list is part of the Sora dropdown family: a manual popover anchored to the field.
    expect(popup.getAttribute('popover')).toBe('manual')
    expect(popup.classList).toContain('sora-popover')
    expect(isOpen()).toBe(false)
    // Groups are labelled groups of options.
    const group = $('[role="group"]', listbox)
    expect(referenced(group, 'aria-labelledby')[0]?.textContent?.trim()).toBe('Americas')
    expect(field.querySelector('.sora-select__chevron')).not.toBeNull()
  })

  it('takes part in a form through a hidden native select', async () => {
    const { state } = setup()
    const form = q<HTMLFormElement>('select-form')
    const hidden = $<HTMLSelectElement>('select', form)
    expect(hidden.name).toBe('destination')
    expect(hidden.getAttribute('aria-hidden')).toBe('true')
    expect(hidden.tabIndex).toBe(-1)
    expect(new FormData(form).get('destination')).toBe('')
    state.countryPick = 33
    await nextTick()
    expect(new FormData(form).get('destination')).toBe('33')
    expect(dropdown().trigger.textContent?.trim()).toBe('France')
    // Autofill changes the native select: the model follows.
    hidden.value = '81'
    hidden.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()
    expect(state.countryPick).toBe(81)
  })

  it('opens on click and selects with the pointer, keeping focus on the button', async () => {
    const { state } = setup()
    const { trigger, options, isOpen } = dropdown()
    await userEvent.click(trigger)
    await flush()
    expect(isOpen()).toBe(true)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(trigger)
    expect(options().map((option) => option.textContent?.trim())).toEqual([
      'Japan',
      'France',
      'United States',
      'Brazil',
    ])
    await userEvent.click(options()[2] as HTMLElement)
    await flush()
    expect(state.countryPick).toBe(1)
    expect(typeof state.countryPick).toBe('number')
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(state.events).toContain('select:change')
    expect(options()[2]?.getAttribute('aria-selected')).toBe('true')
  })

  it('follows the APG keyboard model, skipping disabled options', async () => {
    const { state } = setup({ countryPick: 33 })
    const { trigger, active, isOpen } = dropdown()
    trigger.focus()
    await press('{ArrowDown}')
    expect(isOpen()).toBe(true)
    // Opens on the selected option.
    expect(active()).toBe('France')
    await press('{ArrowDown}')
    expect(active()).toBe('United States')
    // Brazil is disabled: the active option stays put at the end.
    await press('{ArrowDown}')
    expect(active()).toBe('United States')
    await press('{Home}')
    expect(active()).toBe('Japan')
    await press('{Enter}')
    expect(state.countryPick).toBe(81)
    expect(isOpen()).toBe(false)

    // Escape closes without choosing.
    await press('{End}')
    expect(isOpen()).toBe(true)
    expect(active()).toBe('United States')
    await press('{Escape}')
    expect(isOpen()).toBe(false)
    expect(state.countryPick).toBe(81)

    // Typeahead opens the list on the matching option; Tab takes it and moves on.
    await press('u')
    expect(isOpen()).toBe(true)
    expect(active()).toBe('United States')
    await press('{Tab}')
    expect(state.countryPick).toBe(1)
    expect(isOpen()).toBe(false)
  })

  it('renders the native select when the provider asks for native controls', async () => {
    const view = mountVapor(SelectDefaultsHarness, { props: { native: true } })
    expect(q('defaults-select').tagName).toBe('SELECT')
    view.unmount()
    mountVapor(SelectDefaultsHarness, { props: { native: false } })
    expect(q('defaults-select').tagName).toBe('BUTTON')
  })
})

describe('SoraSlider', () => {
  it('is a native range input with min, max, step and a readable value', async () => {
    const { state } = setup()
    const slider = q<HTMLInputElement>('slider')
    expect(slider.type).toBe('range')
    expect([slider.min, slider.max, slider.step, slider.value]).toEqual(['0', '50', '5', '20'])
    expect(slider.labels?.[0]?.textContent).toContain('Volume')
    expect(slider.getAttribute('aria-valuetext')).toBe('20 dB')
    const output = $<HTMLOutputElement>('output', root(slider))
    expect(output.textContent).toBe('20 dB')
    expect(output.htmlFor.value).toBe(slider.id)

    slider.focus()
    await press('{ArrowRight}')
    expect(state.volume).toBe(25)
    await press('{End}')
    expect(state.volume).toBe(50)
    await press('{Home}')
    expect(state.volume).toBe(0)
    expect(slider.getAttribute('aria-valuetext')).toBe('0 dB')
    // The filled part of the track follows the value.
    expect(slider.style.getPropertyValue('--_fill')).toBe('0')
    state.volume = 25
    await nextTick()
    expect(slider.value).toBe('25')
    expect(slider.style.getPropertyValue('--_fill')).toBe('0.5')
  })
})

describe('SoraFileInput', () => {
  const text = (name: string, content = 'hello'): File => new File([content], name, { type: 'text/plain' })
  const image = (name: string): File =>
    new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' })

  it('exposes the actual File objects and lists them with remove buttons', async () => {
    const { state } = setup()
    const input = q<HTMLInputElement>('files')
    expect(input.type).toBe('file')
    expect(input.multiple).toBe(true)
    expect(input.accept).toBe('image/*,.txt')
    expect(input.name).toBe('attachments')
    expect(input.labels?.[0]?.textContent).toContain('Attachments')
    expect($('.sora-file__summary', root(input)).textContent).toBe('No file selected')

    const first = text('a.txt')
    const second = text('b.txt', 'longer content')
    await userEvent.upload(input, [first, second])
    expect(state.files).toHaveLength(2)
    expect(state.files[0]).toBeInstanceOf(File)
    expect(state.files.map((file) => file.name)).toEqual(['a.txt', 'b.txt'])
    expect($('.sora-file__summary', root(input)).textContent).toBe('Files selected: 2')

    const list = $('.sora-file__list', root(input))
    expect(list.getAttribute('aria-label')).toBe('Selected files')
    // Sizes are shown for people and kept in bytes for machines.
    expect(all<HTMLDataElement>('data.sora-file__size', list).map((size) => size.value)).toEqual(['5', '14'])
    const remove = all<HTMLButtonElement>('button', list)
    expect(remove.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Remove a.txt',
      'Remove b.txt',
    ])
    await userEvent.click(remove[0] as HTMLButtonElement)
    expect(state.files.map((file) => file.name)).toEqual(['b.txt'])
    await flush()
    // The native input (what a form would submit) follows the model.
    expect([...(input.files ?? [])].map((file) => file.name)).toEqual(['b.txt'])
  })

  it('clears through the exposed method, the parent and a native form reset', async () => {
    const { state, exposed } = setup()
    const input = q<HTMLInputElement>('files')
    await userEvent.upload(input, [text('a.txt')])
    exposed.files()?.clear()
    await flush()
    expect(state.files).toEqual([])
    expect(input.files).toHaveLength(0)

    await userEvent.upload(input, [text('b.txt')])
    state.files = []
    await flush()
    expect(input.files).toHaveLength(0)

    await userEvent.upload(input, [text('c.txt')])
    await userEvent.click(q('file-reset'))
    await flush()
    expect(state.resets).toBe(1)
    expect(state.files).toEqual([])
  })

  it('creates preview URLs for images only and releases every one of them', async () => {
    const create = vi.spyOn(URL, 'createObjectURL')
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    try {
      const { state } = setup({ previews: true })
      const input = q<HTMLInputElement>('files')
      await userEvent.upload(input, [image('a.png'), text('notes.txt'), image('b.png')])
      await flush()
      expect(create).toHaveBeenCalledTimes(2)
      const urls = create.mock.results.map((result) => result.value as string)
      expect(all<HTMLImageElement>('.sora-file__preview').map((preview) => preview.src)).toEqual(urls)

      // Removing one image revokes exactly its URL.
      state.files = state.files.filter((file) => file.name !== 'a.png')
      await flush()
      expect(revoke.mock.calls.map((call) => call[0])).toEqual([urls[0]])

      // Unmounting revokes the rest.
      state.showFiles = false
      await flush()
      expect(revoke.mock.calls.map((call) => call[0]).toSorted()).toEqual([...urls].toSorted())
    } finally {
      create.mockRestore()
      revoke.mockRestore()
    }
  })
})
