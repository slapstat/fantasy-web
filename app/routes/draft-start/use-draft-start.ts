import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import { type Preset, presetById, PRESETS } from '../../../src/app/models/preset';
import {
  isFollowedBoard,
  isOwnBoard,
  SOURCE_KINDS,
  type SourceKind,
  type SourceKindOption,
} from '../../../src/app/models/source-kind';
import { useAiProjectionAccess } from '../../account/ai-projection-access';
import { HttpError } from '../../http/http-error';
import {
  deleteProjection,
  listAll,
  projectionKeys,
  renameProjection,
} from '../../projections/projection-api';
import { useRestOfSeason } from '../../projections/rest-of-season';
import { useAlive } from '../../shared/alive';
import { useLinkedState } from '../../shared/linked-state';
import { openPopovers } from '../../shared/popover/open-popovers';
import { notifications } from '../../shared/toast/notifications';

/**
 * The one thing the Start button will draft against. A preset is seeded on the server the
 * moment it is started; a board, the user's own or a copy of someone else's, already exists.
 */
export type DraftSource =
  | { readonly kind: 'preset'; readonly preset: Preset }
  | { readonly kind: 'board'; readonly id: string };

/** Everything the draft picker draws and every press it answers: Angular's component class. */
export interface DraftStartModel {
  /** Angular's `status() === 'loading' || (isLoading() && error())`: the spinner. */
  readonly showsSpinner: boolean;
  /** The failed read, while there is one and no spinner over it. */
  readonly loadError: unknown;
  readonly hasLoadError: boolean;

  readonly sourceKinds: readonly SourceKindOption[];
  readonly drafts: readonly ProjectionSummaryResponse[];
  readonly projections: readonly ProjectionSummaryResponse[];
  readonly followed: readonly ProjectionSummaryResponse[];
  readonly availablePresets: readonly Preset[];
  readonly sourceKind: SourceKind;
  readonly selection: DraftSource | null;
  readonly selectionLocked: boolean;

  readonly renameValue: string;
  readonly renameSaving: boolean;
  readonly renameError: string | null;

  readonly setSourceKind: (kind: SourceKind) => void;
  readonly draftLabel: (status: ProjectionSummaryResponse['draftStatus']) => string;
  readonly sourceLabel: (projection: ProjectionSummaryResponse) => string;
  readonly timingLabel: (draft: ProjectionSummaryResponse) => string;
  readonly showsPremiumBadge: (preset: Preset) => boolean;
  readonly isPresetLocked: (preset: Preset) => boolean;
  readonly kindCount: (kind: SourceKind) => number;
  readonly isPresetSelected: (preset: Preset) => boolean;
  readonly isBoardSelected: (id: string) => boolean;
  readonly selectPreset: (preset: Preset) => void;
  readonly selectBoard: (id: string) => void;
  readonly start: () => void;
  readonly canOpenBoard: (draft: ProjectionSummaryResponse) => boolean;
  readonly openBoard: (draft: ProjectionSummaryResponse) => void;
  readonly retry: () => void;
  readonly openDraft: (draft: ProjectionSummaryResponse) => void;
  readonly requestDiscard: (draft: ProjectionSummaryResponse) => void;
  readonly cancelDiscard: () => void;
  readonly isRenaming: (draft: ProjectionSummaryResponse) => boolean;
  readonly requestRename: (draft: ProjectionSummaryResponse) => void;
  readonly cancelRename: () => void;
  readonly onRenameInput: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly saveRename: (draft: ProjectionSummaryResponse) => void;
  readonly isConfirmingDiscard: (draft: ProjectionSummaryResponse) => boolean;
  readonly isDiscarding: (draft: ProjectionSummaryResponse) => boolean;
  readonly discardPrompt: (draft: ProjectionSummaryResponse) => string;
  readonly confirmDiscard: (draft: ProjectionSummaryResponse) => void;
  readonly onFollowed: (id: string) => void;
}

const NO_SOURCES: readonly ProjectionSummaryResponse[] = [];

