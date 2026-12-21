import { act, fireEvent, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STAT_WEIGHTS } from '../../../src/app/draft-projection/projection-defaults';
import type { ScoringStatKey } from '../../../src/app/models/stat-key.model';
import { loadTooltips } from '../tooltip/tooltip';
import { StatWeightsEditor, type StatWeightsEditorProps } from './stat-weights-editor';

// Angular's stat-weights-editor.spec.ts, case for case. Where Angular's calls a handler with a
// detached field or reads the component's `columns()` and `statWeights()`, this one works the
// drawn fields and reads what the editor draws and says.
describe('StatWeightsEditor', () => {
  beforeAll(async () => {
    await loadTooltips();
  });

  type Weights = Record<ScoringStatKey, number>;

  const draw = (columns: ScoringStatKey[], overrides: Partial<StatWeightsEditorProps> = {}) => {
    const onStatWeightsChange = vi.fn<(weights: Weights) => void>();
    const view = render(
      <StatWeightsEditor
        statWeights={{ ...DEFAULT_STAT_WEIGHTS }}
        activeScoringColumns={new Set(columns)}
        onStatWeightsChange={onStatWeightsChange}
        {...overrides}
      />,
    );
    /** The weights as the editor holds them now: the last it said, or none said yet. */
    const weights = () => onStatWeightsChange.mock.lastCall?.[0];
    return { ...view, onStatWeightsChange, weights };
  };

  const fieldsOf = (element: Element) =>
    [...element.querySelectorAll<HTMLInputElement>('.weight-input')].map((field) => field.id);

  it('asks for the stats that count, in the order the table runs them', () => {
    const { container } = draw(['assists', 'goals']);

    expect(fieldsOf(container)).toEqual(['weight-goals', 'weight-assists']);
  });

  it('keeps skater stats and goalie stats under their own headings', () => {
    const { container } = draw(['w', 'goals', 'sv', 'hits']);

    const groups = [...container.querySelectorAll('.weight-group')].map((group) => ({
      heading: group.querySelector('.weight-group-heading')?.textContent.trim(),
      fields: fieldsOf(group),
    }));

    expect(groups).toEqual([
      { heading: 'Skaters', fields: ['weight-goals', 'weight-hits'] },
      { heading: 'Goalies', fields: ['weight-w', 'weight-sv'] },
    ]);
  });

  it('leaves out the heading of a group with no stat that counts', () => {
    const { container } = draw(['goals']);

    const headings = [...container.querySelectorAll('.weight-group-heading')].map((heading) =>
      heading.textContent.trim(),
    );

    expect(headings).toEqual(['Skaters']);
  });

  it('puts the goalies beside the skaters only where it is asked to', () => {
    const stacked = draw(['goals', 'w']).container.querySelector('app-stat-weights-editor')!;
    const beside = draw(['goals', 'w'], { sideBySide: true }).container.querySelector(
      'app-stat-weights-editor',
    )!;

    expect(stacked.classList.contains('side-by-side')).toBe(false);
    expect(beside.classList.contains('side-by-side')).toBe(true);
  });

  it('selects the weight in a field that takes focus, so typing replaces it', () => {
    const { container } = draw(['goals']);
    const field = container.querySelector<HTMLInputElement>('#weight-goals')!;
    expect(field.value).toEqual('4.5');

    act(() => field.focus());

    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 3]);
  });

  it('reads a typed comma as the decimal point', async () => {
    const { container, weights } = draw(['goals'], {
      statWeights: { ...DEFAULT_STAT_WEIGHTS, goals: 2 },
    });

    // Focus selects the 2, so the typing replaces it.
    await userEvent.type(container.querySelector<HTMLInputElement>('#weight-goals')!, '4,5');

    expect(weights()?.goals).toEqual(4.5);
  });

  describe('text that is no number yet', () => {
    it.each([
      // Goals against's -1: the "-" alone was a weight of 0, and the "2" after it made +2.
      ['ga', '-2', -2],
      ['ga', '-0.5', -0.5],
      // Goals' 4.5: the "." alone was 0, and the "5" after it made 5.
      ['goals', '.5', 0.5],
    ] as const)(
      'writes nothing for it: %s typed as "%s" ends at %s',
      async (stat, text, weight) => {
        const { container, onStatWeightsChange } = draw([stat]);
        const field = container.querySelector<HTMLInputElement>(`#weight-${stat}`)!;

        // Focus selects the weight, so the typing replaces it.
        await userEvent.type(field, text);

        const said = onStatWeightsChange.mock.calls.map(([weights]) => weights[stat]);
        expect(said).not.toContain(0);
        expect(said.at(-1)).toEqual(weight);
        expect(field.value).toEqual(`${weight}`);
      },
    );

    it('holds a lone minus in the field and keeps the weight that is stored', async () => {
      const { container, onStatWeightsChange } = draw(['ga']);
      const field = container.querySelector<HTMLInputElement>('#weight-ga')!;

      await userEvent.type(field, '-');

      expect(field.value).toEqual('-');
      expect(onStatWeightsChange).not.toHaveBeenCalled();
    });
  });

  it('steps a weight on the arrow keys', async () => {
    const { container, weights } = draw(['goals'], {
      statWeights: { ...DEFAULT_STAT_WEIGHTS, goals: 2 },
    });
    const field = container.querySelector<HTMLInputElement>('#weight-goals')!;
    act(() => field.focus());

    await userEvent.keyboard('{ArrowUp}');

    expect(weights()?.goals).toBeCloseTo(2.01);
    expect(field.value).toEqual('2.01');
  });

  it('says so when no stat counts yet', () => {
    const { container } = draw([]);

    expect(container.querySelector('.weights-empty')).not.toBeNull();
    expect(container.querySelector('.weight-input')).toBeNull();
  });

  it('shows the weights of an imported league without letting them be typed over', () => {
    const { container } = draw(['goals'], { lockedBy: 'HHL' });

    const field = container.querySelector<HTMLInputElement>('#weight-goals')!;
    expect(field.disabled).toBe(true);
    expect(field.value).toEqual(`${DEFAULT_STAT_WEIGHTS.goals}`);
  });

  // Beyond Angular's spec: the blur handler, and what each field and its name carry.
  it('puts a half-typed field back to the stored weight when it is left', () => {
    const { container, weights } = draw(['goals', 'sog']);
    const field = container.querySelector<HTMLInputElement>('#weight-goals')!;

    // "4," reads as 4, which the binding writes back over the comma, as Angular's `[value]` does.
    fireEvent.input(field, { target: { value: '4,' } });
    expect(weights()?.goals).toEqual(4);
    expect(field.value).toEqual('4');
    // "4." reads as the 4 already held, so nothing is written over it until the field is left.
    fireEvent.input(field, { target: { value: '4.' } });
    expect(field.value).toEqual('4.');
    fireEvent.blur(field);

    expect(field.value).toEqual('4');
  });

  it('names each field and explains an abbreviated stat in a tip', () => {
    const { container } = draw(['goals', 'sog']);

    const field = container.querySelector<HTMLInputElement>('#weight-sog')!;
    expect(field.getAttribute('type')).toEqual('text');
    expect(field.getAttribute('inputmode')).toEqual('decimal');
    expect(field.getAttribute('aria-label')).toEqual('Points per SOG');
    const sog = container.querySelector('label[for="weight-sog"]')!;
    expect(sog.textContent).toEqual('SOG');
    expect(document.getElementById(sog.getAttribute('aria-describedby')!)?.textContent).toEqual(
      'Shots on Goal',
    );
    // "Goals" says all its full name would: no tip, as Angular's `statTooltip` gives none.
    const goals = container.querySelector('label[for="weight-goals"]')!;
    expect(goals.getAttribute('aria-describedby')).toBeNull();
    expect(container.querySelector('ul.weights')?.getAttribute('aria-labelledby')).toEqual(
      'weights-skaters',
    );
    expect(container.querySelector('h4.weight-group-heading')?.id).toEqual('weights-skaters');
  });
});
