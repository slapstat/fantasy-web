import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import type { LeagueSummary } from '../../src/app/api/models/league-summary';
import { leaveFor } from '../../src/app/shared/leave-for';
import { yahooRefusalMessage } from '../http/yahoo-refused';
import { rememberReturn } from '../leagues/connect-return';
import { yahooConnection, yahooLeagues, startYahooConnect } from '../leagues/league-api';
import { leagueChoice } from '../leagues/league-choice';
import { createStore, useValue } from '../store';
import { routerUrl } from './link/router-href';

/**
 * Picking one of the user's own Yahoo leagues: Angular's `YahooLeaguePicker`, whose comment says
 * why every screen that asks for a league asks it here. Connect the account if it isn't, load the
 * leagues, hold the chosen one; what happens to the chosen league stays the screen's.
 *
 * As Angular's it is the screen's own, not the app's: a screen puts a `YahooLeaguePickerProvider`
 * around what reads it, so the connection is checked again when a screen opens. The league itself
 * is shared through `leagueChoice`, so a screen opens on the one last chosen anywhere, and a league
 * picked here is the one the next screen opens on. Answers that land after the screen has gone are
 * dropped, as `takeUntilDestroyed` drops them (the request itself runs on).
 */
export interface YahooLeaguePicker {
  /** Whether the account is connected to Yahoo; null while that is still being asked. */
  readonly connected: boolean | null;
  readonly connecting: boolean;
  readonly leagues: readonly LeagueSummary[];
  readonly loadingLeagues: boolean;
  readonly selectedKey: string | null;
  readonly setSelectedKey: (key: string | null) => void;
  /** What went wrong, in the reader's terms. Writable: a screen's own failures show up here too. */
  readonly error: string | null;
  readonly setError: (error: string | null) => void;
  /**
   * Checks the connection and, when there is one, opens on the remembered league and loads the
   * leagues behind it. Angular's comment says why only once the account is connected.
   *
   * @param openOnRemembered whether to start on the Yahoo league last chosen anywhere. A screen
   *     that already knows what it means (a link naming a draft) says no.
   */
  readonly start: (openOnRemembered?: boolean) => void;
  /**
   * Sends the user to Yahoo's consent. It leaves the app, so the page they are on is remembered,
   * as Angular's router writes it: the claim on the way back lands them on the page that asked.
   */
  readonly connect: () => void;
  /**
   * Takes the league a `<select>` changed to, clearing whatever the last one said went wrong, and
   * remembers it for the next screen. Going back to the placeholder is choosing no league.
   */
  readonly select: (event: { readonly target: EventTarget | null }) => void;
  /** The chosen league, for its name — the key alone is not something to show anybody. */
  readonly selectedLeague: () => LeagueSummary | undefined;
  readonly reloadLeagues: () => void;
}

/** One screen's picker: the values Angular holds in signals, and what it does with them. */
class PickerModel {
  readonly connected = createStore<boolean | null>(null);
  readonly connecting = createStore(false);
  readonly leagues = createStore<readonly LeagueSummary[]>([]);
  readonly loadingLeagues = createStore(false);
  readonly selectedKey = createStore<string | null>(null);
  readonly error = createStore<string | null>(null);
  /** Whether the screen is still there; its answers are dropped once it is not. */
  private alive = true;

  /** For the provider's effect: the screen is there until the returned function says otherwise. */
  readonly attach = (): (() => void) => {
    this.alive = true;
    return () => {
      this.alive = false;
    };
  };

  readonly start = (openOnRemembered = true): void => {
    this.selectedKey.set(null);
    yahooConnection().then(
      (status) => {
        if (!this.alive) {
          return;
        }
        this.connected.set(status.connected);
        if (status.connected) {
          this.selectedKey.set(
            openOnRemembered ? (leagueChoice.on('YAHOO')?.leagueId ?? null) : null,
          );
          this.loadLeagues();
        }
      },
      () => {
        if (this.alive) {
          this.connected.set(false);
        }
      },
    );
  };