/**
 * What the Start button drafts against, and what it was worked out from: Angular's `selection`
 * linked signal. `deps` is null after a pick by hand, which takes on what it is linked to as it
 * stands once the press has done everything it does (below).
 */
interface Picked {
  readonly deps: readonly unknown[] | null;
  readonly value: DraftSource | null;
}

/**
 * The draft picker (`/draft`): Angular's `DraftStartComponent`, whose comment says what the page
 * asks and in which order. The comments on its members say why each is as it is; this keeps
 * their names so the two can be read side by side.
 */
export function useDraftStart(): DraftStartModel {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const alive = useAlive();
  const aiAccess = useAiProjectionAccess();
  const restOfSeason = useRestOfSeason();

  const sourcesResource = useQuery({
    queryKey: projectionKeys.all,
    queryFn: listAll,
    // Read afresh on each visit, as the resource Angular's component made was.
    gcTime: 0,
    // Every read a new list, as an Angular resource's reload gives: the picked kind and row are
    // linked to the lists, and work themselves out again each time one is read.
    structuralSharing: false,
  });
  const sources = sourcesResource.data ?? NO_SOURCES;

  const [confirmingDiscard, setConfirmingDiscard] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null);
  const [renamingDraft, setRenamingDraft] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  // Angular's `presets` computed: worked out again only when one of the answers it reads moves.
  const { offeredPresets } = restOfSeason;
  const presets = useMemo(() => offeredPresets(PRESETS), [offeredPresets]);
  const availablePresets = presets;

  const drafts = useMemo(() => {
    const unfinishedFirst = (draft: ProjectionSummaryResponse) =>
      draft.draftStatus === 'in_progress' ? 0 : 1;
    return sources
      .filter((projection) => projection.kind === 'draft')
      .sort(
        (first, second) =>
          unfinishedFirst(first) - unfinishedFirst(second) ||
          second.updatedAt.localeCompare(first.updatedAt),
      );
  }, [sources]);
  const projections = useMemo(() => boardsMatching(sources, isOwnBoard), [sources]);
  const followed = useMemo(() => boardsMatching(sources, isFollowedBoard), [sources]);

  // A preset the link asked for, read once: it decides the kind the page opens on as well as the
  // row picked in it. A query parameter given twice is an array to Angular, and names no preset.
  const [linkedPreset] = useState(() => {
    const asked = new URLSearchParams(location.search).getAll('start');
    return presetById(asked.length === 1 ? asked[0] : null);
  });

  const defaultKind = openingKind(linkedPreset, projections, followed);

  const [sourceKind, setSourceKind] = useLinkedState<SourceKind>([defaultKind], () => defaultKind);

  const optionsSource = (kind: SourceKind): readonly unknown[] => {
    switch (kind) {
      case 'preset':
        return presets;
      case 'projection':
        return projections;
      case 'following':
        return followed;
    }
  };
  const optionsOf = (kind: SourceKind): readonly DraftSource[] => {
    switch (kind) {
      case 'preset':
        return presets.map((preset) => ({ kind: 'preset', preset }));
      case 'projection':
        return projections.map((projection) => ({ kind: 'board', id: projection.id }));
      case 'following':
        return followed.map((board) => ({ kind: 'board', id: board.id }));
    }
  };

  // Angular's `selection`. Its source read the kind and that kind's list only, so a list of
  // another kind moving leaves the pick alone. Not `useLinkedState`: a pick by hand there keeps
  // what it was linked to before the press, and the press that follows a board sets the kind
  // first, which a linked signal takes in before the pick and `useLinkedState` only after it.
  const selectionDeps = [sourceKind, optionsSource(sourceKind)];
  const [picked, setPicked] = useState<Picked>(() => ({
    deps: selectionDeps,
    value: firstOrKept(optionsOf(sourceKind), undefined),
  }));
  let selection = picked.value;
  if (picked.deps === null) {
    setPicked({ deps: selectionDeps, value: picked.value });
  } else if (!sameDeps(picked.deps, selectionDeps)) {
    selection = firstOrKept(optionsOf(sourceKind), picked.value);
    setPicked({ deps: selectionDeps, value: selection });
  }
  const pick = (value: DraftSource) => setPicked({ deps: null, value });

  // A preset a link asked for (`?start=model`, from the home page's AI projection card) is picked
  // once its row is there to pick, as Angular's effect does: not at once, since the AI preset is
  // offered only after the BFF has said it serves the model. Set while rendering, where Angular's
  // component effect runs before the template is checked, so the first row is never painted
  // picked in its place.
  const [linkPending, setLinkPending] = useState(linkedPreset !== null);
  if (linkPending && linkedPreset) {
    const offered = presets.find((preset) => preset.id === linkedPreset.id);
    if (offered) {
      setLinkPending(false);
      setSourceKind('preset');
      pick({ kind: 'preset', preset: offered });
    }
  }

  const sourceBoard = (draft: ProjectionSummaryResponse): ProjectionSummaryResponse | null => {
    const id = draft.sourceProjectionId;
    return id ? (sources.find((board) => board.id === id) ?? null) : null;
  };

  const draftSourceLabel = (draft: ProjectionSummaryResponse): string => {
    const source = draft.preset
      ? (presetById(draft.preset)?.name ?? null)
      : (sourceBoard(draft)?.name ?? null);
    if (source === null) {
      return draft.preset ? '' : 'Projection deleted';
    }
    return draft.name === source ? '' : `From ${source}`;
  };

  const isPresetLocked = (preset: Preset): boolean => !!preset.premium && aiAccess.locked;

  // Angular's `reload()`, which does nothing while a read is still out: the one under way stands,
  // rather than being dropped for a new one as TanStack's `refetch` would by default.
  const reload = () => void sourcesResource.refetch({ cancelRefetch: false });

  const cancelRename = () => {
    setRenamingDraft(null);
    setRenameError(null);
  };

  return {
    showsSpinner:
      sourcesResource.isPending || (sourcesResource.isFetching && sourcesResource.isError),
    hasLoadError: sourcesResource.isError,
    loadError: sourcesResource.error,

    sourceKinds: SOURCE_KINDS,
    drafts,
    projections,
    followed,
    availablePresets,
    sourceKind,
    selection,
    selectionLocked: selection?.kind === 'preset' && isPresetLocked(selection.preset),

    renameValue,
    renameSaving,
    renameError,

    setSourceKind,
    draftLabel: (status) => (status === 'finished' ? 'View draft' : 'Resume draft'),
    sourceLabel: (projection) => {
      if (projection.kind === 'draft') {
        return draftSourceLabel(projection);
      }
      if (projection.origin) {
        return `Following ${projection.origin.authorUsername}`;
      }
      return projection.kind === 'imported' ? 'From a spreadsheet' : 'Your projection';
    },
    timingLabel: (draft) => (draft.draftStatus === 'finished' ? 'finished' : 'last pick'),
    showsPremiumBadge: (preset) => !!preset.premium,
    isPresetLocked,
    kindCount: (kind) => optionsOf(kind).length,
    isPresetSelected: (preset) => selection?.kind === 'preset' && selection.preset.id === preset.id,
    isBoardSelected: (id) => selection?.kind === 'board' && selection.id === id,
    selectPreset: (preset) => pick({ kind: 'preset', preset }),
    selectBoard: (id) => pick({ kind: 'board', id }),
    start: () => {
      if (!selection) {
        return;
      }
      void navigate(
        selection.kind === 'preset'
          ? `/draft/new/preset/${encodeURIComponent(selection.preset.id)}`
          : `/draft/new/board/${encodeURIComponent(selection.id)}`,
      );
    },
    canOpenBoard: (draft) => sourceBoard(draft) !== null,
    openBoard: (draft) => {
      const board = sourceBoard(draft);
      if (board) {
        void navigate(`/projections/${encodeURIComponent(board.id)}`);
      }
    },
    retry: reload,
    openDraft: (draft) => void navigate(`/drafts/${encodeURIComponent(draft.id)}`),
    requestDiscard: (draft) => {
      openPopovers.closeAll();
      setConfirmingDiscard(draft.id);
    },
    cancelDiscard: () => setConfirmingDiscard(null),
    isRenaming: (draft) => renamingDraft === draft.id,
    requestRename: (draft) => {
      openPopovers.closeAll();
      setRenameValue(draft.name);
      setRenameError(null);
      setRenamingDraft(draft.id);
    },
    cancelRename,
    onRenameInput: (event) => setRenameValue(event.target.value),
    saveRename: (draft) => {
      const name = renameValue.trim();
      if (renameSaving) {
        return;
      }
      if (!name) {
        setRenameError('Name cannot be empty.');
        return;
      }
      if (name === draft.name) {
        cancelRename();
        return;
      }
      setRenameSaving(true);
      setRenameError(null);
      renameProjection(draft.id, name).then(
        () => {
          if (!alive.current) {
            return;
          }
          setRenameSaving(false);
          setRenamingDraft(null);
          reload();
        },
        (error: unknown) => {
          if (!alive.current) {
            return;
          }
          setRenameSaving(false);
          const conflict = error instanceof HttpError && error.status === 409;
          setRenameError(
            conflict ? 'You already have a draft with that name.' : "Couldn't rename the draft.",
          );
        },
      );
    },
    isConfirmingDiscard: (draft) => confirmingDiscard === draft.id,
    isDiscarding: (draft) => discarding === draft.id,
    discardPrompt: (draft) =>
      sourceBoard(draft)
        ? 'Discard this draft? The picks go, the projection stays.'
        : 'Discard this draft?',
    confirmDiscard: (draft) => {
      setConfirmingDiscard(null);
      setDiscarding(draft.id);
      deleteProjection(draft.id).then(
        () => {
          if (!alive.current) {
            return;
          }
          setDiscarding(null);
          // Angular's `resource.update`, which also drops a read still under way: the row is
          // taken out where it stands rather than the list read again.
          void queryClient.cancelQueries({ queryKey: projectionKeys.all });
          queryClient.setQueryData<ProjectionSummaryResponse[]>(projectionKeys.all, (listed) =>
            (listed ?? []).filter((source) => source.id !== draft.id),
          );
        },
        () => {
          if (!alive.current) {
            return;
          }
          setDiscarding(null);
          notifications.error("Couldn't discard the draft. Please try again.");
        },
      );
    },
    onFollowed: (id) => {
      // Checked before the list that will hold it has been read again: the pick is kept once its
      // row turns up in the reload, so it is what Start drafts against the moment it appears.
      setSourceKind('following');
      pick({ kind: 'board', id });
      reload();
    },
  };
}

