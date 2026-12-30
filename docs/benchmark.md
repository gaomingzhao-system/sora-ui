# Benchmark

`pnpm benchmark` builds revisions of the library side by side and compares what each one costs to ship
and how fast it is in a real browser.

```bash
pnpm benchmark                                      # main and the working tree
pnpm benchmark 82964d9 03ba734 .                    # any commits; "." is the working tree
pnpm benchmark 82964d9 03ba734 --vue 3.6.0-rc.17    # the same Vue for all, so only the library differs
```

Three revisions take about two and a half minutes, plus half a minute for a commit that is built for the
first time. Nothing else should run meanwhile. `--only size` takes about ten seconds.

## Results

Measured on 29 December 2026, for three revisions:

- **Before**: `82964d9`, the last commit before
  [pull request 3](https://github.com/gaomingzhao-system/sora-ui/pull/3).
- **Pull request 3**: `03ba734`, its merge. It gave `SoraInput`, `SoraSelect` and `SoraDateInput`
  dropdowns of their own, where they had used the browser's, and ported the stylesheet to Tailwind's
  `@apply`.
- **Now**: the refactoring that followed, on the commit this document belongs to.

Percentages compare with the column to the left; ≈ is a difference within chance.

### Size

What an import adds to an empty Vapor application, minified and gzipped:

|                           |    Before |   Pull request 3 |             Now |
| ------------------------- | --------: | ---------------: | --------------: |
| `SoraButton`, `SoraCard`  |  6.35 KiB |   6.58 KiB (+4%) |  5.95 KiB (−9%) |
| `SoraInput`               | 13.13 KiB | 17.43 KiB (+33%) | 17.49 KiB (±0%) |
| `SoraSelect`              | 13.12 KiB | 17.50 KiB (+33%) | 17.38 KiB (−1%) |
| `SoraCombobox`            | 15.82 KiB |  17.24 KiB (+9%) | 17.53 KiB (+2%) |
| `SoraDateInput`           | 11.38 KiB | 17.65 KiB (+55%) | 18.09 KiB (+3%) |
| All four of these pickers | 18.52 KiB | 25.95 KiB (+40%) | 25.76 KiB (−1%) |
| Every core export         | 42.62 KiB | 48.79 KiB (+14%) | 49.62 KiB (+2%) |
| `styles.css`              | 12.85 KiB |  13.99 KiB (+9%) | 13.55 KiB (−3%) |
| `styles.css`, not gzipped | 81.39 KiB | 97.12 KiB (+19%) | 89.71 KiB (−8%) |
| Vue's Vapor runtime       | 17.37 KiB |  18.07 KiB (+4%) | 16.51 KiB (−9%) |

### Speed

Milliseconds from an action to the end of the layout it causes:

|                                                         | Before | Pull request 3 |         Now |
| ------------------------------------------------------- | -----: | -------------: | ----------: |
| Mount 100 `SoraButton`                                  |   5.03 |       4.97 (≈) | 3.75 (−25%) |
| Mount `SoraTable`, 100 rows                             |   8.36 |       8.23 (≈) | 5.13 (−38%) |
| Mount 20 `SoraInput`                                    |   4.97 |       5.68 (≈) |    5.37 (≈) |
| Mount 20 `SoraInput`, 50 suggestions each               |      – |           30.7 | 7.51 (−76%) |
| Mount 20 `SoraSelect`, 50 options each                  |   20.9 |   42.0 (+101%) | 17.9 (−57%) |
| Mount 20 `SoraSelect` with `native`, 50 options each    |   20.5 |   42.4 (+107%) | 16.9 (−60%) |
| Mount 20 `SoraCombobox`, 50 options each                |   20.9 |    31.4 (+50%) | 8.23 (−74%) |
| Mount 20 `SoraDateInput`                                |   4.52 |   30.4 (+574%) | 11.8 (−61%) |
| Mount 20 `SoraDateInput` with `native`                  |   4.27 |       4.18 (≈) |    3.98 (≈) |
| Change the value of 20 `SoraSelect`                     |   2.07 |   4.95 (+139%) | 1.47 (−70%) |
| `SoraSelect`, 1,000 options: open                       |      – |           20.6 |    21.3 (≈) |
| `SoraSelect`, 1,000 options: open again                 |      – |           19.3 | 11.7 (−39%) |
| `SoraSelect`, 1,000 options: 20 arrow keys              |      – |           22.1 | 12.5 (−43%) |
| `SoraCombobox`, 1,000 options: open                     |   22.5 |    19.1 (−15%) |    19.5 (≈) |
| `SoraCombobox`, 1,000 options: type "123"               |   8.51 |    13.0 (+53%) | 9.69 (−25%) |
| `SoraDateInput`: open the calendar                      |      – |           2.73 | 3.93 (+44%) |
| `SoraDateInput`: page through 12 months                 |      – |           31.6 |    30.7 (≈) |
| Switch the colour scheme of 20 `SoraSelect` and a table |   7.82 |    12.4 (+58%) | 6.87 (−44%) |

### Memory

|                                        |   Before |   Pull request 3 |             Now |
| -------------------------------------- | -------: | ---------------: | --------------: |
| 20 `SoraSelect`, 50 options each: heap | 2.28 MiB | 7.72 MiB (+238%) | 2.11 MiB (−73%) |
| … DOM nodes                            |    7,590 |    15,048 (+98%) |    6,820 (−55%) |
| 20 `SoraDateInput`: heap               | 1.06 MiB | 3.12 MiB (+194%) | 1.51 MiB (−51%) |
| … DOM nodes                            |      620 |    4,632 (+647%) |    1,049 (−77%) |

## What pull request 3 changed, and why

- **The code of the dropdowns is new**: the option list, the calendar and its date arithmetic. That is
  the price of the feature: 7.4 KiB for an application that uses all four pickers.
- **Everything was created with the page.** Each option existed twice, in the hidden `<select>` and in the
  list, and each date field had a full calendar, whether or not anybody opened it. That is most of the
  extra mounting time and memory, and a new colour scheme had to restyle all of it.
- **One declaration more than doubled the cost of `native`.** `::picker(select)` had `display: grid` in
  every state, so every closed picker was laid out (and drawn, over the fields around it, if it was on the
  first screen of the page). Without it the same build mounts in 16.7 ms instead of 43.7 ms.
- **`@apply` left Tailwind's own `--tw-*` variables in the stylesheet**, 506 mentions and 45 registrations:
  more than half of its growth. They cost bytes, but no measurable time.
- **The newer Vue of that pull request is not the reason.** With 3.6.0-rc.17 on both sides, `SoraSelect`
  still grows by 31% and takes 113% longer to mount.

## What the refactoring changed, and why

- **Lists and calendars are created when they are first opened.** The first opening of a calendar
  therefore takes 1 ms longer. That of a list with 1,000 options takes as long as before, because the
  browser lays out its rows faster: they are flex columns and no longer grids. Opening it again takes 39%
  less time.
- **The browser skips the options of the hidden `<select>`** (`content-visibility: hidden`). Without that,
  a new colour scheme takes as long as before.
- **The pickers share one list** (`useListbox()`, `SoraListbox`) that updates only the rows whose state
  changed.
- **Table cells are plain elements** rather than `<component :is>`, and formatters are cached per locale.
- **`scripts/build-styles.ts` removes the variables nothing reads.**
- **Vue 3.6.0-rc.21 has a smaller and faster runtime.** It is the smaller part of what makes the pickers
  faster, from a seventh for `SoraDateInput` to two fifths for `SoraCombobox`. With rc.21 on both sides,
  20 `SoraSelect` still take 48% less time to mount, 20 `SoraCombobox` 64% and 20 `SoraDateInput` 58%.

The packed tarball went from 231 to 258 to 274 KiB. Two thirds of the last step are source maps, which
browsers only load with their developer tools open.

## How it is measured

- Every revision is built from its own sources and lockfile, packed as it would be published, and installed
  in an application outside the workspace. The same Vite with the same settings bundles the applications.
- A sample runs from the action to the end of the layout: script, Vue's flush, style and layout, without
  painting. A page takes the median of five samples after two rehearsals. Ten pages per revision take turns,
  so that a slow moment hits every column; the tables show the median page.
- A difference counts if a rank-sum test (Mann-Whitney, 1% level) finds one.
- Heap and nodes are what a mounted fixture adds to the page after garbage collection.

The scenarios are in [`tests/benchmark/main.ts`](../tests/benchmark/main.ts). The numbers come from one
machine (Xeon at 2.3 GHz, Node 26.13.1, headless Chromium 159), so compare the columns and not the
milliseconds with those of another computer. Firefox and Safari were not measured.
