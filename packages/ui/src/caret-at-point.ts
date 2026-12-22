/** The styles that decide where a field's text breaks and where each character stands. */
const TEXT_LAYOUT = [
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-style',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-stretch',
  'font-variant',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-transform',
  'text-indent',
  'text-align',
  'tab-size',
  'direction',
  // Long text grows with `zoom` (text-zoom.web.ts).
  'zoom',
] as const;

type Hit = { startContainer: Node; startOffset: number } | null;

/** WebKit and Chrome: `caretRangeFromPoint`; Firefox and newer engines: `caretPositionFromPoint`. */
function hitTest(doc: Document): ((x: number, y: number) => Hit) | undefined {
  const own = doc as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Hit;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  if (typeof own.caretRangeFromPoint === 'function') {
    return (x, y) => own.caretRangeFromPoint?.(x, y) ?? null;
  }
  if (typeof own.caretPositionFromPoint === 'function') {
    return (x, y) => {
      const place = own.caretPositionFromPoint?.(x, y);
      return place ? { startContainer: place.offsetNode, startOffset: place.offset } : null;
    };
  }
  return undefined;
}

/**
 * Spec 0183, REQ-002 (F9-04): where in a text field's text the point `x`, `y` (window
 * coordinates) lies, or undefined where that cannot be told. The browsers' own hit test does not
 * reach into a field's text, so a copy of it, laid out like the field, lies over the field for
 * the moment of the question and goes at once, before anything is drawn.
 */
export function caretAtPoint(
  field: HTMLInputElement | HTMLTextAreaElement,
  x: number,
  y: number,
): number | undefined {
  const doc = field.ownerDocument;
  const find = hitTest(doc);
  const parent = field.parentNode;
  if (!find || !parent || field.selectionStart === null) return undefined;
  const style = getComputedStyle(field);
  const copy = doc.createElement('div');
  copy.dataset.caretCopy = 'true';
  for (const name of TEXT_LAYOUT) copy.style.setProperty(name, style.getPropertyValue(name));
  const box = field.getBoundingClientRect();
  // Lengths of a zoomed element are drawn times its zoom: the copy's box is given unzoomed.
  const zoom = Number.parseFloat(style.getPropertyValue('zoom')) || 1;
  Object.assign(copy.style, {
    position: 'absolute',
    left: '0px',
    top: '0px',
    margin: '0px',
    // As wide and high as the field on screen, its padding and border inside.
    boxSizing: 'border-box',
    width: `${box.width / zoom}px`,
    height: `${box.height / zoom}px`,
    borderColor: 'transparent',
    overflow: 'hidden',
    // A text area breaks its lines like this; a one-line field never does.
    whiteSpace: field instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre',
    overflowWrap: 'break-word',
    opacity: '0',
    zIndex: '2147483647',
    pointerEvents: 'auto',
  });
  // A last line break makes a line only with something after it.
  copy.textContent = `${field.value}​`;
  parent.insertBefore(copy, field.nextSibling);
  try {
    // Moved onto the field, wherever its positioned parent is.
    const placed = copy.getBoundingClientRect();
    copy.style.left = `${(box.left - placed.left) / zoom}px`;
    copy.style.top = `${(box.top - placed.top) / zoom}px`;
    copy.scrollTop = field.scrollTop;
    copy.scrollLeft = field.scrollLeft;
    const hit = find(x, y);
    if (!hit || !copy.contains(hit.startContainer)) return undefined;
    if (hit.startContainer === copy) return hit.startOffset > 0 ? field.value.length : 0;
    return Math.min(hit.startOffset, field.value.length);
  } finally {
    copy.remove();
  }
}
