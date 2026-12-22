/**
 * Spec 0203, REQ-017 (O12-05): the half sentence of the "Diese Version wird nicht mehr
 * unterstützt" banner for changes that wait unsent (the queue is held below the minimum version,
 * ADR-0015); undefined when nothing waits.
 */
export function unsentAfterReloadText(count: number): string | undefined {
  if (count <= 0) return undefined;
  return count === 1
    ? '1 Änderung wird nach dem Neu laden gesendet'
    : `${count} Änderungen werden nach dem Neu laden gesendet`;
}
