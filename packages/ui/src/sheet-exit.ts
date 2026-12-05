/** A window dragged away, part way through its flight (spec 0090, REQ-003). */
export interface SheetFlight {
  /** ms of the whole flight. */
  duration: number;
  easing: (t: number) => number;
  /** Share of its time already flown. */
  t: number;
}

/** Native windows close through `visible`; only the web copies a window its page dropped. */
export function fadeOutCopy(
  _node: unknown,
  _options: {
    slide: boolean;
    ms: number;
    flight?: SheetFlight;
    exit?: Animation;
    exitElapsed?: number;
  },
): void {}

/** Native windows leave through `visible`: nothing to hurry. */
export function hurryLeavingCopies(): void {}
