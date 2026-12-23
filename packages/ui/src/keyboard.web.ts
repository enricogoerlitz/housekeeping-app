import { useSyncExternalStore } from 'react';

import { barRoomIn } from './bar-room-dom';
import { EASE_OUT, installedApp, isTextField, TAP_SLOP } from './dom-input';
import { isAppleTouchBrowser } from './field-autofill';
import { createSettler, KEYBOARD_DRIFT_MS, KEYBOARD_SETTLE_MS } from './keyboard-settle';
import { keyboardRevealScrollTop, sheetOnKeyboard } from './keyboard-reveal';
import {
  expectedKeyboard,
  keyboardState,
  keyboardStep,
  NO_KEYBOARD,
  type KeyboardState,
} from './keyboard-state';
import { cubicBezier, glide } from './glide';
import {
  KEYBOARD_RISE,
  KEYBOARD_SINK,
  learnDelay,
  motionAnimation,
  motionEnd,
  motionShift,
  riseAfterReport,
  predictedDelay,
  sinkDelay,
  type KeyboardMotion,
} from './keyboard-motion';
import { PHONE_MAX_WIDTH } from './sheet-size';
import { HANDOVER_MS, SHEET_OPEN_MS } from './sheet-timing';

// The software keyboard on the web (spec 0032, REQ-001, decision 1). iOS keeps the layout at the
// full height and only shrinks the visual viewport, then scrolls the page to the focused field.
// While the keyboard is open the app is as high as the visible area (`--app-height`, read by
// #root in index.html) and the page is scrolled back, so nothing sits under the keyboard.
// Spec 0044 (decisions 1–4): the keyboard coming or going counts at once, other heights once they
// have settled; the field with the cursor is scrolled into the upper third of what is visible,
// inside its own scroll area; on iPhone the cursor moving to the next field does not let Safari
// scroll the page; a tap that asked for the keyboard (`expectKeyboard`) gets its height ahead.
// Spec 0091: Safari does not push the page to a tapped field at all (`shield`), the page changes
// only once the keyboard is reported, and as it goes the page is drawn before the app renders.

let state: KeyboardState = NO_KEYBOARD;
const listeners = new Set<() => void>();

function windowHeight(): number {
  return document.documentElement.clientHeight || window.innerHeight;
}

/**
 * Spec 0173, REQ-001 (F6-01, TF-06): with the keyboard open, Safari's small address bar sits right
 * below the visible area, and it takes a tap up to about 18 pt above it for itself: no
 * `touchstart` reaches the page, the bar opens and the keyboard goes while the field keeps the
 * cursor (simulator, 21.12.). The app ends this much higher, so nothing to tap lies there.
 */
const SAFARI_BAR_ROOM = 24;

/**
 * Safari on a phone, not the app from the home screen (`standalone` is Safari's own property).
 * Deliberately not `!installedApp()`: only a browser that says `standalone === false` has the bar;
 * one without the property gets no room (spec 0198, C11-06).
 */
function barRoom(): number {
  if (!isAppleTouchBrowser(navigator)) return 0;
  if ((navigator as Navigator & { standalone?: boolean }).standalone !== false) return 0;
  if ((document.documentElement.clientWidth || window.innerWidth) >= PHONE_MAX_WIDTH) return 0;
  return SAFARI_BAR_ROOM;
}

function read(): KeyboardState {
  const viewport = typeof window === 'undefined' ? null : window.visualViewport;
  if (!viewport) return NO_KEYBOARD;
  const next = keyboardState({
    windowHeight: windowHeight(),
    visibleHeight: viewport.height,
    offsetTop: viewport.offsetTop,
  });
  const room = next.open ? barRoom() : 0;
  return room === 0
    ? next
    : { ...next, inset: next.inset + room, visibleHeight: next.visibleHeight - room };
}

/** iOS scrolls the layout to the focused field; the app stands at the top of the window. */
function scrollBack() {
  if (window.scrollY !== 0 || (window.visualViewport?.offsetTop ?? 0) !== 0) {
    window.scrollTo(0, 0);
  }
}

// ---------- The last measured height, per window size (decision 4) ----------

const STORE_KEY = 'housekeeping.keyboard.v1';
/** Kept in memory where the storage is unavailable (private mode). */
let measured: Record<string, number> | undefined;

function sizeKey(): string {
  return `${document.documentElement.clientWidth || window.innerWidth}x${windowHeight()}`;
}

function measuredInsets(): Record<string, number> {
  try {
    const read: Record<string, number> = {};
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORE_KEY) ?? '{}');
    if (stored && typeof stored === 'object') {
      for (const [key, value] of Object.entries(stored)) {
        if (typeof value === 'number' && value > 0) read[key] = value;
      }
    }
    measured = read;
  } catch {
    // Storage can be unavailable (private mode); the memory or the estimate applies.
    measured ??= {};
  }
  return measured ?? {};
}

function remember(next: KeyboardState) {
  if (!next.open || next.expected) return;
  const insets = measuredInsets();
  const key = sizeKey();
  // The tallest keyboard seen (with suggestions) stands for the next one: a guess too small lets
  // Safari push the whole page up until the app sets it back (iPhone click-through, review 0003);
  // one too tall only leaves a gap until the real height comes.
  if ((insets[key] ?? 0) >= next.inset) return;
  insets[key] = next.inset;
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(insets));
  } catch {
    // Kept in memory only.
  }
}

// ---------- The keyboard's own motion, ahead of WebKit (spec 0179) ----------

const TIMING_KEY = 'housekeeping.keyboard-timing.v1';
/** Kept in memory where the storage is unavailable (private mode). */
let timings: Record<string, number[]> | undefined;

/**
 * The keyboard comes at its own pace in Safari and in the installed app, upright or across. The
 * first one after the page loaded comes 90–170 ms later than the ones after it (spec 0179): it
 * has readings of its own (spec 0185, REQ-001). The installed app starts anew each time it was
 * gone, so its first keyboard is the one most often seen there.
 */
function timingKey(first: boolean): string {
  const wide = (document.documentElement.clientWidth || window.innerWidth) > windowHeight();
  return `${installedApp() ? 'app' : 'safari'}-${wide ? 'wide' : 'tall'}${first ? '-first' : ''}`;
}

function readTimings(): Record<string, number[]> {
  try {
    const read: Record<string, number[]> = {};
    const stored: unknown = JSON.parse(window.localStorage.getItem(TIMING_KEY) ?? '{}');
    if (stored && typeof stored === 'object') {
      for (const [key, value] of Object.entries(stored)) {
        if (Array.isArray(value))
          read[key] = value.filter((n): n is number => typeof n === 'number');
      }
    }
    timings = read;
  } catch {
    timings ??= {};
  }
  return timings ?? {};
}

/** A tap's keyboard reported `ms` after the tap; `first` since the page loaded. */
function learnTiming(ms: number, first: boolean) {
  const all = readTimings();
  const key = timingKey(first);
  all[key] = learnDelay(all[key] ?? [], ms);
  try {
    window.localStorage.setItem(TIMING_KEY, JSON.stringify(all));
  } catch {
    // Kept in memory only.
  }
}

/**
 * The keyboard's movement now under way or coming (spec 0179, REQ-001). Rising after a tap with a
 * keyboard measured before: from the tap plus the learnt delay, on the keyboard's curve, so what
 * moves with it is made in the tap and runs on the compositor while WebKit draws nothing. Going:
 * from the moment the cursor left. Without anything learnt yet (a new install): from the
 * report, as before.
 */
let motion: KeyboardMotion | undefined;
/** When the tap asked for the keyboard now expected. */
let askedAt: number | undefined;
/**
 * Spec 0212, REQ-001 (T14-01): when the tap's task (its handlers and the render they set off) had
 * run. WebKit starts an animation made in the tap only once it draws after that task, and iOS
 * brings the keyboard up only after it too: a loaded phone that rendered 150 ms longer moved both
 * by that much. Delays counted from the tap took that render along and predicted the next
 * keyboard that much late again, so the field started a whole render behind the keyboard.
 */
let tapTaskEnd: number | undefined;

