import type { EquipmentRecognitionReply } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { EQUIPMENT_CASES } from './cases';
import { describeReply, formatEquipmentTable, scoreEquipment } from './score';

const names = new Map([
  ['q-latzug', 'Latzug'],
  ['q-beinpresse', 'Beinpresse 45°'],
  ['q-horizontal', 'Beinpresse horizontal'],
]);
const caseOf = (id: string) => EQUIPMENT_CASES.find((entry) => entry.id === id)!;
const reply = (partial: Partial<EquipmentRecognitionReply>): EquipmentRecognitionReply => ({
  recognized: true,
  matches: [],
  exerciseIds: [],
  suggestion: null,
  ...partial,
});

describe('Prüffälle Gerät per Foto (spec 0134, REQ-007)', () => {
  it('AC-026: "Beinpresse 45°" in second place passes; only "Latzug" fails', () => {
    const second = reply({
      matches: [
        { equipmentId: 'q-horizontal', likelihood: 'medium' },
        { equipmentId: 'q-beinpresse', likelihood: 'medium' },
      ],
    });
    expect(scoreEquipment(caseOf('G1'), second, names)).toBe(true);
    const wrong = reply({ matches: [{ equipmentId: 'q-latzug', likelihood: 'high' }] });
    expect(scoreEquipment(caseOf('G1'), wrong, names)).toBe(false);
  });

  it('a new device passes only without a catalogue match and with the expected word', () => {
    const fresh = reply({
      suggestion: { name: 'Vibrationsplatte', kind: null, bodyParts: ['full_body'] },
    });
    expect(scoreEquipment(caseOf('G6'), fresh, names)).toBe(true);
    expect(
      scoreEquipment(
        caseOf('G6'),
        { ...fresh, matches: [{ equipmentId: 'q-latzug', likelihood: 'low' }] },
        names,
      ),
    ).toBe(false);
    expect(scoreEquipment(caseOf('G6'), reply({}), names)).toBe(false);
  });

  it('"no device" passes only when the answer says so', () => {
    expect(scoreEquipment(caseOf('G7'), reply({ recognized: false }), names)).toBe(true);
    expect(
      scoreEquipment(
        caseOf('G7'),
        reply({ matches: [{ equipmentId: 'q-latzug', likelihood: 'low' }] }),
        names,
      ),
    ).toBe(false);
  });

  it('describes an answer and prints the table with the pass count', () => {
    const text = describeReply(
      reply({
        matches: [{ equipmentId: 'q-latzug', likelihood: 'high' }],
        suggestion: { name: 'Kabelzug', kind: null, bodyParts: [] },
      }),
      names,
    );
    expect(text).toBe('Latzug (high), neu: Kabelzug');
    expect(
      formatEquipmentTable([
        { caseId: 'G1', pass: true, got: text, ms: 4200 },
        { caseId: 'G7', pass: false, got: '', ms: 3000, error: 'HTTP 503' },
      ]),
    ).toBe(
      [
        'G1   ok     4.2 s  Latzug (high), neu: Kabelzug',
        'G7   FAIL   3.0 s  HTTP 503',
        '1/2 bestanden',
      ].join('\n'),
    );
  });

  it('every case has its photo file name', () => {
    for (const evalCase of EQUIPMENT_CASES) expect(evalCase.photo).toMatch(/^[a-z0-9-]+\.jpg$/);
  });
});
