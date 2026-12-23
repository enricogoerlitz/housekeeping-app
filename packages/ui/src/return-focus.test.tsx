import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  findAgain,
  focusMark,
  focusPageHeading,
  lastFocused,
  openerOfWindow,
  returnFocus,
  returnFocusWhenShown,
  trackOpeners,
} from './return-focus';

function add(html: string): HTMLElement {
  const box = document.createElement('div');
  box.innerHTML = html;
  document.body.append(box);
  return box;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the focus back after a window (review 03.12., findings 2/3)', () => {
  it('the opener is the last control focused outside any window, not a menu entry', () => {
    trackOpeners();
    add(
      '<button id="neu">Neu</button><div aria-modal="true"><div role="menuitem" tabindex="0" id="item">Aktivität</div></div>',
    );
    document.getElementById('neu')?.focus();
    document.getElementById('item')?.focus();
    expect(openerOfWindow()?.id).toBe('neu');
  });

  it('a text field is no opener: back in it, the phone would bring up its keyboard', () => {
    trackOpeners();
    add('<button id="neu">Neu</button><input id="search" type="text" />');
    document.getElementById('neu')?.focus();
    document.getElementById('search')?.focus();
    expect(openerOfWindow()?.id).toBe('neu');
  });

  it('back on the opener while nothing has the focus', () => {
    add('<button id="neu">Neu</button>');
    const opener = document.getElementById('neu');
    returnFocus(opener);
    expect(document.activeElement).toBe(opener);
  });

  it('another window has taken the focus meanwhile: it keeps it', () => {
    add(
      '<button id="neu">Neu</button><div aria-modal="true"><button id="next">Weiter</button></div>',
    );
    document.getElementById('next')?.focus();
    returnFocus(document.getElementById('neu'));
    expect(document.activeElement?.id).toBe('next');
  });

  it('the focus on an entry of the closed menu counts as lost', () => {
    add(
      '<button id="neu">Neu</button><div aria-hidden="true"><div aria-modal="true"><div tabindex="0" id="item">Rezept</div></div></div>',
    );
    document.getElementById('item')?.focus();
    returnFocus(document.getElementById('neu'));
    expect(document.activeElement?.id).toBe('neu');
  });

  it('the opener went with what was created: the heading of the page instead', () => {
    const page = add('<h1 role="heading">Haushalt</h1><button id="vorlage">Bad putzen</button>');
    const opener = document.getElementById('vorlage');
    opener?.remove();
    returnFocus(opener);
    expect(document.activeElement).toBe(page.querySelector('h1'));
    expect(page.querySelector('h1')?.getAttribute('tabindex')).toBe('-1');
  });

  it('spec 0217, AC-007 (T15-04): after a tap the page heading takes the focus without a ring', () => {
    const page = add('<h1>Haushalt</h1>');
    document.dispatchEvent(new Event('pointerdown'));
    focusPageHeading();
    const heading = page.querySelector('h1');
    expect(document.activeElement).toBe(heading);
    // Safari counted the script's focus after typing as :focus-visible: a blue ring on "Haushalt".
    expect(heading?.style.outlineStyle).toBe('none');
    heading?.blur();
    expect(heading?.style.outlineStyle).toBe('');
  });

  it('spec 0217, AC-008: after the Tab key the page heading keeps its ring', () => {
    const page = add('<h1>Haushalt</h1>');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    focusPageHeading();
    expect(page.querySelector('h1')?.style.outlineStyle).toBe('');
  });

  it('a page heading inside a window is not the page', () => {
    add('<div aria-modal="true"><h1>Fenster</h1></div><h1 id="page">Übersicht</h1>');
    focusPageHeading();
    expect(document.activeElement?.id).toBe('page');
  });
});

// Spec 0209, REQ-008 (C13-03): one memory of the focus and one way to find a control drawn anew,
// shared by windows, the detail beside a list, the toast and the cooking mode.
describe('one way to find the focus again (spec 0209, REQ-008)', () => {
  it('AC-013: the control itself while shown, else its twin drawn anew with the same test id', () => {
    add('<button id="a" data-testid="row-\'1&quot;">Lasagne</button>');
    const first = document.getElementById('a') as HTMLElement;
    const mark = focusMark(first);
    expect(mark && findAgain(mark)).toBe(first);
    first.remove();
    add('<button id="b" data-testid="row-\'1&quot;">Lasagne</button>');
    expect(mark && findAgain(mark)?.id).toBe('b');
  });

  it('AC-013: a hidden control or twin is never found', () => {
    const box = add(
      '<div aria-hidden="true"><button id="a" data-testid="kochen">Kochen</button></div>',
    );
    const mark = focusMark(document.getElementById('a'));
    expect(mark && findAgain(mark)).toBeNull();
    box.remove();
    expect(mark && findAgain(mark)).toBeNull();
    expect(focusMark(document.body)).toBeUndefined();
  });

  it('AC-013: the last focus anywhere is remembered, in a window and a field too', () => {
    trackOpeners();
    add('<input id="search" type="text" data-testid="suche" />');
    document.getElementById('search')?.focus();
    expect(lastFocused()?.testId).toBe('suche');
  });

  it('AC-014: the focus goes back once the control shows again, unless it moved on meanwhile', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame'] });
    try {
      const box = add('<button id="kochen" data-testid="recipe-cook">Kochen</button>');
      const mark = focusMark(document.getElementById('kochen'));
      box.setAttribute('aria-hidden', 'true');
      (document.activeElement as HTMLElement | null)?.blur();
      if (mark) returnFocusWhenShown(mark);
      vi.advanceTimersToNextFrame();
      expect(document.activeElement).toBe(document.body);
      box.removeAttribute('aria-hidden');
      vi.advanceTimersToNextFrame();
      expect(document.activeElement?.id).toBe('kochen');

      add('<button id="other">Anderes</button>');
      (document.activeElement as HTMLElement | null)?.blur();
      box.setAttribute('aria-hidden', 'true');
      if (mark) returnFocusWhenShown(mark);
      document.getElementById('other')?.focus();
      box.removeAttribute('aria-hidden');
      vi.advanceTimersToNextFrame();
      expect(document.activeElement?.id).toBe('other');
    } finally {
      vi.useRealTimers();
    }
  });
});