/** Runs `run` once the current task and its microtasks (React's render) are done. */
function afterTask(run: () => void) {
  if (typeof MessageChannel !== 'function') {
    setTimeout(run, 0);
    return;
  }
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    channel.port1.close();
    run();
  };
  channel.port2.postMessage(null);
}
/**
 * Keyboards reported since the page loaded. The first one came 90–170 ms later than the ones after
 * it (simulator, 22.12.): it is predicted and learnt apart from them (spec 0185, REQ-001).
 */
let keyboardsSinceLoad = 0;
/** The report of a predicted keyboard, taken once the keyboard has arrived (REQ-002). */
let arrival: ReturnType<typeof setTimeout> | undefined;

/**
 * @public `keyboard-glide.ts`, `overlay.tsx` and the page glide move along with it.
 */
export function keyboardMotion(): KeyboardMotion | undefined {
  return motion;
}

function endArrival() {
  clearTimeout(arrival);
  arrival = undefined;
}

/**
 * Measures the layout the keyboard `next` will give (the page as high as the keyboard leaves,
 * parts that give way gone) and puts the page back: so a glide made in the tap knows where it
 * ends.
 *
 * @public `keyboard-glide.ts` measures the floating field with it.
 */
export function measureWithKeyboard<T>(next: KeyboardState, measure: () => T): T {
  const root = document.documentElement;
  const height = root.style.getPropertyValue('--app-height');
  const up = root.hasAttribute('data-keyboard-up');
  hidesRule();
  root.style.setProperty('--app-height', `${next.visibleHeight}px`);
  root.toggleAttribute('data-keyboard-up', true);
  try {
    return measure();
  } finally {
    if (height) root.style.setProperty('--app-height', height);
    else root.style.removeProperty('--app-height');
    root.toggleAttribute('data-keyboard-up', up);
  }
}

// ---------- Taking a new state ----------

/**
 * Parts that give their room to the keyboard (`data-keyboard-hides`: the tab bar and its room
 * under the page) go and come back with the page height, by this rule, not when the app has
 * rendered: the tab bar came back 200 ms after the keyboard, and "Was fehlt?" first sank to the
 * bottom and then rose again (spec 0168, TS-01, TS-02).
 */
const HIDES_RULE = 'html[data-keyboard-up] [data-keyboard-hides] { display: none !important; }';

function hidesRule() {
  if (document.getElementById('keyboard-hides')) return;
  const style = document.createElement('style');
  style.id = 'keyboard-hides';
  style.textContent = HIDES_RULE;
  document.head.append(style);
}

function apply(next: KeyboardState) {
  const root = document.documentElement;
  // Spec 0091, REQ-002: a keyboard only expected leaves the page as it is; the page gets shorter
  // as WebKit reports the keyboard, which is when it starts to rise.
  const up = next.open && !next.expected;
  if (up) {
    hidesRule();
    root.style.setProperty('--app-height', `${next.visibleHeight}px`);
  } else root.style.removeProperty('--app-height');
  root.toggleAttribute('data-keyboard-up', up);
  // Also once it closes: else a window stands where iOS left the page, mid-screen (AC-009).
  scrollBack();
}

const layoutListeners = new Set<(next: KeyboardState) => void>();

/**
 * Called in the same task as the page takes a new keyboard state (`--app-height`), before the app
 * renders: for an input bar that glides with the keyboard.
 *
 * @public `keyboard-glide.ts` listens.
 */
export function onKeyboardLayout(listener: (next: KeyboardState) => void): () => void {
  layoutListeners.add(listener);
  return () => {
    layoutListeners.delete(listener);
  };
}

const retimedListeners = new Set<() => void>();

/**
 * Called when a predicted rise is moved to the keyboard's report (spec 0207, REQ-001): a glide
 * made in the tap and still held is made anew from `keyboardMotion()`.
 *
 * @public `keyboard-glide.ts` listens.
 */
export function onKeyboardRetimed(listener: () => void): () => void {
  retimedListeners.add(listener);
  return () => {
    retimedListeners.delete(listener);
  };
}

/**
 * A ride made from the predicted rise, held `hold` ms from its start until the keyboard starts;
 * negative when it was made that long after the keyboard started (spec 0226, C16-05).
 */
interface Ride {
  animation: Animation;
  hold: number;
}
const rides = new Set<Ride>();

/**
 * Less behind than this, a ride is left alone: each move makes WebKit hand the animation to its
 * compositor anew, which it does only with its next drawn frame, and around the keyboard it draws
 * none for up to 300 ms. About a frame.
 */
const RIDE_SLACK_MS = 20;

/**
 * Moves every ride on to where it is when its held part ends as the keyboard starts now, or `lead`
 * ms before. By `currentTime`: WebKit kept running its accelerated copy as before when only
 * `startTime` was set (simulator 23.12., 6/6 as without). Never back: a ride ahead of the keyboard
 * stays ahead.
 */
function alignRides(lead = 0) {
  if (!motion?.rising) return;
  const now = performance.now() + lead;
  for (const ride of rides) {
    const { animation } = ride;
    if (animation.playState === 'finished' || animation.playState === 'idle') {
      rides.delete(ride);
      continue;
    }
    const due = now - (motion.start - ride.hold);
    if (due - (Number(animation.currentTime) || 0) > RIDE_SLACK_MS) animation.currentTime = due;
  }
}

/**
 * Spec 0217, REQ-001 (T15-01): `animation`, made from the rise `keyboardMotion()` predicts and held
 * `hold` ms until it, starts when the keyboard does. Only the glides of `keyboard-glide.ts`
 * followed a keyboard reported earlier than predicted (spec 0207): a window riding in with it
 * ("Bereich anlegen") waited for the prediction, and its field stood behind the rising keyboard for
 * 130–170 ms (simulator, with a delay learnt on a loaded phone). And WebKit starts an animation
 * made in the tap only with its next drawn frame, up to 120 ms later ("Haushalt umbenennen", 3
 * frames behind): at that frame it is moved on to where the motion has it. Made while the keyboard
 * already rises, `hold` is negative: it starts from its own beginning (spec 0226, C16-05). Returns
 * the end of the watch; it ends by itself with the animation.
 *
 * @public `overlay.tsx` hands its rides over.
 */
export function startsWithKeyboard(animation: Animation, hold: number): () => void {
  const ride = { animation, hold };
  rides.add(ride);
  if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(() => alignRides());
  return () => {
    rides.delete(ride);
  };
}

let notifying: ReturnType<typeof setTimeout> | undefined;

/**
 * The keyboard going takes about 120 ms from 36 ms (installed 44 ms) after the field lost the
 * cursor, and a field gliding along ends about 160 ms after it (`KEYBOARD_SINK` and `sinkDelay`
 * in `keyboard-motion.ts`; simulator frames, 10.12.).
 */
const KEYBOARD_GOING_MS = 200;

/**
 * Tells the app about the new state; `drawFirst` once the keyboard has gone (spec 0091, REQ-007;
 * spec 0117, REQ-011): the page, already as high as the window again, is drawn and the floating
 * field sinks with the keyboard before the app renders anew. Rendering the recipe editor and the
 * tab bar at once kept Safari from drawing for 130–200 ms, and the area the keyboard uncovered
 * stayed empty (U-29); rendering two frames later still held the frames while the keyboard went,
 * and "Was fehlt?" stood still and then jumped down (Enrico 10.12.).
 */
function notify(drawFirst: boolean) {
  clearTimeout(notifying);
  notifying = undefined;
  const tell = () => listeners.forEach((listener) => listener());
  if (!drawFirst) {
    tell();
    return;
  }
  notifying = setTimeout(() => {
    notifying = undefined;
    tell();
  }, KEYBOARD_GOING_MS);
}

/** `arrived`: a predicted keyboard has arrived, and what rode up with it stands (spec 0217). */
function take(next: KeyboardState, drawFirst = false, arrived = false) {
  // Not expected before: a window and its field have not been put in place for it yet.
  const arriving = next.open && !next.expected && !state.open;
  apply(next);
  remember(next);
  const same =
    next.open === state.open &&
    next.inset === state.inset &&
    next.expected === state.expected &&
    next.foreseen === state.foreseen &&
    next.leaving === state.leaving;
  if (same) return;
  state = next;
  // The page's layout has changed with `apply` already: what glides with the keyboard starts in
  // this frame, not when the app has rendered (spec 0091, N-11, U-28).
  layoutListeners.forEach((listener) => listener(next));
  if (arriving) revealInComingSheet();
  if (next.open && !next.expected && !arrived) caretShowsSoon();
  else if (!next.open) showCaret();
  notify(drawFirst);
  if (next.open) revealSoon();
}

