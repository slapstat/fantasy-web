import { useCallback } from 'react';
import { useLocation } from 'react-router';
import { authGuard } from '../../session/guards';
import { useBoundValue } from '../../shared/bound-value';
import { moduleClasses } from '../../shared/class-names';
import { Icon } from '../../shared/icon/icon';
import { AppLink } from '../../shared/link/app-link';
import { routerHref } from '../../shared/link/router-href';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { SyncWarningDialog } from '../../shared/sync-warning-dialog/sync-warning-dialog';
import { Tooltip } from '../../shared/tooltip/tooltip';
import type { Route } from './+types/draft-mode';
import { DraftAvailablePanel } from './draft-available-panel/draft-available-panel';
import type { DraftModePage } from './draft-mode-page';
import styles from './draft-mode.module.css';
import { DraftPicksPanel } from './draft-picks-panel/draft-picks-panel';
import { DraftRosterPanel } from './draft-roster-panel/draft-roster-panel';
import { DraftSetup, type DraftSetupHandle } from './draft-setup/draft-setup';
import { DraftPlayerLookupContext } from './player-lookup';
import { useDraftMode } from './use-draft-mode';

const cx = moduleClasses(styles);

/** Angular's `authGuard` on each of Draft Mode's three addresses (`session/guards.ts`). */
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  return authGuard(request);
}

/**
 * Draft Mode, at its three addresses (`/draft/new/preset/:preset`, `/draft/new/board/:board`,
 * `/drafts/:id`), which share this one page as they share Angular's `DraftModeComponent`: the
 * routes are its children (`draft-mode-address.tsx`, which draw nothing), so React Router's
 * manifest lists this module's imports once. Angular makes a new component when a navigation
 * moves the page to another of the three addresses (a created draft moving to its own), and so
 * does this, by the address. It also makes a new page between two addresses of one route (Back
 * from one draft to another), where Angular keeps the component and goes on showing the first
 * draft; nothing on the page links one draft to another, so only the history gets there.
 */
export default function DraftMode() {
  const { pathname } = useLocation();
  return <DraftModeVisit key={pathname} />;
}

function DraftModeVisit() {
  return <DraftModeView page={useDraftMode()} />;
}

/** The page's name, typed over: Angular's `#renameInput`, focused as it appears. */
function RenameInput({ page }: { readonly page: DraftModePage }) {
  const boundRef = useBoundValue<HTMLInputElement>(page.renameValue());
  // The heading is replaced by the input, so focus would otherwise be dropped on the body.
  const field = useCallback(
    (element: HTMLInputElement | null) => {
      boundRef.current = element;
      if (element) {
        element.value = page.renameValue();
        element.focus();
      }
    },
    // Once per input: the value is the binding's to keep from then on.
    [boundRef, page],
  );
  return (
    <input
      ref={field}
      className={cx('rename-input')}
      type="text"
      maxLength={100}
      disabled={page.renameSaving()}
      onChange={(event) => page.onRenameInput(event.target.value)}
      onKeyDown={(event) => {
        if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) {
          return;
        }
        if (event.key === 'Enter') {
          page.saveRename();
        } else if (event.key === 'Escape') {
          page.cancelRename();
        }
      }}
      aria-label="Draft name"
    />
  );
}

/** Where the draft has got to, at the head of the board. */
function DraftProgress({ page }: { readonly page: DraftModePage }) {
  if (!page.boardReady()) {
    return 'Draft not set up yet';
  }
  if (page.finished() || page.isComplete()) {
    return 'Draft complete';
  }
  if (page.awaitingLeagueDraft()) {
    const firstPick = page.leagueFirstPick();
    return (
      <>
        Waiting for the Yahoo draft to start{' '}
        {firstPick !== null && (
          <span className={cx('you-tag')}>· your first pick is #{firstPick}</span>
        )}
      </>
    );
  }
  // No space before "· you": Angular's template drops the whitespace between the two blocks.
  return (
    <>
      {page.namesUpNextTeam() ? (
        <>
          Up next: <strong>{page.upNextTeam()?.name}</strong>
        </>
      ) : (
        <>
          Up next: <strong>pick #{page.pickNumber()}</strong>
        </>
      )}
      {page.isMyPick() && <span className={cx('you-tag')}>· you</span>}
    </>
  );
}

