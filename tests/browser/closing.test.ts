import { reactive } from 'vue'
import { describe, expect, it } from 'vitest'
import { cdp, userEvent } from 'vitest/browser'
import { mountVapor } from '../helpers/mount-vapor.ts'
import ClosingHarness, { type ClosingState } from './harness/ClosingHarness.vue'
import { $, flush, hold, maybe, press, q } from './support.ts'

/** Opens the editor from its button, as a user does. */
const setup = async (overrides: Partial<ClosingState> = {}) => {
  const state = reactive<ClosingState>({
    as: 'dialog',
    open: false,
    answer: 'follow',
    asked: [],
    closes: [],
    question: false,
    removed: false,
    prevented: false,
    motion: 'none',
    ...overrides,
  })
  mountVapor(ClosingHarness, { props: { state } })
  await userEvent.click(q('trigger'))
  await settle()
  return state
}

/** The browser reports what it did to a dialog a task later, and a drawer may be on its way. */
const settle = async (): Promise<void> => {
  do await flush()
  while (document.getAnimations().length > 0)
  await flush()
}
const escape = async (): Promise<void> => {
  await press('{Escape}')
  await settle()
}
const isShown = (testId = 'editor'): boolean => maybe(testId)?.matches(':is(:modal, :popover-open)') ?? false
/** Whether a click on this element would reach it. */
const isOnTop = (element: Element): boolean => {
  const { x, y, width, height } = element.getBoundingClientRect()
  return element.contains(document.elementFromPoint(x + width / 2, y + height / 2))
}

describe.each(['dialog', 'drawer'] as const)('closing a modal %s', (as) => {
  it('asks the owner once each time, and changes nothing if that keeps it open', async () => {
    const state = await setup({ as, answer: 'note' })
    q('text').focus()
    for (let times = 1; times <= 4; times++) {
      await escape()
      expect([state.asked.length, isShown(), document.activeElement]).toEqual([times, true, q('text')])
    }
    await userEvent.click($('[aria-label="Close"]', q('editor')))
    await settle()
    expect([state.asked.length, isShown()]).toEqual([5, true])
    // Here the browser closes the dialog, and says so afterwards.
    await userEvent.click(q('submit'))
    await settle()
    expect([state.asked.length, isShown(), document.activeElement]).toEqual([6, true, q('submit')])
    expect([state.open, state.closes]).toEqual([true, []])
  })

  it.each(['in the editor', 'nowhere'])('leaves a question about it on top (focus %s)', async (where) => {
    const state = await setup({ as, answer: 'ask' })
    for (let times = 0; times < 3; times++) {
      if (where === 'nowhere') (document.activeElement as HTMLElement).blur()
      else q('text').focus()
      await escape()
      expect([isShown(), isShown('question'), isOnTop(q('discard'))]).toEqual([true, true, true])
      // Escape dismisses the question, not what it is about.
      await escape()
      expect([isShown(), isShown('question')]).toEqual([true, false])
      if (where !== 'nowhere') expect(document.activeElement).toBe(q('text'))
    }
    await escape()
    await userEvent.click(q('discard'))
    await settle()
    expect([isShown(), isShown('question'), state.closes]).toEqual([false, false, ['escape']])
    expect(document.activeElement).toBe(q('trigger'))
  })

  it.each([
    ['Escape', 'escape'],
    ['the close button', 'action'],
    ['a form with method="dialog"', as === 'dialog' ? 'programmatic' : 'action'],
  ])('is reported also if the owner removes it then (%s)', async (how, reason) => {
    const state = await setup({ as, removed: true })
    if (how === 'Escape') await escape()
    else await userEvent.click(how === 'the close button' ? $('[aria-label="Close"]') : q('submit'))
    await settle()
    expect([maybe('editor'), state.closes]).toEqual([null, [reason]])
    expect(document.activeElement).toBe(q('trigger'))
  })

  it('is reported with what the owner was asked for, also if that takes its time', async () => {
    const state = await setup({ as, answer: 'note' })
    await escape()
    state.open = false
    await settle()
    expect([isShown(), state.closes]).toEqual([false, ['escape']])

    // Unless the user has gone on since.
    await userEvent.click(q('trigger'))
    await settle()
    await escape()
    await userEvent.type(q('text'), 'more')
    state.open = false
    await settle()
    expect(state.closes).toEqual(['escape', 'programmatic'])
  })

  it('can be prevented in the `cancel` event', async () => {
    const state = await setup({ as, prevented: true })
    for (let times = 0; times < 3; times++) {
      await escape()
      expect([isShown(), state.asked]).toEqual([true, []])
    }
    state.prevented = false
    await escape()
    expect([isShown(), state.closes]).toEqual([false, ['escape']])
  })

  it('works after the browser has opened it', async () => {
    const state = await setup({ as })
    await escape()
    for (const how of ['Escape', 'the close button']) {
      await userEvent.click(q('command'))
      await settle()
      expect([isShown(), state.open]).toEqual([true, true])
      if (how === 'Escape') await escape()
      else await userEvent.click($('[aria-label="Close"]', q('editor')))
      await settle()
      expect([isShown(), state.open, document.activeElement]).toEqual([false, false, q('command')])
    }
    expect(state.closes).toEqual(['escape', 'escape', 'action'])

    state.answer = 'note'
    await userEvent.click(q('command'))
    await settle()
    expect([isShown(), state.open]).toEqual([false, false])
  })
})

