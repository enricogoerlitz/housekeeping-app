// Spec 0088, REQ-003 (decision 2): on a way back to another tab the router drops the page left at
// once (its tab leaves the history, its stack empties), so nothing of it could slide out: for a
// frame or more the screen stood empty, then the page below came in from the left. A still copy of
// the page shown, taken when the way back starts, lies over the app instead and slides out to the
// right while the page below is already there — like the copy of a window removed by its page
// (spec 0029, `sheet-exit`). A way back that stays in the tab drops it before it is shown.

import { ARRIVE_CURVE, cubicBezier, glide, LEAVE_CURVE } from './glide';

/** iOS push and pop: 300 ms on the sheet curve, as the stacks (spec 0034, AC-006). */
const SLIDE = { duration: 300, easing: cubicBezier(0.32, 0.72, 0, 1) };
const FADE = { duration: 200, easing: ARRIVE_CURVE };
/** A copy nobody slides out (a way back the router ignored) goes by itself. */
const UNCLAIMED_MS = 800;

let held:
  | {
      /** Fixed over the app; it stays where it is and cuts the tab bar out. */
      frame: HTMLElement;
      /** The copy in it, which moves. */
      copy: HTMLElement;
      drop: ReturnType<typeof setTimeout>;
      /** The windows a covering copy took along, hidden meanwhile. */
      covered: HTMLElement[];
    }
  | undefined;
let restoring = false;

/** Whether an element is drawn at all, through its ancestors up to `root`. */
function drawn(element: Element, root: Element): boolean {
  const view = element.ownerDocument.defaultView;
  for (let node: Element | null = element; node && node !== root; node = node.parentElement) {
    const style = view?.getComputedStyle(node);
    if (style && (style.display === 'none' || Number(style.opacity) === 0)) return false;
  }
  return true;
}

/**
 * A copy of `node` without the subtrees in `skip`, which leave an empty comment in their place, so
 * an element of the copy is found again by its path of child indexes.
 */
function copyWithout(node: Node, skip: readonly Element[]): Node {
  if (node instanceof Element && skip.includes(node)) return node.ownerDocument.createComment('');
  if (!skip.some((element) => node.contains(element))) return node.cloneNode(true);
  const shell = node.cloneNode(false);
  for (const child of Array.from(node.childNodes)) shell.appendChild(copyWithout(child, skip));
  return shell;
}

function pathOf(element: Element, root: Node): number[] {
  const path: number[] = [];
  for (let node: Node = element; node !== root && node.parentNode; node = node.parentNode)
    path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
  return path;
}

function follow(root: Node, path: readonly number[]): Node | undefined {
  let node: Node | undefined = root;
  for (const index of path) node = node?.childNodes[index];
  return node;
}

/** Whether the image is drawn inside the window. */
function inSight(image: HTMLImageElement, frame: DOMRect): boolean {
  const rect = image.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.right > frame.left &&
    rect.left < frame.right &&
    rect.bottom > frame.top &&
    rect.top < frame.bottom
  );
}

/** A canvas with the image as decoded, styled like it; none for an image not loaded. */
function drawnCopy(image: HTMLImageElement): HTMLCanvasElement | undefined {
  if (!image.complete || image.naturalWidth === 0) return undefined;
  const canvas = image.ownerDocument.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.className = image.className;
  canvas.style.cssText = image.style.cssText;
  try {
    canvas.getContext('2d')?.drawImage(image, 0, 0);
  } catch {
    return undefined;
  }
  return canvas;
}

/** The page's style rules as they are now, for the copy's shadow tree. */
function adoptStyles(doc: Document, shadow: ShadowRoot): void {
  const text = Array.from(doc.styleSheets)
    .map((sheet) => {
      try {
        // Without the fonts: the copy uses the page's, loaded already. Declared again in the
        // shadow tree, WebKit took them for fonts still loading and drew the first frame without
        // text (simulator, 05.12.).
        return Array.from(sheet.cssRules, (rule) => rule.cssText)
          .filter((rule) => !rule.startsWith('@font-face'))
          .join('\n');
      } catch {
        // A sheet of another origin cannot be read; the app has none.
        return '';
      }
    })
    .join('\n');
  const view = doc.defaultView as (Window & { CSSStyleSheet?: typeof CSSStyleSheet }) | null;
  if (view?.CSSStyleSheet && 'adoptedStyleSheets' in shadow) {
    try {
      const sheet = new view.CSSStyleSheet();
      sheet.replaceSync(text);
      shadow.adoptedStyleSheets = [sheet];
      return;
    } catch {
      // Constructed sheets unsupported: a style element below.
    }
  }
  const style = doc.createElement('style');
  style.textContent = text;
  shadow.appendChild(style);
}