/** The power rankings of a finished draft, or Finish draft on one being drafted by hand. */
function FinishAction({ page }: { readonly page: DraftModePage }) {
  if (page.finished()) {
    const params = page.rankingsParams();
    return (
      params && (
        <AppLink
          className={cx('btn btn-primary btn-sm')}
          to={routerHref('/team-power-rankings', { query: params })}
        >
          Power Rankings
        </AppLink>
      )
    );
  }
  if (page.following()) {
    return null;
  }
  return (
    <button
      type="button"
      className={cx(
        'btn btn-sm',
        page.isComplete() && 'btn-primary',
        !page.isComplete() && 'btn-secondary',
      )}
      onClick={() => page.requestFinishDraft()}
    >
      Finish draft
    </button>
  );
}

/** The league's draft being read, or what stopped following it. */
function FollowStatus({ page }: { readonly page: DraftModePage }) {
  // Keyed apart, as Angular's `@if`/`@else if` makes each line anew rather than rewriting one.
  if (page.followLoading()) {
    return (
      <p key="loading" className={cx('follow-status')} role="status">
        <LoadingIndicator variant="inline" label="Loading the Yahoo draft" />
      </p>
    );
  }
  const notice = page.followNotice();
  if (!notice) {
    return null;
  }
  // Syncing is switched on in the settings, so what stopped it says where to go.
  return (
    <p key="notice" className={cx('follow-status follow-status--warn')} role="status">
      <Icon name="alert-triangle" size={14} />
      <span>{notice} Picks aren&apos;t syncing; turn it back on in Settings.</span>
    </p>
  );
}

/** The setup takes the focus as it opens over the board, which it shuts to the keyboard. */
function focusOnOpen(element: HTMLElement | null): void {
  element?.focus();
}

/**
 * Draft Mode's page as Angular's template draws it (`src/app/draft-mode/draft-mode.html`), from
 * the page model `useDraftMode` keeps.
 */
