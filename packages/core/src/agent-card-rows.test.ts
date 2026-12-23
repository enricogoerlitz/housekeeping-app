import { describe, expect, it } from 'vitest';

import {
  declineLabels,
  declinedSubject,
  draftRowDetail,
  draftSavedOtherDay,
  proposedLine,
  undoneDraftRows,
  type DraftRowState,
} from './agent-card-rows';

describe('spec 0214, REQ-010 (K14-07): a declined card says what was declined', () => {
  it('AC-022: one row: its name and day, not the agent’s title „Samstagmittag“', () => {
    expect(
      declinedSubject('Samstagmittag', [{ title: 'Kaiserschmarrn', detail: 'Sa 26.12. · Mittag' }]),
    ).toBe('Kaiserschmarrn · Sa 26.12. · Mittag');
    expect(declinedSubject('Termin', [{ title: 'Milch', detail: '' }])).toBe('Milch');
  });

  it('AC-022: several rows: the first names and how many more; none: the card’s title', () => {
    const rows = ['Milch', 'Eier', 'Kokosmilch', 'Zitronen'].map((title) => ({
      title,
      detail: '2×',
    }));
    expect(declinedSubject('Einkaufszettel übernehmen', rows.slice(0, 2))).toBe('Milch, Eier');
    expect(declinedSubject('Einkaufszettel übernehmen', rows)).toBe('Milch, Eier und 2 weitere');
    expect(declinedSubject('Woche 28.12.–3.1.', [])).toBe('Woche 28.12.–3.1.');
  });

  it('AC-023: the buttons start with what they say and name the subject, never „… übernehmen ablehnen“', () => {
    const labels = declineLabels('Milch, Eier');
    expect(labels.decline).toBe('Ablehnen: Milch, Eier');
    expect(labels.undecline).toBe('Zurückholen: Milch, Eier');
  });
});

describe('spec 0214, REQ-011 (C14-05): „Rückgängig“ of a drafts card as logic (spec 0210, AC-010)', () => {
  const rows: DraftRowState[] = [
    { phase: 'done', detail: 'Fr 25.12. · Abend' },
    { phase: 'done' },
    { phase: 'open', selected: true },
    { phase: 'failed', reason: 'Geht so nicht' },
  ];

  it('AC-025: after „Rückgängig“ a row keeps the day the dialog saved; open and failed rows stay', () => {
    expect(undoneDraftRows(rows)).toEqual([
      { phase: 'undone', detail: 'Fr 25.12. · Abend' },
      { phase: 'undone', detail: undefined },
      { phase: 'open', selected: true },
      { phase: 'failed', reason: 'Geht so nicht' },
    ]);
  });

  it('AC-025: the row shows the saved day after saving and after „Rückgängig“, else the draft’s', () => {
    const draft = 'Do 24.12. · Abend';
    const [undone] = undoneDraftRows(rows);
    expect(draftRowDetail(rows[0]!, draft)).toBe('Fr 25.12. · Abend');
    expect(draftRowDetail(undone!, draft)).toBe('Fr 25.12. · Abend');
    expect(draftRowDetail(rows[1]!, draft)).toBe(draft);
    expect(draftRowDetail({ phase: 'open', selected: true }, draft)).toBe(draft);
  });

  it('AC-025: the head drops the agent’s day once another day was saved, also after „Rückgängig“', () => {
    const drafted = ['Do 24.12. · Abend', 'Sa 26.12. · Mittag', 'So 27.12.', 'Mo 28.12.'];
    expect(draftSavedOtherDay(rows, drafted)).toBe(true);
    expect(draftSavedOtherDay(undoneDraftRows(rows), drafted)).toBe(true);
    expect(draftSavedOtherDay([{ phase: 'done', detail: 'Do 24.12. · Abend' }], drafted)).toBe(
      false,
    );
    expect(draftSavedOtherDay([{ phase: 'open', selected: true }], drafted)).toBe(false);
  });
});

describe('spec 0216 (K15-01): a row of a card from "Verlauf"', () => {
  it('AC-007: says what was proposed, not what the household has now', () => {
    expect(proposedLine('Do 24.12. · Abend')).toBe('Vorgeschlagen: Do 24.12. · Abend');
    expect(proposedLine('')).toBe('Vorgeschlagen');
  });
});
