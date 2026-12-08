// Shared by the platform files speech.ts (native) and speech.web.ts.

export interface SpeechSession {
  /** Stops listening and resolves with everything recognised. */
  stop(): Promise<string>;
  /** Stops without a result (screen closed). */
  cancel(): void;
}

export interface SpeechHandlers {
  /** The transcript so far, including the words still being recognised. */
  onTranscript(text: string): void;
  /** Recognition stopped by itself with a problem; the German text for the person. */
  onError(message: string): void;
  /** The person said „Ende“ as its own utterance (spec 0040, decision 7); the word is dropped. */
  onStopWord?(): void;
}

/** A dictation problem whose message is meant for the person (German). */
export class SpeechError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpeechError';
  }
}

export const SPEECH_FAILED_MESSAGE = 'Die Spracheingabe hat gerade nicht geklappt';

// Spec 0040, AC-009: says where the switch is; typing goes on meanwhile.
export const MIC_DENIED_MESSAGE =
  'Ohne Freigabe fürs Mikrofon geht die Spracheingabe nicht. Erlaube sie in den Einstellungen – ' +
  'auf dem iPhone unter Einstellungen › Apps › Safari › Mikrofon, am Computer über das Symbol ' +
  'neben der Adresse. Tippen geht weiter.';
export const NO_MIC_MESSAGE = 'Kein Mikrofon gefunden';
// Spec 0105, Nachtrag 08.12.2026, REQ-003: Siri and dictation off, or no German on the device.
export const DICTATION_OFF_MESSAGE = 'Spracheingabe ist auf diesem Gerät ausgeschaltet';
// Only where the microphone shows although the browser has no recognition (it is hidden there).
export const NO_DICTATION_MESSAGE = 'Spracheingabe gibt es in diesem Browser nicht';
