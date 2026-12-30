import { nextTick } from 'vue'
import { cdp, userEvent } from 'vitest/browser'

declare module 'vitest/browser' {
  // Custom commands registered in vitest.config.ts.
  interface BrowserCommands {
    /** Press the primary mouse button at the current pointer position. */
    mouseDown: () => Promise<void>
    /** Release the primary mouse button. */
    mouseUp: () => Promise<void>
    /** Move the real mouse to a point of the test frame, in `steps` moves. */
    mouseMove: (x: number, y: number, steps?: number) => Promise<void>
  }
}

/** The element with this `data-testid` (throws when it is missing). */
export const q = <T extends HTMLElement = HTMLElement>(testId: string, scope: ParentNode = document): T => {
  const element = scope.querySelector<T>(`[data-testid="${testId}"]`)
  if (!element) throw new Error(`missing [data-testid="${testId}"]`)
  return element
}

export const maybe = <T extends HTMLElement = HTMLElement>(
  testId: string,
  scope: ParentNode = document,
): T | null => scope.querySelector<T>(`[data-testid="${testId}"]`)

export const all = <T extends HTMLElement = HTMLElement>(
  selector: string,
  scope: ParentNode = document,
): T[] => [...scope.querySelectorAll<T>(selector)]

/** The first element matching a selector (throws when it is missing). */
export const $ = <T extends HTMLElement = HTMLElement>(selector: string, scope: ParentNode = document): T => {
  const element = scope.querySelector<T>(selector)
  if (!element) throw new Error(`missing ${selector}`)
  return element
}

/** Press keys with real keyboard events (`{Enter}`, `{ArrowDown}`, `{Shift>}{Tab}{/Shift}`, ...). */
export const press = async (keys: string): Promise<void> => {
  await userEvent.keyboard(keys)
  await flush()
}

const HELD = {
  Enter: { type: 'keyDown', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  ' ': { type: 'keyDown', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  Escape: { type: 'rawKeyDown', code: 'Escape', windowsVirtualKeyCode: 27 },
} as const

/** Hold a key for so long that it repeats, and let go. `each` runs after every event it causes. */
export const hold = async (key: keyof typeof HELD, each: () => unknown = flush): Promise<void> => {
  const { type, code, windowsVirtualKeyCode, ...text } = HELD[key]
  for (const autoRepeat of [false, true, true, true]) {
    await cdp().send('Input.dispatchKeyEvent', {
      type,
      key,
      code,
      windowsVirtualKeyCode,
      autoRepeat,
      ...text,
    })
    await each()
  }
  await cdp().send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode })
  await each()
}

/** Vue's scheduler plus two frames: enough for top-layer, focus and layout changes. */
export const flush = async (): Promise<void> => {
  await nextTick()
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  await nextTick()
}

export const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Poll until `predicate` holds (for asynchronous work such as debounced searches). */
export const until = async (predicate: () => boolean, timeout = 2000): Promise<void> => {
  const started = performance.now()
  while (!predicate()) {
    if (performance.now() - started > timeout) throw new Error('condition was not met in time')
    await wait(10)
    await nextTick()
  }
}

/** Ids referenced by an ARIA relationship attribute, resolved to elements. */
export const referenced = (element: Element, attribute: string): HTMLElement[] =>
  (element.getAttribute(attribute) ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id))
    .filter((target): target is HTMLElement => target !== null)

/** Text an element is described by (`aria-describedby`), in order. */
export const description = (element: Element): string =>
  referenced(element, 'aria-describedby')
    .map((target) => target.textContent?.trim() ?? '')
    .join(' | ')
