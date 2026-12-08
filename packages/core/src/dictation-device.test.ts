import { describe, expect, it } from 'vitest';

import {
  NO_DEVICE_DICTATION,
  deviceDictationText,
  deviceSpeechSwitchedOff,
  endDeviceRound,
  hearDevicePhrases,
  type RecognitionPhrase,
} from './dictation-device';

const final = (transcript: string): RecognitionPhrase => ({ transcript, isFinal: true });
const interim = (transcript: string): RecognitionPhrase => ({ transcript, isFinal: false });

describe('hearDevicePhrases', () => {
  it('AC-002: shows interim words live', () => {
    const { dictation } = hearDevicePhrases(NO_DEVICE_DICTATION, [interim('Zwei Rezepte')]);
    expect(deviceDictationText(dictation)).toBe('Zwei Rezepte');
  });

  it('rebuilds the round from the whole list, so an updated result never doubles', () => {
    let state = NO_DEVICE_DICTATION;
    state = hearDevicePhrases(state, [interim('Zwei')]).dictation;
    state = hearDevicePhrases(state, [interim('Zwei Rezepte')]).dictation;
    state = hearDevicePhrases(state, [final('Zwei Rezepte'), interim(' mit')]).dictation;
    state = hearDevicePhrases(state, [final('Zwei Rezepte'), final(' mit Linsen')]).dictation;
    expect(deviceDictationText(state)).toBe('Zwei Rezepte mit Linsen');
  });

  it('AC-003: a final „Ende“ on its own is the stop word, reported once and never shown', () => {
    let state = hearDevicePhrases(NO_DEVICE_DICTATION, [final('Milch')]).dictation;
    const heard = hearDevicePhrases(state, [final('Milch'), final(' Ende.')]);
    expect(heard.stopWord).toBe(true);
    expect(deviceDictationText(heard.dictation)).toBe('Milch');
    state = heard.dictation;
    const again = hearDevicePhrases(state, [final('Milch'), final(' Ende.'), interim('und')]);
    expect(again.stopWord).toBe(false);
    expect(deviceDictationText(again.dictation)).toBe('Milch und');
  });

  it('AC-003: an interim „Ende“ is the stop word on its way and does not show', () => {
    const { dictation, stopWord } = hearDevicePhrases(NO_DEVICE_DICTATION, [
      final('Milch'),
      interim('Ende'),
    ]);
    expect(stopWord).toBe(false);
    expect(deviceDictationText(dictation)).toBe('Milch');
  });

  it('AC-004: folds results that repeat the one before (summed up by the device)', () => {
    const { dictation } = hearDevicePhrases(NO_DEVICE_DICTATION, [
      final('Milch'),
      final('Milch und Eier'),
      interim('milch und Eier und Brot'),
    ]);
    expect(deviceDictationText(dictation)).toBe('milch und Eier und Brot');
  });
});

describe('endDeviceRound', () => {
  it('AC-004: what a round heard stays exactly once after the restart', () => {
    let state = hearDevicePhrases(NO_DEVICE_DICTATION, [final('Milch')]).dictation;
    state = endDeviceRound(state).dictation;
    state = hearDevicePhrases(state, [interim('und Eier')]).dictation;
    expect(deviceDictationText(state)).toBe('Milch und Eier');
    state = hearDevicePhrases(state, [final('und Eier')]).dictation;
    state = endDeviceRound(state).dictation;
    expect(deviceDictationText(state)).toBe('Milch und Eier');
  });

  it('AC-004: a new round that starts with the words of the last one does not repeat them', () => {
    let state = hearDevicePhrases(NO_DEVICE_DICTATION, [final('Milch.')]).dictation;
    state = endDeviceRound(state).dictation;
    state = hearDevicePhrases(state, [interim('Milch und Eier')]).dictation;
    expect(deviceDictationText(state)).toBe('Milch und Eier');
  });

  it('AC-005: words still interim when the round ended are kept', () => {
    let state = hearDevicePhrases(NO_DEVICE_DICTATION, [interim('Milch')]).dictation;
    const ended = endDeviceRound(state);
    expect(ended.stopWord).toBe(false);
    state = hearDevicePhrases(ended.dictation, []).dictation;
    expect(deviceDictationText(state)).toBe('Milch');
  });

  it('AC-003: an interim „Ende“ that ends the round is the stop word and is dropped', () => {
    const state = hearDevicePhrases(NO_DEVICE_DICTATION, [
      final('Milch'),
      interim('Ende'),
    ]).dictation;
    const ended = endDeviceRound(state);
    expect(ended.stopWord).toBe(true);
    expect(deviceDictationText(ended.dictation)).toBe('Milch');
  });

  it('keeps an empty dictation empty', () => {
    const ended = endDeviceRound(NO_DEVICE_DICTATION);
    expect(deviceDictationText(ended.dictation)).toBe('');
    expect(ended.stopWord).toBe(false);
  });
});

describe('deviceSpeechSwitchedOff', () => {
  it('AC-009: "not available" errors mean dictation is switched off on this device', () => {
    expect(deviceSpeechSwitchedOff('service-not-allowed')).toBe(true);
    expect(deviceSpeechSwitchedOff('language-not-supported')).toBe(true);
  });

  it('AC-010: a refused microphone and other errors do not', () => {
    for (const error of ['not-allowed', 'audio-capture', 'network', 'no-speech', 'aborted']) {
      expect(deviceSpeechSwitchedOff(error)).toBe(false);
    }
  });
});