/**
 * The kind the page opens on: the user's own boards if they have any, else the ones they follow,
 * else the presets, which need nothing prepared. A link naming a preset overrides all of it.
 */
function openingKind(
  linkedPreset: Preset | null,
  projections: readonly ProjectionSummaryResponse[],
  followed: readonly ProjectionSummaryResponse[],
): SourceKind {
  if (linkedPreset) {
    return 'preset';
  }
  if (projections.length > 0) {
    return 'projection';
  }
  return followed.length > 0 ? 'following' : 'preset';
}

function boardsMatching(
  sources: readonly ProjectionSummaryResponse[],
  belongsHere: (projection: ProjectionSummaryResponse) => boolean,
): ProjectionSummaryResponse[] {
  return sources
    .filter((projection) => projection.kind !== 'draft' && belongsHere(projection))
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

/** Angular's `selection` computation: the pick kept while its row is there, else the first. */
function firstOrKept(
  options: readonly DraftSource[],
  kept: DraftSource | null | undefined,
): DraftSource | null {
  if (kept && options.some((option) => sameSource(option, kept))) {
    return kept;
  }
  return options[0] ?? null;
}

function sameSource(first: DraftSource, second: DraftSource): boolean {
  if (first.kind === 'preset' && second.kind === 'preset') {
    return first.preset.id === second.preset.id;
  }
  return first.kind === 'board' && second.kind === 'board' && first.id === second.id;
}

function sameDeps(previous: readonly unknown[], next: readonly unknown[]): boolean {
  return previous.length === next.length && previous.every((dep, i) => Object.is(dep, next[i]));
}
