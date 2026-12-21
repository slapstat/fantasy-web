import { type KeyboardEvent, useMemo } from 'react';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import type { Preset } from '../../../src/app/models/preset';
import { relativeTime } from '../../../src/app/pipes/relative-time';
import { authGuard } from '../../session/guards';
import { AppLink } from '../../shared/link/app-link';
import { useBoundValue } from '../../shared/bound-value';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon, type IconName } from '../../shared/icon/icon';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { Popover } from '../../shared/popover/popover';
import { ShareImport } from '../../shared/share-import/share-import';
import { Tooltip } from '../../shared/tooltip/tooltip';
import type { Route } from './+types/draft-start';
import styles from './draft-start.module.css';
import { type DraftStartModel, useDraftStart } from './use-draft-start';

const cx = moduleClasses(styles);

/** Angular's `authGuard`, before the page's chunk loads (`session/guards.ts`). */
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  return authGuard(request);
}

/**
 * The draft picker (`/draft`): Angular's `DraftStartComponent`, whose comment says what the page
 * asks and in which order.
 */
export default function DraftStart() {
  return <DraftStartView page={useDraftStart()} />;
}

/** Angular's `keydown.enter` and `keydown.escape`: the key on its own, no modifier held. */
function isBareKey(event: KeyboardEvent, key: string): boolean {
  return event.key === key && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
}

/** What a draft's card says it holds. Its own component so the time is worked out per card. */
function DraftMeta({
  page,
  draft,
}: {
  readonly page: DraftStartModel;
  readonly draft: ProjectionSummaryResponse;
}) {
  // Angular's `relativeTime` pipe is pure: worked out as the card is drawn, not on every render.
  const updated = useMemo(() => relativeTime(draft.updatedAt), [draft.updatedAt]);
  const source = page.sourceLabel(draft);
  return (
    // The source is dropped where it would only repeat the name above it, which is every draft
    // still called after what it was started from.
    <span className={cx('draft-meta')}>
      {source && ` ${source} · `}
      {` ${page.timingLabel(draft)} ${updated} `}
    </span>
  );
}

/** The name field under a draft being renamed, which Angular writes only as the name changes. */
function RenameField({
  page,
  draft,
}: {
  readonly page: DraftStartModel;
  readonly draft: ProjectionSummaryResponse;
}) {
  const field = useBoundValue<HTMLInputElement>(page.renameValue);
  return (
    <input
      ref={field}
      className={cx('rename-input')}
      type="text"
      maxLength={100}
      disabled={page.renameSaving}
      onChange={page.onRenameInput}
      onKeyDown={(event) => {
        if (isBareKey(event, 'Enter')) {
          page.saveRename(draft);
        } else if (isBareKey(event, 'Escape')) {
          page.cancelRename();
        }
      }}
      aria-label="Draft name"
    />
  );
}

/**
 * The strip under a draft's card while the kebab's Rename or Discard is under way: Angular's
 * `@if (isRenaming) … @else if (isDiscarding) … @else if (isConfirmingDiscard)`.
 */
/**
 * The menu that asked is closed by then, so focus would otherwise be left on the body. The prompt
 * takes it rather than the "Yes" beside it: the keypress that picked the menu item must not be
 * able to carry through and confirm. Taken each time the prompt is drawn, as Angular's effect
 * reads the `#confirmPrompt` query as well as the draft asked about: a question that waited
 * behind a rename strip takes the focus once the strip goes.
 */
function focusPrompt(prompt: HTMLSpanElement | null): void {
  prompt?.focus();
}

