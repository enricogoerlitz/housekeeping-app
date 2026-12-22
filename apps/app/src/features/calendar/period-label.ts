/**
 * The name of the arrows over the calendar. German needs the article's gender: "Voriges Jahr",
 * not "Voriger Jahr" (Spec 0194, REQ-010, Y11-16).
 */
export function periodStepLabel(unit: 'Woche' | 'Monat' | 'Jahr', direction: -1 | 1): string {
  const back = direction < 0;
  if (unit === 'Woche') return back ? 'Vorige Woche' : 'Nächste Woche';
  if (unit === 'Jahr') return back ? 'Voriges Jahr' : 'Nächstes Jahr';
  return back ? 'Voriger Monat' : 'Nächster Monat';
}
