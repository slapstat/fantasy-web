import {
  ArrowRight,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Copy,
  Crown,
  Info,
  ListOrdered,
  Plus,
  Share2,
  TriangleAlert,
} from 'lucide-react';
import { type ReactNode } from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '~/components/ui/accordion';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { Avatar, AvatarFallback } from '~/components/ui/avatar';
import { Badge } from '~/components/ui/badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '~/components/ui/breadcrumb';
import { Button, buttonVariants } from '~/components/ui/button';
import { ButtonGroup } from '~/components/ui/button-group';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '~/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '~/components/ui/empty';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '~/components/ui/item';
import { Kbd } from '~/components/ui/kbd';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '~/components/ui/pagination';
import { Progress, ProgressLabel, ProgressValue } from '~/components/ui/progress';
import { ScrollArea } from '~/components/ui/scroll-area';
import { Separator } from '~/components/ui/separator';
import { Skeleton } from '~/components/ui/skeleton';
import { Spinner } from '~/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { Toaster } from '~/components/ui/toast';
import { Toggle } from '~/components/ui/toggle';
import '../../styles.css';
import { BoardSample } from './board-sample';
import { FormsSample } from './forms-sample';
import { OverlaysSample } from './overlays-sample';

/** The page's parts, in order: an id for the link in the contents, and the heading. */
export const SECTIONS = {
  board: 'Player table',
  colors: 'Colors',
  type: 'Type',
  shape: 'Shape',
  buttons: 'Buttons',
  badges: 'Badges',
  alerts: 'Alerts',
  forms: 'Forms',
  cards: 'Cards and lists',
  tables: 'Plain table',
  navigation: 'Navigation',
  overlays: 'Overlays',
  states: 'Loading and empty',
} as const;
type SectionId = keyof typeof SECTIONS;

/** Written out whole, so Tailwind finds the classes; a name put together at run time is not found. */
const COLORS: Readonly<Record<string, readonly (readonly [role: string, swatch: string])[]>> = {
  Surface: [
    ['background', 'bg-background'],
    ['card', 'bg-card'],
    ['muted', 'bg-muted'],
    ['accent', 'bg-accent'],
    ['secondary', 'bg-secondary'],
    ['band', 'bg-band'],
  ],
  'Text and lines': [
    ['foreground', 'bg-foreground'],
    ['muted-foreground', 'bg-muted-foreground'],
    ['border', 'bg-border'],
    ['input', 'bg-input'],
  ],
  Action: [
    ['primary', 'bg-primary'],
    ['primary-hover', 'bg-primary-hover'],
    ['ring', 'bg-ring'],
  ],
  Value: [
    ['value', 'bg-value'],
    ['value-solid', 'bg-value-solid'],
    ['value-subtle', 'bg-value-subtle'],
  ],
  Status: [
    ['success', 'bg-success'],
    ['success-subtle', 'bg-success-subtle'],
    ['warning', 'bg-warning'],
    ['warning-subtle', 'bg-warning-subtle'],
    ['destructive', 'bg-destructive'],
    ['destructive-subtle', 'bg-destructive-subtle'],
  ],
};

const TYPE_ROLES = [
  ['type-display', 'Win your draft'],
  ['type-headline', 'Team Power Rankings'],
  ['type-title', 'League settings'],
  ['type-subtitle', 'Scoring categories'],
  ['type-lead', 'Your league, your scoring, every player ranked by what they are worth to you.'],
  ['text-base', 'Your league, your scoring, every player ranked by what they are worth to you.'],
  ['text-sm', 'Your league, your scoring, every player ranked by what they are worth to you.'],
  ['text-xs', 'Updated 12 minutes ago'],
] as const;

const RADII = ['rounded-sm', 'rounded-md', 'rounded-lg', 'rounded-xl'] as const;
const SHADOWS = ['shadow-xs', 'shadow-sm', 'shadow-md', 'shadow-lg'] as const;

/**
 * Every building block a page may use, drawn once, so a change to the theme is judged here before it
 * is judged on forty pages (DESIGN.md).
 */
export function DesignSystemPage() {
  return (
    <Toaster>
      <div data-ds>
        <div className="wrap-wide grid gap-10 py-8 lg:grid-cols-[11rem_1fr]">
          <header className="lg:col-span-2">
            <h1 className="type-headline">Design system</h1>
          </header>
          <nav aria-label="Contents" className="flex flex-wrap gap-1 self-start lg:flex-col">
            {(Object.entries(SECTIONS) as [SectionId, string][]).map(([id, name]) => (
              <a
                key={id}
                href={`#${id}`}
                className={buttonVariants({
                  variant: 'ghost',
                  size: 'sm',
                  className: 'justify-start',
                })}
              >
                {name}
              </a>
            ))}
          </nav>
          <div className="flex min-w-0 flex-col gap-14">
            <Section id="board">
              <BoardSample />
            </Section>
            <Section id="colors">
              <Colors />
            </Section>
            <Section id="type">
              <Type />
            </Section>
            <Section id="shape">
              <div className="flex flex-wrap gap-6">
                {RADII.map((radius) => (
                  <Swatch key={radius} name={radius} className={`border bg-secondary ${radius}`} />
                ))}
                {SHADOWS.map((shadow) => (
                  <Swatch key={shadow} name={shadow} className={`rounded-lg bg-card ${shadow}`} />
                ))}
              </div>
            </Section>
            <Section id="buttons">
              <Buttons />
            </Section>
            <Section id="badges">
              <Badges />
            </Section>
            <Section id="alerts">
              <Alerts />
            </Section>
            <Section id="forms">
              <FormsSample />
            </Section>
            <Section id="cards">
              <Cards />
            </Section>
            <Section id="tables">
              <PlainTable />
            </Section>
            <Section id="navigation">
              <Navigation />
            </Section>
            <Section id="overlays">
              <OverlaysSample />
            </Section>
            <Section id="states">
              <States />
            </Section>
          </div>
        </div>
      </div>
    </Toaster>
  );
}

