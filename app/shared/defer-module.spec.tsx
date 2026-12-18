import { act, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { reporter } from '../reporting/reporting';
import { deferredModule } from './defer';

describe('deferredModule', () => {
  it('loads the module once it is drawn, and draws nothing of it until then', async () => {
    const load = vi.fn(() => Promise.resolve({ text: 'loaded' }));
    const useModule = deferredModule(load);
    function Block() {
      return <p>{useModule()?.text ?? 'placeholder'}</p>;
    }

    expect(renderToString(<Block />)).toBe('<p>placeholder</p>');
    expect(load).not.toHaveBeenCalled();
    const { container } = render(<Block />);
    await act(() => useModule.load());

    expect(container.textContent).toBe('loaded');
    render(<Block />);
    expect(load).toHaveBeenCalledTimes(1);
  });

  // As Angular's error handler reports a @defer block that failed to load.
  it('reports a load that fails, gives null for it, and tries again the next time', async () => {
    const report = vi.spyOn(reporter, 'report').mockImplementation(() => undefined);
    const failure = new Error('chunk gone');
    const load = vi
      .fn<() => Promise<{ text: string }>>()
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce({ text: 'loaded' });
    const useModule = deferredModule(load);

    // A press that brought the module in learns from the load whether it came.
    expect(await useModule.load()).toBeNull();
    expect(report).toHaveBeenCalledWith(failure);
    expect(await useModule.load()).toEqual({ text: 'loaded' });

    expect(load).toHaveBeenCalledTimes(2);
  });
});