const settler = createSettler<KeyboardState>(KEYBOARD_SETTLE_MS, take);
const drift = createSettler<KeyboardState>(KEYBOARD_DRIFT_MS, take);

function update() {
  // Whatever iOS scrolls meanwhile goes back at once.
  scrollBack();
  const next = read();
  if (leaving !== undefined) {
    // WebKit reports the keyboard until it has gone; a field taking the cursor ends this early.
    if (next.open) return;
    endLeaving();
  }
  if (state.expected && next.open) {
    const now = performance.now();
    const from = tapTaskEnd ?? askedAt;
    if (from !== undefined) learnTiming(now - from, keyboardsSinceLoad === 0);
    askedAt = undefined;
    tapTaskEnd = undefined;
    keyboardsSinceLoad += 1;
    // Spec 0179, REQ-002: predicted, the keyboard is taken once it has arrived. Taken at the report
    // the page was cut at the keyboard's top while the keyboard still came (S8-08, F8-02), and what
    // glides was made anew there, 30–50 ms late and then jumping.
    if (motion?.rising && motionEnd(motion) > now) {
      settler.cancel();
      drift.cancel();
      clearTimeout(expectation);
      expectation = undefined;
      if (arrival === undefined) {
        arrival = setTimeout(
          () => {
            arrival = undefined;
            take(read(), false, true);
          },
          motionEnd(motion) - now,
        );
      }
      // Spec 0207, REQ-001 (T13-01): the keyboard starts with its report; reported before the
      // predicted start (a delay learnt on a loaded phone or at a slower first keyboard), it rises
      // now. What glides with it starts anew; the page still takes it at the first arrival, so
      // nothing that follows the first prediction is cut off before its end.
      const reported = now + riseAfterReport(installedApp());
      if (motion.start > reported) {
        motion = { ...motion, start: reported };
        // The report itself comes up to 70 ms after the keyboard started (simulator 23.12.): the
        // rides start with it, not after it; a window a moment ahead of the keyboard hides nothing.
        alignRides(reported - now);
        retimedListeners.forEach((listener) => listener());
      }
      // Spec 0217, REQ-002: a cursor hidden while its window rides along shows once the keyboard
      // has arrived, also when it came earlier than predicted (the page waits for the prediction).
      caretAtArrival();
      // Another height than remembered (a field without suggestions has no bar above the keys):
      // the windows take it now, early in the rise; the page still waits for the arrival.
      if (Math.abs(next.inset - state.inset) > 1) {
        take({ ...next, expected: true, ...(state.foreseen ? { foreseen: true } : {}) });
      }
      return;
    }
  }
  const step = keyboardStep(state, next);
  if (step === 'keep') return;
  if (step === 'drift') {
    drift.push(next);
    return;
  }
  drift.cancel();
  // Reported without a prediction (nothing learnt yet): it rises from now.
  if (next.open && (!state.open || state.expected)) {
    motion = {
      rising: true,
      start: performance.now() + riseAfterReport(installedApp()),
      ...KEYBOARD_RISE,
    };
  }
  if (step === 'same') {
    settler.cancel();
    return;
  }
  if (step === 'settle') {
    settler.push(next);
    return;
  }
  settler.cancel();
  take(next);
}

// ---------- The keyboard a tap asked for (decision 4) ----------

let expectation: ReturnType<typeof setTimeout> | undefined;

function endExpectation() {
  clearTimeout(expectation);
  expectation = undefined;
  endArrival();
  askedAt = undefined;
  tapTaskEnd = undefined;
  if (!state.expected) return;
  // Not come after all: whatever the viewport says now.
  state = { ...state, expected: false, foreseen: undefined };
  take(read());
}

/**
 * A tap asked for the keyboard (`openKeyboardNow`): until it is there, at most `ms`, the state
 * says it is coming with the height it had last time, so a window opened by the tap waits for it.
 * Page height, tab bar and an open window stay until it comes (spec 0091, REQ-002). Only at phone
 * width; with the keyboard open nothing changes.
 *
 * @public `keyboard-proxy.web.ts` calls it.
 */
export function expectKeyboard(ms: number): void {
  if (typeof document === 'undefined' || state.open) return;
  if ((document.documentElement.clientWidth || window.innerWidth) >= PHONE_MAX_WIDTH) return;
  settler.cancel();
  drift.cancel();
  const height = windowHeight();
  const stored = measuredInsets()[sizeKey()];
  // A stored value is a claim: only a keyboard lower than the window counts.
  const last = stored !== undefined && stored < height ? stored : undefined;
  const asked = performance.now();
  askedAt = asked;
  tapTaskEnd = undefined;
  const delay = predictedDelay(readTimings()[timingKey(keyboardsSinceLoad === 0)] ?? []);
  motion =
    last !== undefined && delay !== undefined
      ? { rising: true, start: asked + delay + riseAfterReport(installedApp()), ...KEYBOARD_RISE }
      : undefined;
  const predicted = motion;
  // The prediction counts from the end of the tap's task, as the glides made in it start then.
  afterTask(() => {
    if (askedAt !== asked) return;
    tapTaskEnd = performance.now();
    // In place: whatever glides with it holds this motion (`keyboardMotion()`).
    if (predicted && motion === predicted) predicted.start += tapTaskEnd - asked;
  });
  // Spec 0184, REQ-001: foreseen, a tall window rides up with it from the tap on too.
  take({ ...expectedKeyboard(height, last), ...(motion ? { foreseen: true } : {}) });
  clearTimeout(expectation);
  expectation = setTimeout(endExpectation, ms);
}

// ---------- A window closing takes the keyboard along (B-03) ----------

/** How long a keyboard said to be leaving may still be reported before the app believes it. */
const LEAVING_MS = 1000;
let leaving: ReturnType<typeof setTimeout> | undefined;

function endLeaving() {
  clearTimeout(leaving);
  leaving = undefined;
}

/**
 * The cursor left the last field on iPhone: the keyboard goes now. Safari reports it gone only
 * about 0.5 s later; until then a window floated where the keyboard had been and dropped after it,
 * a closing window slid out only down to there, and the page stayed as high as the keyboard left
 * it, half drawn as the keyboard went (iPhone click-through 27.11., B-03). The app takes it as gone
 * at once; readings that still show it are ignored until one shows it gone, a field takes the
 * cursor again, or `LEAVING_MS` have passed. A window closing calls it too: dragged away, its
 * field can lose the cursor without a blur event.
 *
 * @public `Sheet` calls it as it closes, and a question opening over a field that lost the cursor
 * (spec 0167, REQ-006) with `drawFirst`: the windows follow at once, the page 200 ms later.
 */
export function keyboardLeaving(drawFirst = false): void {
  leave(drawFirst);
}

/**
 * The scroll area of the field the cursor just left on a page (spec 0168, TS-06): taller again as
 * the keyboard goes, the browser takes back what it was scrolled beyond its new end.
 */
let leftArea: HTMLElement | undefined;

/**
 * `drawFirst`: the cursor left the last field (not a window closing), see `notify`. `sinksIn`: ms
 * from now until the keyboard starts to go.
 */
function leave(drawFirst: boolean, sinksIn = sinkDelay(installedApp())) {
  const area = leftArea;
  leftArea = undefined;
  if (typeof document === 'undefined' || !isAppleTouchBrowser(navigator)) return;
  if (!state.open || state.expected || isTextField(document.activeElement)) return;
  settler.cancel();
  drift.cancel();
  clearTimeout(expectation);
  expectation = undefined;
  endArrival();
  endLeaving();
  motion = { rising: false, start: performance.now() + sinksIn, ...KEYBOARD_SINK };
  leaving = setTimeout(() => {
    leaving = undefined;
    take(read());
  }, LEAVING_MS);
  const before = area?.scrollTop;
  take({ open: false, inset: 0, visibleHeight: windowHeight(), leaving: true }, drawFirst);
  // Spec 0168, AC-006 (TS-06): a page scrolled to its end (a comment at the bottom) jumped down by
  // the keyboard's height in one frame; drawn where it stood, it sinks with the keyboard.
  if (area && before !== undefined && area.scrollTop < before) {
    glideFrom(area, area.scrollTop - before, SINK, 2);
  }
}