function Section({ id, children }: { readonly id: SectionId; readonly children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5">
      <h2 id={id} className="scroll-mt-24 type-title">
        {SECTIONS[id]}
      </h2>
      {children}
    </section>
  );
}

function Swatch({ name, className }: { readonly name: string; readonly className: string }) {
  return (
    <div className="flex w-36 flex-col gap-2">
      <div className={`h-14 ${className}`} />
      <code className="text-xs">{name}</code>
    </div>
  );
}

function Colors() {
  return Object.entries(COLORS).map(([group, swatches]) => (
    <div key={group} className="flex flex-col gap-3">
      <h3 className="type-subtitle">{group}</h3>
      <div className="flex flex-wrap gap-4">
        {swatches.map(([role, swatch]) => (
          <Swatch key={role} name={role} className={`rounded-md border ${swatch}`} />
        ))}
      </div>
    </div>
  ));
}

function Type() {
  return (
    <div className="flex flex-col gap-5">
      {TYPE_ROLES.map(([role, sample]) => (
        <div key={role} className="flex flex-col gap-1">
          <code className="text-xs text-muted-foreground">{role}</code>
          <p className={role}>{sample}</p>
        </div>
      ))}
      <div className="flex flex-col gap-1">
        <code className="text-xs text-muted-foreground">type-figure text-value</code>
        <p className="type-figure text-value">412.6</p>
      </div>
    </div>
  );
}

function Buttons() {
  return (
    <div className="flex flex-col items-start gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button>
          Start draft
          <ArrowRight data-icon="inline-end" />
        </Button>
        <Button variant="outline">Import league</Button>
        <Button variant="secondary">Save</Button>
        <Button variant="ghost">Cancel</Button>
        <Button variant="destructive">Delete</Button>
        <Button variant="destructive-outline">Remove</Button>
        <Button variant="link">See all players</Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg">Start draft</Button>
        <Button>Start draft</Button>
        <Button size="sm">Start draft</Button>
        <Button size="xs">Start draft</Button>
        <Button size="icon" variant="outline" aria-label="Share">
          <Share2 />
        </Button>
        <Button disabled>Save</Button>
        <Button disabled>
          <Spinner data-icon="inline-start" />
          Save
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <ButtonGroup>
          <Button variant="outline">Copy link</Button>
          <Button variant="outline" size="icon" aria-label="More ways to share">
            <ChevronDown />
          </Button>
        </ButtonGroup>
        <Toggle variant="outline">Hide drafted</Toggle>
        <Toggle variant="outline" defaultPressed>
          My team
        </Toggle>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <Kbd>/</Kbd> Search
        </span>
      </div>
    </div>
  );
}

function Badges() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge>New</Badge>
        <Badge variant="secondary">Points league</Badge>
        <Badge variant="outline">2026-27</Badge>
        <Badge variant="success">Synced</Badge>
        <Badge variant="warning">Day to day</Badge>
        <Badge variant="destructive">Out</Badge>
        <Badge variant="value">
          <Crown data-icon="inline-start" />
          Premium
        </Badge>
        <Badge size="count" variant="secondary">
          12
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="c">C</Badge>
        <Badge variant="lw">LW</Badge>
        <Badge variant="rw">RW</Badge>
        <Badge variant="d">D</Badge>
        <Badge variant="g">G</Badge>
        <Badge variant="flex">Util</Badge>
        <Separator orientation="vertical" className="mx-1" />
        <Badge size="sm" variant="c">
          C
        </Badge>
        <Badge size="sm" variant="lw">
          LW
        </Badge>
        <Badge size="sm" variant="rw">
          RW
        </Badge>
        <Badge size="sm" variant="d">
          D
        </Badge>
        <Badge size="sm" variant="g">
          G
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {(['sm', 'default', 'lg', 'xl'] as const).map((size) => (
          <Avatar key={size} size={size}>
            <AvatarFallback>AB</AvatarFallback>
          </Avatar>
        ))}
      </div>
    </div>
  );
}