export function DraftModeView({ page }: { readonly page: DraftModePage }) {
  // The settings' handle, which the page's Escape asks first (`viewChild(DraftSetupComponent)`).
  const attachSetup = useCallback(
    (handle: DraftSetupHandle | null) => page.attachSetup(handle),
    [page],
  );
  if (!page.loaded()) {
    return (
      <app-draft-mode>
        <LoadingIndicator />
      </app-draft-mode>
    );
  }
  const setupShown = page.setupShown();
  const syncedFrom = page.syncedFrom();
  const saveStatus = page.saveStatus();
  const pendingSyncBreakLeague = page.pendingSyncBreak() !== null ? syncedFrom : null;
  const removalPreview = page.removalPreview();
  const league = page.leagueSettings();
  const pendingFollow = page.pendingFollow();
  const lookup = page.lookup();
  const firstPick = page.leagueFirstPick();

  return (
    <app-draft-mode>
      <DraftPlayerLookupContext value={lookup}>
        <div className={cx('draft-mode')}>
          <div className={cx('draft-header')} inert={setupShown}>
            <AppLink to={page.exitLink} className={cx('back-link')}>
              <Icon name="arrow-left" size={14} />
              Exit Draft Mode
            </AppLink>
            <div className={cx('draft-title')}>
              {page.isRenaming() ? (
                <>
                  <div className={cx('rename-row')}>
                    <RenameInput page={page} />
                    <button
                      type="button"
                      className={cx('btn btn-primary btn-sm')}
                      disabled={page.renameSaving()}
                      onClick={() => page.saveRename()}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className={cx('btn btn-secondary btn-sm')}
                      disabled={page.renameSaving()}
                      onClick={() => page.cancelRename()}
                    >
                      Cancel
                    </button>
                  </div>
                  {page.renameError() && <p className={cx('rename-error')}>{page.renameError()}</p>}
                </>
              ) : (
                <h1>
                  <Tooltip text="Rename draft">
                    <button
                      type="button"
                      className={cx('rename-trigger')}
                      aria-label="Rename draft"
                      onClick={() => page.startRename()}
                    >
                      {page.draftName()}
                      <span className={cx('rename-icon')} aria-hidden="true">
                        <Icon name="pencil" />
                      </span>
                    </button>
                  </Tooltip>
                </h1>
              )}
              <span className={cx('draft-tag')}>Draft Mode</span>
              {page.finished() && <span className={cx('draft-tag draft-tag--done')}>Finished</span>}
              {syncedFrom && (
                <span className={cx('draft-tag draft-tag--source')}>
                  <span className={cx('sync-dot')} aria-hidden="true"></span>
                  <span>
                    Synced from {syncedFrom.platform} · {syncedFrom.name}
                  </span>
                </span>
              )}
              {saveStatus === 'saving' && (
                <span className={cx('save-status')}>
                  <LoadingIndicator variant="inline" label="Saving" />
                </span>
              )}
              {saveStatus === 'saved' && <span className={cx('save-status')}>Saved</span>}
              {saveStatus === 'error' && (
                <span className={cx('save-status save-status--error')}>
                  Couldn&apos;t save. Your changes are still unsaved.
                </span>
              )}
            </div>
          </div>

          {page.phase() === 'setup' && page.startingFromLeague() ? (
            <LoadingIndicator label="Loading your league's draft" />
          ) : (
            <>
              {/* The board is drawn under the setup as well, so a draft opens on what it is played
                  against; while the setup covers it, it is out of reach of the keyboard and
                  readers. */}
              <div className={cx('draft-board')} inert={setupShown}>
                <div className={cx('draft-toolbar')}>
                  <span className={cx('draft-progress')}>
                    <DraftProgress page={page} />
                  </span>
                  <span className={cx('toolbar-actions')}>
                    <button
                      type="button"
                      className={cx('btn btn-secondary btn-sm')}
                      disabled={!page.canUndo()}
                      onClick={() => page.undoLast()}
                    >
                      Undo last pick
                    </button>
                    <button
                      type="button"
                      className={cx('btn btn-secondary btn-sm')}
                      onClick={() => page.editTeams()}
                    >
                      Settings
                    </button>
                    <FinishAction page={page} />
                  </span>
                </div>

                <FollowStatus page={page} />

                {page.following() && (
                  <p className={cx('follow-status')} role="status">
                    <span className={cx('follow-live-line')}>
                      <span className={cx('follow-live')} aria-hidden="true"></span>Live from{' '}
                      <strong>{page.followedLeague()?.name}</strong> on Yahoo ·{' '}
                      {page.teams().length} teams ·{' '}
                      {firstPick !== null && <>draft position {firstPick} · </>}
                      {page.picks().length} of {page.totalPicks()} picks
                    </span>
                  </p>
                )}

                <div className={cx('draft-layout')}>
                  <DraftRosterPanel
                    roster={page.roster()}
                    draftedCount={page.draftedCount()}
                    totalSlots={page.totalSlots()}
                  />

                  <DraftAvailablePanel
                    editingInfo={page.editingInfo()}
                    searchTerm={page.searchTerm()}
                    positionFilters={page.positionFilters}
                    selectedPositions={page.selectedPositions()}
                    showStats={page.showStats()}
                    pageSizeOptions={page.pageSizeOptions}
                    pageSize={page.pageSize()}
                    scoreHeading={page.scoreHeading()}
                    visibleAvailable={page.visibleAvailable()}
                    boardRanks={page.boardRanks()}
                    availableCount={page.available().length}
                    hasMore={page.hasMoreAvailable()}
                    isMyPick={page.isMyPick()}
                    isComplete={page.isComplete()}
                    locked={page.following()}
                    scoringType={page.scoringType()}
                    statColumns={page.statColumns()}
                    tierBadges={page.tierBadges()}
                    tierStrip={page.tierStrip()}
                    onSearchChange={(term) => page.searchTerm.set(term)}
                    onPositionFilterToggle={(filter) => page.togglePositionFilter(filter)}
                    onStatsToggle={(on) => page.showStats.set(on)}
                    onPageSizeChange={(size) => page.pageSize.set(size)}
                    onShowMore={() => page.showMore()}
                    onDraft={(playerId) => page.draftCurrent(playerId)}
                    onReplace={(playerId) => page.replacePick(playerId)}
                    onCancelEdit={() => page.cancelEditPick()}
                  />

                  <DraftPicksPanel
                    pickRounds={page.pickRounds()}
                    editingPick={page.editingPick()}
                    picksCount={page.picks().length}
                    locked={page.following()}
                    onStartEdit={(overall) => page.startEditPick(overall)}
                    onRequestRemove={(overall) => page.requestRemovePick(overall)}
                  />
                </div>

                {page.confirmingFinish() && (
                  <div className={cx('modal-overlay')}>
                    <div className={cx('modal')} role="dialog" aria-modal="true">
                      <h2 className={cx('modal-title')}>Finish the draft?</h2>
                      <p className={cx('modal-text')}>
                        {!page.isComplete() && (
                          <>
                            {page.picks().length} of {page.totalPicks()} picks made.{' '}
                          </>
                        )}
                        You can still change picks afterwards.
                      </p>
                      <div className={cx('modal-actions')}>
                        <button
                          type="button"
                          className={cx('btn btn-secondary')}
                          onClick={() => page.cancelFinish()}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className={cx('btn btn-primary')}
                          onClick={() => page.finishDraft()}
                        >
                          Finish draft
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {pendingSyncBreakLeague && (
                  <SyncWarningDialog
                    leagueName={pendingSyncBreakLeague.name}
                    subject="draft"
                    change="a pick"
                    cancelLabel="Leave the pick and stay in sync"
                    confirmLabel="Change the pick"
                    onConfirm={() => page.confirmSyncBreak()}
                    onCancelled={() => page.cancelSyncBreak()}
                  />
                )}

                {removalPreview && (
                  <div className={cx('modal-overlay')}>
                    <div className={cx('modal')} role="dialog" aria-modal="true">
                      <h2 className={cx('modal-title')}>Remove pick #{removalPreview.overall}?</h2>
                      <p className={cx('modal-text')}>
                        Removing <strong>{lookup.name(removalPreview.playerId)}</strong> will affect
                        the following picks:
                      </p>
                      <div className={cx('modal-changes')}>
                        {removalPreview.changes.map((change) => (
                          <div
                            key={change.oldOverall}
                            className={cx(
                              'change-row',
                              change.teamChanged && 'team-changed',
                              change.affectsMine && 'affects-mine',
                            )}
                          >
                            <span className={cx('change-player')}>
                              {lookup.name(change.playerId)}
                            </span>
                            <span className={cx('change-move')}>
                              #{change.oldOverall} {change.oldTeamName}{' '}
                              <Icon name="arrow-right" size={14} className={cx('change-arrow')} />
                              <span className={cx('sr-only')}>to</span> #{change.newOverall}{' '}
                              {change.newTeamName}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className={cx('modal-actions')}>
                        <button
                          type="button"
                          className={cx('btn btn-secondary')}
                          onClick={() => page.cancelRemovePick()}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className={cx('btn btn-remove')}
                          onClick={() => page.confirmRemovePick()}
                        >
                          Remove pick
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {setupShown && league && (
                <div className={cx('modal-overlay setup-overlay')}>
                  <div
                    ref={focusOnOpen}
                    className={cx('modal setup-modal')}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="draft-setup-title"
                    tabIndex={-1}
                  >
                    <DraftSetup
                      ref={attachSetup}
                      initial={page.draft()}
                      positionKnown={!page.seatUnknown()}
                      league={league}
                      syncAvailable={page.syncAvailable()}
                      following={page.following()}
                      syncCheck={page.setupCheck()}
                      openImport={page.backFromYahoo()}
                      draftName={page.draftId() === null ? page.draftName() : null}
                      boardSyncedFrom={syncedFrom}
                      onConfirmed={(result) => page.onSetupConfirmed(result)}
                      onCancelled={() => page.cancelSetup()}
                      onSyncCheckRequested={(followed) => page.checkSetupSync(followed)}
                    />
                  </div>
                </div>
              )}
            </>
          )}

          {/* Opens from the settings as well as the board: syncing is switched on in the
              settings. */}
          {pendingFollow && (
            <div className={cx('modal-overlay')}>
              <div className={cx('modal')} role="dialog" aria-modal="true">
                <h2 className={cx('modal-title')}>Replace your picks with the Yahoo draft?</h2>
                <p className={cx('modal-text')}>
                  {page.pendingFollowKeepsTeams() ? (
                    <>
                      Your {page.picks().length} picks here are replaced by the{' '}
                      {pendingFollow.picks.length} picks made on Yahoo.
                    </>
                  ) : (
                    <>
                      Your {page.picks().length} picks and teams here are replaced by the
                      league&apos;s {pendingFollow.teams.length} teams and the{' '}
                      {pendingFollow.picks.length} picks made on Yahoo.
                    </>
                  )}
                </p>
                <div className={cx('modal-actions')}>
                  <button
                    type="button"
                    className={cx('btn btn-secondary')}
                    onClick={() => page.cancelFollow()}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={cx('btn btn-primary')}
                    onClick={() => page.confirmFollow()}
                  >
                    Sync picks
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </DraftPlayerLookupContext>
    </app-draft-mode>
  );
}