/**
 * The cursor sent away by `keyboardAwayFirst`, the keyboard taken as gone at the next frame; a
 * page hidden meanwhile draws none, so at the latest after this long.
 */
let awayFrame: { frame: number; timer: ReturnType<typeof setTimeout>; go: () => void } | undefined;
const AWAY_LATEST_MS = 250;
/**
 * Spec 0185, REQ-002 (S10-01, S10-02, S10-05): the app sends the keyboard away itself ("Senden", a
 * menu entry, "Ablehnen"). The keyboard goes with the first frame WebKit draws after the blur
 * (simulator 22.12.: nothing moved, the keyboard neither, until then; 30–120 ms). The cursor leaves
 * now, and the keyboard is taken as going in that frame: what moves with it is made there and runs
 * on the compositor from the keyboard's start. `then` runs once that frame is shown: rendered in the tap
 * (the first message turning into a chat, a window), it held that frame back, and the glides made
 * at the blur had run out by the clock when it came; the field stood over an empty area and
 * jumped. Elsewhere, or without a keyboard up, the cursor leaves and `then` runs at once.
 *
 * @public The agent's "Senden", its menus and its draft cards call it through `./keyboard`.
 */
export function keyboardAwayFirst(then?: () => void): void {
  const field = typeof document === 'undefined' ? null : document.activeElement;
  const waits =
    isTextField(field) &&
    isAppleTouchBrowser(navigator) &&
    state.open &&
    !state.expected &&
    typeof requestAnimationFrame !== 'undefined';
  if (!waits) {
    if (isTextField(field)) field.blur();
    then?.();
    return;
  }
  endAway();
  const go = () => {
    endAway();
    leave(true);
    if (then) afterFrame(then);
  };
  awayFrame = { frame: requestAnimationFrame(go), timer: setTimeout(go, AWAY_LATEST_MS), go };
  field.blur();
}

/**
 * Spec 0217, REQ-003 (T15-03): runs `then` once the keyboard has gone and what sank with it stands,
 * so a menu opened from a window with the keyboard up is placed where its button will stay. Opened
 * at once it stood beside its button while the window sank, then jumped above it over the window's
 * head. Sent away here if a field still has the cursor (`keyboardAwayFirst`); without a keyboard,
 * or elsewhere than on an iPhone, `then` runs at once.
 *
 * @public `choice.tsx` opens its menus through it.
 */
export function afterKeyboardGone(then: () => void): void {
  if (typeof document === 'undefined' || !isAppleTouchBrowser(navigator)) {
    then();
    return;
  }
  const waitForSink = () => {
    const sinking = motion && !motion.rising ? motionEnd(motion) - performance.now() : 0;
    if (sinking > 0) setTimeout(() => afterFrame(then), sinking);
    else then();
  };
  if (isTextField(document.activeElement) && state.open && !state.expected) {
    keyboardAwayFirst(waitForSink);
    return;
  }
  // A finger already took the cursor: the keyboard is taken as going once its click has run.
  if (state.open && !state.expected) {
    let latest: ReturnType<typeof setTimeout> | undefined;
    const stop = onKeyboardLayout((next) => {
      if (next.open) return;
      stop();
      clearTimeout(latest);
      waitForSink();
    });
    latest = setTimeout(() => {
      stop();
      then();
    }, LEAVING_MS);
    return;
  }
  waitForSink();
}

/**
 * Runs `then` once the frame being drawn is on the screen: WebKit holds a frame back while the one
 * before is not shown yet, and the app's render ran before the frame with the glides went out
 * (simulator 22.12.: the field stood 4 frames over the sinking keyboard, then jumped).
 */
function afterFrame(then: () => void) {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    setTimeout(then, 0);
  };
  const frame = requestAnimationFrame(run);
  const timer = setTimeout(run, AWAY_LATEST_MS);
}

function endAway() {
  if (!awayFrame) return;
  cancelAnimationFrame(awayFrame.frame);
  clearTimeout(awayFrame.timer);
  awayFrame = undefined;
}

// ---------- Safari's own scroll to a focused field (spec 0091, REQ-001) ----------

/**
 * Where a field taking the focus stands for one frame (React Aria `usePreventScroll`): Safari
 * takes it as visible and does not push the page to it as the keyboard comes. It did that even
 * for a field the app had already put above the keyboard: the page shot up by about 200 pt and
 * fell back 115 ms later (U-05), or a field at the bottom stayed down and jumped (U-28). The app
 * reveals the field itself (REQ-004).
 */
const SHIELD = 'translateY(-2000px)';

let shielded: { field: HTMLElement; transform: string; frame: number } | undefined;

function unshield() {
  if (!shielded) return;
  cancelAnimationFrame(shielded.frame);
  shielded.field.style.transform = shielded.transform;
  shielded = undefined;
}

/** Where the field stands, not where it stands for Safari this one frame. */
function unshieldedBox(field: HTMLElement): DOMRect {
  if (shielded?.field !== field) return field.getBoundingClientRect();
  field.style.transform = shielded.transform;
  const box = field.getBoundingClientRect();
  field.style.transform = SHIELD;
  return box;
}

/**
 * Where a field stands, also in the frame Safari sees it far above the screen: a toast shown with
 * the tap that put the cursor into it was placed on the field (spec 0175, AC-015, E6-06).
 *
 * @public `overlay.tsx` calls it through `./keyboard`.
 */
export function fieldBox(field: HTMLElement): DOMRect {
  return unshieldedBox(field);
}

function shield(field: HTMLElement) {
  unshield();
  const transform = field.style.transform;
  field.style.transform = SHIELD;
  shielded = { field, transform, frame: requestAnimationFrame(unshield) };
}

// ---------- The field with the cursor (REQ-004) ----------

function scrollArea(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (parent === document.body || parent === document.documentElement) return null;
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === 'auto' || overflowY === 'scroll') return parent;
  }
  return null;
}

/** The text field after `field` in the same scroll area that takes the cursor, if any. */
function nextField(
  field: HTMLElement,
  area: HTMLElement,
): HTMLInputElement | HTMLTextAreaElement | undefined {
  let passed = false;
  for (const candidate of area.querySelectorAll('input, textarea')) {
    if (candidate === field) passed = true;
    else if (passed && isTextField(candidate) && !candidate.disabled && !candidate.readOnly) {
      return candidate;
    }
  }
  return undefined;
}

/** The text field before `field` in the same scroll area that takes the cursor, if any. */
function previousField(
  field: HTMLElement,
  area: HTMLElement,
): HTMLInputElement | HTMLTextAreaElement | undefined {
  let before: HTMLInputElement | HTMLTextAreaElement | undefined;
  for (const candidate of area.querySelectorAll('input, textarea')) {
    if (candidate === field) return before;
    if (isTextField(candidate) && !candidate.disabled && !candidate.readOnly) before = candidate;
  }
  return undefined;
}

/** How far down from the top of `area` something lies over it (spec 0091, AC-010). */
const COVER_SCAN = 240;

/**
 * The first line of `area` that is not covered by something lying over it, such as the page's
 * header with its small title (U-17): what the browser finds there does not belong to the area.
 */
function uncoveredTop(area: HTMLElement, box: DOMRect): number {
  if (typeof document.elementFromPoint !== 'function') return box.top;
  const x = Number.isFinite(box.left) && box.width > 0 ? box.left + box.width / 2 : 1;
  const free = (y: number) => {
    const hit = document.elementFromPoint(x, y);
    return hit === null || area.contains(hit);
  };
  const start = Math.max(0, Math.ceil(box.top));
  const end = Math.min(box.bottom, start + COVER_SCAN);
  for (let y = start; y < end; y += 4) {
    if (!free(y)) continue;
    let first = y;
    while (first > start && free(first - 1)) first -= 1;
    return first;
  }
  return start;
}

/**
 * When a field is revealed (spec 0184, REQ-003, F10-01): as it takes the cursor by a tap (`tap`) or
 * from another field with the keyboard up (`switch`, ˄ ˅ or a tap), or once more after the keyboard
 * or its window moved (`later`).
 */
