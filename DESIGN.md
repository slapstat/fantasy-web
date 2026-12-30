# Design: the Blue Line theme

SlapStat's interface is built from one design system: **shadcn/ui** (Base UI, Tailwind CSS 4) in
[`app/components/ui`](app/components/ui), under our own theme in [`app/styles.css`](app/styles.css).
Everything in it is drawn on one page, **`/admin/design-system`** (an admin's session, reached by
address only).

This file holds what the code cannot say: what the theme means, when to use what, and the record of
visual decisions. Values live in `app/styles.css` and nowhere else. Who the product is for lives in
`PRODUCT.md`.

## The rule

**We do not build components of our own unless Alexander has explicitly said to.** A page arranges
what the design system has. If something is missing, it is added to the design system first:

1. A component in `app/components/ui` covers it: use it, with its variants.
2. A variant is missing: add it to the component's `cva`, and show it on the design-system page.
3. The component is missing: `npx --no-install shadcn add <name>`, bring it to the theme (below),
   show it on the design-system page.
4. shadcn/ui has nothing for it: compose it from what there is, in the page's own file. That is
   arrangement, not a new component: no control, surface or colour is drawn by hand in it.
5. None of that works: **stop and ask Alexander.** Only an explicit yes for that very component makes
   it an exception, and it is then listed below. "It was quicker" and "the design needed it" are not
   a yes, nor is a yes given for something else.

`npm run lint` refuses a raw `<button>`, `<input>`, `<table>` and their like, a colour by value, a
`style` and a CSS module outside `components/ui`. `npm run check:design` refuses what lint cannot
see. The working rules for whoever writes the code are in
[`.claude/rules/design-system.md`](.claude/rules/design-system.md).

### Exceptions

None yet. An entry names the file, what is hand-built, why no component covers it, and the date
Alexander approved it.

## The identity

The logo is a navy puck and a blue stroke, and the theme takes both at their word. **Blue is what you
can press, navy frames the table, gold is the figure that decides.** Everything else is cool and
neutral, so the numbers carry the page.

Three moves carry it, and a page that uses none of them looks like any shadcn site:

- **The band.** `<Table variant="board">`: the navy header over dense, striped rows. It is the object
  the app is built around, and the only large navy surface.
- **The gold column.** `<TableCell tone="value">`: what the table is ranked by. One in a table. Gold is
  otherwise Premium (`<Badge variant="value">`) and nothing else, never decoration.
- **The scoreboard headline.** Barlow Condensed at 600 and 700, the letters of a jersey and an arena
  board. Headings only: never body text, never a control.

Not for us: gradients, glass, illustrated blobs, a card around everything, a second blue.

## Roles

| Role                                  | Use                                                            | Not for                               |
| ------------------------------------- | -------------------------------------------------------------- | ------------------------------------- |
| `primary`                             | The one action a view exists for, links, what is chosen, focus | Decoration, headings                  |
| `secondary`                           | A quieter action, a pressed toggle, a chosen card              | Body text                             |
| `accent`                              | What is under the pointer or the arrow keys                    | A surface at rest                     |
| `muted`                               | A quiet plate                                                  | Text (`muted-foreground` is the text) |
| `muted-foreground`                    | Supporting text                                                | Anything that must be read to go on   |
| `band`                                | A table's header row and a tooltip                             | A button, a page's surface            |
| `value`                               | The figure a table is ranked by, Premium                       | Emphasis                              |
| `success` / `warning` / `destructive` | Status, always with words or an icon beside it                 | Emphasis                              |
| `border` / `input`                    | A divider / the edge of a field, which holds 3:1               | Each other                            |
| `pos-*`                               | A position, through `<Badge variant="c">` and its siblings     | Everything else                       |

Status, value and position colours come in pairs: the ink (`text-success`) on its own pale ground
(`bg-success-subtle`). Every text pair holds 4.5:1 and every control's edge and the focus ring 3:1:
`scripts/theme-contrast.spec.ts` measures them in the stylesheet itself, so a changed value that does
not hold fails. Centres are teal rather than the blue they were, since blue is what can be pressed.

Light only: there is no dark mode, and the components' `dark:` classes are taken out as they come in.

## Type

Barlow for everything, Barlow Condensed for headings. Barlow's figures are all as wide as each other
where it counts (`tabular-nums`) and a fifth narrower than Inter's at the same size, which is a column
or two more on a phone. Served by us (`@fontsource`), so no page waits on Google for its face.

A heading's role is a face, size, weight and leading together, so it is one class: `type-display` (the
landing page's first line), `type-headline` (a page's h1), `type-title` (a card, a dialog, a section),
`type-subtitle` (a group), `type-lead` (the paragraph under a headline), `type-figure` (one number).
The working size is 15 px (`text-sm`), 17 px for reading (`text-base`), 13 px for meta (`text-xs`), and
nothing below 13 px. No all-caps labels. Never a `text-*` size and a `type-*` role on one element.

A column of numbers is `numeric` on its `TableHead` and `TableCell`: to the right, tabular.

## Shape, depth, space

- The corner grows with the thing: a badge 4 px, a control 6 px, a menu or a notice 8 px, a card or a
  dialog 12 px, a count or a switch round.
- A shadow says "above the page": `shadow-md` for a menu, `shadow-lg` for a dialog. At rest a surface
  has a hairline, not a shadow.