  readonly connect = (currentUrl: string): void => {
    this.connecting.set(true);
    this.error.set(null);
    rememberReturn(currentUrl);
    startYahooConnect().then(
      (response) => {
        if (this.alive) {
          leaveFor(response.authorizeUrl, () => this.connecting.set(false));
        }
      },
      () => {
        if (this.alive) {
          this.connecting.set(false);
          this.error.set("Couldn't start the Yahoo connection.");
        }
      },
    );
  };

  readonly select = (event: { readonly target: EventTarget | null }): void => {
    const key = (event.target as HTMLSelectElement).value || null;
    this.selectedKey.set(key);
    this.error.set(null);
    const league = this.selectedLeague();
    if (league) {
      leagueChoice.choose({ platform: 'YAHOO', leagueId: league.leagueKey, name: league.name });
    } else if (!key) {
      leagueChoice.forget();
    }
  };

  readonly selectedLeague = (): LeagueSummary | undefined => {
    const key = this.selectedKey.get();
    return key ? this.leagues.get().find((league) => league.leagueKey === key) : undefined;
  };

  readonly reloadLeagues = (): void => {
    this.error.set(null);
    this.loadLeagues();
  };

  private loadLeagues(): void {
    this.loadingLeagues.set(true);
    yahooLeagues().then(
      (response) => {
        if (!this.alive) {
          return;
        }
        this.leagues.set(response.leagues);
        this.dropUnlisted(response.leagues);
        // One league is not a choice; picking it for them saves a step without taking one.
        if (!this.selectedKey.get() && response.leagues.length === 1) {
          const only = response.leagues[0];
          this.selectedKey.set(only.leagueKey);
          if (!leagueChoice.league.get()) {
            leagueChoice.choose({ platform: 'YAHOO', leagueId: only.leagueKey, name: only.name });
          }
        }
        this.loadingLeagues.set(false);
      },
      (error: unknown) => {
        if (!this.alive) {
          return;
        }
        this.loadingLeagues.set(false);
        this.error.set(
          yahooRefusalMessage(error) !== null
            ? 'Yahoo refused access to your leagues.'
            : 'Could not load your Yahoo leagues.',
        );
      },
    );
  }

  /**
   * A remembered league the account no longer lists — last season's, or one the user has left —
   * is not one to open on, nor to open on next time.
   */
  private dropUnlisted(leagues: readonly LeagueSummary[]): void {
    const key = this.selectedKey.get();
    if (!key || leagues.some((league) => league.leagueKey === key)) {
      return;
    }
    this.selectedKey.set(null);
    if (leagueChoice.on('YAHOO')?.leagueId === key) {
      leagueChoice.forget();
    }
  }
}

const PickerContext = createContext<PickerModel | null>(null);

/** Gives the screen inside it a picker of its own: Angular's `providers: [YahooLeaguePicker]`. */
export function YahooLeaguePickerProvider({ children }: { readonly children: ReactNode }) {
  const [model] = useState(() => new PickerModel());
  useEffect(() => model.attach(), [model]);
  return <PickerContext value={model}>{children}</PickerContext>;
}

/** The screen's picker, from the `YahooLeaguePickerProvider` around it. */
export function useYahooLeaguePicker(): YahooLeaguePicker {
  const model = useContext(PickerContext);
  if (!model) {
    // Angular's injector refuses the same way: the picker is provided per screen, never by root.
    throw new Error('useYahooLeaguePicker needs a YahooLeaguePickerProvider around it.');
  }
  const location = useLocation();
  const connected = useValue(model.connected);
  const connecting = useValue(model.connecting);
  const leagues = useValue(model.leagues);
  const loadingLeagues = useValue(model.loadingLeagues);
  const selectedKey = useValue(model.selectedKey);
  const error = useValue(model.error);
  return {
    connected,
    connecting,
    leagues,
    loadingLeagues,
    selectedKey,
    setSelectedKey: model.selectedKey.set,
    error,
    setError: model.error.set,
    start: model.start,
    // Angular's `router.url`: the page's path, query and fragment as Angular's router writes them.
    connect: () =>
      model.connect(
        routerUrl(new URL(location.pathname + location.search, 'http://router.url'), location.hash),
      ),
    select: model.select,
    selectedLeague: model.selectedLeague,
    reloadLeagues: model.reloadLeagues,
  };
}
