import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  openBackLayers,
  subscribeBackLayers,
  useBackLayer,
  type BackLayerChange,
} from './back-layer';
import { Menu } from './choice';
import { Sheet } from './overlay';
import { PhotoViewer } from './photo-viewer';
import { Popover } from './popover';
import { Text } from './primitives';

function setWindowWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: width,
  });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

afterEach(async () => {
  setWindowWidth(0);
  cleanup();
  await Promise.resolve();
  document.body.querySelectorAll('[data-sheet-exit]').forEach((copy) => copy.remove());
});

/** The top layer's Back, as the browser history would call it. */
function back() {
  const top = openBackLayers().at(-1);
  if (!top) throw new Error('no layer open');
  act(() => top.back());
}

function Layer(props: { active: boolean; onBack: () => void }) {
  useBackLayer(props.active, props.onBack);
  return null;
}

describe('useBackLayer (spec 0190, REQ-001)', () => {
  it('AC-001: a layer is open while active, newest last, and tells the history', () => {
    const changes: BackLayerChange[] = [];
    const stop = subscribeBackLayers((change) => changes.push(change));
    const first = vi.fn();
    const second = vi.fn();
    const view = render(
      <>
        <Layer active onBack={first} />
        <Layer active={false} onBack={second} />
      </>,
    );
    expect(openBackLayers()).toHaveLength(1);
    view.rerender(
      <>
        <Layer active onBack={first} />
        <Layer active onBack={second} />
      </>,
    );
    expect(openBackLayers()).toHaveLength(2);
    back();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    view.unmount();
    expect(openBackLayers()).toHaveLength(0);
    expect(changes.map((change) => change.kind)).toEqual(['open', 'open', 'close', 'close']);
    stop();
  });

  it('calls the latest Back, without opening the layer anew', () => {
    const changes: BackLayerChange[] = [];
    const stop = subscribeBackLayers((change) => changes.push(change));
    const before = vi.fn();
    const after = vi.fn();
    const view = render(<Layer active onBack={before} />);
    view.rerender(<Layer active onBack={after} />);
    back();
    expect(after).toHaveBeenCalledTimes(1);
    expect(before).not.toHaveBeenCalled();
    expect(changes).toHaveLength(1);
    stop();
  });
});

describe('the layers of packages/ui (spec 0190)', () => {
  it('AC-001, AC-010: an open window is a layer; Back goes its way of Escape (`onClose`)', () => {
    const onClose = vi.fn();
    const view = render(
      <Sheet visible={false} onClose={onClose} title="Mitteilungen" size="s">
        <Text>Nichts fällig</Text>
      </Sheet>,
    );
    expect(openBackLayers()).toHaveLength(0);
    view.rerender(
      <Sheet visible onClose={onClose} title="Mitteilungen" size="s">
        <Text>Nichts fällig</Text>
      </Sheet>,
    );
    expect(openBackLayers()).toHaveLength(1);
    back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('AC-006: a window under a question is not the top layer; the question is', () => {
    const below = vi.fn();
    const question = vi.fn();
    render(
      <>
        <Sheet visible onClose={below} title="Nudeln" size="m">
          <Text>Zusatz</Text>
        </Sheet>
        <Sheet visible onClose={question} title="Änderungen verwerfen?" size="s">
          <Text>?</Text>
        </Sheet>
      </>,
    );
    back();
    expect(question).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });

  it('AC-002: an open menu is a layer; Back closes it without choosing', async () => {
    const onChange = vi.fn();
    render(
      <Menu
        label="Zuletzt"
        accessibilityLabel="Sortierung: Zuletzt"
        options={[
          { value: 'recent', label: 'Zuletzt' },
          { value: 'name', label: 'Name' },
        ]}
        value="recent"
        onChange={onChange}
        testID="sort"
      />,
    );
    expect(openBackLayers()).toHaveLength(0);
    fireEvent.click(screen.getByTestId('sort'));
    await screen.findByRole('menu');
    expect(openBackLayers()).toHaveLength(1);
    back();
    expect(screen.getByTestId('sort').getAttribute('aria-expanded')).toBe('false');
    expect(openBackLayers()).toHaveLength(0);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('AC-002: the panel of a popover on wider screens is a layer', async () => {
    setWindowWidth(1200);
    render(
      <Popover
        label="2026"
        accessibilityLabel="Zeitraum: 2026"
        title="Zeitraum"
        doneLabel="Fertig"
        testID="period"
      >
        <Text>Jahre</Text>
      </Popover>,
    );
    fireEvent.click(screen.getByTestId('period'));
    await screen.findByTestId('period-panel');
    expect(openBackLayers()).toHaveLength(1);
    back();
    expect(screen.getByTestId('period').getAttribute('aria-expanded')).toBe('false');
  });

  it('a photo shown over the page is a layer; Back closes it like Escape', () => {
    const onClose = vi.fn();
    render(
      <PhotoViewer sources={[{ uri: 'blob:amrit' }]} closeLabel="Schließen" onClose={onClose} />,
    );
    expect(openBackLayers()).toHaveLength(1);
    back();
    expect(onClose).toHaveBeenCalled();
  });
});

describe('Back in a step of a window (spec 0220, A15-04)', () => {
  it('spec 0220, AC-014 (A15-04): Back in a step goes one step back like its „‹ Zurück“, the window stays open', () => {
    const onClose = vi.fn();
    const stepBack = vi.fn();
    render(
      <Sheet visible onClose={onClose} stepBack={stepBack} title="Rezept anlegen" size="l">
        <Text>Name</Text>
      </Sheet>,
    );
    back();
    expect(stepBack).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(openBackLayers()).toHaveLength(1);
  });

  it('spec 0220, AC-014: Back in a step whose head says „‹ Zurück“ runs that button', () => {
    const onClose = vi.fn();
    const toMain = vi.fn();
    render(
      <Sheet
        visible
        onClose={onClose}
        title="Bereich für Brot"
        size="m"
        step={1}
        actions={{ cancel: { label: 'Zurück', icon: 'chevron-left', onPress: toMain } }}
      >
        <Text>Bereiche</Text>
      </Sheet>,
    );
    back();
    expect(toMain).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('spec 0220, AC-014: on the first step Back still closes the way Escape does, also with an „Abbrechen“', () => {
    const onClose = vi.fn();
    const cancel = vi.fn();
    render(
      <Sheet
        visible
        onClose={onClose}
        title="Hinzufügen"
        size="l"
        actions={{ cancel: { label: 'Abbrechen', onPress: cancel } }}
      >
        <Text>Suche</Text>
      </Sheet>,
    );
    back();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
  });
});
