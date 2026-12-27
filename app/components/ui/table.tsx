import * as React from "react"
import { cn } from "cn"
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react"

/**
 * `board` is the ranked table the app is built around: a navy band over dense rows, striped so the
 * eye keeps its line across many columns. `default` is a plain table, of settings or of leagues.
 */
function Table({
  className,
  containerClassName,
  variant = "default",
  ...props
}: React.ComponentProps<"table"> & {
  variant?: "default" | "board"
  /** The box that scrolls: a height here is what the header row stays pinned within. */
  containerClassName?: string
}) {
  return (
    <div
      data-slot="table-container"
      data-variant={variant}
      className={cn(
        "relative w-full overflow-auto data-[variant=board]:rounded-lg data-[variant=board]:border",
        containerClassName
      )}
    >
      <table
        data-slot="table"
        data-variant={variant}
        className={cn(
          "group/table w-full caption-bottom text-sm data-[variant=board]:border-separate data-[variant=board]:border-spacing-0",
          className
        )}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn(
        "[&_tr]:border-b group-data-[variant=board]/table:sticky group-data-[variant=board]/table:top-0 group-data-[variant=board]/table:z-20 group-data-[variant=board]/table:[&_tr]:bg-band",
        className
      )}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn(
        "[&_tr:last-child]:border-0 group-data-[variant=board]/table:[&_tr]:bg-card group-data-[variant=board]/table:[&_tr:hover]:bg-accent group-data-[variant=board]/table:[&_tr:nth-child(even):not(:hover)]:bg-background group-data-[variant=board]/table:[&_tr[data-state=selected]]:bg-secondary",
        className
      )}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted font-semibold [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-accent has-aria-expanded:bg-accent data-[state=selected]:bg-secondary",
        className
      )}
      {...props}
    />
  )
}

type CellProps = {
  /** Figures: to the right, all digits as wide as each other. */
  numeric?: boolean
  /** Stays at the left edge while the columns scroll under it. Needs an opaque row (`board`). */
  pinned?: boolean
}

function TableHead({
  className,
  numeric,
  pinned,
  ...props
}: React.ComponentProps<"th"> & CellProps) {
  return (
    <th
      data-slot="table-head"
      data-numeric={numeric || undefined}
      data-pinned={pinned || undefined}
      className={cn(
        "h-10 px-3 text-left align-middle text-xs font-semibold whitespace-nowrap text-muted-foreground data-numeric:text-right data-pinned:sticky data-pinned:left-0 data-pinned:z-10 data-pinned:bg-inherit group-data-[variant=board]/table:h-9 group-data-[variant=board]/table:text-band-foreground [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

const SORT_ARROW = { ascending: ArrowUpIcon, descending: ArrowDownIcon }

/**
 * The name of a column the table can be sorted by. The `TableHead` around it carries `aria-sort`;
 * `direction` is the same answer, for the arrow.
 */
function TableSort({
  className,
  children,
  direction,
  ...props
}: React.ComponentProps<"button"> & {
  direction?: "ascending" | "descending"
}) {
  const Arrow = direction ? SORT_ARROW[direction] : ChevronsUpDownIcon
  return (
    <button
      type="button"
      data-slot="table-sort"
      data-direction={direction}
      className={cn(
        "-mx-1.5 inline-flex h-7 cursor-pointer items-center gap-1 rounded-sm px-1.5 font-semibold transition-colors hover:bg-foreground/10 focus-visible:-outline-offset-2 focus-visible:outline-current in-data-numeric:flex-row-reverse data-direction:text-primary group-data-[variant=board]/table:text-band-muted group-data-[variant=board]/table:hover:bg-band-foreground/15 group-data-[variant=board]/table:hover:text-band-foreground group-data-[variant=board]/table:data-direction:text-band-foreground pointer-coarse:h-9 [&_svg]:size-3.5 [&_svg]:shrink-0 not-data-direction:[&_svg]:opacity-60",
        className
      )}
      {...props}
    >
      {children}
      <Arrow aria-hidden="true" />
    </button>
  )
}

function TableCell({
  className,
  numeric,
  pinned,
  tone,
  ...props
}: React.ComponentProps<"td"> &
  CellProps & {
    /** `value`: the column the table is ranked by. One of them in a table. */
    tone?: "value"
  }) {
  return (
    <td
      data-slot="table-cell"
      data-numeric={numeric || undefined}
      data-pinned={pinned || undefined}
      data-tone={tone}
      className={cn(
        "px-3 py-2 align-middle whitespace-nowrap data-numeric:text-right data-numeric:tabular-nums data-pinned:sticky data-pinned:left-0 data-pinned:z-10 data-pinned:bg-inherit data-[tone=value]:bg-value-subtle data-[tone=value]:font-bold data-[tone=value]:text-value group-data-[variant=board]/table:py-1.5 [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-3 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
  TableSort,
}