function DraftActions({
  page,
  draft,
}: {
  readonly page: DraftStartModel;
  readonly draft: ProjectionSummaryResponse;
}) {
  if (page.isRenaming(draft)) {
    return (
      <>
        <div className={cx('draft-actions')}>
          <RenameField page={page} draft={draft} />
          <button
            type="button"
            className={cx('btn btn-primary btn-sm save-name')}
            disabled={page.renameSaving}
            onClick={() => page.saveRename(draft)}
          >
            Save
          </button>
          <button
            type="button"
            className={cx('btn btn-secondary btn-sm cancel')}
            disabled={page.renameSaving}
            onClick={page.cancelRename}
          >
            Cancel
          </button>
        </div>
        {page.renameError && <p className={cx('rename-error')}>{page.renameError}</p>}
      </>
    );
  }
  if (page.isDiscarding(draft)) {
    return (
      <div className={cx('draft-actions')}>
        <span className={cx('row-busy')}>
          <LoadingIndicator variant="inline" label="Discarding" />
        </span>
      </div>
    );
  }
  if (page.isConfirmingDiscard(draft)) {
    return (
      <div className={cx('draft-actions')}>
        <span ref={focusPrompt} className={cx('confirm-text')} tabIndex={-1}>
          {page.discardPrompt(draft)}
        </span>
        <button
          type="button"
          className={cx('btn btn-danger btn-sm discard')}
          onClick={() => page.confirmDiscard(draft)}
        >
          Yes, discard
        </button>
        <button
          type="button"
          className={cx('btn btn-secondary btn-sm cancel')}
          onClick={page.cancelDiscard}
        >
          Cancel
        </button>
      </div>
    );
  }
  return null;
}

function DraftCard({
  page,
  draft,
}: {
  readonly page: DraftStartModel;
  readonly draft: ProjectionSummaryResponse;
}) {
  const finished = draft.draftStatus === 'finished';
  return (
    <li
      className={cx(
        'draft',
        finished && 'draft--done',
        (page.isConfirmingDiscard(draft) || page.isDiscarding(draft)) && 'draft--confirming',
      )}
    >
      {/* The card is the button. A "Resume draft" beside each name made a page of drafts a column
          of buttons before the page had even asked its second question; the chevron and the
          label at the edge say what a press does, in the card's own voice. */}
      <button
        type="button"
        className={cx('draft-open')}
        aria-label={page.draftLabel(draft.draftStatus) + ': ' + draft.name}
        onClick={() => page.openDraft(draft)}
      >
        <span className={cx('draft-icon')} aria-hidden="true">
          {finished ? <Icon name="check" size={20} /> : <Icon name="play" size={20} />}
        </span>
        <span className={cx('draft-main')}>
          <span className={cx('draft-heading')}>
            <span className={cx('draft-name')}>{draft.name}</span>
            {finished ? (
              <span className={cx('draft-status draft-status--done')}>Complete</span>
            ) : (
              <span className={cx('draft-status')}>In progress</span>
            )}
          </span>
          <DraftMeta page={page} draft={draft} />
        </span>
        <span className={cx('draft-cta')} aria-hidden="true">
          <span className={cx('draft-cta-label')}>{page.draftLabel(draft.draftStatus)}</span>
          <Icon name="chevron-right" />
        </span>
      </button>
      {/* Everything but opening the draft lives behind the kebab, as on the projection list. It
          sits beside the card's button rather than inside it: a button may not contain another. */}
      <Popover
        trigger={
          <button
            type="button"
            className={cx('draft-menu')}
            aria-label={'More actions for ' + draft.name}
          >
            <Icon name="more-vertical" />
          </button>
        }
      >
        <div className={cx('draft-menu-panel kebab-menu')}>
          <button
            type="button"
            className="menu-item rename"
            onClick={() => page.requestRename(draft)}
          >
            <Icon name="pencil" />
            Rename
          </button>
          {page.canOpenBoard(draft) && (
            <button
              type="button"
              className="menu-item open-board"
              onClick={() => page.openBoard(draft)}
            >
              <Icon name="table" />
              Open the projection
            </button>
          )}
          <button
            type="button"
            className="menu-item menu-item--danger discard"
            onClick={() => page.requestDiscard(draft)}
          >
            <Icon name="rotate-ccw" />
            Discard draft
          </button>
        </div>
      </Popover>
      <DraftActions page={page} draft={draft} />
    </li>
  );
}

