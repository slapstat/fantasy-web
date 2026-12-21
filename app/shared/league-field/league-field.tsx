import { buildFlags } from '../../features/build-flags';
import type { ChosenLeague } from '../../leagues/league-choice';
import { moduleClasses } from '../class-names';
import { EspnLeagueSync, type EspnSyncResult } from '../league-sync/espn-league-sync';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { type Platform, PlatformTabs } from '../platform-tabs/platform-tabs';
import { YahooMark } from '../yahoo-mark/yahoo-mark';
import { useYahooLeaguePicker, type YahooLeaguePicker } from '../yahoo-league-picker';
import styles from './league-field.module.css';

const cx = moduleClasses(styles);

const PLATFORMS: readonly Platform[] = ['yahoo', 'espn'];

export interface LeagueFieldProps {
  /** Angular's `platform` model: the tab open, which the page owns (`[(platform)]`). */
  readonly platform: Platform;
  readonly onPlatformChange?: (platform: Platform) => void;
  /** Angular's `espnLeague` model: the ESPN league ESPN accepted, which the page owns. */
  readonly espnLeague?: ChosenLeague | null;
  readonly onEspnLeagueChange?: (league: ChosenLeague | null) => void;
  /**
   * Stacked, the label over the tabs over the league, as a field among the planner's settings;
   * inline, all three on one line, as a choice on a title line (Player Scout). The ESPN card is
   * too much for a line and drops under it either way.
   */
  readonly layout?: 'stacked' | 'inline';
  /** Classes the page puts on the element, as Angular's templates put `class` on the host. */
  readonly className?: string;
}

/**
 * Angular's `@switch (picker.connected())`: still asking, the button to connect, or, connected,
 * the leagues loading or none to pick from.
 */
function Connection({ picker }: { readonly picker: YahooLeaguePicker }) {
  if (picker.connected === null) {
    return (
      <span className={cx('field-note')}>
        <LoadingIndicator variant="inline" label="Checking" />
      </span>
    );
  }
  if (!picker.connected) {
    return (
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={picker.connecting}
        onClick={picker.connect}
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

/**
 * The league a page reads, as one field: Angular's `LeagueFieldComponent`, whose comment says why
 * it is picked the way Team Power Rankings picks one. The Yahoo league is the page's picker's
 * (`useYahooLeaguePicker`, from the `YahooLeaguePickerProvider` the page puts around it), so the
 * page starts the picker, as Angular's pages do; the tab and the ESPN league are the page's, given
 * and taken back as Angular's two-way bindings do.
 */
export function LeagueField({
  platform,
  onPlatformChange,
  espnLeague = null,
  onEspnLeagueChange,
  layout = 'stacked',
  className,
}: LeagueFieldProps) {
  const picker = useYahooLeaguePicker();
  /** Whether ESPN leagues are offered at all: where Team Power Rankings offers them. */
  const espnOffered = buildFlags.espnLeaguesEnabled;

  /** The ESPN league the card has just checked with ESPN, which the page now reads. */
  const readEspn = (result: EspnSyncResult) => {
    onEspnLeagueChange?.({
      platform: 'ESPN',
      leagueId: result.leagueId,
      name: result.leagueName ?? `ESPN league ${result.leagueId}`,
    });
  };

  return (
    <app-league-field
      className={cx(styles['host'], layout === 'inline' && 'league-field--inline', className)}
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
            onSelectedChange={onPlatformChange}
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
                // Angular marks the chosen option `[selected]`; with nothing chosen the
                // placeholder, first, is what the browser shows. A controlled value does both.
                <select
                  className={cx('field-select', !picker.selectedKey && 'field-select--unset')}
                  aria-labelledby="planner-league-label"
                  value={picker.selectedKey ?? ''}
                  onChange={picker.select}
                >
                  <option value="">Select a league…</option>
                  {picker.leagues.map((option) => (
                    <option key={option.leagueKey} value={option.leagueKey}>
                      {option.name}
                    </option>
                  ))}
                </select>
              )}

              <Connection picker={picker} />
            </div>

            {picker.error && (
              <p className={cx('field-error')} role="alert">
                {picker.error}
              </p>
            )}
          </>
        )}
      </div>
    </app-league-field>
  );
}
