// Dictation through the device's own speech recognition (spec 0105, ADR-0009 Nachtrag
// 08.12.2026): the Web Speech API — Apple's dictation in Safari on iPhone and Mac, Chrome's own
// recognition there. It is the only way to dictate; where a browser has none, the microphone is
// not offered (spec 0105, Nachtrag 08.12.2026).
import {
  NO_DEVICE_DICTATION,
  deviceDictationText,
  deviceSpeechSwitchedOff,
  endDeviceRound,
  hearDevicePhrases,
  type RecognitionPhrase,
} from '@housekeeping/core';
import { OfflineError } from '@housekeeping/api';

import {
  DICTATION_OFF_MESSAGE,
  MIC_DENIED_MESSAGE,
  NO_DICTATION_MESSAGE,
  NO_MIC_MESSAGE,
  SPEECH_FAILED_MESSAGE,
  SpeechError,
  type SpeechHandlers,
  type SpeechSession,
} from './speech-common';

interface DeviceResultList {
  readonly length: number;
  readonly [index: number]: {
    readonly isFinal: boolean;
    readonly [alt: number]: { transcript: string };
  };
}

/** The part of the Web Speech API's `SpeechRecognition` the app uses. */
export interface DeviceRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onaudiostart: (() => void) | null;
  onresult: ((event: { results: DeviceResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type DeviceRecognitionConstructor = new () => DeviceRecognition;

/** Rounds in a row that ended without opening the microphone before the dictation gives up. */
const MAX_ROUNDS_WITHOUT_AUDIO = 3;

/** The browser's recognition constructor, standard name first; undefined where there is none. */
export function deviceRecognition(
  scope: object = globalThis,
): DeviceRecognitionConstructor | undefined {
  const named = scope as {
    SpeechRecognition?: DeviceRecognitionConstructor;
    webkitSpeechRecognition?: DeviceRecognitionConstructor;
  };
  return named.SpeechRecognition ?? named.webkitSpeechRecognition;
}

/** Whether this browser can dictate at all; without it the microphone is hidden. */
export function speechAvailable(scope: object = globalThis): boolean {
  return deviceRecognition(scope) !== undefined;
}

function errorFor(code: string): Error {
  if (deviceSpeechSwitchedOff(code)) return new SpeechError(DICTATION_OFF_MESSAGE);
  if (code === 'not-allowed') return new SpeechError(MIC_DENIED_MESSAGE);
  if (code === 'audio-capture') return new SpeechError(NO_MIC_MESSAGE);
  if (code === 'network' && globalThis.navigator?.onLine === false) return new OfflineError();
  return new SpeechError(SPEECH_FAILED_MESSAGE);
}

function phrasesOf(results: DeviceResultList): RecognitionPhrase[] {
  return Array.from({ length: results.length }, (_, index) => {
    const result = results[index];
    return { transcript: result?.[0]?.transcript ?? '', isFinal: result?.isFinal ?? false };
  });
}

/**
 * Listens through the device. Resolves once the microphone is open (`audiostart`, spec 0075,
 * REQ-022). The device ends a round after a pause (Safari) or silence (Chrome, `no-speech`); while
 * the person has not stopped, the next round starts at once and the text carries over (REQ-002).
 * Rejects with a SpeechError (German message) when it cannot start.
 */
export function startDeviceSpeech(
  Recognition: DeviceRecognitionConstructor | undefined,
  handlers: SpeechHandlers,
): Promise<SpeechSession> {
  if (!Recognition) return Promise.reject(new SpeechError(NO_DICTATION_MESSAGE));
  const recognition = new Recognition();
  recognition.lang = 'de-DE';
  recognition.continuous = true;
  recognition.interimResults = true;

  let dictation = NO_DEVICE_DICTATION;
  let phase: 'starting' | 'listening' | 'stopping' | 'closed' = 'starting';
  let roundRunning = false;
  let heardAudio = false;
  let roundsWithoutAudio = 0;
  let finishStop: ((text: string) => void) | undefined;
  const text = () => deviceDictationText(dictation);

  return new Promise<SpeechSession>((resolve, reject) => {
    const session: SpeechSession = {
      stop: () =>
        new Promise<string>((done) => {
          if (phase === 'closed' || !roundRunning) {
            phase = 'closed';
            done(text());
            return;
          }
          phase = 'stopping';
          finishStop = done;
          recognition.stop();
        }),
      cancel: () => {
        if (phase === 'closed') return;
        phase = 'closed';
        recognition.abort();
      },
    };

    const breakOff = (error: Error) => {
      const was = phase;
      phase = 'closed';
      recognition.abort();
      if (was === 'starting') reject(error);
      else handlers.onError(error.message);
    };

    recognition.onaudiostart = () => {
      heardAudio = true;
      roundsWithoutAudio = 0;
      if (phase !== 'starting') return;
      phase = 'listening';
      resolve(session);
    };
    recognition.onresult = (event) => {
      if (phase === 'closed') return;
      const heard = hearDevicePhrases(dictation, phrasesOf(event.results));
      dictation = heard.dictation;
      handlers.onTranscript(text());
      if (heard.stopWord && phase === 'listening') handlers.onStopWord?.();
    };
    recognition.onerror = ({ error }) => {
      // `no-speech` only ends the round (restarted below); `aborted` is our own cancel.
      if (error === 'no-speech' || error === 'aborted') return;
      if (phase === 'closed' || phase === 'stopping') return;
      breakOff(errorFor(error));
    };
    recognition.onend = () => {
      roundRunning = false;
      const ended = endDeviceRound(dictation);
      dictation = ended.dictation;
      if (phase === 'closed') return;
      if (phase !== 'starting') {
        handlers.onTranscript(text());
        if (ended.stopWord && phase === 'listening') handlers.onStopWord?.();
      }
      // A stop or cancel (also from the stop word just now) finishes with this round.
      if (phase !== 'listening' && phase !== 'starting') {
        phase = 'closed';
        finishStop?.(text());
        return;
      }
      // Also a first round that ended before the microphone opened (the installed iPhone app may
      // do that) is simply started again.
      roundsWithoutAudio = heardAudio ? 0 : roundsWithoutAudio + 1;
      heardAudio = false;
      if (roundsWithoutAudio >= MAX_ROUNDS_WITHOUT_AUDIO) {
        breakOff(new SpeechError(SPEECH_FAILED_MESSAGE));
        return;
      }
      try {
        recognition.start();
        roundRunning = true;
      } catch {
        breakOff(new SpeechError(SPEECH_FAILED_MESSAGE));
      }
    };

    try {
      recognition.start();
      roundRunning = true;
    } catch {
      phase = 'closed';
      reject(new SpeechError(SPEECH_FAILED_MESSAGE));
    }
  });
}