type RevealMoment = 'tap' | 'switch' | 'later';

/**
 * Scrolls the scroll area around a field so the field with its label, the end of the previous one
 * and the start of the next one are in view (spec 0044, spec 0091). `smooth` glides; without it the
 * area stands there at once (the cursor moving with ˄ ˅, see `onBlur`). `coming`: the field is in a
 * phone window that rides up onto the keyboard now.
 *
 * Spec 0184, REQ-003 (F10-01): iOS reads which neighbours ˄ ˅ reach as the field takes the cursor,
 * so only then do they count; `later` they changed nothing for ˄ ˅ and only moved the content back
 * and forth (the next field peeking in, then the previous one). Switched to with the keyboard up, a
 * field that shows whole stays where it is; one out of view glides there by frames.
 */
function reveal(
  field: HTMLInputElement | HTMLTextAreaElement,
  smooth: boolean,
  moment: RevealMoment,
  coming = state.expected === true,
) {
  if (!state.open) return;
  const area = scrollArea(field);
  if (!area) return;
  const viewport = window.visualViewport;
  const visibleTop = viewport?.offsetTop ?? 0;
  // A tapped field in a phone window: the window will ride up onto the keyboard (spec 0073,
  // AC-032). Revealed for that place, the field neither scrolls first nor then moves with the
  // window, which was the jumping of "Notiz" in "Reise eintragen".
  const shift = coming ? comingSheetShift(area) : undefined;
  const lift = shift?.lift ?? 0;
  const bottomShift = shift?.bottomShift ?? 0;
  // Content still gliding into place (`glideFrom`) counts where it will stand.
  const gliding = glidingShift(area);
  const unshielded = unshieldedBox(field);
  const fieldBox = { top: unshielded.top - gliding, bottom: unshielded.bottom - gliding };
  // The label above the field belongs to it (U-17).
  const group = field.closest<HTMLElement>('[data-field-group]');
  const fieldTop =
    group && area.contains(group)
      ? Math.min(group.getBoundingClientRect().top - gliding, fieldBox.top)
      : fieldBox.top;
  // Spec 0167, REQ-008: buttons that belong to the field ("Abbrechen", "Speichern" under a comment)
  // are revealed with it.
  const actions = field.closest<HTMLElement>('[data-field-actions]');
  const fieldBottom =
    actions && area.contains(actions)
      ? Math.max(actions.getBoundingClientRect().bottom - gliding, fieldBox.bottom)
      : fieldBox.bottom;
  const areaBox = area.getBoundingClientRect();
  const placed = (box: DOMRect | undefined) =>
    box ? { top: box.top - gliding, bottom: box.bottom - gliding } : undefined;
  const neighbours = moment !== 'later';
  const next = neighbours ? placed(nextField(field, area)?.getBoundingClientRect()) : undefined;
  const previous = neighbours
    ? placed(previousField(field, area)?.getBoundingClientRect())
    : undefined;
  const covered = uncoveredTop(area, areaBox);
  // Spec 0117, V-36: an area of the page ends at the keyboard once it is reported (`--app-height`);
  // shorter then, it scrolls further. Measured by its height now, a field at the end of a page
  // stayed under the coming keyboard and the page followed it only after the report, in steps.
  const pageShrink =
    state.expected && !shift ? Math.max(0, areaBox.bottom - state.visibleHeight) : 0;
  const top = keyboardRevealScrollTop({
    field: { top: fieldTop + lift, bottom: fieldBottom + lift },
    area: { top: covered + lift, bottom: areaBox.bottom + bottomShift },
    // While the keyboard is only expected, the visible area is the one it will leave.
    visible: state.expected
      ? { top: 0, bottom: state.visibleHeight }
      : {
          top: visibleTop,
          bottom: visibleTop + (viewport ? viewport.height - barRoom() : state.visibleHeight),
        },
    scrollTop: area.scrollTop,
    // Spec 0227: the tab bar's room at the end of the page goes as the keyboard comes.
    maxScrollTop:
      area.scrollHeight -
      (pageShrink > 0 ? barRoomIn(area) : 0) -
      (area.clientHeight + bottomShift - lift - pageShrink),
    next: next ? { top: next.top + lift, bottom: next.bottom + lift } : undefined,
    previous: previous ? { top: previous.top + lift, bottom: previous.bottom + lift } : undefined,
    // Spec 0182, REQ-004: a field of a page, not of a window. Spec 0184, REQ-003 (F10-01): in a
    // window too, once the field has the cursor: the keyboard growing by its suggestions ("Adresse"
    // after "Name") left it whole in the margin, and 550 ms later it glided up by 95–128 pt.
    page: (moment === 'later' && !coming) || !area.closest('[data-sheet-part="panel"]'),
    stays: moment === 'switch' && !state.expected,
  });
  if (top === null) return;
  hideCaret(field);
  // Spec 0117, R-25: a tall window waits for the keyboard's report before it moves (spec 0091,
  // REQ-015). Its content scrolled smoothly meanwhile, which iOS held while it brought the keyboard
  // up and then ran in steps, the field under the keyboard: it is put in place at once, like a
  // field of the page.
  const waits = shift?.waits === true;
  // The window still at its old size may not scroll that far yet: room below its content lets it,
  // until the window has glided onto the keyboard and is short enough (spec 0073, AC-032). A page
  // keeps its height until the keyboard is reported (spec 0091, N-12), and so does a waiting
  // window: room until then.
  if (shift && !waits) makeRoom(area, top, SHEET_GLIDE_MS * 2);
  else if (state.expected) makeRoom(area, top, TAP_KEYBOARD_MS);
  // Spec 0184, REQ-001 (F10-03, E10-01): the window rides up with the foreseen keyboard on the
  // compositor, and so does its content, from the tap on: in place at once and drawn where it was.
  // Scrolled smoothly or by frames it stood while WebKit drew nothing, then moved in steps.
  const engine = shift ? foreseenRise() : undefined;
  // A React Native Web ScrollView replaces its node's scrollTo with its own ({ x, y }): the
  // browser's own method, or plain scrollTop, moves it as asked.
  if (smooth && !waits && !engine && typeof HTMLElement.prototype.scrollTo === 'function') {
    Reflect.apply(HTMLElement.prototype.scrollTo, area, [{ top, behavior: 'smooth' }]);
    return;
  }
  const before = area.scrollTop;
  area.scrollTop = top;
  if (engine) {
    rideFrom(area, area.scrollTop - before, engine);
    return;
  }
  // A field of the page tapped before the keyboard (spec 0091, N-12, N-13): in place at once, so
  // iOS offers its visible neighbours to ˄ ˅, and drawn gliding there with the keyboard.
  // Spec 0168, AC-016 (TF-19): from the second frame on; the app renders for the coming keyboard
  // right after the tap, and a glide started at once was drawn first most of the way up.
  if (state.expected && (!shift || waits)) glideFrom(area, area.scrollTop - before, RISE, 2);
  // Spec 0184, AC-007: switched to under the keyboard, in place before it takes the cursor (˄ ˅)
  // and drawn gliding there; in one frame it jumped up to 240 pt.
  else if (moment === 'switch' && !state.expected) glideFrom(area, area.scrollTop - before, RISE);
}

/** The keyboard rising as foreseen from the tap, while it still rises (spec 0179). */
function foreseenRise(): KeyboardMotion | undefined {
  return state.foreseen && motion?.rising && motionEnd(motion) > performance.now()
    ? motion
    : undefined;
}

/**
 * Draws the content of `area`, just scrolled by `by`, where it was and lets it ride into place
 * with the keyboard `engine` on the compositor, held until the keyboard starts (spec 0184, AC-002).
 */