/** One of the user's own boards. Its own component so the time is worked out per card. */
function ProjectionRow({
  page,
  projection,
}: {
  readonly page: DraftStartModel;
  readonly projection: ProjectionSummaryResponse;
}) {
  const updated = useMemo(() => relativeTime(projection.updatedAt), [projection.updatedAt]);
  const imported = projection.kind === 'imported';
  const selected = page.isBoardSelected(projection.id);
  return (
    <li className={cx('row', selected && 'row--selected')}>
      <label className={cx('row-choice')}>
        <input
          type="radio"
          name="source"
          checked={selected}
          onChange={() => page.selectBoard(projection.id)}
        />
        {/* A spreadsheet the user uploaded is their own board, so it is listed here; the icon and
            the meta line keep saying where its numbers came from, which is the one thing its
            name may not. */}
        <span className={cx('row-icon', imported && 'row-icon--spreadsheet')} aria-hidden="true">
          <Icon name={imported ? 'spreadsheet' : 'table'} size={20} />
        </span>
        <span className={cx('row-main')}>
          <span className={cx('row-heading')}>
            <Tooltip text={projection.name}>
              <span className={cx('row-name')}>{projection.name}</span>
            </Tooltip>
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
  readonly page: DraftStartModel;
  readonly board: ProjectionSummaryResponse;
}) {
  const added = useMemo(() => relativeTime(board.createdAt), [board.createdAt]);
  const selected = page.isBoardSelected(board.id);
  return (
    <li className={cx('row', selected && 'row--selected')}>
      <label className={cx('row-choice')}>
        <input
          type="radio"
          name="source"
          checked={selected}
          onChange={() => page.selectBoard(board.id)}
        />
        <span className={cx('row-icon')} aria-hidden="true">
          <Icon name="link" size={20} />
        </span>
        <span className={cx('row-main')}>
          <span className={cx('row-heading')}>
            <Tooltip text={board.name}>
              <span className={cx('row-name')}>{board.name}</span>
            </Tooltip>
          </span>
          <span className={cx('row-meta')}>{` ${page.sourceLabel(board)} · added ${added} `}</span>
        </span>
      </label>
    </li>
  );
}

/** Angular's `@switch (preset.id)` over the icon. */
function presetIcon(preset: Preset): IconName {
  switch (preset.id) {
    case 'model':
      return 'sparkles';
    case 'rest_of_season':
      return 'calendar-days';
    default:
      return 'chart-bar';
  }
}

