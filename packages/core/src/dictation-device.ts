import { isDictationStopWord } from './recipe-draft';

/**
 * Dictation through the device's own speech recognition (spec 0105): the Web Speech API in the
 * browser, Apple's dictation in Safari. One recognition run is a round; Safari ends a round after
 * a pause and the app starts the next one, so the text is built from all rounds.
 */

/** One result of the device's recognition, in the order of its result list. */
export interface RecognitionPhrase {
  readonly transcript: string;
  readonly isFinal: boolean;
}

export interface DeviceDictation {
  /** What earlier rounds heard. */
  readonly before: readonly string[];
  /** Final results of this round, stop words dropped. */
  readonly finals: readonly string[];
  /** Final results of this round seen so far, stop words included. */
  readonly seen: number;
  /** Words of this round still being recognised. */
  readonly partial: string;
}

export const NO_DEVICE_DICTATION: DeviceDictation = {
  before: [],
  finals: [],
  seen: 0,
  partial: '',
};

const comparable = (text: string) =>
  text
    .toLowerCase()
    .replace(/[.,;:!?…]+$/u, '')
    .trim();

/**
 * Drops a part when the next one starts with it: some devices sum up what they heard
 * („Milch“, „Milch und Eier“) instead of sending each utterance once (spec 0105, decision 5).
 */
function fold(parts: readonly string[]): string[] {
  const kept: string[] = [];
  for (const part of parts) {
    if (part === '') continue;
    const last = kept.at(-1);
    if (last !== undefined) {
      const head = comparable(last);
      const next = part.toLowerCase();
      if (next === head || next.startsWith(`${head} `) || next.startsWith(`${head},`)) {
        kept[kept.length - 1] = part;
        continue;
      }
    }
    kept.push(part);
  }
  return kept;
}

const shownPartial = (partial: string) => (isDictationStopWord(partial) ? '' : partial);

/**
 * The round's state from its whole result list, which the device sends with every update; so a
 * result updated several times never doubles. `stopWord`: a new final result is „Ende“ on its own
 * (spec 0040, decision 7).
 */
export function hearDevicePhrases(
  dictation: DeviceDictation,
  results: readonly RecognitionPhrase[],
): { dictation: DeviceDictation; stopWord: boolean } {
  const finals = results
    .filter((result) => result.isFinal)
    .map((result) => result.transcript.trim());
  const stopWord = finals.slice(dictation.seen).some(isDictationStopWord);
  const partial = results
    .filter((result) => !result.isFinal)
    .map((result) => result.transcript.trim())
    .filter((text) => text !== '')
    .join(' ');
  return {
    dictation: {
      before: dictation.before,
      finals: finals.filter((text) => text !== '' && !isDictationStopWord(text)),
      seen: Math.max(dictation.seen, finals.length),
      partial,
    },
    stopWord,
  };
}

/**
 * The device ended the round: words still interim are kept (Safari may end without a final
 * result), an interim „Ende“ is the stop word.
 */
export function endDeviceRound(dictation: DeviceDictation): {
  dictation: DeviceDictation;
  stopWord: boolean;
} {
  return {
    dictation: {
      before: fold([...dictation.before, ...dictation.finals, shownPartial(dictation.partial)]),
      finals: [],
      seen: 0,
      partial: '',
    },
    stopWord: dictation.partial !== '' && isDictationStopWord(dictation.partial),
  };
}

/** Everything heard so far, interim words included. */
export function deviceDictationText(dictation: DeviceDictation): string {
  return fold([...dictation.before, ...dictation.finals, shownPartial(dictation.partial)]).join(
    ' ',
  );
}

/**
 * The device's recognition is not available here (Siri and dictation off, language missing): the
 * app dictates through Azure Speech instead (spec 0105, REQ-003). A refused microphone is not one
 * of them — Azure would need the same permission.
 */
export function deviceSpeechFallsBack(error: string): boolean {
  return error === 'service-not-allowed' || error === 'language-not-supported';
}
