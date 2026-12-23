import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { glideCurves, glides } from '../test/mocks/glide';
import { finishAnimations, heldAnimations } from '../test/mocks/reanimated';

import {
  dropPageCopy,
  afterPageBack,
  holdPageCopy,
  leavingPage,
  markPageLeaving,
  pageRestoring,
  slidePageCopyOut,
  slidePageIn,
} from './page-exit';

const copies = () => document.body.querySelectorAll('[data-page-exit]');

/** The app's root with the page shown, a page of an inactive tab and the tab bar. */
function app(): { list: HTMLElement; field: HTMLInputElement } {
  document.body.innerHTML = `
    <div id="root">
      <div style="opacity: 1"><div data-testid="scene-index">
        <div data-testid="today-screen" id="today"><span>Heute</span></div>
        <div class="list" style="overflow: auto; height: 50px"><div style="height: 500px"></div></div>
        <input data-testid="field" />
      </div></div>
      <div style="opacity: 0"><div data-testid="scene-kalender"><span>Kalender</span></div></div>
      <nav data-testid="tab-bar">Leiste</nav>
    </div>`;
  const list = document.querySelector<HTMLElement>('.list');
  const field = document.querySelector<HTMLInputElement>('input');
  if (!list || !field) throw new Error('page missing');
  field.value = 'Nudeln';
  return { list, field };
}

