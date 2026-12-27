import { environment } from '../../../src/environments/environment';
import { moduleClasses } from '../../shared/class-names';
import { Icon, type IconName } from '../../shared/icon/icon';
import { AppLink } from '../../shared/link/app-link';
import { TeamLogo } from '../../shared/team-logo/team-logo';
import { LandingDemo } from './landing-demo/landing-demo';
import { LandingLineup } from './landing-lineup/landing-lineup';
import panels from './landing-panels.module.css';
import styles from './landing.module.css';

const cx = moduleClasses(styles, panels);

/** One night of the planner's example week. */
interface ExampleNight {
  readonly day: string;
  readonly games: number;
  readonly offNight: boolean;
  readonly room: readonly string[];
}

interface ExamplePlayer {
  readonly name: string;
  readonly positions: string;
  readonly club: string;
  readonly games: number;
  readonly score: string;
}

interface ExampleTeam {
  readonly name: string;
  readonly score: string;
  readonly you?: boolean;
}

/*
 * The three panels are examples, labelled as such on the page: the planner, Who's Hot and the
 * power rankings all read a signed-in manager's own league, so there is nothing real to show a
 * visitor. The shapes are the pages' own (the night strip, the leaderboard, the ranked table);
 * the figures are made up and stay round.
 */
const EXAMPLE_WEEK: readonly ExampleNight[] = [
  { day: 'Mon', games: 8, offNight: false, room: ['D'] },
  { day: 'Tue', games: 12, offNight: false, room: ['C', 'LW', 'D'] },
  { day: 'Wed', games: 3, offNight: true, room: [] },
  { day: 'Thu', games: 10, offNight: false, room: ['C', 'D'] },
  { day: 'Fri', games: 4, offNight: true, room: ['G'] },
  { day: 'Sat', games: 13, offNight: false, room: ['LW', 'RW'] },
  { day: 'Sun', games: 6, offNight: true, room: [] },
];

const EXAMPLE_PICKUPS: readonly ExamplePlayer[] = [
  { name: 'Tyler Toffoli', positions: 'RW', club: 'SJS', games: 4, score: '12.4' },
  { name: 'Shea Theodore', positions: 'D', club: 'VGK', games: 4, score: '11.1' },
  { name: 'Jake Oettinger', positions: 'G', club: 'DAL', games: 3, score: '10.6' },
];

const EXAMPLE_HOT: readonly ExamplePlayer[] = [
  { name: 'Jason Robertson', positions: 'LW', club: 'DAL', games: 10, score: '58.5' },
  { name: 'Tage Thompson', positions: 'C', club: 'BUF', games: 10, score: '55.0' },
  { name: 'Adrian Kempe', positions: 'LW, RW', club: 'LAK', games: 9, score: '51.0' },
  { name: 'Zach Werenski', positions: 'D', club: 'CBJ', games: 10, score: '49.5' },
  { name: 'Jesper Bratt', positions: 'RW', club: 'NJD', games: 10, score: '47.0' },
];

const EXAMPLE_TEAMS: readonly ExampleTeam[] = [
  { name: 'Top Shelf Snipers', score: '12.23' },
  { name: 'Five-Hole Heroes', score: '8.24', you: true },
  { name: 'Bardown Bandits', score: '7.21' },
  { name: 'Glove Side Gang', score: '3.37' },
  { name: 'Biscuit Basket', score: '-0.35' },
  { name: 'Zamboni Drivers', score: '-3.78' },
];

export interface NewLandingProps {
  /**
   * The AI projection is sold only where the BFF serves it, as the home page and the Premium page
   * already do: a feature nobody can reach is a refund request.
   */
  readonly aiProjectionServed: boolean;
}

/**
 * The signed-out landing page: Angular's `LandingComponent`. The lineup card and the live editor
 * as proof, the tools as working panels, and a free account as the one action.
 *
 * Nothing on it names a season or a point in the calendar. The page once said "Prepare for the
 * upcoming 2026-27 season" two weeks into that season, and the fix that followed only moved the
 * date into a switch; a landing page that has to be edited every summer and every October is the
 * wrong page. Every line here describes what a tool does, which is true in June and in January.
 */
