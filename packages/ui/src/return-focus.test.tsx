import { afterEach, describe, expect, it } from 'vitest';

import { focusPageHeading, openerOfWindow, returnFocus, trackOpeners } from './return-focus';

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

  it('a page heading inside a window is not the page', () => {
    add('<div aria-modal="true"><h1>Fenster</h1></div><h1 id="page">Übersicht</h1>');
    focusPageHeading();
    expect(document.activeElement?.id).toBe('page');
  });
});
