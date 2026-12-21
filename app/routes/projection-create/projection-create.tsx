import { useMemo } from 'react';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import { relativeTime } from '../../../src/app/pipes/relative-time';
import { authGuard } from '../../session/guards';
import { useBoundValue } from '../../shared/bound-value';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon, type IconName } from '../../shared/icon/icon';
import { LeagueSettingsControls } from '../../shared/league-settings-controls/league-settings-controls';
import { AppLink } from '../../shared/link/app-link';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { ShareImport } from '../../shared/share-import/share-import';
import { SpreadsheetImportButton } from '../../shared/spreadsheet-import/spreadsheet-import-button';
import { StartingPointPreview } from '../../shared/starting-point-preview/starting-point-preview';
import type { Route } from './+types/projection-create';
import styles from './projection-create.module.css';
import {
  type CreatePreset,
  type ProjectionCreateModel,
  useProjectionCreate,
} from './projection-create-state';

const cx = moduleClasses(styles);

/** Angular's `authGuard`, before the page's chunk loads (`session/guards.ts`). */
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  return authGuard(request);
}

/**
 * The new-projection page (`/projections/new`): Angular's `ProjectionCreateComponent`, whose
 * comments say what it asks and why.
 */
export default function ProjectionCreate() {
  return <ProjectionCreateView page={useProjectionCreate()} />;
}

/** The icon each preset's card wears: Angular's `@switch (preset.source)`. */
function presetIcon(source: CreatePreset['source']): IconName {
  switch (source) {
    case 'model':
      return 'sparkles';
    case 'rest_of_season':
      return 'calendar-days';
    case 'blank':
      return 'square-dashed';
    default:
      return 'chart-bar';
  }
}

/**
 * The name field. Drawn with the page around it, so the name Angular's `[value]` writes is there
 * the moment the field is; written again only as the name changes, as Angular writes it.
 */
function NameField({ page }: { readonly page: ProjectionCreateModel }) {
  const field = useBoundValue<HTMLInputElement>(page.name);
  return (
    <input
      ref={field}
      id="projection-name"
      type="text"
      maxLength={100}
      placeholder="Projection name"
      className={page.nameTaken ? cx('invalid') : undefined}
      aria-invalid={page.nameTaken || undefined}
      aria-describedby={page.nameTaken ? 'projection-name-error' : undefined}
      onChange={page.onNameInput}
      onFocus={page.onNameFocus}
    />
  );
}

/** One of the user's own boards. Its own component so the time is worked out per card. */
function ProjectionRow({
  page,
  projection,
}: {
  readonly page: ProjectionCreateModel;
  readonly projection: ProjectionSummaryResponse;
}) {
  // Angular's `relativeTime` pipe is pure: worked out as the card is drawn, not on every render.
  const updated = useMemo(() => relativeTime(projection.updatedAt), [projection.updatedAt]);
  const imported = projection.kind === 'imported';
  const selected = page.isCopyOf(projection.id);
  return (
    <li className={cx('row', selected && 'row--selected')}>
      <label className={cx('row-choice')}>
        <input
          type="radio"
          name="starting-point"
          checked={selected}
          onChange={() => page.selectCopyFrom(projection.id)}
        />
        {/* A spreadsheet the user uploaded is their own board, so it is listed here; the icon and
            the meta line keep saying where its numbers came from, which is the one thing its
            name may not. */}
        <span className={cx('row-icon', imported && 'row-icon--spreadsheet')} aria-hidden="true">
          <Icon name={imported ? 'spreadsheet' : 'table'} size={20} />
        </span>
        <span className={cx('row-main')}>
          <span className={cx('row-heading')}>
            <span className={cx('row-name')}>{projection.name}</span>
          </span>
          <span className={cx('row-meta')}>
            {imported && ' From a spreadsheet · '}
            {` Updated ${updated} `}
          </span>
        </span>
      </label>
    </li>
  );
}

