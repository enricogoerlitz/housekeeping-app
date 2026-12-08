// Dictation through the device's own speech recognition (spec 0105, ADR-0009 Nachtrag
// 08.12.2026): the Web Speech API — Apple's dictation in Safari on iPhone and Mac, Chrome's own
// recognition there. Azure Speech (speech.web.ts) is the fallback where it is not available.
import {
  NO_DEVICE_DICTATION,
  deviceDictationText,
  deviceSpeechFallsBack,
  endDeviceRound,
  hearDevicePhrases,
  type RecognitionPhrase,
} from '@housekeeping/core';
import { OfflineError } from '@housekeeping/api';

import {
  MIC_DENIED_MESSAGE,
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

export type SpeechEngine = 'device' | 'azure';

/** The device's recognition is not available here; dictate through Azure instead (REQ-003). */
class DeviceSpeechUnavailable extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'DeviceSpeechUnavailable';
  }
}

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

function errorFor(code: string): Error {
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
 * Rejects with DeviceSpeechUnavailable when the device reports it cannot recognise here.
 */
function startDeviceSpeech(
  Recognition: DeviceRecognitionConstructor,
  handlers: SpeechHandlers,
): Promise<SpeechSession> {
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
      if (phase === 'starting' && deviceSpeechFallsBack(error)) {
        breakOff(new DeviceSpeechUnavailable(error));
        return;
      }
      breakOff(errorFor(error));
    };
    recognition.onend = () => {
      roundRunning = false;
      const ended = endDeviceRound(dictation);
      dictation = ended.dictation;
      if (phase === 'closed') return;
      // Ended before the microphone opened and without a reason (the installed iPhone app may do
      // that): Azure takes over (REQ-003).
      if (phase === 'starting') {
        breakOff(new DeviceSpeechUnavailable('ended'));
        return;
      }
      handlers.onTranscript(text());
      if (ended.stopWord && phase === 'listening') handlers.onStopWord?.();
      // A stop or cancel (also from the stop word just now) finishes with this round.
      if (phase !== 'listening') {
        phase = 'closed';
        finishStop?.(text());
        return;
      }
      roundsWithoutAudio = heardAudio ? 0 : roundsWithoutAudio + 1;
      heardAudio = false;
      if (roundsWithoutAudio >= MAX_ROUNDS_WITHOUT_AUDIO) {
        phase = 'closed';
        handlers.onError(SPEECH_FAILED_MESSAGE);
        return;
      }
      try {
        recognition.start();
        roundRunning = true;
      } catch {
        phase = 'closed';
        handlers.onError(SPEECH_FAILED_MESSAGE);
      }
    };

    try {
      recognition.start();
      roundRunning = true;
    } catch {
      phase = 'closed';
      reject(new DeviceSpeechUnavailable('start'));
    }
  });
}

/**
 * The device's recognition where the browser has one, Azure otherwise or when the device reports
 * it is not available here (spec 0105, REQ-001, REQ-003). `onEngine` names the one that runs.
 */
export async function startSpeechWithFallback(
  Recognition: DeviceRecognitionConstructor | undefined,
  handlers: SpeechHandlers,
  startAzure: (handlers: SpeechHandlers) => Promise<SpeechSession>,
  onEngine: (engine: SpeechEngine) => void,
): Promise<SpeechSession> {
  if (Recognition) {
    onEngine('device');
    try {
      return await startDeviceSpeech(Recognition, handlers);
    } catch (error) {
      if (!(error instanceof DeviceSpeechUnavailable)) throw error;
    }
  }
  onEngine('azure');
  return startAzure(handlers);
}
