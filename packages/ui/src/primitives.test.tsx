import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Divider, Icon, Row, Stack, Surface, Text, useColor, type ColorToken } from './primitives';
import { ThemeProvider, ToneContext } from './theme-context';
import { getTheme } from './themes';

describe('Text', () => {
  it('a heading is a heading for screen readers', () => {
    render(<Text heading>Rezepte</Text>);
    expect(screen.getByRole('heading', { name: 'Rezepte' })).toBeTruthy();
  });

  it('renders an icon', () => {
    const { container } = render(<Icon name="check" />);
    expect(container.querySelector('svg')).toBeTruthy();
  });

  it('plain text is no heading', () => {
    render(<Text testID="t">Milch</Text>);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByTestId('t').textContent).toBe('Milch');
  });

  it('strike draws the text crossed out', () => {
    render(
      <Text strike testID="t">
        Milch
      </Text>,
    );
    expect(screen.getByTestId('t').style.textDecorationLine).toBe('line-through');
  });

  it('spec 0057 AC-021: title roles break between words only, never by automatic hyphenation', () => {
    render(
      <>
        <Text variant="rowTitle" testID="title">
          Halloumi-Pfanne
        </Text>
        <Text variant="cardTitle" testID="card">
          Spaghetti Bolognese
        </Text>
        <Text testID="body">Rindfleischetikettierung</Text>
      </>,
    );
    expect(screen.getByTestId('title').style.getPropertyValue('hyphens')).toBe('manual');
    expect(screen.getByTestId('card').style.getPropertyValue('hyphens')).toBe('manual');
    expect(screen.getByTestId('body').style.getPropertyValue('hyphens')).toBe('');
  });

  it('spec 0057 AC-022, AC-023: with wholeWords a word wider than the line cuts the title to one line with "…"', () => {
    vi.useFakeTimers();
    render(
      <Text variant="caption" numberOfLines={2} wholeWords testID="tile">
        Kichererbsen-Eintopf
      </Text>,
    );
    const tile = screen.getByTestId('tile');
    // Words are not broken inside, so a too long one overflows and can be told.
    expect(tile.style.getPropertyValue('overflow-wrap')).toBe('normal');
    expect(oneLine(tile)).toBe(false);
    Object.defineProperty(tile, 'scrollWidth', { configurable: true, value: 96 });
    Object.defineProperty(tile, 'clientWidth', { configurable: true, value: 80 });
    layout(tile, 80, 32);
    expect(oneLine(tile)).toBe(true);
    vi.useRealTimers();
  });

  it('spec 0057 AC-021: with wholeWords a title whose words fit keeps its lines', () => {
    vi.useFakeTimers();
    render(
      <Text variant="cardTitle" numberOfLines={2} wholeWords testID="card">
        Halloumi-Pfanne
      </Text>,
    );
    const card = screen.getByTestId('card');
    Object.defineProperty(card, 'scrollWidth', { configurable: true, value: 140 });
    Object.defineProperty(card, 'clientWidth', { configurable: true, value: 140 });
    layout(card, 140, 46);
    expect(oneLine(card)).toBe(false);
    vi.useRealTimers();
  });

  it('spec 0073 AC-008: a cut title whose own width changes with the cut stays cut (no flicker)', () => {
    vi.useFakeTimers();
    render(
      <Text numberOfLines={2} wholeWords testID="entry">
        Saraj (Bester Burek)
      </Text>,
    );
    const entry = screen.getByTestId('entry');
    Object.defineProperty(entry, 'scrollWidth', { configurable: true, value: 96 });
    Object.defineProperty(entry, 'clientWidth', { configurable: true, value: 80 });
    layout(entry, 80, 44);
    expect(oneLine(entry)).toBe(true);
    // Cut to one line with "…" the text box takes the whole column: another width, same column.
    layout(entry, 99, 22);
    expect(oneLine(entry)).toBe(true);
    layout(entry, 99, 22);
    expect(oneLine(entry)).toBe(true);
    // A real change of the column afterwards measures again.
    Object.defineProperty(entry, 'scrollWidth', { configurable: true, value: 140 });
    Object.defineProperty(entry, 'clientWidth', { configurable: true, value: 140 });
    layout(entry, 140, 22);
    expect(oneLine(entry)).toBe(false);
    vi.useRealTimers();
  });

  it('spec 0070, AC-041: a title cut before starts cut when it mounts again (a tab or day swipe), no flash', () => {
    vi.useFakeTimers();
    const view = render(
      <Text numberOfLines={2} wholeWords testID="again">
        Eislaufen (Hohenschönhausen)
      </Text>,
    );
    const first = screen.getByTestId('again');
    Object.defineProperty(first, 'scrollWidth', { configurable: true, value: 180 });
    Object.defineProperty(first, 'clientWidth', { configurable: true, value: 120 });
    layout(first, 120, 44);
    expect(oneLine(first)).toBe(true);
    layout(first, 150, 22);
    view.unmount();
    render(
      <Text numberOfLines={2} wholeWords testID="again">
        Eislaufen (Hohenschönhausen)
      </Text>,
    );
    expect(oneLine(screen.getByTestId('again'))).toBe(true);
    vi.useRealTimers();
  });

  it('spec 0082 AC-003: a title with a word too wide starts cut in its first frame, before any layout event', () => {
    // The neighbouring day drawn beside the swipe and the day it brings mount anew: their title
    // must not show two lines for a frame and then one with "…".
    const proto = HTMLElement.prototype;
    const wide = (element: HTMLElement) => element.dataset.testid === 'fresh';
    Object.defineProperty(proto, 'scrollWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return wide(this) ? 180 : 0;
      },
    });
    Object.defineProperty(proto, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return wide(this) ? 130 : 0;
      },
    });
    try {
      render(
        <Text variant="cardTitle" numberOfLines={2} wholeWords testID="fresh">
          Sport (Schwimmhalle Friedrichshain-Kreuzberg Langbahn)
        </Text>,
      );
      expect(oneLine(screen.getByTestId('fresh'))).toBe(true);
    } finally {
      Reflect.deleteProperty(proto, 'scrollWidth');
      Reflect.deleteProperty(proto, 'clientWidth');
    }
  });

  it('spec 0082 AC-003: a title whose words fit keeps its two lines from the first frame', () => {
    render(
      <Text variant="cardTitle" numberOfLines={2} wholeWords testID="fits">
        Sport (Fitnessstudio Prenzlauer Berg)
      </Text>,
    );
    expect(oneLine(screen.getByTestId('fits'))).toBe(false);
  });

  it('N-18 (review 0004): with hangingHyphens "Kichererbsen-" keeps its hyphen, which may stand past the line', () => {
    vi.useFakeTimers();
    render(
      <Text numberOfLines={2} wholeWords hangingHyphens testID="line">
        Kichererbsen-Eintopf
      </Text>,
    );
    const line = screen.getByTestId('line');
    // Breaks only after the hyphen; the hyphen gets room past the line, the line keeps its width.
    expect(line.style.getPropertyValue('overflow-wrap')).toBe('normal');
    const hang = parseFloat(line.style.getPropertyValue('padding-right'));
    expect(hang).toBeGreaterThan(0);
    expect(parseFloat(line.style.getPropertyValue('margin-right'))).toBe(-hang);
    // The hyphen standing past the line is no word too long.
    Object.defineProperty(line, 'scrollWidth', { configurable: true, value: 100 + hang - 1 });
    Object.defineProperty(line, 'clientWidth', { configurable: true, value: 100 });
    layout(line, 100, 44);
    expect(oneLine(line)).toBe(false);
    // A word wider than that is.
    Object.defineProperty(line, 'scrollWidth', { configurable: true, value: 100 + hang + 10 });
    layout(line, 101, 44);
    expect(oneLine(line)).toBe(true);
    vi.useRealTimers();
  });

  it('spec 0220, AC-013 (A15-02): the hyphen past the line is drawn, not cut with "…" (three cards: "Kichererbs…" / "Eintopf")', () => {
    vi.useFakeTimers();
    render(
      <Text numberOfLines={2} wholeWords hangingHyphens testID="hang">
        Kichererbsen-Eintopf
      </Text>,
    );
    const line = screen.getByTestId('hang');
    // "Kichererbsen-" a pixel wider than the line: Chrome put "…" into line 1 for it.
    expect(line.style.getPropertyValue('text-overflow')).toBe('clip');
    // A word too wide for the hang cuts the title to one line, with "…" as before.
    Object.defineProperty(line, 'scrollWidth', { configurable: true, value: 140 });
    Object.defineProperty(line, 'clientWidth', { configurable: true, value: 100 });
    layout(line, 100, 44);
    expect(oneLine(line)).toBe(true);
    expect(line.style.getPropertyValue('text-overflow')).not.toBe('clip');
    vi.useRealTimers();
  });

  it('spec 0220, AC-013 (A15-02): a word without a hyphen gets no hang: running into that room it is cut, not clipped', () => {
    // A canvas stand-in: 7 px per character.
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return { font: '', measureText: (piece: string) => ({ width: piece.length * 7 }) };
        }
      },
    );
    const proto = HTMLElement.prototype;
    const box = (element: HTMLElement) => element.dataset.testid?.startsWith('w-') === true;
    const hang = 7; // body text: 16 px
    Object.defineProperty(proto, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return box(this) ? 100 : 0;
      },
    });
    Object.defineProperty(proto, 'scrollWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return box(this) ? 100 + hang - 1 : 0;
      },
    });
    try {
      // The line is 100 - 7 = 93 px: "Hühnersuppchen" (98) is too wide, "Kichererbsen-" (91) fits.
      render(
        <>
          <Text numberOfLines={2} wholeWords hangingHyphens testID="w-soup">
            Kalte Hühnersuppchen
          </Text>
          <Text numberOfLines={2} wholeWords hangingHyphens testID="w-stew">
            Kichererbsen-Eintopf
          </Text>
        </>,
      );
      // Cut: the whole words that fit on line 1, the rest on a last line with "…" (spec 0205).
      const soup = screen.getByTestId('w-soup');
      expect(soup.textContent).toBe('Kalte\nHühnersuppchen');
      expect(soup.style.getPropertyValue('text-overflow')).not.toBe('clip');
      const stew = screen.getByTestId('w-stew');
      expect(stew.textContent).toBe('Kichererbsen-Eintopf');
      expect(stew.style.getPropertyValue('text-overflow')).toBe('clip');
    } finally {
      Reflect.deleteProperty(proto, 'scrollWidth');
      Reflect.deleteProperty(proto, 'clientWidth');
      vi.unstubAllGlobals();
    }
  });
});

