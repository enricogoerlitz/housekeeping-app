// Spec 0105: the microphone hears through the device's own speech recognition (Web Speech API)
// and falls back to Azure Speech only where that is not available. The pure transcript rules are
// tested in core (dictation-device.test.ts); this drives the app's recognition module with a fake
// SpeechRecognition: engine choice, restarts after pauses, stop, errors.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const coreDir = path.resolve(appDir, '../../packages/core');
const require = createRequire(import.meta.url);
const babel = require('@babel/core');

const loaded = new Map();

/** Compiles a TypeScript file and the relative files it imports, as Metro would. */
function loadTs(file, stubs) {
  if (loaded.has(file)) return loaded.get(file).exports;
  const { code } = babel.transformSync(readFileSync(file, 'utf8'), {
    filename: file,
    babelrc: false,
    configFile: false,
    presets: [[require.resolve('@babel/preset-typescript'), { allExtensions: true }]],
    plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
  });
  const module = { exports: {} };
  loaded.set(file, module);
  const near = createRequire(file);
  const local = (name) => {
    if (name in stubs) return stubs[name];
    if (name.startsWith('.')) {
      const base = path.resolve(path.dirname(file), name);
      const found = [`${base}.ts`, path.join(base, 'index.ts')].find((candidate) =>
        existsSync(candidate),
      );
      if (found) return loadTs(found, stubs);
    }
    return near(name);
  };
  new Function('require', 'module', 'exports', code)(local, module, module.exports);
  return module.exports;
}

class OfflineError extends Error {
  constructor() {
    super('Offline – zum Bearbeiten brauchst du Netz');
    this.name = 'OfflineError';
  }
}

const core = loadTs(path.join(coreDir, 'src/dictation-device.ts'), {});
const common = loadTs(path.join(appDir, 'src/lib/speech-common.ts'), {});
const device = loadTs(path.join(appDir, 'src/lib/speech-device.ts'), {
  '@housekeeping/core': core,
  '@housekeeping/api': { OfflineError },
  './speech-common': common,
});

/** Device dictation alone: Azure must not be asked. */
const startDevice = (Recognition, handlers) =>
  device.startSpeechWithFallback(
    Recognition,
    handlers,
    async () => {
      throw new Error('Azure not expected');
    },
    () => undefined,
  );

/** A fake of the browser's SpeechRecognition; the test plays the device's events on it. */
function fakeRecognition({ throwOnStart = false } = {}) {
  const made = [];
  class FakeRecognition {
    constructor() {
      this.starts = 0;
      this.stops = 0;
      this.aborts = 0;
      made.push(this);
    }
    start() {
      if (throwOnStart) throw new Error('InvalidStateError');
      this.starts += 1;
    }
    stop() {
      this.stops += 1;
    }
    abort() {
      this.aborts += 1;
    }
    audio() {
      this.onaudiostart?.();
    }
    say(...results) {
      const list = results.map(([transcript, isFinal]) =>
        Object.assign([{ transcript }], { isFinal }),
      );
      this.onresult?.({ resultIndex: 0, results: list });
    }
    fail(error) {
      this.onerror?.({ error });
    }
    end() {
      this.onend?.();
    }
  }
  return { Recognition: FakeRecognition, made };
}

function recorder() {
  const seen = { transcripts: [], errors: [], stopWords: 0 };
  return {
    seen,
    handlers: {
      onTranscript: (text) => seen.transcripts.push(text),
      onError: (message) => seen.errors.push(message),
      onStopWord: () => (seen.stopWords += 1),
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

/** Starts device dictation and opens the microphone; returns the session and the fake. */
async function listening() {
  const { Recognition, made } = fakeRecognition();
  const { seen, handlers } = recorder();
  const starting = startDevice(Recognition, handlers);
  const recognition = made[0];
  recognition.audio();
  const session = await starting;
  return { session, recognition, seen };
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: true },
    configurable: true,
    writable: true,
  });
});

