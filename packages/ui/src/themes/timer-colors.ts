// The phases of Sport's timer (spec 0131, REQ-007, Entscheidung 9). The timer is always Volt dark,
// so one set: the digits stand in the phase's colour on Volt's dark page, a phase's label is
// `onPhase` on it, and a phase change lights the screen up in it. Amber gets ready, lime works,
// blue rests.
export const TIMER_PHASE_COLORS = {
  countdown: '#FFB340',
  work: '#C9F03A',
  rest: '#7DB9FF',
  roundRest: '#7DB9FF',
  onPhase: '#14170A',
} as const;
