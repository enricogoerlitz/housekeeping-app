import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { openBackLayers, useBackLayer } from './back-layer';
import { IconButton } from './controls';
import {
  ListDetail,
  useListDetailClose,
  useListDetailGuard,
  type ListDetailGuard,
} from './list-detail';
import { Sheet } from './overlay';
import { Text } from './primitives';

function setWindowWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: width,
  });
  window.dispatchEvent(new Event('resize'));
}

afterEach(() => setWindowWidth(0));

const placeholder = { icon: 'check' as const, title: 'Wähl eine Aufgabe aus', text: 'Links' };

describe('ListDetail (spec 0005, concept 2.11)', () => {
  it('phone: only the list shows, never the detail or the placeholder', () => {
    setWindowWidth(390);
    render(
      <ListDetail
        testID="ld"
        list={<Text>Liste</Text>}
        detail={<Text>Detail</Text>}
        placeholder={placeholder}
      />,
    );
    expect(screen.getByText('Liste')).toBeTruthy();
    expect(screen.queryByText('Detail')).toBeNull();
    expect(screen.queryByTestId('ld-detail')).toBeNull();
    expect(screen.queryByText('Wähl eine Aufgabe aus')).toBeNull();
  });

  it('tablet: list and the chosen detail side by side', () => {
    setWindowWidth(900);
    render(
      <ListDetail
        testID="ld"
        list={<Text>Liste</Text>}
        detail={<Text>Detail</Text>}
        placeholder={placeholder}
        listWidth={320}
      />,
    );
    expect(screen.getByTestId('ld-list').textContent).toBe('Liste');
    expect(screen.getByTestId('ld-detail').textContent).toBe('Detail');
    expect(screen.queryByTestId('ld-placeholder')).toBeNull();
  });

  it('spec 0197 AC-001: at 820 points (iPad upright) only the list shows, like on phones', () => {
    setWindowWidth(820);
    render(
      <ListDetail
        testID="ld"
        list={<Text>Liste</Text>}
        detail={<Text>Detail</Text>}
        placeholder={placeholder}
      />,
    );
    expect(screen.getByText('Liste')).toBeTruthy();
    expect(screen.queryByTestId('ld-detail')).toBeNull();
    expect(screen.queryByText('Wähl eine Aufgabe aus')).toBeNull();
  });

  it('desktop: nothing chosen shows the placeholder as a heading with its text', () => {
    setWindowWidth(1280);
    render(<ListDetail testID="ld" list={<Text>Liste</Text>} placeholder={placeholder} />);
    const empty = screen.getByTestId('ld-placeholder');
    expect(screen.getByRole('heading', { name: 'Wähl eine Aufgabe aus' })).toBeTruthy();
    expect(empty.textContent).toBe('Wähl eine Aufgabe ausLinks');
  });

  it('without testID the parts have no test ids', () => {
    setWindowWidth(1280);
    const { container } = render(
      <ListDetail list={<Text>Liste</Text>} placeholder={{ icon: 'check', title: 'Leer' }} />,
    );
    expect(container.querySelector('[data-testid]')).toBeNull();
    expect(container.textContent).toBe('ListeLeer');
  });
});

describe('ListDetail detailKey (spec 0107, REQ-005)', () => {
  const show = (detailKey: string, text: string) => (
    <ListDetail
      testID="ld"
      list={<Text>Liste</Text>}
      detail={<Text>{text}</Text>}
      detailKey={detailKey}
      placeholder={placeholder}
    />
  );

  it('AC-017: another entry starts at the top of the detail column', () => {
    setWindowWidth(1280);
    const view = render(show('lasagne', 'Lasagne'));
    screen.getByTestId('ld-detail').scrollTop = 600;
    view.rerender(show('linsensuppe', 'Linsensuppe'));
    expect(screen.getByTestId('ld-detail').scrollTop).toBe(0);
    expect(screen.getByTestId('ld-detail').textContent).toBe('Linsensuppe');
  });

  it('AC-020: the same entry changing keeps the place', () => {
    setWindowWidth(1280);
    const view = render(show('lasagne', 'Lasagne'));
    screen.getByTestId('ld-detail').scrollTop = 600;
    view.rerender(show('lasagne', 'Lasagne (geändert)'));
    expect(screen.getByTestId('ld-detail').scrollTop).toBe(600);
  });
});