// onLayout in react-native-web comes from a ResizeObserver, which jsdom lacks: this one reports
// the size a test gives a view.
let reportResize: ((entries: { target: Element }[]) => void) | undefined;
Object.defineProperty(globalThis, 'ResizeObserver', {
  configurable: true,
  value: class {
    constructor(callback: (entries: { target: Element }[]) => void) {
      reportResize = callback;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});
/** react-native-web draws one line with "…" by classes: no wrapping, text-overflow ellipsis. */
function oneLine(node: Element): boolean {
  return node.className.includes('r-whiteSpace') && node.className.includes('r-textOverflow');
}
function layout(node: Element, width: number, height: number) {
  Object.defineProperty(node, 'offsetWidth', { configurable: true, value: width });
  Object.defineProperty(node, 'offsetHeight', { configurable: true, value: height });
  act(() => {
    reportResize?.([{ target: node }]);
    vi.advanceTimersByTime(0);
  });
}

function Colors(props: { fallback?: ColorToken }) {
  const resolved = {
    text: useColor('text'),
    muted: useColor('muted'),
    accent: useColor('accent'),
    onAccent: useColor('onAccent'),
    success: useColor('success'),
    onSuccess: useColor('onSuccess'),
    warn: useColor('warn'),
    star: useColor('star'),
    due: useColor('due'),
    removed: useColor('removed'),
    none: useColor(undefined, props.fallback),
  };
  return <span data-testid="colors">{JSON.stringify(resolved)}</span>;
}
const read = () =>
  JSON.parse(screen.getByTestId('colors').textContent ?? '{}') as Record<string, string>;

describe('useColor', () => {
  it('resolves every token from the theme', () => {
    const c = getTheme('klar', 'dark').colors;
    render(
      <ThemeProvider themeId="klar" mode="dark">
        <Colors />
      </ThemeProvider>,
    );
    expect(read()).toEqual({
      text: c.text,
      muted: c.textMuted,
      accent: c.accent,
      onAccent: c.onAccent,
      success: c.success,
      onSuccess: c.onSuccess,
      warn: c.warnText,
      star: c.star,
      due: c.due,
      removed: c.removedText,
      none: c.text,
    });
  });

  it('without a token it takes the fallback', () => {
    render(<Colors fallback="muted" />);
    expect(read().none).toBe(getTheme('markthalle', 'light').colors.textMuted);
  });

  it('on a tone tile text, muted and accent take the tile foreground; the rest stays', () => {
    const c = getTheme('markthalle', 'light').colors;
    render(
      <ToneContext.Provider value={{ fg: '#123456' }}>
        <Colors />
      </ToneContext.Provider>,
    );
    const colors = read();
    expect([colors.text, colors.muted, colors.accent]).toEqual(['#123456', '#123456', '#123456']);
    expect(colors.success).toBe(c.success);
    expect(colors.onAccent).toBe(c.onAccent);
  });
});

describe('Surface', () => {
  it('resets an inherited tone, so text on it uses the normal colours again', () => {
    const c = getTheme('markthalle', 'light').colors;
    render(
      <ToneContext.Provider value={{ fg: '#123456' }}>
        <Surface testID="card" sunken padding={0}>
          <Colors />
        </Surface>
      </ToneContext.Provider>,
    );
    expect(screen.getByTestId('card')).toBeTruthy();
    expect(read().text).toBe(c.text);
  });

  it('a card with a border theme shows its content', () => {
    render(
      <ThemeProvider themeId="klar" mode="light">
        <Surface testID="card">
          <Text>Inhalt</Text>
        </Surface>
      </ThemeProvider>,
    );
    expect(screen.getByTestId('card').textContent).toBe('Inhalt');
  });
});

describe('layout helpers', () => {
  it('Row, Stack and Divider keep their children in order', () => {
    const { container } = render(
      <Stack gap={4}>
        <Row gap={2} wrap justify="space-between">
          <Text>A</Text>
          <Text>B</Text>
        </Row>
        <Divider inset={16} />
        <Row>
          <Text>C</Text>
        </Row>
      </Stack>,
    );
    expect(container.textContent).toBe('ABC');
  });
});

describe('Icon', () => {
  it('filled paints the shape in the stroke colour; otherwise it stays empty', () => {
    const { container } = render(
      <>
        <Icon name="star" filled color="star" size={14} testID="full" />
        <Icon name="star" testID="empty" />
      </>,
    );
    const [full, empty] = Array.from(container.querySelectorAll('svg'));
    expect(full?.getAttribute('fill')).not.toBe('none');
    expect(empty?.getAttribute('fill')).toBe('none');
  });

  it('spec 0194, AC-018 (Y11-09): a symbol is hidden from screen readers; its button names it', () => {
    const { container } = render(<Icon name="star" />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});
