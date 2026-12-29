import type { NavigationIntent } from './events.ts'
import { collator } from './intl.ts'

/**
 * Index reached from `current` by `intent`, skipping entries for which
 * `isDisabled` is true. Returns `-1` when nothing is available.
 */
export const moveIndex = (
  count: number,
  current: number,
  intent: NavigationIntent,
  isDisabled: (index: number) => boolean = () => false,
  loop = true,
): number => {
  if (count <= 0) return -1
  const step = intent === 'next' || intent === 'first' ? 1 : -1
  let index: number
  if (intent === 'first') index = 0
  else if (intent === 'last') index = count - 1
  else if (current < 0) index = step === 1 ? 0 : count - 1
  else index = current + step

  for (let visited = 0; visited < count; visited++) {
    if (index < 0 || index >= count) {
      if (!loop || intent === 'first' || intent === 'last') return -1
      index = (index + count) % count
    }
    if (!isDisabled(index)) return index
    index += step
  }
  return -1
}

/** Every group as it is, and each run of single entries between groups made into one by `wrap`. */
export const toGroups = <Entry extends object, Group extends object>(
  entries: readonly (Entry | Group)[],
  isGroup: (entry: Entry | Group) => entry is Group,
  wrap: (run: Entry[]) => Group,
): Group[] => {
  const groups: Group[] = []
  let run: Entry[] | undefined
  for (const entry of entries) {
    if (isGroup(entry)) {
      run = undefined
      groups.push(entry)
    } else if (run) {
      run.push(entry)
    } else {
      run = [entry]
      groups.push(wrap(run))
    }
  }
  return groups
}

/**
 * Typeahead match: the next label (after `current`, wrapping) that starts
 * with `query`, compared case- and accent-insensitively for `locale`.
 */
export const findByPrefix = (
  labels: readonly string[],
  query: string,
  current: number,
  locale?: string,
  isDisabled: (index: number) => boolean = () => false,
): number => {
  if (!query) return -1
  const { compare } = collator(locale, { sensitivity: 'base', usage: 'search' })
  // Code points, so a typed emoji or astral character counts as one.
  const characters = [...query]
  const first = characters[0] ?? ''
  // Repeating one character cycles through entries starting with it.
  const cycling = characters.every((character) => compare(character, first) === 0)
  const needle = cycling ? first : query
  const needleLength = cycling ? 1 : characters.length
  const start = cycling || characters.length === 1 ? current + 1 : Math.max(current, 0)

  for (let offset = 0; offset < labels.length; offset++) {
    const index = (start + offset) % labels.length
    const label = labels[index]
    if (label === undefined || isDisabled(index)) continue
    const head = [...label.trimStart()].slice(0, needleLength).join('')
    if (compare(head, needle) === 0) return index
  }
  return -1
}

/** Labels kept normalised per matcher before the cache starts over. */
const MATCHER_CACHE_SIZE = 2048

/**
 * Case- and accent-insensitive "contains" for filtering option labels.
 *
 * Filtering calls the matcher once per option with the same query, keystroke
 * after keystroke: the query is normalised once per new query, and every
 * label once per matcher (labels repeat from one keystroke to the next).
 */
export const createMatcher = (locale?: string): ((label: string, query: string) => boolean) => {
  const normalise = (value: string): string =>
    value
      .normalize('NFKD')
      .replace(/\p{Diacritic}/gu, '')
      .toLocaleLowerCase(locale)
  const labels = new Map<string, string>()
  let lastQuery: string | undefined
  let needle = ''
  return (label, query) => {
    if (query !== lastQuery) {
      lastQuery = query
      needle = normalise(query.trim())
    }
    if (needle === '') return true
    let normalised = labels.get(label)
    if (normalised === undefined) {
      if (labels.size >= MATCHER_CACHE_SIZE) labels.clear()
      normalised = normalise(label)
      labels.set(label, normalised)
    }
    return normalised.includes(needle)
  }
}
