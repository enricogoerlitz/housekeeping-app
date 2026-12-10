import { afterEach, describe, expect, it, vi } from 'vitest';

import { markPageLeaving } from './page-exit';
import { fadeOutCopy } from './sheet-exit.web';

/** A window's layer in the body, as react-native-web's Modal puts it, and the page under it. */
function windowOverPage(): { layer: HTMLElement; node: HTMLElement; scene: HTMLElement } {
  document.body.innerHTML = `
    <div id="root"><div data-testid="scene-kalender"></div></div>
    <div class="layer"><div data-sheet-part="panel">Eislaufen</div></div>`;
  const layer = document.querySelector<HTMLElement>('.layer');
  const node = document.querySelector<HTMLElement>('[data-sheet-part="panel"]');
  const scene = document.querySelector<HTMLElement>('[data-testid="scene-kalender"]');
  if (!layer || !node || !scene) throw new Error('page missing');
  return { layer, node, scene };
}

describe('a window removed by its page (spec 0029, REQ-001; spec 0088, decision 4)', () => {
  afterEach(() => {
    markPageLeaving(null);
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('AC-003: stays with its page when a page slides in over it, without moving', async () => {
    vi.useFakeTimers();
    const { layer, node, scene } = windowOverPage();
    markPageLeaving(scene);
    fadeOutCopy(node, { slide: true, ms: 250 });
    layer.remove();
    await Promise.resolve();
    const copy = document.querySelector('[data-sheet-exit]');
    expect(copy?.parentElement).toBe(scene);
    expect(copy?.textContent).toBe('Eislaufen');
    vi.advanceTimersByTime(500);
    expect(document.querySelector('[data-sheet-exit]')).toBeNull();
  });

  it('spec 0119 AC-020: the copy shows the times chosen in the selects, not "– : 00"', async () => {
    vi.useFakeTimers();
    const { layer, node, scene } = windowOverPage();
    const options = (values: string[]) =>
      values.map((value) => `<option value="${value}">${value || '–'}</option>`).join('');
    node.innerHTML = `<select data-testid="hour">${options(['', '18', '19'])}</select>
      <select data-testid="minute">${options(['', '00', '30'])}</select>`;
    const pick = (root: ParentNode, testId: string) =>
      root.querySelector<HTMLSelectElement>(`[data-testid="${testId}"]`);
    // Chosen by the person, not by markup: the "selected" attribute stays unset.
    const hour = pick(node, 'hour');
    const minute = pick(node, 'minute');
    if (!hour || !minute) throw new Error('selects missing');
    hour.value = '19';
    minute.value = '30';
    markPageLeaving(scene);
    fadeOutCopy(node, { slide: true, ms: 250 });
    layer.remove();
    await Promise.resolve();
    const copy = document.querySelector<HTMLElement>('[data-sheet-exit]');
    if (!copy) throw new Error('copy missing');
    expect(pick(copy, 'hour')?.value).toBe('19');
    expect(pick(copy, 'minute')?.value).toBe('30');
  });

  it('otherwise its copy goes in its own place among the layers of the body', async () => {
    const { layer, node, scene } = windowOverPage();
    const added: Node[] = [];
    const watch = new MutationObserver((records) =>
      records.forEach((record) => added.push(...record.addedNodes)),
    );
    watch.observe(document.body, { childList: true });
    fadeOutCopy(node, { slide: true, ms: 250 });
    layer.remove();
    await Promise.resolve();
    await Promise.resolve();
    watch.disconnect();
    expect(scene.querySelector('[data-sheet-exit]')).toBeNull();
    expect(
      added.some((child) => child instanceof HTMLElement && child.hasAttribute('data-sheet-exit')),
    ).toBe(true);
  });
});