/**
 * Takes a still copy of the app as shown, for `slidePageCopyOut` (or `dropPageCopy`); one per way
 * back. Inactive tabs (drawn invisible) are left out; ids and test ids are removed, so nothing finds
 * a page twice; typed text and scroll places are kept. The copy enters the document only when it
 * slides: in the document while the router built the page coming back, it made that work many
 * times slower on the iPhone (simulator, 05.12.: 1.5 s instead of 30 ms).
 */
export function holdPageCopy(
  doc: Document,
  options: {
    /**
     * Spec 0186, REQ-007 (N10-08): the copy lies over the page at once, e.g. with the question
     * that deleted the page in it: that question goes under it unseen instead of vanishing for a
     * moment and coming back in the copy.
     */
    cover?: boolean;
  } = {},
): void {
  if (held) return;
  const root = doc.getElementById('root') ?? doc.body.firstElementChild;
  if (!root) return;
  const hidden = Array.from(root.querySelectorAll('[data-testid^="scene-"]')).filter(
    (scene) => !drawn(scene, root),
  );
  // Spec 0186, REQ-003 (N10-03): the tab bar stays where it is, one and still. It floats over the
  // page (spec 0227), so the copy is the whole page without it, and the frame around the copy has a
  // hole where the bar shows. A picture of the bar inside a page (it leaves with that page under one
  // without it) is part of the page.
  const bar = options.cover
    ? undefined
    : Array.from(root.querySelectorAll<HTMLElement>('[data-tab-bar]')).find(
        (element) => !element.closest('[data-testid^="scene-"]') && drawn(element, root),
      );
  const copy = copyWithout(root, bar ? [...hidden, bar] : hidden) as HTMLElement;
  const box = root.getBoundingClientRect();
  const view = doc.defaultView;
  // The page's own background, where the copy shows no element (html, as the body has none).
  const background = [doc.body, doc.documentElement]
    .map((element) => view?.getComputedStyle(element).backgroundColor)
    .find((color) => color && color !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(color));
  copy.removeAttribute('id');
  // Spec 0186, N10-08: a covering copy takes the windows open over the page with it (layers of
  // their own beside the root); they cover the tab bar, so it keeps the whole height.
  const covered = options.cover
    ? Array.from(doc.body.children).filter(
        (element): element is HTMLElement =>
          element !== root &&
          element instanceof HTMLElement &&
          element.tagName === 'DIV' &&
          element.id === '' &&
          !element.hasAttribute('data-page-exit-frame') &&
          (element.textContent ?? '').trim() !== '',
      )
    : [];
  const layers = covered.map((layer) => layer.cloneNode(true) as HTMLElement);
  // The root's own rules (index.html) are on its id: it fills the copy as it fills the window.
  Object.assign(copy.style, {
    display: 'flex',
    flex: '1',
    height: '100%',
    minWidth: '0',
  });
  const frame = doc.createElement('div');
  frame.setAttribute('data-page-exit-frame', '');
  Object.assign(frame.style, {
    position: 'fixed',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    overflow: 'hidden',
    pointerEvents: 'none',
    // Above react-native-web's Modal layers (z-index 9999): a window that comes back with its
    // page stands below the page leaving.
    zIndex: '10001',
  });
  const host = doc.createElement('div');
  host.setAttribute('data-page-exit', '');
  host.setAttribute('inert', '');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'absolute',
    display: 'flex',
    left: '0px',
    top: '0px',
    width: `${box.width}px`,
    height: `${box.height}px`,
    overflow: 'hidden',
    pointerEvents: 'none',
    ...(background ? { backgroundColor: background } : {}),
  });
  frame.appendChild(host);
  if (bar) showBarThrough(frame, bar, box);
  // In a shadow tree with a snapshot of the page's styles: the rules the page coming back adds
  // meanwhile (react-native-web writes one per new style) restyle only the document, not the copy;
  // in the document, every one of them restyled the copy too, and the page came 1.5 s late on the
  // iPhone (simulator, 05.12.).
  const shadow = host.attachShadow({ mode: 'open' });
  adoptStyles(doc, shadow);
  shadow.appendChild(copy);
  for (const layer of layers) {
    layer.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
    layer
      .querySelectorAll('[data-testid]')
      .forEach((element) => element.removeAttribute('data-testid'));
    shadow.appendChild(layer);
  }
  // Scroll places and typed text are no attributes: found again by path, set once laid out.
  const twin = (element: Element) => follow(copy, pathOf(element, root));
  const scrolled = Array.from(root.querySelectorAll('*'))
    .filter((element) => element.scrollTop !== 0 || element.scrollLeft !== 0)
    .map((element) => ({ twin: twin(element), top: element.scrollTop, left: element.scrollLeft }));
  const fields = Array.from(
    root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'),
  ).map((field) => ({ twin: twin(field), value: field.value }));
  const images = Array.from(root.querySelectorAll('img')).map((image) => ({
    image,
    twin: twin(image),
  }));
  // A copied photo is decoded once more before it is drawn: 15 of them held the iPhone for 1.7 s
  // (simulator, 05.12.). Photos in sight are drawn from the decoded original instead (a canvas
  // takes the image's place and its object-fit), one not drawable stays a copy; the others are
  // left out.
  for (const { image, twin: copied } of images) {
    if (!(copied instanceof Element)) continue;
    if (!inSight(image, box)) {
      copied.remove();
      continue;
    }
    const canvas = drawnCopy(image);
    if (canvas) copied.replaceWith(canvas);
  }
  copy.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  copy
    .querySelectorAll('[data-testid]')
    .forEach((element) => element.removeAttribute('data-testid'));
  // Spec 0088, AC-021 (N-08): a scroll place shows by moving the content, not by scrolling: on the
  // iPhone a new scroll area takes its place only once drawn, and the copy's first picture showed
  // the top of the page.
  for (const { twin: copied, top, left } of scrolled) {
    if (!(copied instanceof HTMLElement)) continue;
    copied.style.overflow = 'hidden';
    for (const child of Array.from(copied.children)) {
      if (!(child instanceof HTMLElement)) continue;
      child.style.transform = `translate(${-left}px, ${-top}px) ${child.style.transform}`.trim();
    }
  }
  for (const { twin: copied, value } of fields) {
    if (copied instanceof HTMLInputElement || copied instanceof HTMLTextAreaElement)
      copied.value = value;
  }
  held = { frame, copy: host, drop: setTimeout(dropPageCopy, UNCLAIMED_MS), covered };
  if (options.cover) {
    doc.body.appendChild(frame);
    // The windows leave in the copy only: their own exit would show under it.
    for (const layer of covered) layer.style.visibility = 'hidden';
  }
}