/** A board the user follows. Its own component so the time is worked out per card. */
function FollowedRow({
  page,
  board,
}: {
  readonly page: ProjectionCreateModel;
  readonly board: ProjectionSummaryResponse;
}) {
  const added = useMemo(() => relativeTime(board.createdAt), [board.createdAt]);
  const selected = page.isCopyOf(board.id);
  return (
    <li className={cx('row', selected && 'row--selected')}>
      <label className={cx('row-choice')}>
        <input
          type="radio"
          name="starting-point"
          checked={selected}
          onChange={() => page.selectCopyFrom(board.id)}
        />
        <span className={cx('row-icon')} aria-hidden="true">
          <Icon name="link" size={20} />
        </span>
        <span className={cx('row-main')}>
          <span className={cx('row-heading')}>
            <span className={cx('row-name')}>{board.name}</span>
          </span>
          <span className={cx('row-meta')}>{` ${page.sourceLabel(board)} · added ${added} `}</span>
        </span>
      </label>
    </li>
  );
}

function PresetRow({
  page,
  preset,
}: {
  readonly page: ProjectionCreateModel;
  readonly preset: CreatePreset;
}) {
  const selected = page.isPreset(preset.source);
  const locked = page.isPresetLocked(preset);
  return (
    <li className={cx('row', selected && 'row--selected', locked && 'row--locked')}>
      <label className={cx('row-choice')}>
        <input
          type="radio"
          name="starting-point"
          checked={selected}
          onChange={() => page.selectPreset(preset.source)}
        />
        <span className={cx('row-icon')} aria-hidden="true">
          <Icon name={presetIcon(preset.source)} size={20} />
        </span>
        <span className={cx('row-main')}>
          <span className={cx('row-heading')}>
            <span className={cx('row-name')}>{preset.name}</span>
            {page.showsPremiumBadge(preset) && (
              <span className={cx('row-badge premium-badge')}>
                {/* The padlock only once it is actually shut: with a subscription the badge
                    names the plan, it does not bar the way. */}
                {locked && <Icon name="lock" size="0.85em" />}
                Premium
              </span>
            )}
          </span>
        </span>
      </label>
    </li>
  );
}

/** The cards of the kind that is open: Angular's `@switch (sourceKind())`. */
function Panel({ page }: { readonly page: ProjectionCreateModel }) {
  switch (page.sourceKind) {
    case 'projection':
      return (
        <>
          {page.ownProjections.length === 0 ? (
            <p className={cx('group-empty')}>No saved projections yet.</p>
          ) : (
            <ul className={cx('rows')}>
              {page.ownProjections.map((projection) => (
                <ProjectionRow key={projection.id} page={page} projection={projection} />
              ))}
            </ul>
          )}
          {/* A spreadsheet becomes the user's own board, so its door belongs in their own group
              rather than beside the share-link field it used to sit next to. The button draws
              nothing unless the build turns the upload on. */}
          <SpreadsheetImportButton
            label="Add a projection from a file"
            onImported={page.onUploaded}
          />
        </>
      );
    case 'following':
      return (
        <>
          {page.followedBoards.length === 0 ? (
            <p className={cx('group-empty')}>You&apos;re not following any projections yet.</p>
          ) : (
            <ul className={cx('rows')}>
              {page.followedBoards.map((board) => (
                <FollowedRow key={board.id} page={page} board={board} />
              ))}
            </ul>
          )}
          <ShareImport onFollowed={page.onFollowed} />
        </>
      );
    default:
      return (
        <ul className={cx('rows')}>
          {page.presets.map((preset) => (
            <PresetRow key={preset.source} page={page} preset={preset} />
          ))}
        </ul>
      );
  }
}

/** Everything the page draws, from the state `useProjectionCreate` holds. */
export function ProjectionCreateView({ page }: { readonly page: ProjectionCreateModel }) {
  return (
    <app-projection-create>
      <PageBody page={page} />
    </app-projection-create>
  );
}

