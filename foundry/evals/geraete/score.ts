// Spec 0134, REQ-007: scoring of one answer of ai-equipment. A device case passes when the
// expected device is among the suggestions (any place, at most three come back); a new-device case
// when no catalogue device is suggested and the suggested name contains the expected word; the
// "no device" case when the answer says so.
import type { EquipmentRecognitionReply } from '@housekeeping/core';

import type { EquipmentCase } from './cases';

export interface EquipmentRun {
  caseId: string;
  pass: boolean;
  /** What came back, readable: "Beinpresse 45° (high)" or "neu: Vibrationsplatte". */
  got: string;
  ms: number;
  error?: string;
}

const lower = (text: string) => text.toLocaleLowerCase('de-DE');

export function scoreEquipment(
  evalCase: EquipmentCase,
  reply: EquipmentRecognitionReply,
  names: ReadonlyMap<string, string>,
): boolean {
  const suggested = reply.matches.map((match) => names.get(match.equipmentId));
  const expect = evalCase.expect;
  if ('device' in expect) return suggested.includes(expect.device);
  if ('suggestion' in expect) {
    return (
      reply.matches.length === 0 &&
      reply.suggestion !== null &&
      lower(reply.suggestion.name).includes(lower(expect.suggestion))
    );
  }
  return !reply.recognized && reply.matches.length === 0;
}

export function describeReply(
  reply: EquipmentRecognitionReply,
  names: ReadonlyMap<string, string>,
): string {
  const parts = reply.matches.map(
    (match) => `${names.get(match.equipmentId) ?? match.equipmentId} (${match.likelihood})`,
  );
  if (reply.suggestion) parts.push(`neu: ${reply.suggestion.name}`);
  if (!reply.recognized) parts.push('kein Gerät');
  return parts.join(', ');
}

export function formatEquipmentTable(runs: readonly EquipmentRun[]): string {
  const lines = runs.map((run) =>
    [
      run.caseId.padEnd(4),
      run.pass ? 'ok  ' : 'FAIL',
      `${(run.ms / 1000).toFixed(1).padStart(5)} s `,
      run.error ?? run.got,
    ].join(' '),
  );
  const passed = runs.filter((run) => run.pass).length;
  return [...lines, `${passed}/${runs.length} bestanden`].join('\n');
}
