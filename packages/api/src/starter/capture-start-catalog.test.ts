import {
  captureLines,
  captureQuestion,
  readCaptureLocally,
  splitCaptureByPerson,
  type Exercise,
  type ExerciseChoice,
  type WorkoutExercise,
} from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { starterExercises } from './sport-catalog';

// Spec 0231, REQ-001: everyday short forms against the real Startkatalog.
const catalog: Exercise[] = starterExercises.map((exercise, index) => ({
  id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  name: exercise.name,
  aliases: exercise.aliases ?? [],
  bodyParts: exercise.bodyParts,
  logType: exercise.logType,
}));

function entry(name: string): Exercise {
  const found = catalog.find((exercise) => exercise.name === name);
  if (!found) throw new Error(`${name} is not in the Startkatalog`);
  return found;
}
const inTraining = (names: string[]): WorkoutExercise[] =>
  names.map((name, index) => ({
    id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    exerciseId: entry(name).id,
    name,
    logType: entry(name).logType,
    sets: [],
  }));
const recent = (names: string[]): ExerciseChoice[] =>
  names.map((name) => ({ exerciseId: entry(name).id, name, logType: entry(name).logType }));

const read = (line: string, training: string[], before: string[] = []) =>
  readCaptureLocally([line], catalog, inTraining(training), {
    form: 'exercises',
    sportKey: 'strength',
    recent: recent(before),
  });
const landsAt = (line: string, training: string[], before: string[] = []) =>
  read(line, training, before).reading.exercises[0]?.choice.name;