/**
 * Cuts the tab bar's rounded box out of `frame`, so the bar under it stays to be seen, and lays its
 * shadow over the copy: one drawn by the bar itself falls on the page under the copy.
 */
function showBarThrough(frame: HTMLElement, bar: HTMLElement, box: DOMRect): void {
  const hole = bar.getBoundingClientRect();
  if (hole.width === 0 || hole.height === 0) return;
  const style = getComputedStyle(bar);
  const r = Math.min(parseFloat(style.borderTopLeftRadius) || 0, hole.width / 2, hole.height / 2);
  const left = hole.left - box.left;
  const top = hole.top - box.top;
  const right = left + hole.width;
  const bottom = top + hole.height;
  const arc = (x: number, y: number) => `A${r} ${r} 0 0 1 ${x} ${y}`;
  const page = `M0 0H${box.width}V${box.height}H0Z`;
  const cut = [
    `M${left + r} ${top}H${right - r}${arc(right, top + r)}`,
    `V${bottom - r}${arc(right - r, bottom)}`,
    `H${left + r}${arc(left, bottom - r)}`,
    `V${top + r}${arc(left + r, top)}Z`,
  ].join('');
  frame.style.clipPath = `path(evenodd, "${page}${cut}")`;
  const shadow = frame.ownerDocument.createElement('div');
  Object.assign(shadow.style, {
    position: 'absolute',
    left: `${left}px`,
    top: `${top}px`,
    width: `${hole.width}px`,
    height: `${hole.height}px`,
    borderRadius: `${r}px`,
    // The bar draws its glass, and with it the shadow, in a layer below its icons.
    boxShadow: getComputedStyle(bar.firstElementChild ?? bar).boxShadow,
  });
  frame.appendChild(shadow);
}

