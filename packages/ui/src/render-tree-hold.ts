// Spec 0082, REQ-004 (AC-009): iOS shows a picture of the page while its edge swipe goes back, and
// WebKit takes that picture away only once the page's render tree has half the size it had when
// the picture was taken — or after 3 s. The picture of a page is taken when the next page opens,
// and its size counts that next page too (the router writes the history after rendering it). Back
// from a large page to a small one (the recipe editor to the chat) the small page never reached
// half: the old picture stood for 3 s, in the chat the draft not yet saved (simulator, WebKit log
// "Swipe Snapshot Removal … watchdog timer fired"). An empty box per element of the page left,
// kept until the page shown is drawn, reaches it with the first picture.

/** Frames the hold lasts: the first drawing of the page shown and one to be sure. */
const FRAMES = 2;

/** Keeps the size of the page shown now in the render tree until the browser has drawn twice. */
export function holdRenderTree(doc: Document): void {
  const view = doc.defaultView;
  if (!view) return;
  const hold = doc.createElement('div');
  hold.setAttribute('data-render-tree-hold', '');
  hold.setAttribute('aria-hidden', 'true');
  hold.setAttribute('inert', '');
  Object.assign(hold.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '0',
    height: '0',
    overflow: 'hidden',
    visibility: 'hidden',
    pointerEvents: 'none',
  });
  const boxes = doc.createDocumentFragment();
  for (let index = doc.body.getElementsByTagName('*').length; index > 0; index--)
    boxes.appendChild(doc.createElement('div'));
  hold.appendChild(boxes);
  doc.body.appendChild(hold);
  let frames = FRAMES;
  const frame = () => {
    frames -= 1;
    if (frames > 0) view.requestAnimationFrame(frame);
    else hold.remove();
  };
  view.requestAnimationFrame(frame);
}
