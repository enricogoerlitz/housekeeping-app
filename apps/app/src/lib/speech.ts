// Streaming speech recognition. Only the web has it (speech.web.ts); the native apps get it with
// their own spec, so here the microphone is not offered (spec 0105, Nachtrag 08.12.2026).
import { SpeechError, type SpeechHandlers, type SpeechSession } from './speech-common';

export function speechAvailable(): boolean {
  return false;
}

export async function startSpeech(_handlers: SpeechHandlers): Promise<SpeechSession> {
  throw new SpeechError('Spracheingabe gibt es hier noch nicht');
}
