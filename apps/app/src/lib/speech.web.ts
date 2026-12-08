// Streaming speech recognition in the browser: only through the device's own recognition (spec
// 0105, Nachtrag 08.12.2026; speech-device.ts). Azure Speech is gone. `speechAvailable` decides
// whether the microphone is offered at all.
import type { SpeechHandlers, SpeechSession } from './speech-common';
import { deviceRecognition, startDeviceSpeech } from './speech-device';

export { speechAvailable } from './speech-device';

export function startSpeech(handlers: SpeechHandlers): Promise<SpeechSession> {
  return startDeviceSpeech(deviceRecognition(), handlers);
}
