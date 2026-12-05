import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  dropPageCopy,
  holdPageCopy,
  leavingPage,
  markPageLeaving,
  pageRestoring,
  slidePageCopyOut,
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
  /** Every animation started, with its element. */
  let animations: { element: Element; frames: Keyframe[] }[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    animations = [];
    HTMLElement.prototype.animate = function animate(this: HTMLElement, frames: Keyframe[]) {
      animations.push({ element: this, frames });
      return { finished: Promise.resolve() } as unknown as Animation;
    } as unknown as HTMLElement['animate'];
  });
  afterEach(() => {
    dropPageCopy();
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
    document.body.innerHTML = '';
  });

  it('AC-006: lays an inert copy of the page shown over it, without the hidden tabs', () => {
    app();
    holdPageCopy(document);
    // Not in the document while the router builds the page coming back.
    expect(copies()).toHaveLength(0);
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

  it('AC-006: keeps what was typed and where lists were scrolled', () => {
    const { list, field } = app();
    list.scrollTop = 120;
    holdPageCopy(document);
    // The router changes the page meanwhile.
    list.scrollTop = 0;
    field.value = '';
    slidePageCopyOut({ reducedMotion: false });
    const copy = copies()[0]?.shadowRoot;
    expect(copy?.querySelector('input')?.value).toBe('Nudeln');
    expect(copy?.querySelector<HTMLElement>('.list')?.scrollTop).toBe(120);
  });

  it('takes one copy for one way back, however often it is asked', () => {
    app();
    holdPageCopy(document);
    holdPageCopy(document);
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

  it('AC-006: slides the copy out once it is drawn and removes it; meanwhile a page is restoring', () => {
    app();
    holdPageCopy(document);
    expect(slidePageCopyOut({ reducedMotion: false })).toBe(true);
    expect(pageRestoring()).toBe(true);
    // Once the copy is drawn.
    expect(animations).toHaveLength(0);
    vi.advanceTimersByTime(40);
    expect(animations).toHaveLength(1);
    expect(animations[0]?.element.hasAttribute('data-page-exit')).toBe(true);
    expect(animations[0]?.frames.at(-1)?.transform).toBe('translateX(100%)');
    vi.advanceTimersByTime(400);
    expect(copies()).toHaveLength(0);
    expect(pageRestoring()).toBe(false);
  });

  it('AC-006: the page coming back comes in from a third to the left with the copy', () => {
    app();
    holdPageCopy(document);
    const under = document.querySelector<HTMLElement>('[data-testid="scene-index"]');
    slidePageCopyOut({ reducedMotion: false, under });
    vi.advanceTimersByTime(40);
    expect(animations[1]?.element).toBe(under);
    expect(animations[1]?.frames[0]?.transform).toBe('translateX(-30%)');
    expect(animations[1]?.frames.at(-1)?.transform).toBe('translateX(0px)');
  });

  it('leaves out photos out of sight: decoding them again held the iPhone', () => {
    app();
    const photo = document.createElement('img');
    document.querySelector('[data-testid="scene-index"]')?.appendChild(photo);
    holdPageCopy(document);
    slidePageCopyOut({ reducedMotion: false });
    expect(copies()[0]?.shadowRoot?.querySelector('img')).toBeNull();
  });

  it('AC-009: with reduced motion the copy fades out over the page instead', () => {
    app();
    holdPageCopy(document);
    const under = document.querySelector<HTMLElement>('[data-testid="scene-index"]');
    slidePageCopyOut({ reducedMotion: true, under });
    vi.advanceTimersByTime(40);
    expect(animations).toHaveLength(1);
    expect(animations[0]?.frames.at(-1)).toEqual({ opacity: 0 });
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