export function NewLanding({ aiProjectionServed }: NewLandingProps) {
  /** Who's Hot is a build switch, so its panel and link follow it rather than sell a missing page. */
  const { whosHotEnabled } = environment;
  /** The league platforms the build imports from, as the page may name them. */
  const platforms = environment.espnLeaguesEnabled ? 'Yahoo or ESPN' : 'Yahoo';

  const tools: readonly { readonly id: string; readonly icon: IconName; readonly name: string }[] =
    [
      { id: 'streamer-planner', icon: 'calendar-days', name: 'Streamer Planner' },
      ...(whosHotEnabled ? [{ id: 'whos-hot', icon: 'flame' as const, name: "Who's Hot" }] : []),
      { id: 'team-power-rankings', icon: 'trophy', name: 'Team Power Rankings' },
    ];

  const draftTools: readonly {
    readonly icon: IconName;
    readonly title: string;
    readonly description: string;
  }[] = [
    {
      icon: 'import',
      title: `Import your ${platforms} league`,
      description:
        'Pull in scoring settings, roster spots and league size in one step, or set them by hand.',
    },
    {
      icon: 'clipboard-list',
      title: 'Draft Mode',
      description:
        'Your projection as a live draft board. Follow a Yahoo draft pick by pick, or log the picks yourself.',
    },
    {
      icon: 'share',
      title: 'Share with your league',
      description:
        'Send a projection to a friend with one link. They can follow your updates or take a copy and make it their own.',
    },
  ];

  return (
    <app-landing>
      <div className={cx('landing')}>
        <header className={cx('lp-nav')}>
          <div className={cx('lp-container lp-nav-inner')}>
            <AppLink to="/" className={cx('lp-logo')} aria-label="SlapStat home">
              <img src="/slapstat-logo.png" alt="SlapStat" />
            </AppLink>
            <nav className={cx('lp-nav-actions')} aria-label="Account">
              <AppLink to="/premium" className={cx('lp-nav-link lp-nav-premium')}>
                Premium
              </AppLink>
              <AppLink to="/login" className={cx('lp-nav-link')}>
                Sign In
              </AppLink>
              <AppLink to="/register" className={cx('btn btn-primary')}>
                Get Started
              </AppLink>
            </nav>
          </div>
        </header>

        <section className={cx('lp-hero')} aria-labelledby="hero-heading">
          <div className={cx('lp-container lp-hero-grid')}>
            <div className={cx('lp-hero-copy')}>
              <h1 id="hero-heading" className={cx('lp-title')}>
                Your league's scoring. <span className={cx('lp-accent')}>Your</span> best lineup.
              </h1>
              <p className={cx('lp-lede')}>
                {`Enter your league's point values or import them from ${platforms}, and every NHL player is ranked to them.`}
              </p>
              <div className={cx('lp-cta-row')}>
                <AppLink to="/register" className={cx('btn btn-primary btn-lg')}>
                  Get started, it's free
                </AppLink>
                <a href="#editor" className={cx('btn btn-secondary btn-lg')}>
                  Rank every player
                </a>
              </div>
            </div>
            <LandingLineup className={cx('lp-hero-card')} />
          </div>

          <nav className={cx('lp-container lp-jump')} aria-label="Tools on this page">
            <span className={cx('lp-jump-label')}>Also on this page</span>
            {tools.map((tool) => (
              <a key={tool.id} className={cx('lp-jump-link')} href={`#${tool.id}`}>
                <Icon name={tool.icon} />
                {tool.name}
              </a>
            ))}
          </nav>
        </section>

        <section
          id="editor"
          className={cx('lp-section lp-editor')}
          aria-labelledby="editor-heading"
        >
          <div className={cx('lp-container lp-demo-wrap')}>
            <div className={cx('lp-section-head')}>
              <h2 id="editor-heading" className={cx('lp-section-title')}>
                Every player, ranked to your scoring
              </h2>
              <p className={cx('lp-section-sub')}>
                The real projection editor on the live player pool. Save it with a free account.
              </p>
            </div>
            <LandingDemo />
          </div>
        </section>

        <section className={cx('lp-section lp-tools')} aria-labelledby="tools-heading">
          <div className={cx('lp-container')}>
            <div className={cx('lp-section-head')}>
              <h2 id="tools-heading" className={cx('lp-section-title')}>
                For the weeks that decide your league
              </h2>
              <p className={cx('lp-section-sub')}>
                Your scoring settings, applied to your roster, the free agents and the other teams.
              </p>
            </div>

            <article
              id="streamer-planner"
              className={cx('lp-stage')}
              aria-labelledby="planner-heading"
            >
              <div className={cx('lp-stage-copy')}>
                <h3 id="planner-heading" className={cx('lp-stage-title')}>
                  Streamer Planner
                </h3>
                <p className={cx('lp-stage-text')}>
                  See which free agents play the most nights where your lineup has room, and weigh
                  each pickup against your drop.
                </p>
              </div>
              <div className={cx('lp-panel')} aria-label="Streamer Planner, example">
                <div className={cx('lp-panel-head')}>
                  <span className={cx('lp-panel-title')}>Game days</span>
                  <span className={cx('lp-example')}>Example</span>
                </div>
                <div className={cx('lp-nights')}>
                  {EXAMPLE_WEEK.map((night) => (
                    <div
                      key={night.day}
                      className={cx('lp-night', night.offNight && 'lp-night--off')}
                    >
                      <span className={cx('lp-night-day')}>{night.day}</span>
                      <span className={cx('lp-night-games')}>{`${night.games} games`}</span>
                      {night.room.length > 0 ? (
                        <span className={cx('lp-night-room')}>
                          {night.room.map((position) => (
                            <span key={position} className={cx('lp-room-chip')}>
                              {position}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className={cx('lp-night-full')}>Full</span>
                      )}
                    </div>
                  ))}
                </div>
                <ol className={cx('lp-list')}>
                  {EXAMPLE_PICKUPS.map((pickup, i) => (
                    <li key={pickup.name} className={cx('lp-list-row')}>
                      <span className={cx('lp-medal', i === 0 && 'lp-medal--gold')}>{i + 1}</span>
                      <PlayerCells player={pickup} />
                    </li>
                  ))}
                </ol>
              </div>
            </article>

            {whosHotEnabled && (
              <article
                id="whos-hot"
                className={cx('lp-stage lp-stage--flip')}
                aria-labelledby="hot-heading"
              >
                <div className={cx('lp-stage-copy')}>
                  <h3 id="hot-heading" className={cx('lp-stage-title')}>
                    Who's Hot
                  </h3>
                  <p className={cx('lp-stage-text')}>
                    The top producers over the last 5, 10 or 20 games, in your scoring. Catch a
                    streak before your league does.
                  </p>
                </div>
                <div className={cx('lp-panel')} aria-label="Who's Hot, example">
                  <div className={cx('lp-panel-head')}>
                    <span className={cx('lp-ranges')} aria-hidden="true">
                      <span className={cx('lp-range')}>Last 5</span>
                      <span className={cx('lp-range lp-range--on')}>Last 10</span>
                      <span className={cx('lp-range')}>Last 20</span>
                    </span>
                    <span className={cx('lp-example')}>Example</span>
                  </div>
                  <ol className={cx('lp-list')}>
                    {EXAMPLE_HOT.map((player, i) => (
                      <li key={player.name} className={cx('lp-list-row')}>
                        <span className={cx('lp-rank')}>{i + 1}</span>
                        <PlayerCells player={player} />
                      </li>
                    ))}
                  </ol>
                </div>
              </article>
            )}

            <article
              id="team-power-rankings"
              className={cx('lp-stage')}
              aria-labelledby="rankings-heading"
            >
              <div className={cx('lp-stage-copy')}>
                <h3 id="rankings-heading" className={cx('lp-stage-title')}>
                  Team Power Rankings
                </h3>
                <p className={cx('lp-stage-text')}>
                  Every team in your league ranked on projected rest-of-season performance, with
                  your projection or ours.
                </p>
              </div>
              <div className={cx('lp-panel')} aria-label="Team Power Rankings, example">
                <div className={cx('lp-panel-head')}>
                  <span className={cx('lp-panel-title')}>Rank by: AI projection</span>
                  <span className={cx('lp-example')}>Example</span>
                </div>
                <ol className={cx('lp-list lp-list--teams')}>
                  {EXAMPLE_TEAMS.map((team, i) => (
                    <li key={team.name} className={cx('lp-list-row')}>
                      <span className={cx('lp-rank')}>{i + 1}</span>
                      <span className={cx('lp-list-name')}>
                        {`${team.name} `}
                        {team.you && <span className={cx('lp-you')}>You</span>}
                      </span>
                      <span className={cx('lp-list-score')}>{team.score}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </article>
          </div>
        </section>

        <section
          id="draft-day"
          className={cx('lp-section lp-draft')}
          aria-labelledby="draft-heading"
        >
          <div className={cx('lp-container')}>
            <div className={cx('lp-section-head')}>
              <h2 id="draft-heading" className={cx('lp-section-title')}>
                Draft day, covered
              </h2>
              <p className={cx('lp-section-sub')}>
                From your league's settings to the last pick, and the projection travels with you.
              </p>
            </div>
            <dl className={cx('lp-draft-list')}>
              {draftTools.map((tool) => (
                <div key={tool.title} className={cx('lp-draft-item')}>
                  <dt className={cx('lp-draft-title')}>
                    <Icon name={tool.icon} size={20} />
                    {tool.title}
                  </dt>
                  <dd className={cx('lp-draft-desc')}>{tool.description}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {aiProjectionServed && (
          <section className={cx('lp-section lp-premium')} aria-labelledby="premium-heading">
            <div className={cx('lp-container lp-premium-inner')}>
              <div className={cx('lp-premium-copy')}>
                <h2 id="premium-heading" className={cx('lp-premium-title')}>
                  {'Every player projected for the whole season '}
                  <span className={cx('premium-badge')}>
                    <Icon name="sparkles" size="0.85em" /> Premium
                  </span>
                </h2>
                <p className={cx('lp-premium-text')}>
                  Every skater and goalie, updated as ice time and lines change. Edit it, draft with
                  it, or rank your pickups by it.
                </p>
              </div>
              <AppLink to="/premium" className={cx('btn btn-lg lp-btn-gold')}>
                See Premium
              </AppLink>
            </div>
          </section>
        )}

        <section className={cx('lp-final')} aria-labelledby="final-heading">
          <div className={cx('lp-container lp-final-inner')}>
            <h2 id="final-heading" className={cx('lp-final-title')}>
              Your league. Your scoring. Your edge.
            </h2>
            <p className={cx('lp-final-sub')}>
              Create a free account to save your projection and open every tool above.
            </p>
            <AppLink to="/register" className={cx('btn btn-lg lp-btn-invert')}>
              Get started, it's free
            </AppLink>
          </div>
        </section>
      </div>
    </app-landing>
  );
}

/** An example player's row after the rank: the crest, the name over position and club, the figures. */
function PlayerCells({ player }: { readonly player: ExamplePlayer }) {
  return (
    <>
      <TeamLogo className={cx('lp-crest')} team={player.club} />
      <span className={cx('lp-list-name')}>
        {`${player.name} `}
        <span className={cx('lp-list-meta')}>{`${player.positions} · ${player.club}`}</span>
      </span>
      <span className={cx('lp-list-num')}>{`${player.games} GP`}</span>
      <span className={cx('lp-list-score')}>{player.score}</span>
    </>
  );
}
