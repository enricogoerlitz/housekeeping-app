/**
 * The name of a day in the Tagesleiste. It starts with the visible text in its visible order
 * ("Mo 21 Mango-Curry"), then the long date and the kinds - so the name contains what is seen
 * (WCAG 2.5.3, Spec 0194, REQ-009, Y11-10).
 */
export function dayStripLabel(props: {
  visible: readonly (string | undefined)[];
  name: string;
  kinds: string;
}): string {
  const seen = props.visible.filter(Boolean).join(' ');
  return `${seen}, ${props.name}: ${props.kinds || 'nichts geplant'}`;
}
