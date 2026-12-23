import type { ViewStyle } from 'react-native';

import { withAlpha } from './hatch';
import type { Theme, Tone } from './themes';

// The glass of what floats at the bottom of a phone (spec 0227): the bar, the fields on it, in
// "Einkaufen" and in the agent. Pure, so the contrast of every theme is tested in Node
// (`themes/contrast.test.ts`); `use-glass.ts` says whether the browser can and may draw it.

const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** `top` over `under` with this share of `top`, as an opaque colour. */
export function mix(top: string, under: string, share: number): string {
  const below = parts(under);
  const mixed = parts(top).map((part, at) =>
    Math.round(part * share + (below[at] ?? 0) * (1 - share))
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${mixed.join('')}`;
}

/** The colour of the glass and how much of what is behind it stays hidden (0..1). */
export function glassTint(theme: Theme): { color: string; share: number } {
  const c = theme.colors;
  return theme.mode === 'dark'
    ? { color: c.surfaceRaised, share: 0.6 }
    : { color: mix(c.accentSoft, c.surface, 0.18), share: 0.62 };
}

/**
 * How far the glass blurs, in px. Never animated, and one such layer on the screen at a time.
 */
const GLASS_BLUR = 20;

/** `solid`: opaque, where the browser cannot blur or the person asked for less transparency. */
export function glassOf(theme: Theme, radius: number, solid: boolean): ViewStyle {
  const { color, share } = glassTint(theme);
  const ink = theme.colors.text;
  const blur = `blur(${GLASS_BLUR}px) saturate(180%)`;
  return {
    borderRadius: radius,
    ...(solid
      ? { backgroundColor: color }
      : {
          backgroundColor: withAlpha(color, Math.round(share * 255).toString(16)),
          backdropFilter: blur,
          WebkitBackdropFilter: blur,
        }),
    // A light edge at the top where the light falls on it, a hairline around it, a soft shadow.
    boxShadow:
      theme.mode === 'dark'
        ? 'inset 0px 0.5px 0px 0px rgba(255,255,255,0.28), inset 0px 0px 0px 0.5px rgba(255,255,255,0.12), 0px 0px 0px 0.5px rgba(0,0,0,0.5), 0px 12px 32px rgba(0,0,0,0.45)'
        : `inset 0px 1px 0px 0px rgba(255,255,255,0.85), inset 0px 0px 0px 0.5px rgba(255,255,255,0.6), 0px 0px 0px 0.5px ${withAlpha(ink, '1F')}, 0px 10px 30px ${withAlpha(ink, '24')}, 0px 2px 6px ${withAlpha(ink, '0F')}`,
  } as unknown as ViewStyle;
}

/**
 * An icon on the glass that is not chosen: ink, grey was lost over photos. The agent's has its tone
 * (`tone`) in the light; in the dark that was lost over a white photo.
 */
export function idleIcon(theme: Theme, tone?: Tone): string {
  const { text, tones } = theme.colors;
  return tone && theme.mode === 'light' ? tones[tone].fg : text;
}

/**
 * The mark behind the chosen tab, opaque so its icon reads the same over every photo; `tone`: the
 * agent's tab has its own.
 */
export function tabMark(theme: Theme, tone?: Tone): { ground: string; icon: string } {
  const c = theme.colors;
  if (tone) return { ground: c.tones[tone].bg, icon: c.tones[tone].fg };
  // "Frisch" marks the active tab with ink, never with an area colour (spec 0005, D4).
  if (theme.shape.tabActive === 'pill') return { ground: c.accent, icon: c.onAccent };
  // `accentSoft` is made for the page; on the glass it was hardly to be seen in the dark themes.
  if (theme.mode === 'dark')
    return { ground: mix(c.accent, c.surfaceRaised, 0.24), icon: c.accent };
  // An accent that is ink ("Volt") would only dull its soft lime.
  const ground = c.accent === c.text ? c.accentSoft : mix(c.accent, c.accentSoft, 0.07);
  return { ground, icon: c.accent };
}
