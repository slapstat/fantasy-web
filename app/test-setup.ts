import { afterEach } from 'vitest';

// Testing Library unmounts what a spec rendered after each test only when it finds the test
// runner's globals, which React's specs do without; specs that run without a DOM render nothing.
if (typeof document !== 'undefined') {
  const { cleanup } = await import('@testing-library/react');
  afterEach(cleanup);
}
