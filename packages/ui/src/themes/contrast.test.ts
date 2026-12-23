import { describe, expect, it } from 'vitest';

import { COMPOSER_GLASS } from '../field-grow';
import { glassTint, idleIcon, mix, tabMark } from '../glass';
import {
  DEFAULT_THEME_ID,
  getTheme,
  isThemeId,
  KIND_COLORS,
  themeFamilies,
  TIMER_PHASE_COLORS,
  volt,
  type ColorMode,
  type ThemeColors,
} from './index';

// WCAG 2.2 relative luminance and contrast ratio for opaque #RRGGBB colours.
function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`Not an opaque #RRGGBB colour: ${hex}`);
  const [r, g, b] = [match[1], match[2], match[3]].map((part) => channel(parseInt(part ?? '', 16)));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

type Role = Exclude<keyof ThemeColors, 'tones' | 'kinds'>;

// DESIGN.md §3: every text pair meets WCAG AA for body text (4.5:1). The accent is also used for
// links, so it is held to the text ratio on both page and card backgrounds.
const TEXT_PAIRS: [fg: Role, bg: Role][] = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['textMuted', 'bg'],
  ['textMuted', 'surface'],
  // Spec 0075: the head of a table and code in an answer of the agent.
  ['text', 'surfaceSunken'],
  ['onAccent', 'accent'],
  ['warnText', 'warnBg'],
  ['onSuccess', 'success'],
  ['fabText', 'fabBg'],
  // Spec 0051: the number in the red circle of the bell.
  ['onBadge', 'badge'],
  ['accent', 'bg'],
  ['accent', 'surface'],
  // The dragged entry floats on the raised surface (spec 0016).
  ['text', 'surfaceRaised'],
  ['textMuted', 'surfaceRaised'],
  ['accent', 'surfaceRaised'],
  // The Änderungsansicht (spec 0049): new and changed rows on the yellow tint, old values red.
  ['text', 'changedBg'],
  ['textMuted', 'changedBg'],
  ['removedText', 'surface'],
  ['removedText', 'bg'],
  // Spec 0194, AC-027 (Y11-14): the active entry of the navigation and „Heute“ in the calendar.
  ['accent', 'accentSoft'],
];
// Non-text UI (WCAG 1.4.11): the check mark fill and the assistant button must stand out from
// the card and the page by at least 3:1.
const GRAPHIC_PAIRS: [fg: Role, bg: Role][] = [
  ['success', 'surface'],
  ['fabBg', 'bg'],
  // Spec 0194, AC-027 (Y11-02): the edge of an empty checkbox, on cards and on the page.
  ['checkLine', 'surface'],
  ['checkLine', 'bg'],
];

