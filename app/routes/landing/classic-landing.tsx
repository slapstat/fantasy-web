import { moduleClasses } from '../../shared/class-names';
import { AppLink } from '../../shared/link/app-link';
import styles from './classic-landing.module.css';
import { LandingDemo } from './landing-demo/landing-demo';

const cx = moduleClasses(styles);

const FEATURES: readonly { readonly title: string; readonly description: string }[] = [
  {
    title: 'Ditch the Excel Sheets',
    description:
      "Set your league's scoring and adjust your projections without wrestling with formulas or spreadsheets.",
  },
  {
    title: 'Category Scoring, Solved',
    description:
      'Playing in a Category League? No problem. Compare every player in a single ranking using our Z-Score algorithm.',
  },
  {
    title: 'Built for Draft Day',
    description:
      'Use your projection as a live draft board, track every pick, and see how the teams stack up as the draft unfolds.',
  },
];

/**
 * The landing page as it shipped before the rewrite (web#1153), Angular's
 * `ClassicLandingComponent`, kept as the default while the new page sits behind
 * `NEW_LANDING_ENABLED`. Its headline names a season, which is why it was rewritten; it goes when
 * the flag does.
 */
export function ClassicLanding() {
  return (
    <app-classic-landing>
      <div className={cx('landing')}>
        <header className={cx('lp-nav')}>
          <div className={cx('lp-container lp-nav-inner')}>
            <AppLink to="/" className={cx('lp-logo')} aria-label="SlapStat home">
              <img src="/slapstat-logo.png" alt="SlapStat" />
            </AppLink>
            <nav className={cx('lp-nav-actions')}>
              <AppLink to="/login" className={cx('lp-signin')}>
                Sign In
              </AppLink>
              <AppLink to="/register" className={cx('btn btn-primary')}>
                Get Started
              </AppLink>
            </nav>
          </div>
        </header>

        <section className={cx('lp-hero')}>
          <div className={cx('lp-container lp-hero-inner')}>
            <h1 className={cx('lp-title')}>
              Prepare for the upcoming <span className={cx('lp-accent')}>2026-27</span> NHL fantasy
              season.
            </h1>
            <p className={cx('lp-subtitle')}>
              Build a projection for your league and rank every player to your scoring settings. Try
              the editor, no account required.
            </p>
            <div className={cx('lp-cta-row')}>
              <AppLink to="/register" className={cx('btn btn-primary btn-lg')}>
                Get started, it's free
              </AppLink>
              <AppLink to="/login" className={cx('btn btn-secondary btn-lg')}>
                Sign in
              </AppLink>
            </div>
          </div>

          <div className={cx('lp-container lp-demo-wrap')}>
            <LandingDemo />
          </div>
        </section>

        <section className={cx('lp-features')}>
          <div className={cx('lp-container')}>
            <div className={cx('lp-feature-grid')}>
              {FEATURES.map((feature) => (
                <article key={feature.title} className={cx('lp-feature')}>
                  <h3 className={cx('lp-feature-title')}>{feature.title}</h3>
                  <p className={cx('lp-feature-desc')}>{feature.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className={cx('lp-final')}>
          <div className={cx('lp-container lp-final-inner')}>
            <h2 className={cx('lp-final-title')}>Build your rankings.</h2>
            <p className={cx('lp-final-sub')}>
              Create a free account to save your projections and use them on draft day.
            </p>
            <AppLink to="/register" className={cx('btn btn-lg lp-btn-invert')}>
              Get started
            </AppLink>
          </div>
        </section>
      </div>
    </app-classic-landing>
  );
}