function Alerts() {
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <Alert>
        <Info />
        <AlertTitle>It is the offseason</AlertTitle>
        <AlertDescription>These are last season&apos;s numbers.</AlertDescription>
        <AlertAction>
          <Button size="xs" variant="outline">
            Got it
          </Button>
        </AlertAction>
      </Alert>
      <Alert variant="success">
        <CircleCheck />
        <AlertTitle>Yahoo is connected</AlertTitle>
        <AlertDescription>Your three leagues are ready to import.</AlertDescription>
      </Alert>
      <Alert variant="warning">
        <TriangleAlert />
        <AlertTitle>Your league has changed</AlertTitle>
        <AlertDescription>Sync it to rank players by the new scoring.</AlertDescription>
      </Alert>
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>The players could not be loaded</AlertTitle>
        <AlertDescription>Check your connection and try again.</AlertDescription>
      </Alert>
    </div>
  );
}

function Cards() {
  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Sunday Night League</CardTitle>
          <CardDescription>12 teams, points</CardDescription>
          <CardAction>
            <Badge variant="success">Synced</Badge>
          </CardAction>
        </CardHeader>
        <CardContent>
          <Progress value={60}>
            <ProgressLabel>Picks made</ProgressLabel>
            <ProgressValue />
          </Progress>
        </CardContent>
        <CardFooter className="justify-end gap-2">
          <Button variant="ghost">Settings</Button>
          <Button>Resume draft</Button>
        </CardFooter>
      </Card>
      <ItemGroup>
        {['Keeper board', 'Rest of season'].map((name) => (
          <Item key={name} variant="outline" role="listitem">
            <ItemMedia variant="icon">
              <ListOrdered />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{name}</ItemTitle>
              <ItemDescription>Edited yesterday</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button size="icon-sm" variant="ghost" aria-label={`Copy ${name}`}>
                <Copy />
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
    </div>
  );
}

function PlainTable() {
  return (
    <Card className="py-1">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>League</TableHead>
            <TableHead>Status</TableHead>
            <TableHead numeric>Teams</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Sunday Night League</TableCell>
            <TableCell>
              <Badge variant="success">Synced</Badge>
            </TableCell>
            <TableCell numeric>12</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Office Keeper</TableCell>
            <TableCell>
              <Badge variant="warning">Needs sync</Badge>
            </TableCell>
            <TableCell numeric>8</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Card>
  );
}

function Navigation() {
  return (
    <div className="flex flex-col items-start gap-6">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="#navigation">Projections</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Keeper board</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {(['default', 'line'] as const).map((variant) => (
        <Tabs key={variant} defaultValue="skaters">
          <TabsList variant={variant}>
            <TabsTrigger value="skaters">Skaters</TabsTrigger>
            <TabsTrigger value="goalies">Goalies</TabsTrigger>
            <TabsTrigger value="teams">Teams</TabsTrigger>
          </TabsList>
          <TabsContent value="skaters">412 skaters</TabsContent>
          <TabsContent value="goalies">64 goalies</TabsContent>
          <TabsContent value="teams">32 teams</TabsContent>
        </Tabs>
      ))}
      <Accordion className="max-w-prose">
        <AccordionItem value="a">
          <AccordionTrigger>Which leagues can I import?</AccordionTrigger>
          <AccordionContent>Yahoo and ESPN, points or categories.</AccordionContent>
        </AccordionItem>
        <AccordionItem value="b">
          <AccordionTrigger>Can I cancel at any time?</AccordionTrigger>
          <AccordionContent>
            Yes. Premium stays until the period you paid for ends.
          </AccordionContent>
        </AccordionItem>
      </Accordion>
      <Collapsible className="flex flex-col items-start gap-2">
        <CollapsibleTrigger render={<Button variant="ghost" size="sm" />}>
          More filters
          <ChevronDown data-icon="inline-end" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <Toggle variant="outline">Rookies</Toggle>
        </CollapsibleContent>
      </Collapsible>
      <Pagination className="mx-0 w-auto">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious href="#navigation" />
          </PaginationItem>
          <PaginationItem>
            <PaginationLink href="#navigation">1</PaginationLink>
          </PaginationItem>
          <PaginationItem>
            <PaginationLink href="#navigation" isActive>
              2
            </PaginationLink>
          </PaginationItem>
          <PaginationItem>
            <PaginationEllipsis />
          </PaginationItem>
          <PaginationItem>
            <PaginationNext href="#navigation" />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
}

function States() {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Card aria-busy="true">
        <CardContent>
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
          <Spinner className="text-primary" />
        </CardContent>
      </Card>
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ListOrdered />
          </EmptyMedia>
          <EmptyTitle>No projections yet</EmptyTitle>
          <EmptyDescription>Start from ours or from your league.</EmptyDescription>
        </EmptyHeader>
        <Button>
          <Plus data-icon="inline-start" />
          New projection
        </Button>
      </Empty>
      <ScrollArea className="h-32 rounded-lg border bg-card">
        <ol className="flex flex-col gap-1 p-3 text-sm">
          {Array.from({ length: 16 }, (_, pick) => (
            <li key={pick} className="tabular-nums">
              Pick {pick + 1}
            </li>
          ))}
        </ol>
      </ScrollArea>
    </div>
  );
}