function rideFrom(area: HTMLElement, by: number, engine: KeyboardMotion) {
  const content = area.firstElementChild;
  if (by === 0 || !(content instanceof HTMLElement)) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  if (typeof content.animate !== 'function') {
    glideFrom(area, by, RISE, 2);
    return;
  }
  const from = by + glidingShift(area);
  stopContentGlide();
  const now = performance.now();
  const { keyframes, options, track } = motionAnimation(from, 0, engine, now);
  // Not kept at its end: a later glide sets the content's own transform.
  const animation = content.animate(keyframes, { ...options, fill: 'none' });
  const hold = Math.round(engine.start - now);
  startsWithKeyboard(animation, hold);
  // Spec 0226, REQ-001 (T16-01): where the content is drawn comes from the animation's own time.
  // Counted from the predicted start it stayed behind a ride moved on to an earlier keyboard
  // (`alignRides`), and the next reveal scrolled the content back by up to 165 pt.
  const along: KeyboardMotion = {
    rising: true,
    start: Math.max(0, hold),
    duration: track.duration,
    curve: track.curve,
  };
  const current: ContentGlide = {
    area,
    shift: () => motionShift(track.from, 0, along, Number(animation.currentTime) || 0),
    stop: () => animation.cancel(),
  };
  contentGlide = current;
  animation.onfinish = () => {
    if (contentGlide === current) contentGlide = undefined;
  };
}

/**
 * Rising with the tap, before WebKit reports the keyboard: even, so the content does not run ahead
 * of the keyboard (`KEYBOARD_RISE` in `keyboard-motion.ts` is the keyboard's own curve). Driven by frames with at most `MAX_FRAME_MOVE`
 * each (spec 0167, REQ-007): as a CSS animation it ran on while Safari stood still for the keyboard
 * and then jumped up to 310 pt in one frame ("Schritt anlegen", TF-05).
 */
const RISE: ContentTiming = { duration: 300, easing: cubicBezier(0.25, 0.1, 0.25, 1) };
/**
 * Sinking with the keyboard as it goes (`KEYBOARD_SINK` in `keyboard-motion.ts`), held two frames
 * until Safari shows the taller page (spec 0168, TS-06). CSS `ease-out`.
 */
const SINK: ContentTiming = { duration: 100, easing: cubicBezier(...EASE_OUT) };

interface ContentTiming {
  duration: number;
  easing: (t: number) => number;
}

interface ContentGlide {
  area: HTMLElement;
  /** How far the content is drawn from its place now. */
  shift: () => number;
  stop: () => void;
}

let contentGlide: ContentGlide | undefined;

function stopContentGlide() {
  if (!contentGlide) return;
  contentGlide.stop();
  const content = contentGlide.area.firstElementChild;
  if (content instanceof HTMLElement) content.style.transform = '';
  contentGlide = undefined;
}

/**
 * Draws the content of `area`, just scrolled by `by`, where it was and lets it glide into place.
 * It starts at the `frames`-th frame drawn (spec 0168, AC-016: the app renders for the coming
 * keyboard right after the tap) and goes on by frames, never more than `MAX_FRAME_MOVE` in one.
 */
function glideFrom(area: HTMLElement, by: number, timing: ContentTiming = RISE, frames = 1) {
  const content = area.firstElementChild;
  if (by === 0 || !(content instanceof HTMLElement)) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  // Still gliding from an earlier move: it goes on from where it is drawn.
  const from = by + glidingShift(area);
  stopContentGlide();
  let stopped = false;
  let shift = from;
  const current: ContentGlide = {
    area,
    shift: () => shift,
    stop: () => {
      stopped = true;
    },
  };
  contentGlide = current;
  content.style.transform = `translateY(${from}px)`;
  const start = () => {
    if (stopped) return;
    current.stop = glide({
      duration: timing.duration,
      easing: timing.easing,
      distance: Math.abs(from),
      onFrame: (share) => {
        shift = from * (1 - share);
        content.style.transform = share >= 1 ? '' : `translateY(${shift}px)`;
      },
      onDone: () => {
        if (contentGlide === current) contentGlide = undefined;
      },
    });
  };
  // `glide` takes its first step at the next frame; held for the frames before it.
  const wait = (left: number) => {
    if (left <= 1 || typeof requestAnimationFrame === 'undefined') start();
    else requestAnimationFrame(() => wait(left - 1));
  };
  wait(frames);
}

/** How far the content of `area` is drawn from its place while it glides there. */
function glidingShift(area: HTMLElement): number {
  return contentGlide?.area === area ? contentGlide.shift() : 0;
}

// ---------- The cursor while its field moves (spec 0167, REQ-009) ----------

/**
 * Safari draws the cursor where the field stood while a script scrolls it or its window rides up,
 * for 3–6 frames beside the field (TF-08, R-23). The cursor is hidden while the field moves and
 * shows once nothing has moved it for this long.
 */
const CARET_QUIET_MS = 350;

let caret: { field: HTMLElement; before: string; timer: ReturnType<typeof setTimeout> } | undefined;

function showCaret() {
  if (!caret) return;
  clearTimeout(caret.timer);
  const field = caret.field;
  field.style.caretColor = caret.before;
  caret = undefined;
  redrawCaret(field);
}

/**
 * Spec 0212, REQ-005: iOS paints the cursor in the colour it had at the last selection change. A
 * field that took the cursor from a script while hidden (`openKeyboardNow`) kept it invisible
 * after its colour came back (lab 23.12., 3/3); a selection change makes iOS paint it anew.
 */
function redrawCaret(field: HTMLElement) {
  if (field !== document.activeElement) return;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
  const { selectionStart: start, selectionEnd: end, selectionDirection: direction } = field;
  if (start === null || end === null) return;
  try {
    field.setSelectionRange(
      start === 0 ? field.value.length : 0,
      start === 0 ? field.value.length : 0,
    );
    field.setSelectionRange(start, end, direction ?? undefined);
  } catch {
    // Fields without a selection (email, number) keep theirs.
  }
}

/** Hides the cursor of `field` (iPhone) until it has stood still, or the keyboard is reported. */
function hideCaret(field: HTMLElement) {
  if (!isAppleTouchBrowser(navigator)) return;
  const before = caret?.field === field ? caret.before : field.style.caretColor;
  if (caret?.field !== field) showCaret();
  else clearTimeout(caret.timer);
  // Waiting for the keyboard, the field moves with it: shown at the latest when it did not come.
  const ms = state.expected ? (riseLeft() ?? TAP_KEYBOARD_MS) : caretQuietMs(field);
  caret = { field, before, timer: setTimeout(showCaret, ms) };
  field.style.caretColor = 'transparent';
}

/** A field in a window is revealed once more after the window has glided (`revealSoon`). */
function caretQuietMs(field: HTMLElement): number {
  return field.closest('[data-sheet-part="panel"]')
    ? SHEET_GLIDE_MS + CARET_QUIET_MS
    : CARET_QUIET_MS;
}

/** Two frames: the page has taken the arrived keyboard and drawn the field where it stays. */
const CARET_AFTER_ARRIVAL_MS = 34;

/**
 * Spec 0217, REQ-002 (T15-02): ms until a field riding up with the foreseen keyboard stands, or
 * undefined without one. Its cursor shows then; shown `caretQuietMs` after the arrival, it came
 * 0.3–0.6 s after the window stood (simulator 7/7).
 */
function riseLeft(): number | undefined {
  if (!motion?.rising) return undefined;
  const left = motionEnd(motion) - performance.now();
  return left > 0 ? left + CARET_AFTER_ARRIVAL_MS : undefined;
}

/** The hidden cursor shows once the foreseen keyboard has arrived (it rose earlier: sooner). */
function caretAtArrival() {
  const left = riseLeft();
  if (!caret || left === undefined) return;
  clearTimeout(caret.timer);
  caret.timer = setTimeout(showCaret, left);
}

/** The keyboard was reported: the field moves now, and stands soon. */
function caretShowsSoon() {
  if (!caret) return;
  clearTimeout(caret.timer);
  caret.timer = setTimeout(showCaret, caretQuietMs(caret.field));
}

/**
 * The move of the phone window around `area` once the expected keyboard is up, if it is in one.
 * `waits`: taller than the room above it, the window stays until the keyboard is reported (spec
 * 0091, REQ-015; the same measure as `tall` in the Sheet).
 */
function comingSheetShift(
  area: HTMLElement,
): { lift: number; bottomShift: number; waits: boolean } | undefined {
  const panel = area.closest<HTMLElement>('[data-sheet-part="panel"]');
  const gap = Number(panel?.dataset.keyboardTopGap);
  if (!panel || !Number.isFinite(gap)) return undefined;
  const box = panel.getBoundingClientRect();
  // Spec 0184, REQ-001: unless the keyboard is foreseen; then the window rides up with it.
  const waits = !state.foreseen && box.bottom - box.top > state.visibleHeight - gap;
  return {
    ...sheetOnKeyboard({ top: box.top, bottom: box.bottom }, state.visibleHeight, gap),
    waits,
  };
}