describe('the page left by a way back slides out as a still copy (spec 0088, REQ-003)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    glides.length = 0;
    heldAnimations.on = false;
    heldAnimations.pending.length = 0;
  });
  afterEach(() => {
    finishAnimations();
    heldAnimations.on = false;
    dropPageCopy();
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('AC-006: lays an inert copy of the page shown over it, without the hidden tabs', () => {
    app();
    holdPageCopy(document);
    // Not in the document while the router builds the page coming back.
    expect(copies()).toHaveLength(0);
    heldAnimations.on = true;
    slidePageCopyOut({ reducedMotion: false });
    const [host] = copies();
    const copy = host?.shadowRoot;
    expect(copies()).toHaveLength(1);
    expect(host?.hasAttribute('inert')).toBe(true);
    expect(host?.getAttribute('aria-hidden')).toBe('true');
    expect(copy?.textContent).toContain('Heute');
    expect(copy?.textContent).toContain('Leiste');
    expect(copy?.textContent).not.toContain('Kalender');
    // Tests and scripts never find a page twice.
    expect(copy?.querySelector('[data-testid]')).toBeNull();
    expect(copy?.querySelector('[id]')).toBeNull();
    expect((host as HTMLElement).style.pointerEvents).toBe('none');
  });

  it('AC-021: shows the place a list was scrolled to from its first picture, and what was typed', () => {
    const { list, field } = app();
    list.scrollTop = 120;
    holdPageCopy(document);
    // The router changes the page meanwhile.
    list.scrollTop = 0;
    field.value = '';
    heldAnimations.on = true;
    slidePageCopyOut({ reducedMotion: false });
    const copy = copies()[0]?.shadowRoot;
    expect(copy?.querySelector('input')?.value).toBe('Nudeln');
    // Moved by its content, not by scrolling: a new scroll area on the iPhone takes its place
    // only after it was drawn once, and the first picture showed the top of the page (N-08).
    const copied = copy?.querySelector<HTMLElement>('.list');
    expect(copied?.style.overflow).toBe('hidden');
    expect((copied?.firstElementChild as HTMLElement | null)?.style.transform).toBe(
      'translate(0px, -120px)',
    );
  });

  it('takes one copy for one way back, however often it is asked', () => {
    app();
    holdPageCopy(document);
    holdPageCopy(document);
    heldAnimations.on = true;
    slidePageCopyOut({ reducedMotion: false });
    expect(copies()).toHaveLength(1);
    expect(slidePageCopyOut({ reducedMotion: false })).toBe(false);
  });

  it('AC-010: a copy dropped is never shown', () => {
    app();
    holdPageCopy(document);
    dropPageCopy();
    expect(slidePageCopyOut({ reducedMotion: false })).toBe(false);
    expect(copies()).toHaveLength(0);
  });

  it('a copy left unclaimed goes by itself (a way back that changed nothing)', () => {
    app();
    holdPageCopy(document);
    vi.advanceTimersByTime(1000);
    expect(slidePageCopyOut({ reducedMotion: false })).toBe(false);
  });

  it('AC-022: glides out by frames, the page coming back from a third to the left, and goes after', () => {
    app();
    holdPageCopy(document);
    const under = document.querySelector<HTMLElement>('[data-testid="scene-index"]');
    heldAnimations.on = true;
    expect(slidePageCopyOut({ reducedMotion: false, under })).toBe(true);
    expect(pageRestoring()).toBe(true);
    // Frame-driven (glide.ts): a busy iPhone delays it but shows every step (N-09).
    expect(glides).toEqual([{ duration: 300 }]);
    const host = copies()[0] as HTMLElement;
    expect(host.style.transform).toBe('translateX(100%)');
    expect(under?.style.transform).toBe('translateX(0%)');
    finishAnimations();
    expect(copies()).toHaveLength(0);
    expect(under?.style.transform).toBe('');
    expect(pageRestoring()).toBe(false);
  });

  it('spec 0169, AC-006 (WN-03): the copy starts visibly slow, its first frame no jump', () => {
    app();
    holdPageCopy(document);
    glideCurves.length = 0;
    expect(slidePageCopyOut({ reducedMotion: false })).toBe(true);
    // The first frame of a glide is worth at most 24 ms of its 300 (glide.ts).
    expect(glideCurves.at(-1)?.(24 / 300)).toBeLessThan(0.05);
    expect(glideCurves.at(-1)?.(1)).toBe(1);
  });

  it('leaves out photos out of sight: decoding them again held the iPhone', () => {
    app();
    const photo = document.createElement('img');
    document.querySelector('[data-testid="scene-index"]')?.appendChild(photo);
    holdPageCopy(document);
    heldAnimations.on = true;
    slidePageCopyOut({ reducedMotion: false });
    expect(copies()[0]?.shadowRoot?.querySelector('img')).toBeNull();
  });

  it('spec 0227 AC-012 (replaces spec 0186, AC-004): the copy is the whole page without the bar, which shows through a hole of its own shape', () => {
    app();
    const bar = document.querySelector<HTMLElement>('[data-testid="tab-bar"]');
    bar?.setAttribute('data-tab-bar', 'true');
    const rects = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        return (
          this === bar
            ? { top: 797, left: 46, width: 310, height: 56, right: 356, bottom: 853 }
            : { top: 0, left: 0, width: 402, height: 874, right: 402, bottom: 874 }
        ) as DOMRect;
      });
    if (bar) bar.style.borderTopLeftRadius = '28px';
    try {
      holdPageCopy(document);
      heldAnimations.on = true;
      slidePageCopyOut({ reducedMotion: false });
      const host = copies()[0] as HTMLElement;
      expect(host.style.height).toBe('874px');
      expect(host.shadowRoot?.textContent).toContain('Heute');
      expect(host.shadowRoot?.textContent).not.toContain('Leiste');
      // The hole stays while the copy slides away: it is cut out of the frame around it.
      const frame = host.parentElement;
      expect(frame?.style.clipPath).toContain('evenodd');
      expect(frame?.style.clipPath).toMatch(/M ?74 797 ?H ?328 ?A ?28 28 0 0 1 356 825/);
      expect(host.style.clipPath).toBe('');
    } finally {
      rects.mockRestore();
    }
  });

  it('spec 0227 AC-012: what waits for the page coming back runs once the copy has left it', () => {
    const then = vi.fn();
    afterPageBack(then);
    expect(then).toHaveBeenCalledTimes(1);
    app();
    holdPageCopy(document);
    heldAnimations.on = true;
    slidePageCopyOut({ reducedMotion: false });
    const later = vi.fn();
    afterPageBack(later);
    expect(later).not.toHaveBeenCalled();
    finishAnimations();
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('spec 0186 AC-004: a page without the tab bar (cooking) leaves whole', () => {
    app();
    document.querySelector('[data-testid="tab-bar"]')?.remove();
    const rects = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      width: 402,
      height: 874,
      right: 402,
      bottom: 874,
    } as DOMRect);
    try {
      holdPageCopy(document);
      heldAnimations.on = true;
      slidePageCopyOut({ reducedMotion: false });
      expect((copies()[0] as HTMLElement).style.height).toBe('874px');
    } finally {
      rects.mockRestore();
    }
  });

  it('spec 0186 AC-008 (N10-08): a copy that covers stands over the page from the moment it is taken', () => {
    app();
    holdPageCopy(document, { cover: true });
    // The window asked over the page goes under it unseen; nothing shows it gone and back.
    expect(copies()).toHaveLength(1);
    heldAnimations.on = true;
    expect(slidePageCopyOut({ reducedMotion: false })).toBe(true);
    expect(copies()).toHaveLength(1);
    finishAnimations();
    expect(copies()).toHaveLength(0);
  });

  it('spec 0186 AC-008: the question asked over the page leaves in the covering copy, which keeps the whole height', () => {
    app();
    const bar = document.querySelector<HTMLElement>('[data-testid="tab-bar"]');
    bar?.setAttribute('data-tab-bar', 'true');
    // react-native-web draws a window in a layer of its own beside the root.
    const layer = document.createElement('div');
    layer.innerHTML =
      '<div style="position: fixed; z-index: 9999"><span>„Lasagne“ löschen?</span></div>';
    document.body.appendChild(layer);
    const empty = document.createElement('div');
    document.body.appendChild(empty);
    const rects = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        const top = this === bar ? 790 : 0;
        return { top, left: 0, width: 402, height: 874 - top, right: 402, bottom: 874 } as DOMRect;
      });
    try {
      holdPageCopy(document, { cover: true });
      const host = copies()[0] as HTMLElement;
      expect(host.style.height).toBe('874px');
      expect(host.shadowRoot?.textContent).toContain('„Lasagne“ löschen?');
      expect(host.shadowRoot?.textContent).toContain('Heute');
      // The window itself goes under it unseen, and shows again if the page stays after all.
      expect(layer.style.visibility).toBe('hidden');
      dropPageCopy();
      expect(layer.style.visibility).toBe('');
    } finally {
      rects.mockRestore();
    }
  });

  it('spec 0186 AC-008: a covering copy nobody slides out goes away again', () => {
    app();
    holdPageCopy(document, { cover: true });
    dropPageCopy();
    expect(copies()).toHaveLength(0);
    holdPageCopy(document, { cover: true });
    vi.advanceTimersByTime(1000);
    expect(copies()).toHaveLength(0);
  });

  it('AC-009: with reduced motion the copy fades out over the page instead', () => {
    app();
    holdPageCopy(document);
    const under = document.querySelector<HTMLElement>('[data-testid="scene-index"]');
    heldAnimations.on = true;
    slidePageCopyOut({ reducedMotion: true, under });
    expect(glides).toEqual([{ duration: 200 }]);
    const host = copies()[0] as HTMLElement;
    expect(host.style.opacity).toBe('0');
    expect(host.style.transform).toBe('');
    expect(under?.style.transform).toBe('');
  });
});

