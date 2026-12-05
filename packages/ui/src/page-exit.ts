// Spec 0088, REQ-003 (decision 2): on a way back to another tab the router drops the page left at
// once (its tab leaves the history, its stack empties), so nothing of it could slide out: for a
// frame or more the screen stood empty, then the page below came in from the left. A still copy of
// the page shown, taken when the way back starts, lies over the app instead and slides out to the
// right while the page below is already there — like the copy of a window removed by its page
// (spec 0029, `sheet-exit`). A way back that stays in the tab drops it before it is shown.

/** iOS push and pop: 300 ms on the sheet curve, as the stacks (spec 0034, AC-006). */
const SLIDE = { duration: 300, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const FADE = { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
/** A copy nobody slides out (a way back the router ignored) goes by itself. */
const UNCLAIMED_MS = 800;

let held:
  | {
      copy: HTMLElement;
      /** Scroll places and typed text, set once the copy is in the document. */
      restore: () => void;
      drop: ReturnType<typeof setTimeout>;
    }
  | undefined;
let restoringUntil = 0;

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
export function holdPageCopy(doc: Document): void {
  if (held) return;
  const root = doc.getElementById('root') ?? doc.body.firstElementChild;
  if (!root) return;
  const hidden = Array.from(root.querySelectorAll('[data-testid^="scene-"]')).filter(
    (scene) => !drawn(scene, root),
  );
  const copy = copyWithout(root, hidden) as HTMLElement;
  const box = root.getBoundingClientRect();
  const view = doc.defaultView;
  // The page's own background, where the copy shows no element (html, as the body has none).
  const background = [doc.body, doc.documentElement]
    .map((element) => view?.getComputedStyle(element).backgroundColor)
    .find((color) => color && color !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(color));
  copy.removeAttribute('id');
  // The root's own rules (index.html) are on its id: it fills the copy as it fills the window.
  Object.assign(copy.style, { display: 'flex', flex: '1', height: '100%', minWidth: '0' });
  const host = doc.createElement('div');
  host.setAttribute('data-page-exit', '');
  host.setAttribute('inert', '');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    display: 'flex',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    overflow: 'hidden',
    pointerEvents: 'none',
    // Above react-native-web's Modal layers (z-index 9999): a window that comes back with its
    // page stands below the page leaving.
    zIndex: '10001',
    ...(background ? { backgroundColor: background } : {}),
  });
  // In a shadow tree with a snapshot of the page's styles: the rules the page coming back adds
  // meanwhile (react-native-web writes one per new style) restyle only the document, not the copy;
  // in the document, every one of them restyled the copy too, and the page came 1.5 s late on the
  // iPhone (simulator, 05.12.).
  const shadow = host.attachShadow({ mode: 'open' });
  adoptStyles(doc, shadow);
  shadow.appendChild(copy);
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
  const restore = () => {
    for (const { twin, top, left } of scrolled) {
      if (!(twin instanceof Element)) continue;
      twin.scrollTop = top;
      twin.scrollLeft = left;
    }
    for (const { twin, value } of fields) {
      if (twin instanceof HTMLInputElement || twin instanceof HTMLTextAreaElement)
        twin.value = value;
    }
  };
  held = { copy: host, restore, drop: setTimeout(dropPageCopy, UNCLAIMED_MS) };
}

/** Drops the copy unseen: the way back stayed in the tab, its own stack moves the page. */
export function dropPageCopy(): void {
  if (!held) return;
  clearTimeout(held.drop);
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
  const { copy, restore } = held;
  clearTimeout(held.drop);
  held = undefined;
  copy.ownerDocument.body.appendChild(copy);
  restore();
  const timing = options.reducedMotion ? FADE : SLIDE;
  // The page shown comes back now, and its windows with it.
  restoringUntil = Date.now() + timing.duration + 100;
  // The motion starts once the copy is drawn: started at once, it ran while the iPhone was still
  // busy drawing, and only its last frames were seen (simulator, 05.12.).
  const start = () => {
    restoringUntil = Date.now() + timing.duration;
    if (typeof copy.animate === 'function') {
      copy.animate(
        options.reducedMotion
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [
              { transform: 'translateX(0px)', boxShadow: '0 0 24px rgba(0, 0, 0, 0.12)' },
              { transform: 'translateX(100%)', boxShadow: '0 0 24px rgba(0, 0, 0, 0)' },
            ],
        { ...timing, fill: 'forwards' },
      );
      if (!options.reducedMotion && options.under instanceof HTMLElement)
        options.under.animate(
          [{ transform: 'translateX(-30%)' }, { transform: 'translateX(0px)' }],
          timing,
        );
    }
    setTimeout(() => copy.remove(), timing.duration + 50);
  };
  const view = copy.ownerDocument.defaultView;
  if (view) view.requestAnimationFrame(() => view.requestAnimationFrame(start));
  else start();
  return true;
}

/**
 * True while a page left slides out over the page coming back: a window of that page stands at
 * once, without its own entrance (spec 0088, REQ-004).
 */
export function pageRestoring(): boolean {
  return Date.now() < restoringUntil;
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
