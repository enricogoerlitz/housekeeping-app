import { clampZoom, DOUBLE_TAP_ZOOM, zoomAxis, type PdfLayout } from './pdf-view';

// Zooming the pages (spec 0238, AC-007): two fingers, a double tap, the trackpad and + −. The
// browser scrolls, in both directions; only the zoom is ours. While it goes on, the column is
// scaled as a picture; settled, the pages are laid out and drawn at the new size, in place.

const TAP_MS = 300;
const TAP_MOVE = 10;
const DOUBLE_TAP_MOVE = 40;
const GLIDE_MS = 220;
/** A trackpad pinch has no end: this long without a step it is over. */
const WHEEL_END_MS = 150;

export interface ZoomState {
  layout: PdfLayout;
  zoom: number;
}

export interface PdfZoom {
  /** One step in or out around the middle of the window. */
  step: (factor: number) => void;
  detach: () => void;
}

/** The place between two fingers and how far they are apart. */
function pinchOf(touches: TouchList) {
  const [a, b] = [touches[0], touches[1]];
  if (!a || !b) return undefined;
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
  };
}

export function attachZoom(options: {
  /** The scroll area. */
  area: HTMLElement;
  /** The column of pages in it. */
  column: HTMLElement;
  state: () => ZoomState;
  /** Lays the pages out at the new zoom, before it returns. */
  commit: (zoom: number) => void;
  reduced: boolean;
}): PdfZoom {
  const { area, column } = options;
  let grip:
    { from: number; x: number; y: number; left: number; top: number; to: number } | undefined;
  let target = { left: 0, top: 0 };
  let glide: Animation | undefined;
  let wheelEnd: ReturnType<typeof setTimeout> | undefined;

  const place = (x: number, y: number) => {
    const box = area.getBoundingClientRect();
    return { x: x - box.left, y: y - box.top };
  };

  const move = (zoom: number, x: number, y: number) => {
    if (!grip) return;
    const { layout } = options.state();
    const { from } = grip;
    const to = clampZoom(zoom);
    const across = zoomAxis({
      view: area.clientWidth,
      size: layout.width,
      from,
      to,
      scroll: grip.left,
      grip: grip.x,
      finger: x,
      scrolled: area.scrollLeft,
    });
    const down = zoomAxis({
      view: area.clientHeight,
      size: layout.height,
      from,
      to,
      scroll: grip.top,
      grip: grip.y,
      finger: y,
      scrolled: area.scrollTop,
    });
    grip.to = to;
    target = { left: across.scroll, top: down.scroll };
    column.style.transform = `translate(${across.shift}px, ${down.shift}px) scale(${to / from})`;
  };

  const settle = () => {
    clearTimeout(wheelEnd);
    glide?.cancel();
    glide = undefined;
    if (!grip) return;
    const { to } = grip;
    grip = undefined;
    options.commit(to);
    column.style.transform = '';
    area.scrollLeft = target.left;
    area.scrollTop = target.top;
  };

  const start = (x: number, y: number) => {
    settle();
    const from = options.state().zoom;
    grip = { from, x, y, left: area.scrollLeft, top: area.scrollTop, to: from };
    move(from, x, y);
  };

  const glideTo = (zoom: number, x: number, y: number) => {
    start(x, y);
    move(zoom, x, y);
    if (options.reduced) return settle();
    glide = column.animate(
      [{ transform: 'translate(0px, 0px) scale(1)' }, { transform: column.style.transform }],
      { duration: GLIDE_MS, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
    );
    glide.onfinish = settle;
  };

  // ---------- Two fingers ----------

  let pinch: { apart: number; from: number } | undefined;
  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length !== 2) return;
    const fingers = pinchOf(event.touches);
    if (!fingers) return;
    const { x, y } = place(fingers.x, fingers.y);
    start(x, y);
    pinch = { apart: fingers.apart, from: options.state().zoom };
  };
  const onTouchMove = (event: TouchEvent) => {
    const fingers = pinchOf(event.touches);
    if (!pinch || !fingers) return;
    if (event.cancelable) event.preventDefault();
    const { x, y } = place(fingers.x, fingers.y);
    move((pinch.from * fingers.apart) / pinch.apart, x, y);
  };
  const onTouchEnd = (event: TouchEvent) => {
    if (!pinch || event.touches.length >= 2) return;
    pinch = undefined;
    settle();
  };

  // ---------- Double tap, double click ----------

  let down: { x: number; y: number; at: number } | undefined;
  let tapped: { x: number; y: number; at: number } | undefined;
  const near = (
    a: { x: number; y: number; at: number } | undefined,
    event: PointerEvent,
    move: number,
  ) =>
    a !== undefined &&
    event.timeStamp - a.at < TAP_MS &&
    Math.hypot(event.clientX - a.x, event.clientY - a.y) < move;
  const onPointerDown = (event: PointerEvent) => {
    // A second finger makes it a pinch, never a tap.
    if (!event.isPrimary) tapped = undefined;
    down =
      event.isPrimary && event.button === 0
        ? { x: event.clientX, y: event.clientY, at: event.timeStamp }
        : undefined;
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!near(down, event, TAP_MOVE)) {
      tapped = undefined;
      return;
    }
    if (!near(tapped, event, DOUBLE_TAP_MOVE)) {
      tapped = { x: event.clientX, y: event.clientY, at: event.timeStamp };
      return;
    }
    tapped = undefined;
    const { x, y } = place(event.clientX, event.clientY);
    glideTo(options.state().zoom > 1 ? 1 : DOUBLE_TAP_ZOOM, x, y);
  };

  // ---------- Trackpad and mouse wheel ----------

  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) {
      settle();
      return;
    }
    event.preventDefault();
    const { x, y } = place(event.clientX, event.clientY);
    if (!grip || glide) start(x, y);
    // A notch of a mouse wheel is a hundred pixels, a step of a trackpad a few.
    const way = Math.max(-25, Math.min(25, event.deltaY));
    if (grip) move(grip.to * Math.exp(-way / 100), grip.x, grip.y);
    clearTimeout(wheelEnd);
    wheelEnd = setTimeout(settle, WHEEL_END_MS);
  };
  // Safari on a Mac has events of its own for the trackpad; on the iPhone they come beside the
  // touches, and stopping them keeps the page itself from zooming.
  const onGesture = (event: Event) => {
    event.preventDefault();
    if (pinch) return;
    const { clientX, clientY, scale } = event as Event & {
      clientX: number;
      clientY: number;
      scale: number;
    };
    const { x, y } = place(clientX, clientY);
    if (event.type === 'gesturestart') start(x, y);
    else if (event.type === 'gestureend') settle();
    else if (grip) move(grip.from * scale, x, y);
  };

  const listeners = new AbortController();
  const passive = { signal: listeners.signal, passive: true };
  const active = { signal: listeners.signal, passive: false };
  area.addEventListener('touchstart', onTouchStart, passive);
  area.addEventListener('touchmove', onTouchMove, active);
  area.addEventListener('touchend', onTouchEnd, passive);
  area.addEventListener('touchcancel', onTouchEnd, passive);
  area.addEventListener('pointerdown', onPointerDown, passive);
  area.addEventListener('pointerup', onPointerUp, passive);
  area.addEventListener('wheel', onWheel, active);
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    area.addEventListener(type, onGesture, active);

  return {
    step: (factor) => {
      settle();
      glideTo(options.state().zoom * factor, area.clientWidth / 2, area.clientHeight / 2);
    },
    detach: () => {
      listeners.abort();
      clearTimeout(wheelEnd);
      glide?.cancel();
    },
  };
}