/** Angular's `@if (isLoading()) … @else if (loadError()) … @else`. */
function PageBody({ page }: { readonly page: ProjectionCreateModel }) {
  if (page.isLoading) {
    return <LoadingIndicator />;
  }
  if (page.loadError) {
    return (
      <ErrorState
        title="Couldn't load the page"
        message="Couldn't load your player data. Check your connection and try again."
        error={page.loadFailure}
        onRetry={page.retryLoad}
      />
    );
  }
  return (
    <div className={cx('projection-create')}>
      <div className={cx('page-header')}>
        <AppLink to="/projections" className={cx('back-link')}>
          <Icon name="arrow-left" size={14} />
          My Projections
        </AppLink>
        <h1>New projection</h1>
      </div>

      <div className={cx('field')}>
        <label htmlFor="projection-name">Name</label>
        <NameField page={page} />
        {/* Said here rather than after the round trip: the server refuses the name, and the
                field that has to change is the one right above this. */}
        {page.nameTaken && (
          <p className={cx('field-error')} id="projection-name-error">
            A projection with that name already exists. Choose another name.
          </p>
        )}
      </div>

      {/* The same shape as the draft picker, which asks the same question of the same three
              groups: a segmented control for the kind, then a card per choice. Four cards with
              the boards folded into a select under one of them was this page's own invention, and
              a page that words a question one way while its neighbour words it another makes the
              reader learn it twice. */}
      <fieldset className={cx('field starting')}>
        <legend className={cx('field-label-row')}>
          <h2 className={cx('section-title')} id="starting-point-label">
            Starting point
          </h2>
        </legend>

        <div className={cx('segmented')} role="group" aria-labelledby="starting-point-label">
          {page.sourceKinds.map((option) => (
            <button
              key={option.kind}
              type="button"
              className={cx('kind')}
              aria-pressed={page.sourceKind === option.kind}
              onClick={() => page.setSourceKind(option.kind)}
            >
              <span className={cx('kind-name')}>{option.name}</span>
              <span className={cx('kind-count')}>{page.kindCount(option.kind)}</span>
            </button>
          ))}
        </div>

        <div className={cx('panel')}>
          <Panel page={page} />
        </div>
      </fieldset>

      {/* The league the projection is created with, set against the preview it scores: the
              draft picker's controls, for the same reason. A preview scored by defaults reads as
              "this isn't my league", which is a reason not to press Create at all. */}
      {page.leagueSettings && (
        <div className={cx('league')}>
          <h2 className={cx('section-title')}>League settings</h2>
          <p className={cx('field-hint')}>You can change these later.</p>
          <LeagueSettingsControls
            settings={page.leagueSettings}
            onSettingsChange={page.setLeagueSettings}
          />
        </div>
      )}

      <div className={cx('preview')}>
        <h2 className={cx('section-title')}>Preview</h2>
        <StartingPointPreview
          source={page.previewSource}
          fallbackNote={page.fallbackNote}
          leagueSettings={page.leagueSettings}
          onStatWeightsChange={page.setStatWeights}
          boardCache={page.boardCache}
        />
      </div>

      {/* One button, and which one it is says what the picked starting point costs. A Create
              button that can only refuse is worse than one that is plainly not for this starting
              point, so under the lock the way to Premium takes its place. */}
      {page.aiProjectionLocked ? (
        <AppLink to="/premium" className={cx('create-button btn btn-primary btn-lg')}>
          Unlock with Premium
        </AppLink>
      ) : (
        <button
          type="button"
          className={cx('create-button btn btn-primary btn-lg')}
          disabled={!page.canCreate}
          onClick={page.create}
        >
          {page.isCreating ? (
            <LoadingIndicator variant="inline" label="Creating" />
          ) : (
            'Create projection'
          )}
        </button>
      )}
    </div>
  );
}