function PresetRow({ page, preset }: { readonly page: DraftStartModel; readonly preset: Preset }) {
  const selected = page.isPresetSelected(preset);
  const locked = page.isPresetLocked(preset);
  return (
    <li className={cx('row', selected && 'row--selected', locked && 'row--locked')}>
      <label className={cx('row-choice')}>
        <input
          type="radio"
          name="source"
          checked={selected}
          onChange={() => page.selectPreset(preset)}
        />
        <span className={cx('row-icon')} aria-hidden="true">
          <Icon name={presetIcon(preset)} size={20} />
        </span>
        <span className={cx('row-main')}>
          <span className={cx('row-heading')}>
            <Tooltip text={preset.name}>
              <span className={cx('row-name')}>{preset.name}</span>
            </Tooltip>
            {page.showsPremiumBadge(preset) && (
              <span className={cx('row-badge premium-badge')}>
                {/* The padlock only once it is actually shut: with a subscription the badge says
                    which plan this belongs to, not that it is out of reach. */}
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

/** The choices of the open kind, and only those (Angular's `@switch`). */
function Choices({ page }: { readonly page: DraftStartModel }) {
  switch (page.sourceKind) {
    case 'projection':
      return page.projections.length === 0 ? (
        <p className={cx('group-empty')}>
          {' No projections yet. '}
          <AppLink to="/projections/new">Create one</AppLink>
        </p>
      ) : (
        <>
          <ul className={cx('rows')}>
            {page.projections.map((projection) => (
              <ProjectionRow key={projection.id} page={page} projection={projection} />
            ))}
          </ul>
          {/* The way to more of these is a page away. The empty state above says so; a list that
              is not empty should not lose the door. */}
          <p className={cx('group-footer')}>
            <AppLink className={cx('group-link create-projection')} to="/projections/new">
              <Icon name="plus" size={14} />
              {' Create a new projection '}
            </AppLink>
          </p>
        </>
      );
    case 'following':
      return (
        <>
          {page.followed.length === 0 ? (
            <p className={cx('group-empty')}>You&apos;re not following any projections yet.</p>
          ) : (
            <ul className={cx('rows')}>
              {page.followed.map((board) => (
                <FollowedRow key={board.id} page={page} board={board} />
              ))}
            </ul>
          )}
          <ShareImport onFollowed={(projection) => page.onFollowed(projection.id)} />
        </>
      );
    default:
      // Side by side the two presets are peers: in a vertical list the AI projection read as a
      // footnote under last season's stats, which is the wrong shape for the one we mean to sell.
      // Its badge is the one thing on the page that is selling anything.
      return page.availablePresets.length === 0 ? (
        <p className={cx('group-empty')}>No presets available right now.</p>
      ) : (
        <ul className={cx('rows')}>
          {page.availablePresets.map((preset) => (
            <PresetRow key={preset.id} page={page} preset={preset} />
          ))}
        </ul>
      );
  }
}

/**
 * The spinner only while there is no list on screen to keep: the first load, and a Try again
 * after a failed one. A reload over a list (a rename, a follow) keeps the page as it is and swaps
 * the list in when it lands.
 */
function Body({ page }: { readonly page: DraftStartModel }) {
  if (page.showsSpinner) {
    return <LoadingIndicator />;
  }
  if (page.hasLoadError) {
    return (
      <ErrorState
        title="Couldn't load your draft sources"
        error={page.loadError}
        onRetry={page.retry}
      />
    );
  }
  return (
    <>
      {/* The drafts, then what a new one would be drafted against. A board in the list
          below is not "not started yet", it is simply somewhere to start another. */}
      {page.drafts.length > 0 && (
        <section className={cx('section')} aria-labelledby="drafts-title">
          <h2 className={cx('section-title')} id="drafts-title">
            Your drafts
          </h2>
          <ul className={cx('drafts')}>
            {page.drafts.map((draft) => (
              <DraftCard key={draft.id} page={page} draft={draft} />
            ))}
          </ul>
        </section>
      )}

      <section className={cx('section')} aria-labelledby="start-title">
        <h2 className={cx('section-title')} id="start-title">
          Start a new draft
        </h2>

        {/* One choice, made in steps: the kind of source, then the one to use, then Start.
            Each segment carries its count, so the two kinds not open are accounted for. */}
        <div className={cx('kinds')}>
          <h3 className={cx('step-title')} id="kinds-label">
            What do you want to draft against?
          </h3>
          <div className={cx('segmented')} role="group" aria-labelledby="kinds-label">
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
        </div>

        {/* The choices of the open kind: every one the same card, with the same radio, icon
            and outline, whichever segment it came from. */}
        <fieldset className={cx('panel')}>
          <legend className={cx('visually-hidden')}>Which one</legend>
          <Choices page={page} />
        </fieldset>

        {/* The page's one primary action, and it follows what is picked: over a locked
            preset, a link to the Premium page rather than a button that can only refuse. */}
        <div className={cx('start-row')}>
          {page.selectionLocked ? (
            <AppLink to="/premium" className={cx('btn btn-primary start')}>
              Unlock with Premium
            </AppLink>
          ) : (
            <button
              type="button"
              className={cx('btn btn-primary start')}
              disabled={!page.selection}
              onClick={page.start}
            >
              Start draft
            </button>
          )}
        </div>
      </section>
    </>
  );
}

export function DraftStartView({ page }: { readonly page: DraftStartModel }) {
  return (
    <app-draft-start>
      <div className={cx('draft-start')}>
        <div className={cx('page-header')}>
          <h1>Draft Mode</h1>
        </div>

        <Body page={page} />
      </div>
    </app-draft-start>
  );
}
