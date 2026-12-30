import { TriangleAlert } from 'lucide-react';
import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { AvatarCrop } from '../../../src/app/models/avatar-crop';
import {
  USERNAME_MAX_LENGTH,
  USERNAME_PATTERN,
  USERNAME_RULE,
} from '../../../src/app/models/username';
import {
  ACCEPTED_AVATAR_ACCEPT,
  isAcceptedAvatarType,
  prepareAvatarImage,
  UnreadableImageError,
  UnsupportedImageTypeError,
} from '../../../src/app/services/avatar-image';
import { account, signOutEverywhere } from '../../app-services';
import {
  FAILURE_ON_OUR_SIDE_MESSAGE,
  HttpError,
  isFailureOnOurSide,
  messageForError,
} from '../../http/http-error';
import { authGuard } from '../../session/guards';
import { useAlive } from '../../shared/alive';
import { deferredModule } from '../../shared/defer';
import { Avatar, AvatarFallback, AvatarImage } from '~/components/ui/avatar';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Card, CardContent, CardHeader } from '~/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '~/components/ui/empty';
import { Field, FieldError, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Skeleton } from '~/components/ui/skeleton';
import { Spinner } from '~/components/ui/spinner';
import { initialsOf } from '../../shared/player-headshot/initials';
import '../../styles.css';
import { useValue } from '../../store';
import type { Route } from './+types/profile';

/** Loaded once the page is drawn: it weighs more than the page, and few visits open it. */
const useCropDialog = deferredModule(() => import('./avatar-crop-dialog'));

/** Angular's `authGuard`, before the page's chunk loads (`session/guards.ts`). */
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  return authGuard(request);
}

const UNSUPPORTED_FORMAT = 'Unsupported file format. Use a PNG, JPEG, or WebP image.';
const UNREADABLE_FILE = 'That file could not be read as an image. Use a PNG or JPEG.';

/**
 * The formats we take are no longer written under the button, so a file we cannot use has to
 * say so itself — the message names them where the hint used to.
 */
function messageForAvatarError(error: unknown): string {
  if (error instanceof UnsupportedImageTypeError) {
    return UNSUPPORTED_FORMAT;
  }
  if (error instanceof UnreadableImageError) {
    return UNREADABLE_FILE;
  }
  return messageForError(error, "Couldn't save your picture.");
}

/**
 * The account as the app shows it: the picture in the header and the public name.
 */
