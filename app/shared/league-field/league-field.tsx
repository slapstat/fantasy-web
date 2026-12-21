import { type ReactNode, useLayoutEffect, useRef } from 'react';
import type { LeagueSummary } from '../../../src/app/api/models/league-summary';
import type { ChosenLeague } from '../../../src/app/services/league-choice';
import type { Platform } from '../../../src/app/shared/platform-tabs/platform';
import { buildFlags } from '../../features/build-flags';
import { moduleClasses } from '../class-names';
import { EspnLeagueSync, type EspnSyncResult } from '../league-sync/espn-league-sync';
import { useLinkedState } from '../linked-state';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { PlatformTabs } from '../platform-tabs/platform-tabs';
import { YahooMark } from '../yahoo-mark/yahoo-mark';
import { useYahooLeaguePicker } from '../yahoo-league-picker';
import styles from './league-field.module.css';

const cx = moduleClasses(styles);

/** The platforms the tabs offer, in order. */
const PLATFORMS: readonly Platform[] = ['yahoo', 'espn'];

export interface LeagueFieldProps {
  readonly platform: Platform;
  readonly onPlatformChange: (platform: Platform) => void;
  readonly espnLeague?: ChosenLeague | null;
  readonly onEspnLeagueChange?: (league: ChosenLeague | null) => void;
  /**
   * Stacked, the label over the tabs over the league, as a field among the planner's settings;
   * inline, all three on one line, as a choice on a title line (Player Scout). The ESPN card is
   * too much for a line and drops under it either way.
   */
  readonly layout?: 'stacked' | 'inline';
  /** A class the parent's template puts on the host element (Player Scout's `class="league"`). */
  readonly className?: string;
}

/**
 * The league a page reads its players from, picked the way Team Power Rankings picks one: Angular's
 * `<app-league-field>`, whose comment says why a Yahoo league is read the moment it is picked and
 * an ESPN id only once the card's button is pressed. Used by the Streamer Planner, Player Scout and
 * Start/Bench alike.
 *
 * The Yahoo league is the page's `YahooLeaguePickerProvider`'s, which the page starts. The open
 * tab and the ESPN league ESPN accepted are the page's too, as Angular's two `model()`s: the field
 * sets each itself (a tab clicked, a league read) and tells the page, only when it changed, as a
 * model's `set` does; a value the page passes since then is the field's again.
 */
export function LeagueField({
  platform: boundPlatform,
  onPlatformChange,
  espnLeague: boundEspnLeague = null,
  onEspnLeagueChange,
  layout = 'stacked',
  className,
}: LeagueFieldProps) {
  const picker = useYahooLeaguePicker();
  const [platform, setPlatform] = useLinkedState<Platform>([boundPlatform], () => boundPlatform);
  const [espnLeague, setEspnLeague] = useLinkedState<ChosenLeague | null>(
    [boundEspnLeague],
    () => boundEspnLeague,
  );

  /** Whether ESPN leagues are offered at all: where Team Power Rankings offers them. */
  const espnOffered = buildFlags.espnLeaguesEnabled;

  /** `[(selected)]="platform"`: the model is set, and says so, only when the tab is another. */
  function choosePlatform(chosen: Platform): void {
    if (chosen !== platform) {
      setPlatform(chosen);
      onPlatformChange(chosen);
    }
  }

  /** The ESPN league the card has just checked with ESPN, which the free agents now come from. */
  function readEspn(result: EspnSyncResult): void {
    const league: ChosenLeague = {
      platform: 'ESPN',
      leagueId: result.leagueId,
      name: result.leagueName ?? `ESPN league ${result.leagueId}`,
    };
    setEspnLeague(league);
    onEspnLeagueChange?.(league);
  }

  /** Angular's `@switch (picker.connected())`: checking, the way to connect, or the leagues' state. */
  function connection(): ReactNode {
    if (picker.connected === null) {
      return (
        <span className={cx('field-note')}>
          <LoadingIndicator variant="inline" label="Checking" />
        </span>
      );
    }
    if (picker.connected === false) {
      return (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={picker.connecting}
          onClick={() => picker.connect()}
        >
          <YahooMark />
          {picker.connecting ? (
            <LoadingIndicator variant="inline" label="Connecting" />
          ) : (
            'Connect Yahoo account'
          )}
        </button>
      );
    }
    if (picker.loadingLeagues) {
      return (
        <span className={cx('field-note')}>
          <LoadingIndicator variant="inline" label="Loading your leagues" />
        </span>
      );
    }
    if (picker.leagues.length === 0 && !picker.error) {
      return <span className={cx('field-note')}>No NHL leagues found.</span>;
    }
    return null;
  }

  return (
    <app-league-field
      className={cx(className, styles['host'], layout === 'inline' && 'league-field--inline')}
    >
      <div className={cx('league-field')}>
        <span className={cx('field-label')} id="planner-league-label">
          League
        </span>

        {espnOffered && (
          <PlatformTabs
            label="Fantasy platform to plan a league from"
            platforms={PLATFORMS}
            compact={layout === 'inline'}
            selected={platform}
            onSelectedChange={choosePlatform}
          />
        )}

        {platform === 'espn' ? (
          <EspnLeagueSync
            purpose="planner"
            lastLeagueId={espnLeague?.leagueId ?? null}
            onSynced={readEspn}
          />
        ) : (
          <>
            <div className={cx('field-row')}>
              {picker.leagues.length > 0 && (
                // No `value`: Angular binds `[selected]` on each option instead (`LeagueOption`).
                <select
                  className={cx('field-select', !picker.selectedKey && 'field-select--unset')}
                  aria-labelledby="planner-league-label"
                  onChange={picker.select}
                >
                  <option value="">Select a league…</option>
                  {picker.leagues.map((option) => (
                    <LeagueOption
                      key={option.leagueKey}
                      league={option}
                      selected={option.leagueKey === picker.selectedKey}
                    />
                  ))}
                </select>
              )}

              {connection()}
            </div>

            {picker.error ? (
              <p className={cx('field-error')} role="alert">
                {picker.error}
              </p>
            ) : null}
          </>
        )}
      </div>
    </app-league-field>
  );
}

/**
 * One league's option, with Angular's `[selected]="option.leagueKey === picker.selectedKey()"`:
 * written as the option is drawn, and after that only when its own answer changes, so the select
 * shows the chosen league on its first frame and again each time it is drawn afresh (back from the
 * ESPN tab). React takes no `selected` on an option, so the property is written here.
 */
function LeagueOption({
  league,
  selected,
}: {
  readonly league: LeagueSummary;
  readonly selected: boolean;
}) {
  const option = useRef<HTMLOptionElement>(null);
  useLayoutEffect(() => {
    if (option.current) {
      option.current.selected = selected;
    }
  }, [selected]);
  return (
    <option ref={option} value={league.leagueKey}>
      {league.name}
    </option>
  );
}
