// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import {
  revealInScrollParent,
  revealScrollTop,
  scrollPlaceOf,
  scrollToTopOf,
} from './scroll-reveal';

const view = { top: 100, bottom: 700 };

describe('revealScrollTop (spec 0033, REQ-004)', () => {
  it('AC-012: a section that is fully visible needs no scrolling', () => {
    expect(
      revealScrollTop({ item: { top: 200, bottom: 600 }, view, scrollTop: 300, align: 'start' }),
    ).toBeNull();
    expect(
      revealScrollTop({ item: { top: 100, bottom: 700 }, view, scrollTop: 0, align: 'nearest' }),
    ).toBeNull();
  });

  it('below the visible area: start brings its top to the top of the view', () => {
    expect(
      revealScrollTop({ item: { top: 650, bottom: 900 }, view, scrollTop: 300, align: 'start' }),
    ).toBe(850);
  });

  it('above the visible area: its top comes to the top of the view', () => {
    expect(
      revealScrollTop({ item: { top: 40, bottom: 160 }, view, scrollTop: 300, align: 'start' }),
    ).toBe(240);
    expect(
      revealScrollTop({ item: { top: 40, bottom: 160 }, view, scrollTop: 300, align: 'nearest' }),
    ).toBe(240);
  });

  it('nearest scrolls only as far as the hidden part', () => {
    expect(
      revealScrollTop({ item: { top: 650, bottom: 760 }, view, scrollTop: 300, align: 'nearest' }),
    ).toBe(360);
  });

  it('taller than the view: nearest shows its top', () => {
    expect(
      revealScrollTop({ item: { top: 400, bottom: 1400 }, view, scrollTop: 0, align: 'nearest' }),
    ).toBe(300);
  });

  it('never scrolls above the start', () => {
    expect(
      revealScrollTop({ item: { top: 0, bottom: 50 }, view, scrollTop: 20, align: 'start' }),
    ).toBe(0);
  });
});

describe('scrollPlaceOf (spec 0180, REQ-007)', () => {
  it('AC-013: the list comes back where it stood, after its content was swapped meanwhile', () => {
    const area = document.createElement('div');
    area.style.overflowY = 'auto';
    const row = document.createElement('div');
    area.append(row);
    document.body.append(area);
    area.scrollTop = 420;
    const back = scrollPlaceOf(row);
    row.remove();
    area.scrollTop = 0;
    back?.();
    expect(area.scrollTop).toBe(420);
    area.remove();
  });

  it('nothing scrolls around it: nothing to put back', () => {
    const row = document.createElement('div');
    document.body.append(row);
    expect(scrollPlaceOf(row)).toBeUndefined();
    expect(scrollPlaceOf(null)).toBeUndefined();
    row.remove();
  });
});

describe('revealInScrollParent under the floating tab bar (spec 0227, REQ-003)', () => {
  it('AC-011: a row behind the bar is not in view; it comes to stand above it', () => {
    const area = document.createElement('div');
    area.style.overflowY = 'auto';
    const row = document.createElement('div');
    const room = document.createElement('div');
    room.dataset.barRoom = 'end';
    Object.defineProperty(room, 'offsetHeight', { configurable: true, value: 77 });
    area.append(row, room);
    document.body.append(area);
    area.getBoundingClientRect = () => ({ top: 0, bottom: 800 }) as DOMRect;
    row.getBoundingClientRect = () => ({ top: 740, bottom: 790 }) as DOMRect;
    revealInScrollParent(row, { align: 'nearest' });
    expect(area.scrollTop).toBe(790 - (800 - 77));
    // The keyboard took the bar away: nothing covers the row.
    area.scrollTop = 0;
    Object.defineProperty(room, 'offsetHeight', { configurable: true, value: 0 });
    revealInScrollParent(row, { align: 'nearest' });
    expect(area.scrollTop).toBe(0);
    area.remove();
  });
});

describe('scrollToTopOf (spec 0207, REQ-019)', () => {
  it('AC-019 (L13-08): the next step of a window starts at its top, not where the last one stood', () => {
    const area = document.createElement('div');
    area.style.overflowY = 'auto';
    const row = document.createElement('div');
    area.append(row);
    document.body.append(area);
    area.scrollTop = 420;
    scrollToTopOf(row);
    expect(area.scrollTop).toBe(0);
    area.remove();
    expect(() => scrollToTopOf(null)).not.toThrow();
  });
});
