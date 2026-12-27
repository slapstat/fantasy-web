import { describe, expect, it } from 'vitest';
import { problems } from './check-design';

const page = { path: 'app/home/home-page.tsx', text: `import styles from './home.module.css';` };
const css = { path: 'app/home/home.module.css', text: '.a {}' };

describe('check-design', () => {
  it('lets a file on the list keep its stylesheet', () => {
    expect(problems([page, css], [page.path])).toEqual([]);
  });

  it('refuses a stylesheet to a file that is not on the list', () => {
    expect(problems([page, css], [])).toEqual([
      'app/home/home-page.tsx imports home.module.css: style it with the design system instead',
    ]);
  });

  it('refuses a stylesheet nothing imports', () => {
    expect(problems([css], [])).toEqual([
      'app/home/home.module.css is imported nowhere: delete it',
    ]);
  });

  it('refuses a plain stylesheet beside the theme', () => {
    const theme = { path: 'app/styles.css', text: '' };
    expect(problems([theme, { path: 'app/home/home.css', text: '' }], [])).toEqual([
      'app/home/home.css is a stylesheet of its own: the theme is app/styles.css',
    ]);
  });

  it('takes a file off the list once it has moved or gone', () => {
    const moved = { path: 'app/home/home-page.tsx', text: '<Button>Save</Button>' };
    expect(problems([moved], [moved.path, 'app/gone.tsx'])).toEqual([
      'app/home/home-page.tsx has moved to the design system: take it off design-legacy.ts',
      'app/gone.tsx is gone: take it off design-legacy.ts',
    ]);
  });

  it('refuses a design system component nothing uses', () => {
    const button = { path: 'app/components/ui/button.tsx', text: '' };
    const user = {
      path: 'app/home/a.tsx',
      text: `import { Button } from '~/components/ui/button';`,
    };
    const theme = { path: 'app/styles.css', text: `@source './home';` };
    expect(problems([button, user, theme], [])).toEqual([]);
    expect(problems([button], [])).toEqual([
      'app/components/ui/button.tsx is used nowhere: delete it, shadcn add brings it back',
    ]);
  });

  it('refuses a page Tailwind does not read', () => {
    const page = { path: 'app/home/page.tsx', text: `import '~/components/ui/card';` };
    const theme = { path: 'app/styles.css', text: `@source './homework';` };
    expect(problems([page, theme], [])).toEqual([
      'app/home/page.tsx is under no @source in app/styles.css, so its classes are not made',
    ]);
  });
});