describe('Spec 0231, REQ-001: a line goes to the exercise of this training', () => {
  it.each([
    ['latz 3x10 57,5', 'Latzug breit'],
    ['latzug 3x10 57,5', 'Latzug breit'],
    ['latz 3x10 57,5', 'Latzug eng'],
    ['lat 3x10 57,5', 'Latzug eng'],
    ['rudern 3x10 50', 'Rudern an der Maschine'],
    ['rudern 3x10 50', 'Rudern vorgebeugt'],
    ['rudern 3x10 20', 'Kurzhantel-Rudern einarmig'],
    ['beinbeuger 3x12 35', 'Beinbeuger sitzend'],
    ['Beinbeugr 3x12 35', 'Beinbeuger sitzend'],
    ['trizeps 3x12 20', 'Trizepsdrücken am Kabel mit Stange'],
    ['trizeps 3x12 20', 'Trizepsstrecken über Kopf'],
    ['waden 3x15 40', 'Wadenheben sitzend'],
    ['bank 3x8 60', 'Bankdrücken'],
    ['bank 3x8 24', 'Kurzhantel-Bankdrücken'],
    ['bankdrücken kurzhantel 3x8 24', 'Kurzhantel-Bankdrücken'],
    ['schulter 3x10 40', 'Schulterdrücken stehend'],
    ['schulter 3x10 40', 'Schulterpresse'],
    ['schulter 3x10 14', 'Kurzhantel-Schulterdrücken'],
    ['presse 3x10 40', 'Brustpresse'],
    ['curls 3x10 12', 'Hammercurls'],
    ['squat 3x10 24', 'Goblet Squat'],
  ])('AC-001: „%s“ goes to the planned „%s“', (line, planned) => {
    expect(landsAt(line, ['Crunches', planned, 'Plank'])).toBe(planned);
  });

  it.each([
    // A full name of the catalogue is meant as written.
    ['Bankdrücken 3x8 60', ['Schrägbankdrücken', 'Kurzhantel-Bankdrücken'], 'Bankdrücken'],
    ['dips 3x10', ['Bankdips'], 'Dips'],
    ['kreuzheben 3x5 100', ['Rumänisches Kreuzheben', 'Seitheben'], 'Kreuzheben'],
    ['bankdrüken 3x8 60', ['Kurzhantel-Bankdrücken'], 'Bankdrücken'],
    // „bank“ only sits in the middle of „Schrägbankdrücken“.
    ['bank 3x8 60', ['Schrägbankdrücken'], 'Bankdrücken'],
    ['waden 3x15 40', ['Bankdrücken'], 'Wadenheben stehend'],
  ])('AC-002: „%s“ with %j is „%s“', (line, training, expected) => {
    expect(landsAt(line, training)).toBe(expected);
  });

  it.each([
    // „bank“ is another name of Bankdrücken, the other one only contains it.
    ['bank 3x8 60', ['Kurzhantel-Bankdrücken', 'Bankdrücken'], 'Bankdrücken'],
    ['rudern 3x10 50', ['T-Bar-Rudern', 'Rudern am Kabel'], 'Rudern am Kabel'],
    ['latz eng 3x10 50', ['Latzug breit', 'Latzug eng'], 'Latzug eng'],
    ['latz b 3x10 50', ['Latzug breit', 'Latzug eng'], 'Latzug breit'],
  ])('AC-003: the better match in the training wins: „%s“ with %j', (line, training, expected) => {
    expect(landsAt(line, training)).toBe(expected);
  });

  it.each([
    ['latz 3x10 57,5', ['Latzug breit', 'Latzug eng']],
    ['lat 3x10 57,5', ['Latzug breit', 'Latzug eng']],
    ['rudern 3x10 50', ['Rudern am Kabel', 'Rudern an der Maschine']],
    ['beinbeuger 3x12 35', ['Beinbeuger liegend', 'Beinbeuger sitzend']],
    [
      'trizeps 3x12 20',
      ['Trizepsdrücken am Kabel mit Seil', 'Trizepsdrücken am Kabel mit Stange', 'Trizepsmaschine'],
    ],
    ['waden 3x15 40', ['Wadenheben stehend', 'Wadenheben sitzend']],
    ['schulter 3x10 40', ['Schulterdrücken stehend', 'Schulterpresse']],
  ])('AC-004: „%s“ with %j is asked, not guessed', (line, training) => {
    const result = read(line, training);
    expect(result.reading.exercises).toEqual([]);
    expect(result.unread).toEqual([line]);
    const question = captureQuestion(result.ambiguous);
    for (const name of training) expect(question).toContain(`„${name}“`);
  });

  it.each([
    ['rudern 3x10 50', ['Rudern an der Maschine', 'Rudern am Kabel'], 'Rudern an der Maschine'],
    ['latz 3x10 50', ['Bankdrücken', 'Latzug breit'], 'Latzug breit'],
    ['waden 3x15 40', ['Wadenheben sitzend'], 'Wadenheben sitzend'],
    ['trizeps 3x12 20', [], 'Trizepsdrücken am Kabel mit Seil'],
  ])('AC-005: „%s“, last done %j, is „%s“', (line, before, expected) => {
    expect(landsAt(line, ['Crunches'], before)).toBe(expected);
  });

  it('AC-005: the training goes before what was done recently', () => {
    expect(landsAt('waden 3x15 40', ['Wadenheben stehend'], ['Wadenheben sitzend'])).toBe(
      'Wadenheben stehend',
    );
  });

  it('AC-006: „Nadja: latz …“ is matched with her training, mine with mine', () => {
    const parts = splitCaptureByPerson(
      'latz 3x10 57,5\nNadja: latz 3x10 30',
      [
        { memberId: 'enrico', name: 'Enrico' },
        { memberId: 'nadja', name: 'Nadja' },
      ],
      'enrico',
    );
    const trainings: Record<string, string[]> = {
      enrico: ['Latzug breit'],
      nadja: ['Latzug eng', 'Beinpresse'],
    };
    const landed = parts.map((part) => [
      part.memberId,
      landsAt(captureLines(part.lines.join('\n'))[0]!, trainings[part.memberId]!),
    ]);
    expect(landed).toEqual([
      ['enrico', 'Latzug breit'],
      ['nadja', 'Latzug eng'],
    ]);
  });
});