test('AC-001: the device recognition hears German, live and continuously; Azure stays out', async () => {
  const { Recognition, made } = fakeRecognition();
  const { handlers } = recorder();
  const engines = [];
  let azure = 0;
  const starting = device.startSpeechWithFallback(
    Recognition,
    handlers,
    async () => {
      azure += 1;
      throw new Error('not expected');
    },
    (engine) => engines.push(engine),
  );
  const recognition = made[0];
  assert.equal(recognition.lang, 'de-DE');
  assert.equal(recognition.continuous, true);
  assert.equal(recognition.interimResults, true);
  assert.equal(recognition.starts, 1);
  recognition.audio();
  await starting;
  assert.deepEqual(engines, ['device']);
  assert.equal(azure, 0);
});

test('AC-001: the session starts only when the microphone is open (audiostart)', async () => {
  const { Recognition, made } = fakeRecognition();
  let started = false;
  const starting = startDevice(Recognition, recorder().handlers).then(() => (started = true));
  await flush();
  assert.equal(started, false);
  made[0].audio();
  await starting;
  assert.equal(started, true);
});

test('AC-002: interim words go to the field while listening', async () => {
  const { recognition, seen } = await listening();
  recognition.say(['Zwei Rezepte', false]);
  assert.equal(seen.transcripts.at(-1), 'Zwei Rezepte');
});

test('AC-003: „Ende“ on its own ends like a second tap and never shows', async () => {
  const { recognition, seen } = await listening();
  recognition.say(['Milch', true], [' Ende', true]);
  assert.equal(seen.stopWords, 1);
  assert.equal(seen.transcripts.at(-1), 'Milch');
});

test('AC-004: after a pause the recognition restarts and nothing doubles', async () => {
  const { session, recognition, seen } = await listening();
  recognition.say(['Milch', true]);
  recognition.end();
  assert.equal(recognition.starts, 2);
  recognition.audio();
  recognition.say(['und Eier', false]);
  assert.equal(seen.transcripts.at(-1), 'Milch und Eier');
  recognition.say(['und Eier', true]);
  const stopped = session.stop();
  recognition.end();
  assert.equal(await stopped, 'Milch und Eier');
  assert.equal(recognition.starts, 2);
});

test('AC-005: words still interim when the device ended the round stay', async () => {
  const { session, recognition } = await listening();
  recognition.say(['Milch', false]);
  recognition.end();
  recognition.audio();
  const stopped = session.stop();
  recognition.end();
  assert.equal(await stopped, 'Milch');
});

test('AC-006: three rounds in a row without the microphone end the dictation', async () => {
  const { recognition, seen } = await listening();
  recognition.end();
  recognition.end();
  recognition.end();
  assert.equal(seen.errors.length, 0);
  recognition.end();
  assert.deepEqual(seen.errors, [common.SPEECH_FAILED_MESSAGE]);
  assert.equal(recognition.starts, 4);
});

test('AC-006: silence with the microphone open is no failure (no-speech restarts)', async () => {
  const { recognition, seen } = await listening();
  for (let round = 0; round < 5; round += 1) {
    recognition.fail('no-speech');
    recognition.end();
    recognition.audio();
  }
  assert.deepEqual(seen.errors, []);
  assert.equal(recognition.starts, 6);
});

test('AC-007: stop ends without a restart and resolves with what was heard', async () => {
  const { session, recognition } = await listening();
  recognition.say(['Linsen', false]);
  const stopped = session.stop();
  assert.equal(recognition.stops, 1);
  recognition.say(['Linsen statt Tofu', true]);
  recognition.end();
  assert.equal(await stopped, 'Linsen statt Tofu');
  assert.equal(recognition.starts, 1);
});

test('AC-007: a stop from the stop word at the end of a round needs no restart', async () => {
  const { Recognition, made } = fakeRecognition();
  let session;
  let stopped;
  const starting = startDevice(Recognition, {
    onTranscript: () => undefined,
    onError: () => undefined,
    onStopWord: () => (stopped = session.stop()),
  });
  const recognition = made[0];
  recognition.audio();
  session = await starting;
  recognition.say(['Milch', true], ['Ende', false]);
  recognition.end();
  assert.equal(await stopped, 'Milch');
  assert.equal(recognition.starts, 1);
});

test('cancel stops listening without a result, a restart or an error', async () => {
  const { session, recognition, seen } = await listening();
  session.cancel();
  assert.equal(recognition.aborts, 1);
  recognition.fail('aborted');
  recognition.end();
  assert.equal(recognition.starts, 1);
  assert.deepEqual(seen.errors, []);
});

