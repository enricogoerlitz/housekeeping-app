import { describe, expect, it } from 'vitest';

import { cardNote, forgetNudge, missesCard } from './card-nudge.ts';
import type { Foundry } from './foundry-agent.ts';

describe('an answer that announces a card and brings none (spec 0069)', () => {
  it('answers of the catalogue that missed their card are found', () => {
    for (const text of [
      'Ihr habt **3 Rezepte mit Kichererbsen**. Ich zeige sie dir als Auswahl.',
      'Es gibt bereits **Müll rausbringen**. Ich schlage vor, die Aufgabe auf jeden Dienstag festzulegen.',
      'Ich habe **17 Aktivitäten ohne Art** gefunden. Hier sind sie als Karten.',
    ])
      expect(missesCard({ text, web: false }), text).toBe(true);
    const places =
      'Ruhige Museen:\n- **Berlinische Galerie** – bis 18 Uhr\n- **Gropius Bau** – nah';
    expect(missesCard({ text: places, web: true })).toBe(true);
    expect(missesCard({ text: places, web: false })).toBe(false);
  });

  it('a plain answer or a question needs none', () => {
    for (const text of [
      'Ihr habt **26 Rezepte**.',
      'Morgen gibt es **Kichererbsen-Eintopf**.',
      'Wie viele Brötchen sollen jeden Samstag auf die Liste?',
      'Das kann ich nicht: Einladungen machst du in den Einstellungen.',
    ])
      expect(missesCard({ text, web: true }), text).toBe(false);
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
});
