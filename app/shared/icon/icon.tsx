import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowLeftRightIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  ArrowUpToLineIcon,
  BellIcon,
  BellOffIcon,
  CalendarDaysIcon,
  ChartColumnIcon,
  ChartNoAxesColumnIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleIcon,
  CircleCheckIcon,
  ClipboardListIcon,
  Columns3Icon,
  CopyIcon,
  DecimalsArrowRightIcon,
  EllipsisVerticalIcon,
  FileSpreadsheetIcon,
  FlameIcon,
  GripVerticalIcon,
  HourglassIcon,
  ImportIcon,
  InfoIcon,
  LinkIcon,
  ListOrderedIcon,
  LockIcon,
  MailIcon,
  MenuIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  Redo2Icon,
  RefreshCwIcon,
  RotateCcwIcon,
  SearchIcon,
  ShareIcon,
  SlidersVerticalIcon,
  SparklesIcon,
  SquareDashedIcon,
  StarIcon,
  TableIcon,
  TrashIcon,
  TriangleAlertIcon,
  TrophyIcon,
  Undo2Icon,
  UserIcon,
  UserMinusIcon,
  UserPlusIcon,
  UsersIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { moduleClasses } from '../class-names';
import styles from './icon.module.css';

/**
 * Every icon by the name Angular's `<app-icon>` gives it (`src/app/shared/icon/icon.ts`), drawn
 * from lucide-react at the version whose drawings are the ones `@ng-icons/lucide` ships
 * (icon.spec.tsx compares the two, name by name).
 */
const ICONS = {
  'alert-triangle': TriangleAlertIcon,
  'arrow-down': ArrowDownIcon,
  'arrow-left': ArrowLeftIcon,
  'arrow-left-right': ArrowLeftRightIcon,
  'arrow-right': ArrowRightIcon,
  'arrow-up': ArrowUpIcon,
  'arrow-up-down': ArrowUpDownIcon,
  'arrow-up-to-line': ArrowUpToLineIcon,
  'calendar-days': CalendarDaysIcon,
  'chart-bar': ChartColumnIcon,
  'chart-columns': ChartNoAxesColumnIcon,
  check: CheckIcon,
  'check-circle': CircleCheckIcon,
  'chevron-down': ChevronDownIcon,
  'chevron-left': ChevronLeftIcon,
  'chevron-right': ChevronRightIcon,
  circle: CircleIcon,
  'clipboard-list': ClipboardListIcon,
  close: XIcon,
  columns: Columns3Icon,
  copy: CopyIcon,
  decimals: DecimalsArrowRightIcon,
  flame: FlameIcon,
  follow: BellIcon,
  'grip-vertical': GripVerticalIcon,
  hourglass: HourglassIcon,
  import: ImportIcon,
  info: InfoIcon,
  link: LinkIcon,
  'list-ordered': ListOrderedIcon,
  lock: LockIcon,
  mail: MailIcon,
  menu: MenuIcon,
  'more-vertical': EllipsisVerticalIcon,
  pencil: PencilIcon,
  play: PlayIcon,
  plus: PlusIcon,
  redo: Redo2Icon,
  refresh: RefreshCwIcon,
  'rotate-ccw': RotateCcwIcon,
  search: SearchIcon,
  share: ShareIcon,
  sliders: SlidersVerticalIcon,
  sparkles: SparklesIcon,
  spreadsheet: FileSpreadsheetIcon,
  'square-dashed': SquareDashedIcon,
  star: StarIcon,
  table: TableIcon,
  trash: TrashIcon,
  trophy: TrophyIcon,
  undo: Undo2Icon,
  unfollow: BellOffIcon,
  user: UserIcon,
  'user-minus': UserMinusIcon,
  'user-plus': UserPlusIcon,
  users: UsersIcon,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

/** The scale, as Angular's `IconSize` has it: 14, 16 (the default), 20, 48, or an `em` length. */
export type IconSize = 14 | 16 | 20 | 48 | `${number}em`;

/** Every name, so the spec can walk the whole set. */
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

const cx = moduleClasses(styles);

export interface IconProps {
  readonly name: IconName;
  /** A step on the scale in pixels, or an `em` length. See `IconSize`. */
  readonly size?: IconSize;
  readonly className?: string;
}

/**
 * An icon from the Lucide set: Angular's `<app-icon>`, element for element. It renders the same
 * `<app-icon>` and `<ng-icon>` elements around the drawing, because stylesheets on both sides
 * select `app-icon` (`.premium-badge app-icon` and some thirty more), and the inner element is
 * the box ng-icon sizes. A 24x24 grid, `currentColor`, no fill, stroke width 2, round caps and
 * joins; colour comes from the text around it, and the accessible name belongs on the button or
 * link around it, so the icon is `aria-hidden`.
 */
export function Icon({ name, size = 16, className }: IconProps) {
  const Drawing = (ICONS as Record<string, LucideIcon | undefined>)[name];
  const cssSize = typeof size === 'number' ? `${size}px` : size;
  return (
    <app-icon className={cx(styles['host'], className)}>
      <ng-icon
        role="img"
        aria-hidden="true"
        style={{ '--ng-icon__size': cssSize } as CSSProperties}
      >
        {/* Nothing for a name outside the set, as ng-icon draws nothing for one. */}
        {Drawing && <Drawing style={STROKE} />}
      </ng-icon>
    </app-icon>
  );
}

/** ng-icon's own stroke, which a `--ng-icon__stroke-width` around it could change. */
const STROKE: CSSProperties = { strokeWidth: 'var(--ng-icon__stroke-width, 2)' };
