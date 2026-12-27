import { EllipsisVertical, Search } from 'lucide-react';
import { useState } from 'react';
import { Avatar, AvatarFallback } from '~/components/ui/avatar';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '~/components/ui/input-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableSort,
} from '~/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '~/components/ui/toggle-group';

const POSITIONS = ['C', 'LW', 'RW', 'D', 'G'] as const;
type Position = (typeof POSITIONS)[number];

/** Written out, so a position always has the colour it has everywhere else. */
const POSITION_BADGE = { C: 'c', LW: 'lw', RW: 'rw', D: 'd', G: 'g' } as const;

const STATS = ['GP', 'G', 'A', 'PPP', 'SOG', 'HIT', 'BLK'] as const;

interface SamplePlayer {
  readonly name: string;
  readonly initials: string;
  readonly team: string;
  readonly positions: readonly Position[];
  readonly stats: readonly number[];
  readonly points: number;
}

/** Players who do not exist, so nobody takes the numbers for a projection. */
const PLAYERS: readonly SamplePlayer[] = [
  player('Marcus Hallgren', 'EDM', ['C'], [80, 44, 78, 46, 278, 38, 31], 412.6),
  player('Teemu Rautio', 'COL', ['C', 'LW'], [79, 41, 71, 41, 305, 44, 40], 398.1),
  player('Dylan Fairweather', 'TOR', ['RW'], [77, 49, 47, 34, 322, 61, 22], 371.4),
  player('Erik Sandahl', 'BUF', ['D'], [82, 19, 58, 31, 241, 72, 148], 355.9),
  player('Nico Brandl', 'NJ', ['LW', 'RW'], [74, 36, 49, 27, 268, 29, 25], 318.2),
  player('Cole Whitaker', 'DAL', ['LW'], [81, 33, 44, 22, 214, 118, 47], 301.7),
  player('Jonas Lindmark', 'VAN', ['D'], [80, 11, 49, 24, 187, 95, 161], 296.3),
  player('Pavel Kratochvil', 'BOS', ['RW', 'C'], [76, 27, 41, 19, 203, 52, 38], 263.5),
];

function player(
  name: string,
  team: string,
  positions: readonly Position[],
  stats: readonly number[],
  points: number,
): SamplePlayer {
  const initials = name
    .split(' ')
    .map((word) => word[0])
    .join('');
  return { name, initials, team, positions, stats, points };
}

type Direction = 'ascending' | 'descending';

/** The view the app is built around: a ranked table, its filters and the figure it is ranked by. */
export function BoardSample() {
  const [sort, setSort] = useState<{ column: number; direction: Direction }>({
    column: STATS.length,
    direction: 'descending',
  });
  const [position, setPosition] = useState<string>('all');
  const [search, setSearch] = useState('');

  const value = (row: SamplePlayer) => row.stats[sort.column] ?? row.points;
  const rows = PLAYERS.filter(
    (row) =>
      (position === 'all' || row.positions.some((played) => played === position)) &&
      row.name.toLowerCase().includes(search.trim().toLowerCase()),
  ).sort((a, b) => (sort.direction === 'ascending' ? value(a) - value(b) : value(b) - value(a)));

  const column = (index: number, name: string) => {
    const direction = sort.column === index ? sort.direction : undefined;
    return (
      <TableHead key={name} numeric aria-sort={direction ?? 'none'}>
        <TableSort
          direction={direction}
          onClick={() =>
            setSort({
              column: index,
              direction: direction === 'descending' ? 'ascending' : 'descending',
            })
          }
        >
          {name}
        </TableSort>
      </TableHead>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <InputGroup className="sm:w-64">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search players"
            placeholder="Search players"
            maxLength={60}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
        <ToggleGroup
          aria-label="Position"
          variant="outline"
          spacing={0}
          value={[position]}
          onValueChange={(pressed) => setPosition(String(pressed[0] ?? 'all'))}
        >
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          {POSITIONS.map((name) => (
            <ToggleGroupItem key={name} value={name}>
              {name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <Table variant="board">
        <TableHeader>
          <TableRow>
            <TableHead numeric>#</TableHead>
            <TableHead pinned>Player</TableHead>
            <TableHead>Pos</TableHead>
            {STATS.map((name, index) => column(index, name))}
            {column(STATS.length, 'Fan Pts')}
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={row.name}>
              <TableCell numeric className="text-muted-foreground">
                {index + 1}
              </TableCell>
              <TableCell pinned>
                <span className="flex items-center gap-2">
                  <Avatar size="sm" className="max-sm:hidden">
                    <AvatarFallback>{row.initials}</AvatarFallback>
                  </Avatar>
                  <span className="font-semibold">{row.name}</span>
                  <span className="text-xs text-muted-foreground">{row.team}</span>
                </span>
              </TableCell>
              <TableCell>
                <span className="flex gap-1">
                  {row.positions.map((name) => (
                    <Badge key={name} size="sm" variant={POSITION_BADGE[name]}>
                      {name}
                    </Badge>
                  ))}
                </span>
              </TableCell>
              {row.stats.map((stat, stand) => (
                <TableCell key={STATS[stand]} numeric>
                  {stat}
                </TableCell>
              ))}
              <TableCell numeric tone="value">
                {row.points.toFixed(1)}
              </TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`Actions for ${row.name}`}
                      />
                    }
                  >
                    <EllipsisVertical />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem>Add to queue</DropdownMenuItem>
                    <DropdownMenuItem>Edit projection</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive">Hide player</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