/** A phone window glides onto the keyboard in this time, a little more. */
const SHEET_GLIDE_MS = SHEET_OPEN_MS + 30;

/** The room made last: its content, the margin it had before, and when it goes. */
let room:
  { content: HTMLElement; before: string; timer: ReturnType<typeof setTimeout> } | undefined;

function takeRoomAway() {
  if (!room) return;
  clearTimeout(room.timer);
  room.content.style.marginBottom = room.before;
  room = undefined;
}

/**
 * Extra room at the end of `area`'s content so it can scroll to `top`, taken away after `ms`.
 * Spec 0184, AC-010 (C10-01): made again before it went, the margin the content had before the
 * first stays what comes back, and the room of another content goes first.
 */
function makeRoom(area: HTMLElement, top: number, ms: number) {
  const content = area.firstElementChild;
  if (!(content instanceof HTMLElement)) return;
  const own = room?.content === content ? room : undefined;
  const missing =
    top -
    (area.scrollHeight - area.clientHeight) +
    (own ? parseFloat(content.style.marginBottom) || 0 : 0);
  if (missing <= 0) return;
  const before = own ? own.before : content.style.marginBottom;
  if (own) clearTimeout(own.timer);
  else takeRoomAway();
  content.style.marginBottom = `${missing}px`;
  room = { content, before, timer: setTimeout(takeRoomAway, ms) };
}

function revealFocused() {
  const field = document.activeElement;
  if (isTextField(field)) reveal(field, true, 'later');
}

let frame: number | undefined;

let afterGlide: ReturnType<typeof setTimeout> | undefined;

/**
 * After the layout has taken the new height (and a window its new place): two frames. In a phone
 * window, after it has glided onto the keyboard: measured half way it seemed covered and scrolled
 * a second time (spec 0073, AC-032).
 */
function revealSoon() {
  if (frame !== undefined) cancelAnimationFrame(frame);
  clearTimeout(afterGlide);
  const field = document.activeElement;
  if (isTextField(field) && field.closest('[data-sheet-part="panel"]')) {
    afterGlide = setTimeout(revealFocused, SHEET_GLIDE_MS);
    return;
  }
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      frame = undefined;
      revealFocused();
    });
  });
}

/**
 * The keyboard has just been reported (spec 0091, AC-007): a field in a phone window still at the
 * bottom is revealed now for where the window will stand on the keyboard, so the content scrolls
 * while the window glides, in one movement, not 280 ms later.
 */
function revealInComingSheet() {
  const field = document.activeElement;
  if (!isTextField(field) || !field.closest('[data-sheet-part="panel"]')) return;
  reveal(field, true, 'later', true);
}

/** How long a field tapped in a window waits for its keyboard, as long as a tap's keyboard. */
const TAP_KEYBOARD_MS = HANDOVER_MS;

/** The text field that had the cursor last (spec 0184, AC-005). */
let lastField: HTMLElement | undefined;

/**
 * The text field the keyboard is up for, or was until a moment ago (it is still going): a question
 * opened over it gives it back on "Weiter bearbeiten" (spec 0178, REQ-005; spec 0184, AC-005).
 *
 * @public `overlay.tsx` calls it as a question opens over a page.
 */
export function typedField(): HTMLElement | null {
  if (!lastField?.isConnected) return null;
  if (!(state.open && !state.expected) && state.leaving !== true) return null;
  return lastField;
}

function onFocusIn(event: FocusEvent) {
  if (!isTextField(event.target)) return;
  lastField = event.target;
  endAway();
  if (isAppleTouchBrowser(navigator)) shield(event.target);
  if (leaving !== undefined) {
    // The cursor came back before the keyboard went: whatever the viewport says.
    endLeaving();
    const now = read();
    if (now.open) {
      take(now);
      return;
    }
  }
  if (state.open) {
    // Spec 0212, REQ-005 (T14-05): a window's field taking over the keyboard of the tap
    // (`openKeyboardNow`) while the window still rides up: iOS drew the cursor where the layout puts
    // the field, above the window, until it stood.
    if (state.expected && event.target.closest('[data-sheet-part="panel"]')) {
      hideCaret(event.target);
    }
    revealSoon();
    return;
  }
  // A tapped field: the keyboard starts with the tap, WebKit reports it only when it is half way
  // up. The coming keyboard is expected at once: a phone window rides up with it (spec 0073,
  // AC-032), a field of the page is put above it and glides there, and a docked input bar rises
  // (spec 0091, N-12). Page height and tab bar change only once it is reported (REQ-002, U-09).
  if (!isAppleTouchBrowser(navigator)) return;
  expectKeyboard(TAP_KEYBOARD_MS);
  const inWindow = event.target.closest('[data-sheet-part="panel"]') !== null;
  // Its window rides up onto the keyboard, the field with it.
  if (inWindow) hideCaret(event.target);
  reveal(event.target, inWindow, 'tap');
  hideOutOfReach(event.target);
}

// ---------- ˄ ˅ for the fields that will be in reach (spec 0117, R-10) ----------

/**
 * iOS decides as a field takes the focus whether ˄ ˅ are on, and skips neighbours it cannot hit
 * at their centre; a press later looks again. A field tapped before the keyboard is up still had
 * its neighbours in view that the keyboard then covered (the content stops at the keyboard): ˅
 * was on and did nothing ("Zutat bearbeiten", Menge). For that moment the fields that will be out
 * of view once the keyboard is up take no hits, so iOS leaves the arrow off, as a press would find.
 */
let outOfReach: { fields: HTMLElement[]; frame: number } | undefined;

function restoreReach() {
  if (!outOfReach) return;
  cancelAnimationFrame(outOfReach.frame);
  for (const field of outOfReach.fields) field.style.pointerEvents = '';
  outOfReach = undefined;
}

function hideOutOfReach(field: HTMLInputElement | HTMLTextAreaElement) {
  restoreReach();
  if (!state.open || !state.expected) return;
  const area = scrollArea(field);
  if (!area) return;
  const shift = comingSheetShift(area);
  const lift = shift?.lift ?? 0;
  const gliding = glidingShift(area);
  const areaBox = area.getBoundingClientRect();
  const top = uncoveredTop(area, areaBox) + lift;
  const bottom = Math.min(areaBox.bottom + (shift?.bottomShift ?? 0), state.visibleHeight);
  const fields: HTMLElement[] = [];
  for (const candidate of area.querySelectorAll<HTMLElement>('input, textarea')) {
    if (candidate === field || !isTextField(candidate) || candidate.style.pointerEvents) continue;
    const box = candidate.getBoundingClientRect();
    const centre = (box.top + box.bottom) / 2 - gliding + lift;
    if (centre >= top && centre <= bottom) continue;
    candidate.style.pointerEvents = 'none';
    fields.push(candidate);
  }
  if (fields.length > 0) outOfReach = { fields, frame: requestAnimationFrame(restoreReach) };
}

// REQ-005, decision 1 (React Aria, `usePreventScroll`): Safari scrolls the whole page to a field
// the cursor moves to (˄ ˅, a tap, another keyboard), even inside a scroll area of its own. Taking
// the focus once more with `preventScroll` while it moves keeps Safari still; REQ-004 scrolls.
// The field is put in place before it takes the focus: iOS decides then which neighbours ˄ ˅
// reach, and only offers visible ones (iPhone click-through, review 0003).
let refocusing = false;
let leavingCheck: ReturnType<typeof setTimeout> | undefined;