/** Shows the windows a covering copy hid again, those still there. */
function uncover(layers: readonly HTMLElement[]): void {
  for (const layer of layers) layer.style.visibility = '';
}

/** Drops the copy unseen: the way back stayed in the tab, its own stack moves the page. */
export function dropPageCopy(): void {
  if (!held) return;
  clearTimeout(held.drop);
  held.frame.remove();
  uncover(held.covered);
  held = undefined;
}

/**
 * Lays the held copy over the page coming back, before that is drawn, and slides it out to the
 * right (with reduced motion it fades out); false when none is held. `under`, the page coming back,
 * comes in from a third to the left in the same frames, like iOS (both on the compositor: no gap
 * between them).
 */
export function slidePageCopyOut(options: {
  reducedMotion: boolean;
  under?: Element | null;
}): boolean {
  if (!held) return false;
  const { frame, copy, covered } = held;
  clearTimeout(held.drop);
  held = undefined;
  frame.ownerDocument.body.appendChild(frame);
  // The page shown comes back now, and its windows with it.
  restoring = true;
  const under = options.under instanceof HTMLElement ? options.under : undefined;
  const timing = options.reducedMotion ? FADE : SLIDE;
  // Spec 0088, AC-022 (N-09): by frames, not by the clock (glide.ts). Timed, it ran on while the
  // iPhone was busy drawing the page coming back, and only its end was seen. Spec 0169, AC-006
  // (WN-03): it starts slowly; on the steep curve of a push its first frame was a fifth of the way
  // and looked like a jump.
  glide({
    duration: timing.duration,
    easing: options.reducedMotion ? timing.easing : LEAVE_CURVE,
    onFrame: (share) => {
      if (options.reducedMotion) {
        copy.style.opacity = String(1 - share);
        return;
      }
      copy.style.transform = `translateX(${share * 100}%)`;
      copy.style.boxShadow = `0 0 24px rgba(0, 0, 0, ${0.12 * (1 - share)})`;
      if (under) under.style.transform = `translateX(${-30 * (1 - share)}%)`;
    },
    onDone: () => {
      frame.remove();
      uncover(covered);
      if (under) under.style.transform = '';
      restoring = false;
      const waiting = [...afterBack];
      afterBack.clear();
      for (const then of waiting) then();
    },
  });
  return true;
}

const afterBack = new Set<() => void>();

/** Runs `then` once the page left has slid out over the page coming back; at once without one. */
export function afterPageBack(then: () => void): void {
  if (restoring) afterBack.add(then);
  else then();
}

/**
 * True while a page left slides out over the page coming back: a window of that page stands at
 * once, without its own entrance (spec 0088, REQ-004).
 */
export function pageRestoring(): boolean {
  return restoring;
}

let leaving: { element: Element; until: number } | undefined;

/**
 * The page a page slides in over (spec 0088, decision 4): a window it removes as it goes leaves its
 * copy in this page, under the page coming, instead of sliding down over it.
 */
export function markPageLeaving(element: Element | null): void {
  leaving = element ? { element, until: Date.now() + SLIDE.duration + 100 } : undefined;
}

/** The page being left under a page sliding in, while that lasts. */
export function leavingPage(): Element | undefined {
  return leaving && Date.now() < leaving.until && leaving.element.isConnected
    ? leaving.element
    : undefined;
}

/**
 * Spec 0114, REQ-009 (R-08): a page of another section (a tab with its page on top) slides in from
 * the right over the page left, which moves a third to the left, by frames (glide.ts): timed, it
 * ran on while the iPhone drew the page coming, and only its end was seen. The page stands at the
 * right edge from the first picture; with reduced motion it fades in over the page left.
 */
export function slidePageIn(options: {
  page: HTMLElement;
  under?: HTMLElement | null;
  reducedMotion: boolean;
}): void {
  const { page, under, reducedMotion } = options;
  const timing = reducedMotion ? FADE : SLIDE;
  if (reducedMotion) page.style.opacity = '0';
  else page.style.transform = 'translateX(100%)';
  glide({
    duration: timing.duration,
    easing: timing.easing,
    onFrame: (share) => {
      if (reducedMotion) {
        page.style.opacity = String(share);
        return;
      }
      page.style.transform = `translateX(${(1 - share) * 100}%)`;
      if (under) under.style.transform = `translateX(${-30 * share}%)`;
    },
    onDone: () => {
      page.style.transform = '';
      page.style.opacity = '';
      if (under) under.style.transform = '';
    },
  });
}