test('AC-008: without the Web Speech API the dictation runs through Azure', async () => {
  assert.equal(device.deviceRecognition({}), undefined);
  const engines = [];
  const azureSession = { stop: async () => '', cancel: () => undefined };
  const session = await device.startSpeechWithFallback(
    undefined,
    recorder().handlers,
    async () => azureSession,
    (engine) => engines.push(engine),
  );
  assert.equal(session, azureSession);
  assert.deepEqual(engines, ['azure']);
});

test('AC-008: the prefixed and the standard constructor are both found', () => {
  const Standard = function SpeechRecognition() {};
  const Prefixed = function webkitSpeechRecognition() {};
  assert.equal(device.deviceRecognition({ webkitSpeechRecognition: Prefixed }), Prefixed);
  assert.equal(
    device.deviceRecognition({ SpeechRecognition: Standard, webkitSpeechRecognition: Prefixed }),
    Standard,
  );
});

for (const error of ['service-not-allowed', 'language-not-supported']) {
  test(`AC-009: "${error}" at the start falls back to Azure without a message`, async () => {
    const { Recognition, made } = fakeRecognition();
    const { seen, handlers } = recorder();
    const engines = [];
    const azureSession = { stop: async () => '', cancel: () => undefined };
    const starting = device.startSpeechWithFallback(
      Recognition,
      handlers,
      async () => azureSession,
      (engine) => engines.push(engine),
    );
    made[0].fail(error);
    made[0].end();
    assert.equal(await starting, azureSession);
    assert.deepEqual(engines, ['device', 'azure']);
    assert.deepEqual(seen.errors, []);
  });
}

test('AC-009: a start that throws falls back to Azure', async () => {
  const { Recognition } = fakeRecognition({ throwOnStart: true });
  const azureSession = { stop: async () => '', cancel: () => undefined };
  const session = await device.startSpeechWithFallback(
    Recognition,
    recorder().handlers,
    async () => azureSession,
    () => undefined,
  );
  assert.equal(session, azureSession);
});

test('AC-010: a refused microphone says where the switch is and does not fall back', async () => {
  const { Recognition, made } = fakeRecognition();
  let azure = 0;
  const starting = device.startSpeechWithFallback(
    Recognition,
    recorder().handlers,
    async () => {
      azure += 1;
      return { stop: async () => '', cancel: () => undefined };
    },
    () => undefined,
  );
  made[0].fail('not-allowed');
  made[0].end();
  await assert.rejects(starting, (error) => {
    assert.ok(error instanceof common.SpeechError);
    assert.equal(error.message, common.MIC_DENIED_MESSAGE);
    return true;
  });
  assert.equal(azure, 0);
});

test('AC-010: no microphone gives „Kein Mikrofon gefunden“', async () => {
  const { Recognition, made } = fakeRecognition();
  const starting = startDevice(Recognition, recorder().handlers);
  made[0].fail('audio-capture');
  await assert.rejects(starting, { message: common.NO_MIC_MESSAGE });
});

test('AC-009: a first round that ends before the microphone opened, without a reason, falls back to Azure', async () => {
  // E.g. the installed iPhone app, where the recognition may end at once (08.12.).
  const { Recognition, made } = fakeRecognition();
  const azureSession = { stop: async () => '', cancel: () => undefined };
  const starting = device.startSpeechWithFallback(
    Recognition,
    recorder().handlers,
    async () => azureSession,
    () => undefined,
  );
  made[0].end();
  assert.equal(await starting, azureSession);
});

test('AC-011: a network break while listening ends with the calm failure message', async () => {
  const { recognition, seen } = await listening();
  recognition.fail('network');
  recognition.end();
  assert.deepEqual(seen.errors, [common.SPEECH_FAILED_MESSAGE]);
  assert.equal(recognition.starts, 1);
});

test('AC-011: offline, a network break says so', async () => {
  globalThis.navigator.onLine = false;
  const { recognition, seen } = await listening();
  recognition.fail('network');
  assert.deepEqual(seen.errors, [new OfflineError().message]);
});
