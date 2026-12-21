import { MockBuilder, MockRender } from 'ng-mocks';
import { describe, it, expect, beforeEach } from 'vitest';
import { StatWeightsEditorComponent } from './stat-weights-editor';
import { DEFAULT_STAT_WEIGHTS } from '../../draft-projection/projection-defaults';
import { ScoringStatKey } from '../../models/stat-key.model';

describe('StatWeightsEditorComponent', () => {
  beforeEach(() => MockBuilder(StatWeightsEditorComponent));

  const render = (columns: ScoringStatKey[]) =>
    MockRender(StatWeightsEditorComponent, {
      statWeights: { ...DEFAULT_STAT_WEIGHTS },
      activeScoringColumns: new Set(columns),
    });

  it('asks for the stats that count, in the order the table runs them', () => {
    const component = render(['assists', 'goals']).point.componentInstance;

    expect(component.columns()).toEqual(['goals', 'assists']);
  });

  it('keeps skater stats and goalie stats under their own headings', () => {
    const element: HTMLElement = render(['w', 'goals', 'sv', 'hits']).nativeElement;

    const groups = [...element.querySelectorAll('.weight-group')].map((group) => ({
      heading: group.querySelector('.weight-group-heading')?.textContent?.trim(),
      fields: [...group.querySelectorAll('.weight-input')].map((field) => field.id),
    }));

    expect(groups).toEqual([
      { heading: 'Skaters', fields: ['weight-goals', 'weight-hits'] },
      { heading: 'Goalies', fields: ['weight-w', 'weight-sv'] },
    ]);
  });

  it('leaves out the heading of a group with no stat that counts', () => {
    const element: HTMLElement = render(['goals']).nativeElement;

    const headings = [...element.querySelectorAll('.weight-group-heading')].map((heading) =>
      heading.textContent?.trim(),
    );

    expect(headings).toEqual(['Skaters']);
  });

  it('puts the goalies beside the skaters only where it is asked to', () => {
    const stacked: HTMLElement = render(['goals', 'w']).point.nativeElement;
    const beside: HTMLElement = MockRender(StatWeightsEditorComponent, {
      statWeights: { ...DEFAULT_STAT_WEIGHTS },
      activeScoringColumns: new Set<ScoringStatKey>(['goals', 'w']),
      sideBySide: true,
    }).point.nativeElement;

    expect(stacked.classList.contains('side-by-side')).toBe(false);
    expect(beside.classList.contains('side-by-side')).toBe(true);
  });

  it('selects the weight in a field that takes focus, so typing replaces it', () => {
    const component = render(['goals']).point.componentInstance;
    const field = document.createElement('input');
    field.value = '4.5';
    document.body.appendChild(field);

    component.onFocus({ target: field } as unknown as Event);

    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 3]);
    field.remove();
  });

  it('reads a typed comma as the decimal point', () => {
    const component = render(['goals']).point.componentInstance;
    const field = document.createElement('input');
    field.value = '4,5';

    component.onInput('goals', { target: field } as unknown as Event);

    expect(component.statWeights()['goals']).toEqual(4.5);
  });

  describe('text that is no number yet', () => {
    /** Types over the weight the focus selected, a key at a time, with the page checked after each. */
    const typeOver = (stat: ScoringStatKey, text: string) => {
      const fixture = MockRender(StatWeightsEditorComponent, {
        statWeights: { ...DEFAULT_STAT_WEIGHTS },
        activeScoringColumns: new Set<ScoringStatKey>([stat]),
      });
      const field = (fixture.point.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
        `#weight-${stat}`,
      )!;
      const said: number[] = [];
      [...text].forEach((key, index) => {
        field.value = index === 0 ? key : field.value + key;
        field.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        said.push(fixture.point.componentInstance.statWeights()[stat]);
      });
      return { field, said };
    };

    it.each([
      // Goals against's -1: the "-" alone was a weight of 0, and the "2" after it made +2.
      ['ga', '-2', -2],
      ['ga', '-0.5', -0.5],
      // Goals' 4.5: the "." alone was 0, and the "5" after it made 5.
      ['goals', '.5', 0.5],
    ] as const)('writes nothing for it: %s typed as "%s" ends at %s', (stat, text, weight) => {
      const { field, said } = typeOver(stat, text);

      expect(said).not.toContain(0);
      expect(said.at(-1)).toEqual(weight);
      expect(field.value).toEqual(`${weight}`);
    });

    it('holds a lone minus in the field and keeps the weight that is stored', () => {
      const { field, said } = typeOver('ga', '-');

      expect(field.value).toEqual('-');
      expect(said).toEqual([DEFAULT_STAT_WEIGHTS.ga]);
    });
  });

  it('steps a weight on the arrow keys', () => {
    const component = render(['goals']).point.componentInstance;
    const field = document.createElement('input');
    field.value = '2';
    const event = new KeyboardEvent('keydown', { key: 'ArrowUp' });
    Object.defineProperty(event, 'target', { value: field });

    component.onKeydown('goals', event);

    expect(component.statWeights()['goals']).toBeCloseTo(2.01);
    expect(field.value).toEqual('2.01');
  });

  it('says so when no stat counts yet', () => {
    const element: HTMLElement = render([]).nativeElement;

    expect(element.querySelector('.weights-empty')).not.toBeNull();
    expect(element.querySelector('.weight-input')).toBeNull();
  });

  it('shows the weights of an imported league without letting them be typed over', () => {
    const element: HTMLElement = MockRender(StatWeightsEditorComponent, {
      statWeights: { ...DEFAULT_STAT_WEIGHTS },
      activeScoringColumns: new Set<ScoringStatKey>(['goals']),
      lockedBy: 'HHL',
    }).nativeElement;

    const field = element.querySelector<HTMLInputElement>('#weight-goals')!;
    expect(field.disabled).toBe(true);
    expect(field.value).toEqual(`${DEFAULT_STAT_WEIGHTS.goals}`);
  });
});