describe.each(['dialog', 'drawer', 'non-modal drawer'] as const)('Escape in a %s', (as) => {
  it('empties a search field first', async () => {
    const state = await setup({ as })
    const search = q<HTMLInputElement>('search')
    search.focus()
    await escape()
    expect([search.value, state.open]).toEqual(['', true])
    await escape()
    expect(state.open).toBe(false)
  })

  it('closes the open list of a native select first', async () => {
    const state = await setup({ as })
    const select = q<HTMLSelectElement>('native-select')
    await userEvent.click(select)
    await settle()
    expect(select.matches(':open')).toBe(true)
    await escape()
    expect([select.matches(':open'), state.open]).toEqual([false, true])
    await escape()
    expect(state.open).toBe(false)
  })

  it('closes a dialog inside first', async () => {
    const state = await setup({ as })
    const inner = q<HTMLDialogElement>('inner-dialog')
    inner.showModal()
    await escape()
    expect([inner.open, state.open]).toEqual([false, true])
    q('text').focus()
    await escape()
    expect(state.open).toBe(false)
  })

  it('belongs to an input method while that composes', async () => {
    const state = await setup({ as })
    q('text').focus()
    await cdp().send('Input.imeSetComposition', { text: 'にほん', selectionStart: 3, selectionEnd: 3 })
    await cdp().send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 229,
    })
    await settle()
    expect(state.open).toBe(true)
  })

  it('closes one thing, however long it is held', async () => {
    const state = await setup({ as, answer: 'ask' })
    q('text').focus()
    await hold('Escape', async () => {
      await settle()
      expect([state.open, state.question, state.asked.length]).toEqual([true, true, 1])
    })
  })
})

describe('closing an animated drawer', () => {
  it.each(['drawer', 'non-modal drawer'] as const)('is over with the animation (%s)', async (as) => {
    const state = await setup({ as, motion: 'subtle' })
    // Opened again on its way out: it never closed.
    await press('{Escape}')
    if (as === 'non-modal drawer') state.open = false
    await flush()
    expect([state.open, isShown(), state.closes]).toEqual([false, true, []])
    state.open = true
    await settle()
    expect([isShown(), state.closes]).toEqual([true, []])
    state.open = false
    await settle()
    expect([isShown(), state.closes]).toEqual([false, ['programmatic']])

    // Whatever the user does meanwhile, it is the first request that closes it.
    await userEvent.click(q('trigger'))
    await settle()
    q('text').focus()
    await press('{Escape}x{Escape}')
    await settle()
    expect([isShown(), state.closes]).toEqual([false, ['programmatic', 'escape']])
  })

  it('keeps going if the browser closes it and its owner does not', async () => {
    const state = await setup({ as: 'drawer', motion: 'subtle', answer: 'note' })
    const panel = $('.sora-drawer__panel', q('editor'))
    const { top } = panel.getBoundingClientRect()
    await userEvent.click(q('submit'))
    await flush()
    expect([isShown(), panel.getBoundingClientRect().top, state.closes]).toEqual([true, top, []])
    state.answer = 'follow'
    await userEvent.click(q('submit'))
    await settle()
    expect([isShown(), state.closes]).toEqual([false, ['action']])
  })
})

describe('closing a non-modal drawer', () => {
  it('gives the focus back if it was inside, and leaves it alone otherwise', async () => {
    const state = await setup({ as: 'non-modal drawer' })
    expect(document.activeElement).toBe(q('trigger'))
    q('text').focus()
    await escape()
    expect([state.open, document.activeElement]).toEqual([false, q('trigger')])

    await userEvent.click(q('trigger'))
    await settle()
    q('text').focus()
    q('command').focus()
    state.open = false
    await settle()
    expect([isShown(), document.activeElement]).toEqual([false, q('command')])
  })
})