describe('ListDetail as a layer (spec 0203, D12-01, D12-02)', () => {
  function Close(props: { onPress: () => void }) {
    const ref = useListDetailClose();
    return (
      <IconButton ref={ref} icon="x" label="Schließen" onPress={props.onPress} testID="close" />
    );
  }

  function Above() {
    useBackLayer(true, () => undefined);
    return null;
  }

  const open = (onClose: () => void, extra?: ReactNode) => (
    <ListDetail
      testID="ld"
      list={<Text>Liste</Text>}
      detail={
        <>
          <Close onPress={onClose} />
          {extra}
        </>
      }
      detailKey="lasagne"
      onClose={onClose}
      placeholder={placeholder}
    />
  );

  afterEach(() => cleanup());

  it('AC-015 (D12-01): an entry beside the list is a layer; Back closes it the way ✕ does', () => {
    setWindowWidth(1280);
    const onClose = vi.fn();
    const view = render(open(onClose));
    expect(openBackLayers()).toHaveLength(1);
    act(() => openBackLayers().at(-1)?.back());
    expect(onClose).toHaveBeenCalledTimes(1);
    view.rerender(<ListDetail list={<Text>Liste</Text>} placeholder={placeholder} />);
    expect(openBackLayers()).toHaveLength(0);
  });

  it("AC-015 (D12-01): Back and Escape go the ✕'s own way where it asks first", () => {
    setWindowWidth(1280);
    const onClose = vi.fn();
    const ask = vi.fn();
    function AskingClose() {
      const ref = useListDetailClose(ask);
      return <IconButton ref={ref} icon="x" label="Schließen" onPress={ask} testID="close" />;
    }
    render(
      <ListDetail
        list={<Text>Liste</Text>}
        detail={<AskingClose />}
        onClose={onClose}
        placeholder={placeholder}
      />,
    );
    act(() => openBackLayers().at(-1)?.back());
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyUp(window, { key: 'Escape' });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('spec 0215, AC-008 (Y14-02): the question Escape asks stays open; the same key going up does not close it', async () => {
    setWindowWidth(1280);
    function Asking() {
      const [asking, setAsking] = useState(false);
      const ref = useListDetailClose(() => setAsking(true));
      return (
        <>
          <IconButton ref={ref} icon="x" label="Schließen" onPress={() => setAsking(true)} />
          <Sheet
            visible={asking}
            onClose={() => setAsking(false)}
            title="Änderungen verwerfen?"
            size="s"
          >
            <Text>Frage</Text>
          </Sheet>
        </>
      );
    }
    render(
      <ListDetail
        list={<Text>Liste</Text>}
        detail={<Asking />}
        onClose={() => undefined}
        placeholder={placeholder}
      />,
    );
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyUp(document, { key: 'Escape' });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('dialog', { name: 'Änderungen verwerfen?' })).not.toBeNull();
  });

  it('AC-015 (D12-01): no layer on phones, without a detail or without a way to close it', () => {
    setWindowWidth(390);
    const view = render(open(vi.fn()));
    expect(openBackLayers()).toHaveLength(0);
    setWindowWidth(1280);
    view.rerender(
      <ListDetail
        list={<Text>Liste</Text>}
        detail={<Text>Detail</Text>}
        placeholder={placeholder}
      />,
    );
    expect(openBackLayers()).toHaveLength(0);
  });

  it('AC-015 (D12-01): Escape closes it while nothing stands above and no field has the focus', () => {
    setWindowWidth(1280);
    const onClose = vi.fn();
    const view = render(open(onClose, <input aria-label="Notiz" />));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyUp(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => screen.getByLabelText('Notiz').focus());
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyUp(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => (document.activeElement as HTMLElement | null)?.blur());
    view.rerender(
      <>
        {open(onClose)}
        <Above />
      </>,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyUp(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('AC-015 (D12-02): opened, the focus goes to its ✕; closed, back to the button that opened it', async () => {
    setWindowWidth(1280);
    const onClose = vi.fn();
    const opener = <button data-testid="lasagne-beside">Lasagne rechts öffnen</button>;
    // As in Erleben: the list is built anew beside the entry, the opener is gone meanwhile.
    const view = render(opener);
    act(() => screen.getByTestId('lasagne-beside').focus());
    view.rerender(open(onClose));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('close')));
    view.rerender(opener);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('lasagne-beside')));
  });

  it('AC-015 (D12-02): without a ✕ the focus goes to the heading of the entry', async () => {
    setWindowWidth(1280);
    render(
      <ListDetail
        list={<Text>Liste</Text>}
        detail={
          <Text variant="heading" heading>
            Rewe
          </Text>
        }
        detailKey="rewe"
        onClose={vi.fn()}
        placeholder={placeholder}
      />,
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Rewe' })),
    );
  });

  it('AC-015 (D12-02): a field being typed in keeps the focus when an entry opens', async () => {
    setWindowWidth(1280);
    const view = render(<input aria-label="Suche" />);
    act(() => screen.getByLabelText('Suche').focus());
    view.rerender(
      <>
        <input aria-label="Suche" />
        {open(vi.fn())}
      </>,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement).toBe(screen.getByLabelText('Suche'));
  });

  describe('spec 0220, REQ-007 (C15-05): what is typed beside the list is asked for', () => {
    function Panel(props: { leave?: (then: () => void) => void }) {
      useListDetailClose(undefined, props.leave);
      return <Text>Aufgabe bearbeiten</Text>;
    }
    function Page(props: {
      onGuard: (guard: ListDetailGuard) => void;
      leave?: (then: () => void) => void;
      shown?: boolean;
      onClose?: () => void;
    }) {
      const guard = useListDetailGuard();
      props.onGuard(guard);
      return (
        <ListDetail
          guard={guard}
          list={<Text>Liste</Text>}
          detail={props.shown === false ? undefined : <Panel leave={props.leave} />}
          detailKey="muell"
          onClose={props.onClose ?? (() => undefined)}
          placeholder={placeholder}
        />
      );
    }

    it('AC-010: another row asks the detail first; only its answer opens the other row', () => {
      setWindowWidth(1280);
      let guard: ListDetailGuard | undefined;
      const asked: (() => void)[] = [];
      render(<Page onGuard={(next) => (guard = next)} leave={(then) => asked.push(then)} />);
      const other = vi.fn();
      act(() => guard?.leave(other));
      expect(asked).toHaveLength(1);
      expect(other).not.toHaveBeenCalled();
      // „Verwerfen“.
      act(() => asked[0]?.());
      expect(other).toHaveBeenCalledTimes(1);
    });

    it('AC-010: nothing to ask (no detail, or one that does not ask): the other row opens at once', () => {
      setWindowWidth(1280);
      let guard: ListDetailGuard | undefined;
      const other = vi.fn();
      const view = render(<Page onGuard={(next) => (guard = next)} />);
      act(() => guard?.leave(other));
      expect(other).toHaveBeenCalledTimes(1);
      const asked = vi.fn();
      view.rerender(<Page onGuard={(next) => (guard = next)} leave={asked} shown={false} />);
      act(() => guard?.leave(other));
      expect(asked).not.toHaveBeenCalled();
      expect(other).toHaveBeenCalledTimes(2);
    });

    it('AC-011: ✕ through the list, Back and Escape ask the detail that asks, then close', () => {
      setWindowWidth(1280);
      const onClose = vi.fn();
      const asked: (() => void)[] = [];
      render(
        <Page onGuard={() => undefined} leave={(then) => asked.push(then)} onClose={onClose} />,
      );
      act(() => (document.activeElement as HTMLElement | null)?.blur());
      fireEvent.keyDown(window, { key: 'Escape' });
      fireEvent.keyUp(window, { key: 'Escape' });
      act(() => openBackLayers().at(-1)?.back());
      expect(asked).toHaveLength(2);
      expect(onClose).not.toHaveBeenCalled();
      act(() => asked[0]?.());
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