describe('the page left under a page sliding in (spec 0088, decision 4)', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('AC-003: is known for the length of the motion only', () => {
    vi.useFakeTimers();
    const scene = document.createElement('div');
    document.body.appendChild(scene);
    markPageLeaving(scene);
    expect(leavingPage()).toBe(scene);
    vi.advanceTimersByTime(500);
    expect(leavingPage()).toBeUndefined();
  });
});

describe('a page of another section slides in by frames (spec 0114, REQ-009, R-08)', () => {
  beforeEach(() => {
    glides.length = 0;
    heldAnimations.on = false;
    heldAnimations.pending.length = 0;
  });
  afterEach(() => {
    finishAnimations();
    heldAnimations.on = false;
    document.body.innerHTML = '';
  });

  function scenes(): { page: HTMLElement; under: HTMLElement } {
    document.body.innerHTML = `<div id="page"></div><div id="under"></div>`;
    const page = document.getElementById('page');
    const under = document.getElementById('under');
    if (!page || !under) throw new Error('scenes missing');
    return { page, under };
  }

  it('AC-012: starts at the right edge before the first picture, then glides in by frames', () => {
    const { page, under } = scenes();
    heldAnimations.on = true;
    slidePageIn({ page, under, reducedMotion: false });
    expect(glides).toEqual([{ duration: 300 }]);
    expect(page.style.transform).toBe('translateX(0%)');
    expect(under.style.transform).toBe('translateX(-30%)');
    finishAnimations();
    expect(page.style.transform).toBe('');
    expect(under.style.transform).toBe('');
  });

  it('with reduced motion it fades in over the page left, which stays', () => {
    const { page, under } = scenes();
    heldAnimations.on = true;
    slidePageIn({ page, under, reducedMotion: true });
    expect(glides).toEqual([{ duration: 200 }]);
    expect(page.style.opacity).toBe('1');
    expect(under.style.transform).toBe('');
    finishAnimations();
    expect(page.style.opacity).toBe('');
  });
});
