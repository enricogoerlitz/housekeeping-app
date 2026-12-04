import { describe, expect, it } from 'vitest';

import { cardNote, forgetNudge, missesCard } from './card-nudge.ts';
import type { Foundry } from './foundry-agent.ts';

const none = {
  web: false,
  entries: false,
  shownPlaces: false,
  shownCards: false,
  shownProposal: false,
};

describe('an answer that announces a card and brings none (spec 0069)', () => {
  it('answers of the catalogue that missed their card are found', () => {
    for (const text of [
      'Ihr habt **3 Rezepte mit Kichererbsen**. Ich zeige sie dir als Auswahl.',
      'Es gibt bereits **Müll rausbringen**. Ich schlage vor, die Aufgabe auf jeden Dienstag festzulegen.',
      'Ich habe **17 Aktivitäten ohne Art** gefunden. Hier sind sie als Karten.',
    ])
      expect(missesCard({ ...none, text }), text).toBe(true);
    const places =
      'Ruhige Museen:\n- **Berlinische Galerie** – bis 18 Uhr\n- **Gropius Bau** – nah';
    expect(missesCard({ ...none, text: places, web: true })).toBe(true);
    expect(missesCard({ ...none, text: places })).toBe(false);
    expect(missesCard({ ...none, text: places, web: true, shownPlaces: true })).toBe(false);
    // An own restaurant as a card does not stand for the new one in the text.
    const mixed = 'Nehmt **Bangkok Street**. Neu aus dem Web: **Côwei**, bis 23 Uhr geöffnet.';
    expect(missesCard({ ...none, text: mixed, web: true, shownCards: true })).toBe(true);
    const change = 'Ich zeige die Rezepte und schlage die Ergänzung gesammelt zum Übernehmen vor.';
    expect(missesCard({ ...none, text: change, shownCards: true })).toBe(true);
    expect(missesCard({ ...none, text: change, shownCards: true, shownProposal: true })).toBe(
      false,
    );
    for (const text of [
      'Es gibt **7 unfertige Rezepte**. Ich zeige sie dir und schlage anschließend vor, alle sieben mit KI auszuarbeiten.',
      'Damit das Menü passt, brauche ich nur **Personenzahl** und Ernährungswünsche.',
    ])
      expect(missesCard({ ...none, text, shownCards: true }), text).toBe(true);
    const own = 'Ihr habt:\n- **Joggen im Park**\n- **Wandern Grunewald**';
    expect(missesCard({ ...none, text: own, entries: true })).toBe(true);
    expect(missesCard({ ...none, text: own, entries: true, shownCards: true })).toBe(false);
  });

  it('a plain answer or a question needs none', () => {
    for (const text of [
      'Ihr habt **26 Rezepte**.',
      'Morgen gibt es **Kichererbsen-Eintopf**.',
      'Wie viele Brötchen sollen jeden Samstag auf die Liste?',
      'Das kann ich nicht: Einladungen machst du in den Einstellungen.',
    ])
      expect(missesCard({ ...none, text, entries: true }), text).toBe(false);
  });

  it('without a call the note and its reply leave the conversation, nothing else', async () => {
    const deleted: string[] = [];
    const items = [
      { id: 'reply', content: [{ text: 'keine' }] },
      { id: 'note', ...cardNote() },
      { id: 'answer', content: [{ text: 'Hier sind sie' }] },
    ];
    const foundry = {
      items: async () => items,
      deleteItem: async (_conversation: string, id: string) => void deleted.push(id),
    } as unknown as Foundry;
    await forgetNudge(foundry, 'conv_x');
    expect(deleted).toEqual(['reply', 'note']);
    deleted.length = 0;
    await forgetNudge({ ...foundry, items: async () => items.slice(2) } as Foundry, 'conv_x');
    expect(deleted).toEqual([]);
  });

  it('security check G3 (finding 5): the note stands in the app’s own marker, not in [KONTEXT]', () => {
    const [part] = cardNote().content;
    expect(part?.text.startsWith('[APP-HINWEIS]\n')).toBe(true);
    expect(part?.text.endsWith('\n[/APP-HINWEIS]')).toBe(true);
    expect(part?.text).not.toContain('KONTEXT');
  });
});