/** `over` of the chat's field (spec 0075, REQ-010): its surface lets this much of the chat through. */
function seenThrough(surface: string, behind: string): string {
  const alpha = parseInt(COMPOSER_GLASS, 16) / 255;
  const part = (hex: string, at: number) => parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16);
  const mix = [0, 1, 2].map((at) =>
    Math.round(alpha * part(surface, at) + (1 - alpha) * part(behind, at))
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${mix.join('')}`;
}

const MODES: ColorMode[] = ['light', 'dark'];
// Spec 0110, AC-009: Sport's "Volt" is held to the same pairs, though it is not in the picker.
const cases = [...themeFamilies, volt].flatMap((family) =>
  MODES.map((mode) => ({ name: `${family.id} ${mode}`, colors: getTheme(family.id, mode).colors })),
);

describe('theme contrast (DESIGN.md §3)', () => {
  it('computes the WCAG ratio of black on white as 21:1', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
  });

  describe.each(cases)('$name', ({ colors }) => {
    // The blur mixes what is behind; a bubble or a photo can still fill it all.
    it.each(['bg', 'text', 'accent'] as const)(
      'spec 0075, AC-018: the field over %s stays readable',
      (behind) => {
        const ground = seenThrough(colors.surface, colors[behind]);
        expect(contrast(colors.text, ground)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(colors.textMuted, ground)).toBeGreaterThanOrEqual(4.5);
      },
    );

    it.each(TEXT_PAIRS)('%s on %s reaches 4.5:1', (fg, bg) => {
      expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
    });

    it.each(GRAPHIC_PAIRS)('%s against %s reaches 3:1', (fg, bg) => {
      expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(3);
    });

    it.each(Object.entries(colors.tones))('tone %s: fg on bg reaches 4.5:1', (_tone, tone) => {
      expect(contrast(tone.fg, tone.bg)).toBeGreaterThanOrEqual(4.5);
    });
  });
});

// Spec 0227, AC-007: the glass at the bottom of a phone lets what is behind it through. The worst
// for its icons is a white or a black photo filling it all; the blur only mixes what lies between.
describe('the glass at the bottom of a phone', () => {
  const themes = [...themeFamilies, volt].flatMap((family) =>
    MODES.map((mode) => getTheme(family.id, mode)),
  );
  const over = (behind: string) => (theme: (typeof themes)[number]) => {
    const { color, share } = glassTint(theme);
    return mix(color, behind, share);
  };
  const cases = themes.map((theme) => ({ name: `${theme.id} ${theme.mode}`, theme }));

  it.each(cases)('AC-007: $name: every icon reaches 3:1, also over a photo', ({ theme }) => {
    const { fabBg, fabText } = theme.colors;
    for (const photo of ['#FFFFFF', '#000000']) {
      const glass = over(photo)(theme);
      expect(contrast(idleIcon(theme), glass), `idle over ${photo}`).toBeGreaterThanOrEqual(3);
      expect(contrast(idleIcon(theme, 'ki'), glass), `agent over ${photo}`).toBeGreaterThanOrEqual(
        3,
      );
    }
    const mark = tabMark(theme);
    expect(contrast(mark.icon, mark.ground), 'chosen').toBeGreaterThanOrEqual(3);
    expect(contrast(fabText, fabBg), 'action').toBeGreaterThanOrEqual(3);
  });

  it.each(cases)(
    'AC-007: $name: the mark stands out on the glass over page and cards',
    ({ theme }) => {
      const { bg, surface } = theme.colors;
      for (const ground of [bg, surface])
        expect(contrast(tabMark(theme).ground, over(ground)(theme))).toBeGreaterThanOrEqual(1.15);
    },
  );

  it.each(cases)('AC-014: $name: "Was fehlt?" reads over the rows behind it', ({ theme }) => {
    const { bg, surface, textMuted, text } = theme.colors;
    // Rows of text, blurred: at most a fifth of what is behind the glass is ink.
    for (const ground of [bg, surface, mix(text, surface, 0.2)])
      expect(contrast(textMuted, over(ground)(theme))).toBeGreaterThanOrEqual(4.5);
  });
});

// Spec 0005, D4: "Frisch" shows one area colour per screen. Its strong shade (`fg`) draws the line
// under the active view tab and, in dark mode, fills the primary action, so it must stand out from
// the page and from cards. Text on the area fill is covered by "fg on bg" above.
const AREA_TONE_CASES = cases.filter(({ name }) => name.startsWith('frisch'));

describe('Frisch area colours (spec 0005, AC-051)', () => {
  describe.each(AREA_TONE_CASES)('$name', ({ colors }) => {
    it.each(Object.entries(colors.tones))('tone %s: fg against bg reaches 3:1', (_tone, tone) => {
      expect(contrast(tone.fg, colors.bg)).toBeGreaterThanOrEqual(3);
      expect(contrast(tone.fg, colors.surface)).toBeGreaterThanOrEqual(3);
    });

    it('rating stars stand out from cards by 3:1', () => {
      expect(contrast(colors.star, colors.surface)).toBeGreaterThanOrEqual(3);
    });
  });

  it('is the only theme that paints area colours', () => {
    const painting = themeFamilies.filter((family) => family.light.shape.areaTone);
    expect(painting.map((family) => family.id)).toEqual(['frisch']);
  });
});

// Spec 0010, D19: the kind of a calendar entry shows as a 3 px edge or a dot in its colour. As a
// graphic it must stand out from the page and from cards by 3:1 in every theme and mode, and no
// theme may leave a kind out.
describe('kind colours (spec 0010, AC-010)', () => {
  const pairs = cases.flatMap(({ name, colors }) =>
    KIND_COLORS.map((kind) => ({ name, kind, colors })),
  );
  it.each(pairs)('$name: role $kind exists and reaches 3:1 on page and card', (pair) => {
    const kinds = (pair.colors as Partial<ThemeColors>).kinds as
      Partial<Record<string, string>> | undefined;
    const value = kinds?.[pair.kind];
    expect(value, `${pair.name} has no colour for the kind "${pair.kind}"`).toBeDefined();
    expect(contrast(value ?? '#000000', pair.colors.bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(value ?? '#000000', pair.colors.surface)).toBeGreaterThanOrEqual(3);
  });
});

describe('theme selection', () => {
  it('AC-047: an unknown stored theme id falls back to Markthalle', () => {
    expect(getTheme('gibt-es-nicht', 'light').id).toBe('markthalle');
    expect(getTheme(null, 'dark')).toBe(getTheme('markthalle', 'dark'));
    expect(getTheme(undefined, 'light').mode).toBe('light');
    expect(DEFAULT_THEME_ID).toBe('markthalle');
  });

  it('returns the requested theme and mode for a known id', () => {
    const theme = getTheme('frisch', 'dark');
    expect(theme.id).toBe('frisch');
    expect(theme.mode).toBe('dark');
  });

  it('spec 0058, AC-003: accepts only the nine theme ids as stored value', () => {
    for (const id of [
      'markthalle',
      'klar',
      'frisch',
      'wolke',
      'mitternacht',
      'zitrus',
      'salbei',
      'lavendel',
      'espresso',
    ]) {
      expect(isThemeId(id), id).toBe(true);
      expect(getTheme(id, 'dark').id).toBe(id);
    }
    expect(isThemeId('Markthalle')).toBe(false);
    expect(isThemeId(42)).toBe(false);
    expect(isThemeId(undefined)).toBe(false);
  });
});

// Spec 0058, REQ-003: text lies directly on a theme's sky, so every colour in it is held to the
// pairs of `bg` (white clouds only lighten it and are left out).
describe('page backdrop (spec 0058, AC-005)', () => {
  const skies = themeFamilies.flatMap((family) =>
    MODES.flatMap((mode) => {
      const theme = getTheme(family.id, mode);
      return (theme.backdrop?.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((color) => ({
        name: `${family.id} ${mode} ${color}`,
        colors: theme.colors,
        color,
      }));
    }),
  );

  it('has colours to check', () => {
    expect(skies.length).toBeGreaterThan(0);
  });

  it.each(skies)('$name keeps text 4.5:1 and graphics 3:1', ({ colors, color }) => {
    for (const fg of ['text', 'textMuted', 'accent', 'removedText'] as const) {
      expect(contrast(colors[fg], color), fg).toBeGreaterThanOrEqual(4.5);
    }
    for (const fg of ['fabBg', 'switchOff'] as const) {
      expect(contrast(colors[fg], color), fg).toBeGreaterThanOrEqual(3);
    }
  });
});

// Spec 0031, REQ-035: the track of a switch that is off is its own role and stands out from the
// page and from cards by 3:1 without a shadow.
describe('switch track (spec 0031, REQ-035)', () => {
  it.each(cases)('AC-080: $name: switchOff reaches 3:1 on page and card', ({ colors }) => {
    expect(contrast(colors.switchOff, colors.bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.switchOff, colors.surface)).toBeGreaterThanOrEqual(3);
  });
});

// Spec 0075, Nachtrag 04.12.2026 (REQ-022): the ring of a field whose dictation really listens is a
// UI boundary (WCAG 1.4.11): 3:1 against page, card and a theme's sky, in every theme and mode.
describe('listening ring (spec 0075, REQ-022)', () => {
  const skies = (name: string) => {
    const [id, mode] = name.split(' ') as [string, ColorMode];
    return getTheme(id, mode).backdrop?.match(/#[0-9A-Fa-f]{6}\b/g) ?? [];
  };
  it.each(cases)(
    'AC-071: $name: listening reaches 3:1 on page, card and sky',
    ({ name, colors }) => {
      const listening = (colors as Partial<ThemeColors>).listening;
      expect(listening, `${name} has no listening colour`).toBeDefined();
      for (const ground of [colors.bg, colors.surface, ...skies(name)]) {
        expect(contrast(listening ?? '#000000', ground), ground).toBeGreaterThanOrEqual(3);
      }
    },
  );
});

// Spec 0131, REQ-007: the timer is always Volt dark; its digits stand in the colour of the phase on
// the page, and the label of a phase is dark text on that colour.
describe('timer phases (spec 0131)', () => {
  const ground = volt.dark.colors.bg;
  it.each(['countdown', 'work', 'rest', 'roundRest'] as const)(
    'AC-026: %s reaches 4.5:1 on the page and under its label',
    (phase) => {
      const fill = TIMER_PHASE_COLORS[phase];
      expect(contrast(fill, ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(TIMER_PHASE_COLORS.onPhase, fill)).toBeGreaterThanOrEqual(4.5);
    },
  );
});
