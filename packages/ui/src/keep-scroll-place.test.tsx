import { render } from '@testing-library/react';
import { View } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { KeepScrollPlace } from './keep-scroll-place';

/** A page in a scroll area: "Zutaten" stands lower in the editor, which shows more above it. */
function Page(props: { editing: boolean }) {
  return (
    <div data-testid="area" style={{ overflowY: 'auto', height: 300 }}>
      <KeepScrollPlace token={props.editing}>
        <View>
          <View testID="photo" />
          {props.editing ? <View testID="editor-fields" /> : null}
          <View testID="ingredients" />
          <View testID="steps" />
        </View>
      </KeepScrollPlace>
    </div>
  );
}

const original = HTMLElement.prototype.getBoundingClientRect;
/** Tops of the elements by test id, as laid out now. */
let tops: Record<string, number> = {};
const band = (top: number) => ({ top, bottom: top + 40, height: 40 }) as DOMRect;

describe('KeepScrollPlace (spec 0088, REQ-006)', () => {
  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = original;
    vi.useRealTimers();
  });

  function layout(): void {
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      const id = this.dataset.testid ?? '';
      return id === 'area' ? band(0) : band(tops[id] ?? -1000);
    };
  }

  it('AC-013: the section at the top of the area stays where it was when the page switches', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame'] });
    tops = { photo: -400, ingredients: 20, steps: 300 };
    layout();
    const view = render(<Page editing={false} />);
    const area = view.getByTestId('area');
    area.scrollTop = 500;
    // The editor shows fields above "Zutaten": it moves down by 60 px.
    const before = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      if (this.dataset.testid === 'ingredients' && view.queryByTestId('editor-fields'))
        return band(80 - (area.scrollTop - 500));
      return before.call(this);
    };
    view.rerender(<Page editing />);
    expect(area.scrollTop).toBe(560);
  });

  it('AC-014: a later shift in the next frames is taken back too', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame'] });
    tops = { photo: -400, ingredients: 20, steps: 300 };
    layout();
    const view = render(<Page editing={false} />);
    const area = view.getByTestId('area');
    area.scrollTop = 500;
    view.rerender(<Page editing />);
    expect(area.scrollTop).toBe(500);
    // A title wrapping a frame later pushes everything down by 25 px.
    const before = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      if (this.dataset.testid === 'ingredients') return band(45 - (area.scrollTop - 500));
      return before.call(this);
    };
    vi.advanceTimersByTime(64);
    expect(area.scrollTop).toBe(525);
  });

  it('AC-013: keeps the heading of the section in place, not only the section', () => {
    function WithHeading(props: { editing: boolean }) {
      return (
        <div data-testid="area" style={{ overflowY: 'auto', height: 300 }}>
          <KeepScrollPlace token={props.editing}>
            <View>
              <View testID="photo" />
              <View testID="ingredients">
                <div
                  role="heading"
                  data-testid="ingredients-heading"
                  data-editing={props.editing ? 'yes' : 'no'}
                >
                  Zutaten
                </div>
              </View>
            </View>
          </KeepScrollPlace>
        </div>
      );
    }
    tops = { photo: -400, ingredients: 20, 'ingredients-heading': 30 };
    layout();
    const view = render(<WithHeading editing={false} />);
    const area = view.getByTestId('area');
    area.scrollTop = 500;
    // Review 2: the editor drops the portions beside "Zutaten"; the heading moves up 7 px in it.
    const before = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      if (this.dataset.testid === 'ingredients-heading')
        return band((this.dataset.editing === 'yes' ? 23 : 30) - (area.scrollTop - 500));
      if (this.dataset.testid === 'ingredients') return band(20 - (area.scrollTop - 500));
      return before.call(this);
    };
    view.rerender(<WithHeading editing />);
    expect(area.scrollTop).toBe(493);
  });

  it('a page at the very top stays at the top', () => {
    tops = { photo: 0, ingredients: 400, steps: 700 };
    layout();
    const view = render(<Page editing={false} />);
    const area = view.getByTestId('area');
    tops = { photo: 0, ingredients: 460, steps: 760 };
    view.rerender(<Page editing />);
    expect(area.scrollTop).toBe(0);
  });

  it('leaves the area alone while the token stays', () => {
    tops = { photo: -400, ingredients: 20, steps: 300 };
    layout();
    const view = render(<Page editing={false} />);
    const area = view.getByTestId('area');
    area.scrollTop = 500;
    tops = { photo: -300, ingredients: 120, steps: 400 };
    view.rerender(<Page editing={false} />);
    expect(area.scrollTop).toBe(500);
  });
});