function onBlur(event: FocusEvent) {
  if (caret?.field === event.target) showCaret();
  const next = event.relatedTarget;
  // The cursor left all fields before the expected keyboard came: none is coming.
  if (state.expected && !refocusing && !isTextField(next)) endExpectation();
  // A tap on a button: once its handler has run (it may give a field the cursor again within the
  // tap, "Titel fehlt"), the keyboard goes unless a field has the cursor (B-03).
  if (
    state.open &&
    !refocusing &&
    !isTextField(next) &&
    isTextField(event.target) &&
    isAppleTouchBrowser(navigator)
  ) {
    clearTimeout(leavingCheck);
    const area = event.target.closest('[data-sheet-part="panel"]')
      ? null
      : scrollArea(event.target);
    leftArea = area ?? undefined;
    // Sent away by the app: taken as going at the next frame (`keyboardAwayFirst`).
    if (!awayFrame) leavingCheck = setTimeout(() => afterTap(() => leave(true)), 0);
  }
  if (refocusing || !isTextField(next) || !isAppleTouchBrowser(navigator)) return;
  refocusing = true;
  try {
    reveal(next, false, 'switch');
    next.focus({ preventScroll: true });
  } finally {
    refocusing = false;
  }
}

// Safari may also scroll the window alone, the visual viewport staying put (a field in a window
// on the keyboard): no viewport event comes, so the window's own scroll sets it back (iPhone
// click-through, review 0003).
function onWindowScroll() {
  if (state.open) scrollBack();
}

// ---------- A tap with the keyboard open (spec 0173) ----------

/**
 * iOS sends `mousedown`, `mouseup` and `click` together right after `touchend`; a click that has
 * not come by then never comes (the finger moved).
 */
const TAP_CLICK_MS = 300;

let touching = false;
let lifted: ReturnType<typeof setTimeout> | undefined;
let afterClick: (() => void) | undefined;

function tapDone() {
  clearTimeout(lifted);
  lifted = undefined;
  const run = afterClick;
  afterClick = undefined;
  run?.();
}

/**
 * REQ-003 (S6-01): runs `run` once the tap under way has landed its click, else at once. The
 * field losing the cursor in the tap (the chat sends the keyboard away on `touchend`) let the page
 * take its full height before the click, and the click hit what had moved under the finger.
 */
function afterTap(run: () => void) {
  if (!touching && lifted === undefined) {
    run();
    return;
  }
  afterClick = run;
}

/**
 * Spec 0177, AC-001 (F7-04, E7-03, S7-04): a finger that moved this far drags; iOS sends no click
 * for it. A list dragged with the keyboard open sends the keyboard away while the finger is down,
 * and the page waited for the lift and 300 ms more, short over an empty area as the keyboard went.
 */
const DRAG_SLOP = TAP_SLOP;

let touchedAt: { x: number; y: number } | undefined;

function pointOf(event: Event): { x: number; y: number } | undefined {
  const point = (event as TouchEvent).touches?.[0];
  return point ? { x: point.clientX, y: point.clientY } : undefined;
}

function onTouchStart(event: Event) {
  touching = true;
  clearTimeout(lifted);
  lifted = undefined;
  touchedAt = pointOf(event);
  // Spec 0177, AC-002 (S7-03): a control rendered anew under the finger gets the lift on its old
  // node only, which no longer reaches the document: the tap stayed open, and the keyboard's ✓
  // then waited for a click that never came while the keyboard went.
  const target = event.target;
  if (!(target instanceof Element)) return;
  const lift = (end: Event) => {
    target.removeEventListener('touchend', lift);
    target.removeEventListener('touchcancel', lift);
    if (!target.isConnected) onTouchEnd(end);
  };
  target.addEventListener('touchend', lift, { passive: true });
  target.addEventListener('touchcancel', lift, { passive: true });
}

function onTouchMove(event: Event) {
  const start = touchedAt;
  const now = pointOf(event);
  if (!touching || !start || !now) return;
  if (Math.hypot(now.x - start.x, now.y - start.y) <= DRAG_SLOP) return;
  touchedAt = undefined;
  touching = false;
  tapDone();
}

function onTouchEnd(event: Event) {
  // A drag: done as the finger moved.
  if (!touching) return;
  touching = false;
  touchedAt = undefined;
  clearTimeout(lifted);
  // Spec 0175, AC-003 (S6-03): on no control (the empty chat) iOS sends no click, and nothing can
  // move away under it: waiting held the agent's field up for 300 ms as the keyboard sank.
  const onControl = event.target instanceof Element && event.target.closest(CONTROLS) !== null;
  if (event.type === 'touchcancel' || !onControl) tapDone();
  else lifted = setTimeout(tapDone, TAP_CLICK_MS);
}

function onClick() {
  if (lifted === undefined && !touching) return;
  touching = false;
  clearTimeout(lifted);
  // Sent before the click's own handlers (capture): the keyboard goes after them.
  lifted = setTimeout(tapDone, 0);
}

/** Anything a tap can land on; the closest one decides. */
const CONTROLS = '[tabindex], button, a[href], input, select, textarea';

/**
 * REQ-002 (F6-03, E6-01): a value control (`KEEPS_FIELD`: a chip with a selection, a checkbox, a
 * switch, stars, a counter's "+") pressed with a finger while a field of the same window has the
 * cursor leaves the cursor there, as iOS does: the keyboard stays and nothing moves under the
 * finger. Taking the cursor, the keyboard went, the window sank by up to 320 pt and a second tap
 * hit something else; a row that rebuilt itself on the blur lost the click altogether.
 */
function keepsField(target: EventTarget | null): boolean {
  const active = document.activeElement;
  if (!(target instanceof Element) || !isTextField(active)) return false;
  const marked = target.closest('[data-keeps-field]');
  if (!marked) return false;
  const control = target.closest(CONTROLS);
  if (control && !marked.contains(control)) return false;
  const panel = '[data-sheet-part="panel"]';
  return marked.closest(panel) === active.closest(panel);
}

/** The press now under way is a finger's (`mousedown` follows). */
let finger = false;

function onPressStart(event: Event) {
  if (event.type === 'pointerdown') {
    const type = (event as PointerEvent).pointerType;
    finger = type === 'touch' || type === 'pen';
  }
  // iOS moves the click of a tap beside a control onto it: `mousedown` may hit another element
  // than `pointerdown` did, and decides on its own.
  if (finger && keepsField(event.target)) event.preventDefault();
}

// ---------- The store ----------

function listen(on: boolean) {
  const viewport = window.visualViewport;
  if (on) {
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    window.addEventListener('scroll', onWindowScroll);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('blur', onBlur, true);
    document.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    document.addEventListener('touchmove', onTouchMove, { capture: true, passive: true });
    document.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
    document.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });
    document.addEventListener('click', onClick, true);
    document.addEventListener('pointerdown', onPressStart, true);
    document.addEventListener('mousedown', onPressStart, true);
  } else {
    viewport?.removeEventListener('resize', update);
    viewport?.removeEventListener('scroll', update);
    window.removeEventListener('scroll', onWindowScroll);
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('blur', onBlur, true);
    document.removeEventListener('touchstart', onTouchStart, true);
    document.removeEventListener('touchmove', onTouchMove, true);
    document.removeEventListener('touchend', onTouchEnd, true);
    document.removeEventListener('touchcancel', onTouchEnd, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('pointerdown', onPressStart, true);
    document.removeEventListener('mousedown', onPressStart, true);
  }
}

/**
 * Takes the keyboard's current height at once instead of after it has settled (tests).
 *
 * @public The component tests' stand-in keyboard calls it.
 */
export function settleKeyboard(): void {
  if (state.expected) return;
  settler.push(read());
  settler.flush();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    listen(true);
    settleKeyboard();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      listen(false);
      settler.cancel();
      drift.cancel();
      endLeaving();
      endArrival();
      endAway();
      keyboardsSinceLoad = 0;
      clearTimeout(leavingCheck);
      touching = false;
      touchedAt = undefined;
      afterClick = undefined;
      clearTimeout(lifted);
      lifted = undefined;
      finger = false;
      unshield();
      restoreReach();
      takeRoomAway();
      lastField = undefined;
      clearTimeout(notifying);
      notifying = undefined;
      // Spec 0187 (C10-10): nothing of the engine runs on after its last listener (a test's end).
      clearTimeout(expectation);
      expectation = undefined;
      motion = undefined;
      askedAt = undefined;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      clearTimeout(afterGlide);
      showCaret();
      stopContentGlide();
    }
  };
}

const snapshot = () => state;
const serverSnapshot = () => NO_KEYBOARD;

/**
 * The software keyboard: open, how much it covers, the visible height.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function useKeyboard(): KeyboardState {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
