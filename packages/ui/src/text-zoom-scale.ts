/** The text sizes in px a device reports for text that is 16 px (iOS: 17 px) by default. */
export interface SystemTextSizes {
  /** The browser's own default text size. */
  browser: number;
  /** iOS Dynamic Type (`-apple-system-body`); undefined where the browser does not know it. */
  ios: number | undefined;
  /** Android's font size (`env(preferred-text-scale)`), 16 where it is not known. */
  android: number | undefined;
}

const MAX_ZOOM = 2;

/**
 * Spec 0075, AC-050: how much larger than designed long text is shown. Never smaller, at most
 * twice (WCAG 1.4.4), in steps of 0.05.
 */
export function textZoom(sizes: SystemTextSizes): number {
  const wanted = [sizes.browser / 16, (sizes.ios ?? 17) / 17, (sizes.android ?? 16) / 16];
  const largest = Math.max(1, ...wanted.filter(Number.isFinite));
  return Math.round(Math.min(MAX_ZOOM, largest) * 20) / 20;
}