- A control is 36 px high (`sm` 32, `lg` 44), and 44 px where a finger is what points
  (`pointer-coarse`), which the components do by themselves. A row in a `board` is 36 px.
- Space comes from Tailwind's scale. Page measures: `wrap-wide` (1400 px, a page whose job is a table),
  `wrap` (1100 px, forms and lists), `wrap-narrow` (something to read).

## Motion

One curve, 150 ms, for what changes state. Nothing moves to be noticed, and everything that moves
stands still under `prefers-reduced-motion`.

## Restyling a shadcn component

Components come in with shadcn's own sizes (`base-vega`). Bring them to the theme in the component, not
at each use, and keep its variant names so `npx --no-install shadcn add <name> --diff` stays readable:

- Focus: take out `outline-none` and the `focus-visible:` classes. The one focus style is in the base
  layer of `app/styles.css`. Inside something that clips, add `focus-visible:-outline-offset-2`.
- Height: as above, with its `pointer-coarse:` step. All controls change together or not at all.
- `text-base md:text-sm` in a field becomes `text-sm pointer-coarse:text-base` (iOS zooms in on a field
  under 16 px, whatever the width of the screen).
- Black, white and `foreground/10` become `overlay`, `card` and `border`. No `dark:`, no blur.
- A field stands on `bg-card`, with `border-input`.
- A dialog or a sheet does not close on a click beside it (`disablePointerDismissal`): that has thrown
  away typed league ids and pasted cookies.
- An alert has no `role` of its own. The page gives it one when it appears after load.
- `TableSort`, `numeric`, `pinned` and `tone` in `table.tsx`, and the status, `value` and position
  variants of `Badge`, are ours: keep them when the file is updated.
- Delete what no page uses (`check:design` says so).

## The move

The pages move from hand-written CSS modules to the design system, area by area. Until a page has moved:

- Its files are on the list in `design-legacy.ts`, which the lint rules leave alone. **The list only
  shrinks**, and nothing new goes on it.
- It looks as it always has, on `src/styles.css` and its CSS modules. How and why is in
  [`docs/DESIGN-BEFORE-SHADCN.md`](docs/DESIGN-BEFORE-SHADCN.md).
- It does not download the theme. A moved page imports `app/styles.css` in its route module and puts
  `data-ds` on its outermost element, which is what the theme's reset is held to.

Moving a page: build it from the parts below, delete its CSS modules, take its files off the list, and
look at it at 1280 and 375 px. What a page shows, does and says stays, unless the change is about that.
When the list is empty, `design-legacy.ts`, `src/styles.css`, `app/shared/class-names.ts`, the `data-ds`
marks, `docs/DESIGN-BEFORE-SHADCN.md` and this section go, and the theme is imported once, in
`app/root.tsx`.

| Before                                          | After                                               |
| ----------------------------------------------- | --------------------------------------------------- |
| `.btn`, `.btn-secondary`, `.btn-danger`         | `Button` (`default`, `outline`, `destructive`)      |
| `.btn-danger-quiet`                             | `Button variant="destructive-outline"`              |
| A segmented control, the position filter        | `ToggleGroup variant="outline" spacing={0}`         |
| `platform-tabs`                                 | `Tabs`                                              |
| `dialog`, `sync-warning-dialog`, `share-dialog` | `Dialog`; `AlertDialog` for a yes or no             |
| `menu`, `columns-menu`                          | `DropdownMenu` (`DropdownMenuCheckboxItem`)         |
| `popover`, `league-settings-menu`               | `Popover`; `Sheet` on a phone                       |
| `tooltip`, `help-tip`                           | `Tooltip`; `Popover` for what a finger has to open  |
| `toast`                                         | `Toaster`, `toast.add`                              |
| `notice`, the page banners                      | `Alert`                                             |
| `error-state`                                   | `Empty` with a `Button`                             |
| `loading-indicator`                             | `Skeleton`; `Spinner` in the button that is working |
| `position-chips`, `.premium-badge`              | `Badge` (`c` `lw` `rw` `d` `g` `flex`; `value`)     |
| `synced-line`                                   | `Badge variant="success"`                           |
| `player-headshot`                               | `Avatar`                                            |
| `player-picker`, `league-field`                 | `Combobox`                                          |
| `toggle-switch`                                 | `Switch`                                            |
| `cookie-field`, the auth forms                  | `Field` with `Input` or `InputGroup`                |
| The player, planner and rankings tables         | `Table variant="board"`                             |

The large tables draw thousands of cells: one `Tooltip` per cell is too many. Keep one that follows the
pointer, as `app/shared/tooltip` does, and measure with `npm run e2e:perf`.

## Icons and marks

Icons are Lucide's, imported from `lucide-react` where a page is built on the design system (the pages
not yet moved keep `<Icon name>`). The component sets the size: an icon in a button carries
`data-icon="inline-start"` or `"inline-end"` and no size class. Never draw one, and never type a
character in its place. Yahoo's, Google's and Facebook's marks are their owners'.

## Record

Visual decisions and reversals, newest last.

- 2026-12-27: **Blue Line**, drawn with two others on the same page. It replaces "The Front Office", the
  navy and Inter the pages grew up with, where the filled button and the table's header were the same
  navy and the logo's blue was only a link. The others were _Front Office_ carried over as it was, and
  _Night Game_, a dark one.