export default function Profile() {
  const alive = useAlive();
  const { hash } = useLocation();
  const avatarUrl = useValue(account.snapshot).avatarUrl;

  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadFailure, setLoadFailure] = useState<unknown>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState<string | null>(null);
  const [usernameInput, setUsernameInput] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  /** The picked file, while the user is placing the square that becomes the picture on it. */
  const [pendingPicture, setPendingPicture] = useState<File | null>(null);
  const [isSigningOutEverywhere, setIsSigningOutEverywhere] = useState(false);
  const [signOutEverywhereError, setSignOutEverywhereError] = useState<string | null>(null);
  /** Set on the first blur, so the rule is not thrown at a name still being typed. */
  const [usernameWasLeft, setUsernameWasLeft] = useState(false);

  const cropDialog = useCropDialog();
  const avatarFile = useRef<HTMLInputElement>(null);
  const usernameField = useRef<HTMLInputElement>(null);
  const focusedUsername = useRef(false);

  const displayName = username ?? email;
  const candidate = usernameInput.trim();
  const canSave = USERNAME_PATTERN.test(candidate) && candidate !== username;
  /**
   * Only ever shown for a name that has been typed and left: an empty field is a name not filled
   * in yet, not a wrong one, and it already has nothing to save.
   */
  const usernameRuleBroken =
    usernameWasLeft && candidate.length > 0 && !USERNAME_PATTERN.test(candidate);

  /** Reads the account; the page starts out loading, and `load` puts it back to that first. */
  const fetchAccount = useCallback(() => {
    account.load().then(
      (loaded) => {
        if (!alive.current) {
          return;
        }
        setEmail(loaded.email);
        setUsername(loaded.username ?? null);
        setUsernameInput(loaded.username ?? '');
        setIsLoading(false);
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setIsLoading(false);
        setLoadFailure(error);
        setLoadFailed(true);
      },
    );
  }, [alive]);

  // Angular's ngOnInit.
  useEffect(() => {
    fetchAccount();
  }, [fetchAccount]);

  /** Try again, from the error state. */
  const load = () => {
    setIsLoading(true);
    setLoadFailed(false);
    fetchAccount();
  };

  /**
   * The account menu links here to say a name has not been set yet, and lands on #username. The
   * field it means only exists once the account has loaded, so the fragment cannot just be
   * scrolled to on arrival: it is honoured when the field appears, and only the first time, so a
   * later render (a picture saved, say) does not pull the caret back.
   */
  const fieldShown = !isLoading && !loadFailed;
  useEffect(() => {
    const field = usernameField.current;
    if (!fieldShown || !field || hash !== '#username' || focusedUsername.current) {
      return;
    }
    focusedUsername.current = true;
    field.focus();
  }, [fieldShown, hash]);

  const save = () => {
    setIsSaving(true);
    setErrorMessage(null);
    setJustSaved(false);
    account.setUsername(usernameInput.trim()).then(
      (saved) => {
        if (!alive.current) {
          return;
        }
        setUsername(saved.username ?? null);
        setIsSaving(false);
        setJustSaved(true);
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setIsSaving(false);
        setErrorMessage(
          error instanceof HttpError && error.status === 409
            ? 'That username is already taken. Choose another.'
            : messageForError(error, "Couldn't save your name."),
        );
      },
    );
  };

  /**
   * A picked file is not uploaded on the spot: it opens the crop dialog, and what that saves is
   * the square the user placed. The format is judged here rather than there, so a file no browser
   * will draw is named as such instead of opening a dialog on a picture that never appears.
   */
  const onAvatarPicked = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    // Cleared so picking the same file again after a failure fires another change event.
    input.value = '';
    if (!file) {
      return;
    }
    setAvatarError(null);
    if (!isAcceptedAvatarType(file)) {
      setAvatarError(UNSUPPORTED_FORMAT);
      return;
    }
    setPendingPicture(file);
    // In already, unless the load that came with the page failed: then this is the second try.
    void useCropDialog.load();
  };

  /** The dialog could not show the file, so it is not a picture whatever its type claimed. */
  const reportUnreadablePicture = () => {
    setPendingPicture(null);
    setAvatarError(UNREADABLE_FILE);
  };

  /**
   * Uploads the square the user placed. The dialog stays open while this runs and closes when it
   * lands: a failure that closed it would throw away the placing along with the error.
   */
  const savePicture = (crop: AvatarCrop) => {
    const file = pendingPicture;
    if (!file) {
      return;
    }
    setIsUploading(true);
    setAvatarError(null);
    prepareAvatarImage(file, crop)
      .then((image) => account.setAvatar(image))
      .then(
        () => {
          if (!alive.current) {
            return;
          }
          setIsUploading(false);
          setPendingPicture(null);
        },
        (error: unknown) => {
          if (!alive.current) {
            return;
          }
          setIsUploading(false);
          setAvatarError(messageForAvatarError(error));
        },
      );
  };

  const removeAvatar = () => {
    setIsUploading(true);
    setAvatarError(null);
    account.removeAvatar().then(
      () => {
        if (alive.current) {
          setIsUploading(false);
        }
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setIsUploading(false);
        setAvatarError(messageForError(error, "Couldn't remove your picture."));
      },
    );
  };

  const onSignOutEverywhere = () => {
    setIsSigningOutEverywhere(true);
    setSignOutEverywhereError(null);
    signOutEverywhere().catch((error: unknown) => {
      if (!alive.current) {
        return;
      }
      setIsSigningOutEverywhere(false);
      setSignOutEverywhereError(
        messageForError(error, "Couldn't sign you out everywhere. You're still signed in."),
      );
    });
  };

  const pictureLabel = avatarUrl ? 'Change picture' : 'Upload picture';

  return (
    <div data-ds className="flex shrink-0 grow flex-col">
      <div className="mx-auto flex w-full max-w-160 flex-col gap-4 px-4 py-6">
        {isLoading && <ProfileSkeleton />}
        {!isLoading && loadFailed && (
          <Empty role="alert">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TriangleAlert />
              </EmptyMedia>
              <EmptyTitle>Couldn't load your profile</EmptyTitle>
              <EmptyDescription>
                {isFailureOnOurSide(loadFailure)
                  ? FAILURE_ON_OUR_SIDE_MESSAGE
                  : 'Check your connection and try again.'}
              </EmptyDescription>
            </EmptyHeader>
            <Button variant="outline" onClick={load}>
              Try again
            </Button>
          </Empty>
        )}
        {!isLoading && !loadFailed && (
          <>
            <h1 className="type-headline">Profile</h1>

            <Card>
              <CardHeader>
                <h2 className="type-title">Profile picture</h2>
                <p className="text-sm text-muted-foreground">
                  Your picture is shown when you share a projection.
                </p>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-4">
                  {/* Large enough to judge the crop by; the header draws the same picture at a
                      quarter of this. */}
                  <Avatar size="xl">
                    <AvatarImage src={avatarUrl ?? undefined} alt={displayName} />
                    <AvatarFallback aria-hidden="true">{initialsOf(displayName)}</AvatarFallback>
                  </Avatar>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      ref={avatarFile}
                      type="file"
                      accept={ACCEPTED_AVATAR_ACCEPT}
                      hidden
                      onChange={onAvatarPicked}
                    />
                    <Button
                      variant="outline"
                      disabled={isUploading}
                      onClick={() => avatarFile.current?.click()}
                    >
                      {isUploading ? (
                        <>
                          <Spinner data-icon="inline-start" aria-hidden="true" />
                          Saving
                        </>
                      ) : (
                        pictureLabel
                      )}
                    </Button>
                    {avatarUrl && (
                      <Button
                        variant="destructive-outline"
                        disabled={isUploading}
                        onClick={removeAvatar}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>

                {/* While the dialog is open it carries the message itself, beside the button that
                    failed. */}
                {avatarError && !pendingPicture && <FieldError>{avatarError}</FieldError>}

                {pendingPicture && cropDialog && (
                  <cropDialog.AvatarCropDialog
                    file={pendingPicture}
                    saving={isUploading}
                    saveError={avatarError}
                    onClosed={() => setPendingPicture(null)}
                    onUnreadable={reportUnreadablePicture}
                    onConfirmed={savePicture}
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="type-title">Username</h2>
                <p className="text-sm text-muted-foreground">
                  Your username is shown when you share a projection.
                </p>
              </CardHeader>
              <CardContent>
                {/* The card's heading already says "Username" to anyone who can see it; the label
                    is kept for the screen reader, which reaches the field without having read the
                    heading. */}
                <Field data-invalid={usernameRuleBroken || undefined}>
                  <FieldLabel className="sr-only" htmlFor="profile-username">
                    Username
                  </FieldLabel>
                  <Input
                    ref={usernameField}
                    id="profile-username"
                    type="text"
                    autoComplete="username"
                    maxLength={USERNAME_MAX_LENGTH}
                    placeholder="e.g. beerleaguehero"
                    value={usernameInput}
                    onChange={(event) => setUsernameInput(event.target.value)}
                    onBlur={() => setUsernameWasLeft(true)}
                    aria-invalid={usernameRuleBroken ? 'true' : undefined}
                    aria-describedby={usernameRuleBroken ? 'profile-username-error' : undefined}
                  />
                  {usernameRuleBroken && (
                    <FieldError id="profile-username-error">{USERNAME_RULE}</FieldError>
                  )}
                </Field>

                <div className="flex items-center gap-3">
                  <Button disabled={isSaving || !canSave} onClick={save}>
                    {isSaving ? (
                      <>
                        <Spinner data-icon="inline-start" aria-hidden="true" />
                        Saving
                      </>
                    ) : (
                      'Save'
                    )}
                  </Button>
                  {justSaved && <Badge variant="success">Saved</Badge>}
                </div>

                {errorMessage && <FieldError>{errorMessage}</FieldError>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="type-title">Sign out everywhere</h2>
                <p className="text-sm text-muted-foreground">
                  Signs you out on every device. Other devices lose access within 15 minutes.
                </p>
              </CardHeader>
              <CardContent>
                <Button
                  variant="outline"
                  className="self-start"
                  disabled={isSigningOutEverywhere}
                  onClick={onSignOutEverywhere}
                >
                  {isSigningOutEverywhere ? (
                    <>
                      <Spinner data-icon="inline-start" aria-hidden="true" />
                      Signing out
                    </>
                  ) : (
                    'Sign out everywhere'
                  )}
                </Button>

                {signOutEverywhereError && <FieldError>{signOutEverywhereError}</FieldError>}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

/** The page's three cards, before the account has loaded. */
function ProfileSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-4">
      <Skeleton className="h-10 w-32" />
      <Skeleton className="h-52" />
      <Skeleton className="h-48" />
      <Skeleton className="h-36" />
    </div>
  );
}
