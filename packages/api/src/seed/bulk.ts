import {
  addDays,
  type Activity,
  type Article,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type Recipe,
  type Restaurant,
} from '@housekeeping/core';

import type { HouseholdData } from '../store';
import {
  buildArticles,
  buildAreas,
  buildRecipe,
  defaultActivityKinds,
  mealSlots,
  NADJA,
  SLOT_DINNER,
  SLOT_LUNCH,
  SLOT_MORNING,
} from './demo';
import type { SeedIngredient, SeedRecipe } from './types';

export const BULK_HOUSEHOLD_ID = 'hh-bulk';

// Spec 0069, REQ-022: a household's worth of invented data, sized like production — about 250
// recipes with ingredients from the starter catalog, 40 restaurants, 40 activities and a calendar
// over four months — so the agent's test catalogue and a look at the app meet real amounts.
// Deterministic (a fixed pseudo-random sequence) and relative to `today`. Only test data.

/** A fixed pseudo-random sequence (mulberry32), so every seed run writes the same rows. */
function sequence(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface Family {
  key: string;
  /** "{m}" is the main ingredient's label, "{n}" a second one. */
  title: string;
  pair?: string;
  course: SeedRecipe['course'];
  cuisine?: string;
  minutes: number;
  tags: string[];
  base: string[];
  /** Article name → label in the title ("Hähnchenbrust" → "Hähnchen"). */
  mains: Record<string, string>;
  cook: string;
}

const FAMILIES: Family[] = [
  {
    key: 'curry',
    title: '{m}-Curry',
    pair: '{m}-{n}-Curry',
    course: 'main',
    cuisine: 'Indisch',
    minutes: 35,
    tags: ['scharf'],
    base: ['Kokosmilch', 'Currypaste', 'Zwiebeln', 'Knoblauch', 'Ingwer', 'Basmatireis'],
    mains: {
      Hähnchenbrust: 'Hähnchen',
      Kichererbsen: 'Kichererbsen',
      Tofu: 'Tofu',
      Süßkartoffeln: 'Süßkartoffel',
      Blumenkohl: 'Blumenkohl',
      Spinat: 'Spinat',
      Garnelen: 'Garnelen',
      Aubergine: 'Auberginen',
    },
    cook: 'Zwiebeln, Knoblauch und Ingwer anschwitzen, Currypaste kurz mitrösten, mit Kokosmilch ablöschen und alles 20 Minuten köcheln lassen.',
  },
  {
    key: 'pasta',
    title: 'Pasta mit {m}',
    pair: 'Pasta mit {m} und {n}',
    course: 'main',
    cuisine: 'Italienisch',
    minutes: 25,
    tags: ['schnell'],
    base: ['Spaghetti', 'Knoblauch', 'Olivenöl', 'Parmesan'],
    mains: {
      Spinat: 'Spinat',
      Champignons: 'Pilzen',
      Zucchini: 'Zucchini',
      Lachs: 'Lachs',
      Garnelen: 'Garnelen',
      Kirschtomaten: 'Kirschtomaten',
      Brokkoli: 'Brokkoli',
      Speck: 'Speck',
      Thunfisch: 'Thunfisch',
      Ricotta: 'Ricotta',
    },
    cook: 'Nudeln bissfest kochen, die übrigen Zutaten in Olivenöl braten und mit etwas Nudelwasser zu einer Soße verbinden.',
  },
  {
    key: 'risotto',
    title: '{m}-Risotto',
    course: 'main',
    cuisine: 'Italienisch',
    minutes: 40,
    tags: ['vegetarisch'],
    base: ['Risottoreis', 'Gemüsebrühe', 'Zwiebeln', 'Parmesan', 'Butter', 'Weißwein'],
    mains: {
      Champignons: 'Pilz',
      Kürbis: 'Kürbis',
      Spargel: 'Spargel',
      Spinat: 'Spinat',
      Erbsen: 'Erbsen',
      'Rote Bete': 'Rote-Bete',
    },
    cook: 'Reis glasig dünsten, mit Wein ablöschen und nach und nach Brühe angießen, bis er cremig ist.',
  },
  {
    key: 'suppe',
    title: '{m}-Suppe',
    course: 'main',
    minutes: 30,
    tags: ['vegetarisch', 'meal prep'],
    base: ['Gemüsebrühe', 'Zwiebeln', 'Sahne'],
    mains: {
      Kürbis: 'Kürbis',
      Möhren: 'Möhren',
      Kartoffeln: 'Kartoffel',
      Brokkoli: 'Brokkoli',
      Tomaten: 'Tomaten',
      Linsen: 'Linsen',
      Erbsen: 'Erbsen',
      Blumenkohl: 'Blumenkohl',
      Lauch: 'Lauch',
      Spinat: 'Spinat',
    },
    cook: 'Gemüse in der Brühe weich kochen, fein pürieren und mit Sahne verfeinern.',
  },
  {
    key: 'ofen',
    title: 'Ofengemüse mit {m}',
    course: 'main',
    minutes: 45,
    tags: ['ofen'],
    base: ['Kartoffeln', 'Paprika', 'Zucchini', 'Olivenöl', 'Rosmarin'],
    mains: {
      Feta: 'Feta',
      Halloumi: 'Halloumi',
      Hähnchenschenkel: 'Hähnchenschenkeln',
      Kichererbsen: 'Kichererbsen',
      Lachs: 'Lachs',
    },
    cook: 'Alles auf einem Blech verteilen, mit Öl und Rosmarin mischen und bei 200 °C 35 Minuten backen.',
  },
  {
    key: 'salat',
    title: '{m}-Salat',
    pair: '{m}-Salat mit {n}',
    course: 'side',
    minutes: 15,
    tags: ['schnell', 'sommer'],
    base: ['Olivenöl', 'Balsamico', 'Rote Zwiebeln'],
    mains: {
      Rucola: 'Rucola',
      Feldsalat: 'Feld',
      Gurke: 'Gurken',
      Tomaten: 'Tomaten',
      Linsen: 'Linsen',
      Quinoa: 'Quinoa',
      Couscous: 'Couscous',
      Bulgur: 'Bulgur',
      Kartoffeln: 'Kartoffel',
      Spinat: 'Spinat',
    },
    cook: 'Alles klein schneiden, mit Öl und Balsamico anmachen und kurz ziehen lassen.',
  },
  {
    key: 'bowl',
    title: '{m}-Bowl',
    course: 'main',
    cuisine: 'Asiatisch',
    minutes: 25,
    tags: ['gesund'],
    base: ['Reis', 'Edamame', 'Sojasauce', 'Avocado', 'Sesam'],
    mains: {
      Lachs: 'Lachs',
      Tofu: 'Tofu',
      Hähnchenbrust: 'Hähnchen',
      Garnelen: 'Garnelen',
      Tempeh: 'Tempeh',
    },
    cook: 'Reis kochen, die Hauptzutat braten und alles mit Sojasauce und Sesam in Schalen anrichten.',
  },
  {
    key: 'wrap',
    title: 'Wraps mit {m}',
    course: 'main',
    cuisine: 'Mexikanisch',
    minutes: 20,
    tags: ['schnell'],
    base: ['Wraps', 'Eisbergsalat', 'Tomaten', 'Saure Sahne'],
    mains: {
      Hähnchenbrust: 'Hähnchen',
      Kichererbsen: 'Kichererbsen',
      Halloumi: 'Halloumi',
      Rinderhackfleisch: 'Hackfleisch',
      'Schwarze Bohnen': 'schwarzen Bohnen',
    },
    cook: 'Die Füllung kräftig anbraten, Wraps kurz erwärmen, füllen und einrollen.',
  },
  {
    key: 'auflauf',
    title: '{m}-Auflauf',
    course: 'main',
    minutes: 50,
    tags: ['ofen'],
    base: ['Sahne', 'Reibekäse', 'Eier'],
    mains: {
      Kartoffeln: 'Kartoffel',
      Brokkoli: 'Brokkoli',
      Nudeln: 'Nudel',
      Zucchini: 'Zucchini',
      Spinat: 'Spinat',
      Blumenkohl: 'Blumenkohl',
    },
    cook: 'Gemüse vorgaren, in eine Form schichten, mit Eiersahne übergießen, mit Käse bestreuen und 30 Minuten backen.',
  },
  {
    key: 'reis',
    title: 'Gebratener Reis mit {m}',
    course: 'main',
    cuisine: 'Asiatisch',
    minutes: 20,
    tags: ['schnell', 'reste'],
    base: ['Jasminreis', 'Eier', 'Frühlingszwiebeln', 'Sojasauce', 'Erbsen'],
    mains: {
      Hähnchenbrust: 'Hähnchen',
      Garnelen: 'Garnelen',
      Tofu: 'Tofu',
      'Pak Choi': 'Pak Choi',
    },
    cook: 'Gekochten Reis vom Vortag scharf anbraten, Ei unterrühren und mit Sojasauce würzen.',
  },
  {
    key: 'quiche',
    title: '{m}-Quiche',
    course: 'main',
    cuisine: 'Französisch',
    minutes: 55,
    tags: ['ofen', 'gäste'],
    base: ['Blätterteig', 'Eier', 'Sahne', 'Reibekäse'],
    mains: {
      Lauch: 'Lauch',
      Spinat: 'Spinat',
      Speck: 'Speck',
      Champignons: 'Pilz',
      Ziegenkäse: 'Ziegenkäse',
    },
    cook: 'Teig in die Form legen, Füllung verteilen, Eiersahne darübergießen und 35 Minuten backen.',
  },
  {
    key: 'burger',
    title: '{m}-Burger',
    course: 'main',
    cuisine: 'Amerikanisch',
    minutes: 30,
    tags: ['grillen'],
    base: ['Burgerbrötchen', 'Tomaten', 'Eisbergsalat', 'Ketchup'],
    mains: {
      Rinderhackfleisch: 'Rind',
      'Veggie-Hack': 'Veggie',
      Halloumi: 'Halloumi',
      Hähnchenbrust: 'Hähnchen',
    },
    cook: 'Patties formen und braten, Brötchen rösten und alles mit Salat und Soße belegen.',
  },
  {
    key: 'pfanne',
    title: '{m}-Pfanne',
    pair: '{m}-{n}-Pfanne',
    course: 'main',
    minutes: 25,
    tags: ['schnell'],
    base: ['Zwiebeln', 'Knoblauch', 'Rapsöl', 'Paprika'],
    mains: {
      Hähnchenbrust: 'Hähnchen',
      Gnocchi: 'Gnocchi',
      Tofu: 'Tofu',
      Kartoffeln: 'Bratkartoffel',
      Halloumi: 'Halloumi',
      Putenbrust: 'Puten',
      Spinat: 'Spinat',
    },
    cook: 'Alles nacheinander in einer großen Pfanne kräftig anbraten und abschmecken.',
  },
  {
    key: 'kuchen',
    title: '{m}-Kuchen',
    course: 'dessert',
    minutes: 70,
    tags: ['backen'],
    base: ['Mehl', 'Zucker', 'Eier', 'Butter', 'Backpulver'],
    mains: {
      Äpfel: 'Apfel',
      Kirschen: 'Kirsch',
      Rhabarber: 'Rhabarber',
      Heidelbeeren: 'Heidelbeer',
      Zitronen: 'Zitronen',
      Pflaumen: 'Pflaumen',
      Schokolade: 'Schoko',
    },
    cook: 'Teig rühren, in eine Form füllen, mit Obst belegen und bei 180 °C 45 Minuten backen.',
  },
  {
    key: 'oats',
    title: 'Overnight Oats mit {m}',
    course: 'breakfast',
    minutes: 5,
    tags: ['frühstück', 'meal prep'],
    base: ['Haferflocken', 'Hafermilch', 'Chiasamen', 'Joghurt'],
    mains: {
      Heidelbeeren: 'Heidelbeeren',
      Bananen: 'Banane',
      Äpfel: 'Apfel',
      Mango: 'Mango',
      Erdbeeren: 'Erdbeeren',
    },
    cook: 'Alles verrühren und über Nacht im Kühlschrank quellen lassen.',
  },
  {
    key: 'lasagne',
    title: '{m}-Lasagne',
    course: 'main',
    cuisine: 'Italienisch',
    minutes: 75,
    tags: ['ofen', 'gäste'],
    base: ['Lasagneplatten', 'Passierte Tomaten', 'Reibekäse', 'Milch', 'Butter', 'Mehl'],
    mains: {
      Spinat: 'Spinat',
      Rinderhackfleisch: 'Hackfleisch',
      Kürbis: 'Kürbis',
      Zucchini: 'Zucchini',
      Linsen: 'Linsen',
    },
    cook: 'Füllung und Béchamel kochen, abwechselnd mit Platten schichten und 40 Minuten backen.',
  },
  {
    key: 'pizza',
    title: 'Pizza mit {m}',
    pair: 'Pizza mit {m} und {n}',
    course: 'main',
    cuisine: 'Italienisch',
    minutes: 30,
    tags: ['ofen'],
    base: ['Pizzateig', 'Tomatensauce', 'Mozzarella', 'Oregano'],
    mains: {
      Salami: 'Salami',
      Champignons: 'Pilzen',
      Rucola: 'Rucola',
      Thunfisch: 'Thunfisch',
      Spinat: 'Spinat',
      Kochschinken: 'Schinken',
      Paprika: 'Paprika',
    },
    cook: 'Teig ausrollen, belegen und bei höchster Stufe 12 Minuten backen.',
  },
  {
    key: 'chili',
    title: '{m}-Chili',
    course: 'main',
    cuisine: 'Mexikanisch',
    minutes: 45,
    tags: ['scharf', 'meal prep'],
    base: ['Kidneybohnen', 'Mais', 'Gehackte Tomaten', 'Zwiebeln', 'Chilipulver'],
    mains: {
      Rinderhackfleisch: 'Rinder',
      'Veggie-Hack': 'Veggie',
      Süßkartoffeln: 'Süßkartoffel',
      'Schwarze Bohnen': 'Bohnen',
    },
    cook: 'Zwiebeln und die Hauptzutat anbraten, Tomaten und Bohnen dazugeben und 30 Minuten köcheln.',
  },
  {
    key: 'dal',
    title: '{m}-Dal',
    course: 'main',
    cuisine: 'Indisch',
    minutes: 35,
    tags: ['vegan'],
    base: ['Rote Linsen', 'Kokosmilch', 'Garam Masala', 'Zwiebeln'],
    mains: {
      Spinat: 'Spinat',
      Süßkartoffeln: 'Süßkartoffel',
      Tomaten: 'Tomaten',
      Kürbis: 'Kürbis',
    },
    cook: 'Linsen mit Gewürzen und Kokosmilch weich kochen und die Hauptzutat unterheben.',
  },
];

/** How the household writes the amount of an article (several for Spinat, for mass edits). */
const AMOUNTS: Record<string, string[]> = {
  Spinat: ['200 g', '1 Packung', '2 Handvoll', '300 g', '1 Beutel'],
  Kokosmilch: ['400 ml'],
  Zwiebeln: ['1', '2'],
  'Rote Zwiebeln': ['1'],
  Knoblauch: ['2 Zehen', '3 Zehen'],
  Ingwer: ['1 Stück'],
  Eier: ['2', '3', '4'],
  Sahne: ['200 ml'],
  Milch: ['500 ml'],
  Butter: ['30 g', '50 g'],
  Mehl: ['200 g', '50 g'],
  Zucker: ['100 g'],
  Parmesan: ['50 g'],
  Reibekäse: ['100 g', '150 g'],
  Mozzarella: ['1'],
  Gemüsebrühe: ['1 l', '500 ml'],
  Olivenöl: ['2 EL'],
  Rapsöl: ['2 EL'],
  Sojasauce: ['3 EL'],
  Balsamico: ['2 EL'],
  Currypaste: ['2 EL'],
  Oregano: ['1 TL'],
  Rosmarin: ['2 Zweige'],
  Chilipulver: ['1 TL'],
  'Garam Masala': ['2 TL'],
  Backpulver: ['1 Päckchen'],
  Weißwein: ['100 ml'],
  Sesam: ['1 EL'],
  Chiasamen: ['2 EL'],
};

const pick = <T>(items: readonly T[], next: () => number): T => {
  const item = items[Math.floor(next() * items.length)];
  if (item === undefined) throw new Error('pick from an empty list');
  return item;
};

function ingredient(article: string, next: () => number): SeedIngredient {
  const amount = pick(AMOUNTS[article] ?? ['200 g', '1', '150 g'], next);
  return { article, amount };
}

/** About 250 recipes: every main of a family, and pairs where the family names two. */
function bulkSeedRecipes(next: () => number): SeedRecipe[] {
  const recipes: SeedRecipe[] = [];
  for (const family of FAMILIES) {
    const mains = Object.entries(family.mains);
    const combos: [string, string, string?, string?][] = mains.map(([article, label]) => [
      article,
      label,
    ]);
    if (family.pair) {
      for (let i = 0; i < mains.length; i += 1) {
        for (let j = i + 1; j < mains.length; j += 1) {
          const [a, la] = mains[i] ?? ['', ''];
          const [b, lb] = mains[j] ?? ['', ''];
          if (next() < 0.7) combos.push([a, la, b, lb]);
        }
      }
    }
    for (const [main, label, second, secondLabel] of combos) {
      const title =
        second && family.pair
          ? family.pair.replace('{m}', label).replace('{n}', secondLabel ?? '')
          : family.title.replace('{m}', label);
      const articles = [main, ...(second ? [second] : []), ...family.base];
      const unique = [...new Set(articles)];
      recipes.push({
        key: `bulk-${family.key}-${recipes.length + 1}`,
        title,
        description: `${title} – ein Rezept aus den Testdaten, für ${family.minutes} Minuten Kochzeit.`,
        servings: pick([2, 2, 3, 4, 4, 6], next),
        totalMinutes: family.minutes + Math.floor(next() * 3) * 5,
        course: family.course,
        cuisine: family.cuisine,
        tags: family.tags,
        ingredients: [
          ...unique.map((article) => ingredient(article, next)),
          { article: 'Salz', rule: 'skip' },
          { article: 'Pfeffer', rule: 'skip' },
        ],
        steps: [
          {
            text: `Alle Zutaten vorbereiten: ${unique.slice(0, 3).join(', ')} waschen und schneiden.`,
          },
          { text: family.cook, timerMinutes: Math.max(5, family.minutes - 10) },
          { text: 'Mit Salz und Pfeffer abschmecken und servieren.' },
        ],
      });
    }
  }
  return recipes;
}

const DISTRICTS = [
  'Mitte',
  'Prenzlauer Berg',
  'Kreuzberg',
  'Neukölln',
  'Friedrichshain',
  'Charlottenburg',
  'Schöneberg',
  'Wedding',
];

const RESTAURANTS: [string, string, string[]][] = [
  ['Trattoria Lucia', 'Italienisch', ['pasta']],
  ['Osteria Nonna', 'Italienisch', ['gemütlich']],
  ['Pizzeria Vesuvio', 'Italienisch', ['pizza']],
  ['Il Gusto', 'Italienisch', ['romantisch']],
  ['Saigon Kitchen', 'Vietnamesisch', ['schnell']],
  ['Pho Hanoi', 'Vietnamesisch', ['suppe']],
  ['Bun Bo Bar', 'Vietnamesisch', []],
  ['Sushi Yama', 'Japanisch', ['sushi']],
  ['Ramen Ichiban', 'Japanisch', ['ramen']],
  ['Izakaya Tori', 'Japanisch', ['bar']],
  ['Curry Palace', 'Indisch', ['scharf']],
  ['Taj Mahal', 'Indisch', ['vegetarisch gut']],
  ['Masala House', 'Indisch', []],
  ['Burger Bros', 'Burger', ['vegane burger']],
  ['Smash & Co', 'Burger', []],
  ['Taqueria El Sol', 'Mexikanisch', ['tacos']],
  ['Cantina Roja', 'Mexikanisch', ['cocktails']],
  ['Anatolia Grill', 'Türkisch', ['grill']],
  ['Meze Haus', 'Türkisch', ['teilen']],
  ['Yafo', 'Israelisch', ['hummus']],
  ['Shalom Café', 'Israelisch', ['frühstück']],
  ['Bistro Paris', 'Französisch', ['romantisch']],
  ['Le Petit Coin', 'Französisch', ['wein']],
  ['Taverna Kreta', 'Griechisch', ['terrasse']],
  ['Olive & Feta', 'Griechisch', []],
  ['Seoul Kitchen', 'Koreanisch', ['bbq']],
  ['Kimchi Garden', 'Koreanisch', ['scharf']],
  ['Bangkok Street', 'Thailändisch', ['schnell']],
  ['Thai Orchid', 'Thailändisch', ['gemütlich']],
  ['Zur Linde', 'Deutsch', ['biergarten']],
  ['Gasthaus Krone', 'Deutsch', ['schnitzel']],
  ['Green Bowl', 'Vegan', ['vegan']],
  ['Kale & Co', 'Vegan', ['salat']],
  ['Dim Sum Palace', 'Chinesisch', ['teilen']],
  ['Szechuan House', 'Chinesisch', ['scharf']],
  ['Café Morgenrot', 'Café', ['frühstück']],
  ['Brunch Club', 'Café', ['brunch']],
  ['Fischerhütte', 'Fisch', ['fisch']],
  ['Steakhaus Gaucho', 'Steak', ['fleisch']],
  ['Tapas Bar Sevilla', 'Spanisch', ['tapas']],
];

const ACTIVITIES: [string, string, string?][] = [
  ['Kletterwald', 'kind-sport', 'Kletterwald Wuhlheide'],
  ['Schwimmen', 'kind-sport', 'Stadtbad Mitte'],
  ['Joggen im Park', 'kind-sport', 'Volkspark Friedrichshain'],
  ['Tischtennis', 'kind-sport'],
  ['Yoga', 'kind-sport', 'Yogastudio Om'],
  ['Radtour Havel', 'kind-ausflug', 'Potsdam'],
  ['Wandern Grunewald', 'kind-ausflug', 'Grunewald'],
  ['Ausflug Spreewald', 'kind-ausflug', 'Lübbenau'],
  ['Picknick am See', 'kind-ausflug', 'Schlachtensee'],
  ['Tierpark', 'kind-ausflug', 'Tierpark Berlin'],
  ['Botanischer Garten', 'kind-ausflug', 'Botanischer Garten'],
  ['Museumsinsel', 'kind-kultur', 'Museumsinsel'],
  ['Kino', 'kind-kultur', 'Kino International'],
  ['Theater', 'kind-kultur', 'Schaubühne'],
  ['Konzert', 'kind-kultur', 'Philharmonie'],
  ['Lesung', 'kind-kultur'],
  ['Ausstellung', 'kind-kultur', 'Hamburger Bahnhof'],
  ['Flohmarkt', 'kind-ausflug', 'Mauerpark'],
  ['Spieleabend mit Freunden', 'kind-treffen'],
  ['Grillen im Garten', 'kind-treffen'],
  ['Kochabend', 'kind-treffen'],
  ['Brunch bei Oma', 'kind-treffen'],
  ['Geburtstag Lisa', 'kind-geburtstag'],
  ['Geburtstag Paul', 'kind-geburtstag'],
  ['Geburtstag Mama', 'kind-geburtstag'],
  ['Escape Room', 'kind-sonstiges', 'Exit Games'],
  ['Bowling', 'kind-sonstiges', 'Bowling Mitte'],
  ['Minigolf', 'kind-sonstiges', 'Schwarzlicht-Minigolf'],
  ['Weinprobe', 'kind-essen-gehen', 'Weinbar Rutz'],
  ['Kochkurs', 'kind-essen-gehen', 'Kochschule Berlin'],
  ['Wochenmarkt', 'kind-sonstiges', 'Markthalle Neun'],
  ['Sauna', 'kind-sonstiges', 'Vabali'],
  ['Eislaufen Neukölln', 'kind-sport', 'Eisstadion Neukölln'],
  ['Stand-up-Paddling', 'kind-sport', 'Müggelsee'],
  ['Fotowalk', 'kind-sonstiges'],
  ['Comedy-Abend', 'kind-kultur', 'Quatsch Comedy Club'],
  ['Planetarium', 'kind-kultur', 'Zeiss-Großplanetarium'],
  ['Zoo', 'kind-ausflug', 'Zoo Berlin'],
  ['Wellness-Tag', 'kind-sonstiges'],
  ['Kurztrip Hamburg', 'kind-reise', 'Hamburg'],
];

interface BulkContent {
  recipes: Recipe[];
  restaurants: Restaurant[];
  activities: Activity[];
  planEntries: MealPlanEntry[];
}

/**
 * The invented data (ids start with "bulk-"), for a household that has the starter catalog as
 * `articles` and the members `memberIds`; plan entries use the three default Tageszeiten.
 */
function bulkContent(
  today: ISODate,
  articles: Article[],
  memberIds: readonly Id[],
  slots: { morning: Id; lunch: Id; dinner: Id },
): BulkContent {
  const next = sequence(2026);
  const createdAt = `${addDays(today, -120)}T12:00:00.000Z`;
  const recipes = bulkSeedRecipes(next).map((seed) => {
    const recipe = buildRecipe(seed, articles, createdAt);
    const rated = next() < 0.3;
    return {
      ...recipe,
      favoriteOf: next() < 0.15 ? [memberIds[0] ?? ''] : [],
      ratings: rated ? { [memberIds[0] ?? '']: 3 + Math.floor(next() * 3) } : {},
    };
  });
  const restaurants: Restaurant[] = RESTAURANTS.map(([name, cuisine, tags], index) => ({
    id: `bulk-rest-${index + 1}`,
    name,
    cuisine,
    tags,
    address: `${pick(['Hauptstraße', 'Bergmannstraße', 'Kastanienallee', 'Oranienstraße', 'Torstraße'], next)} ${1 + Math.floor(next() * 120)}, ${pick(DISTRICTS, next)}, Berlin`,
    priceLevel: pick([1, 2, 2, 3] as const, next),
    favoriteOf: next() < 0.2 ? [memberIds[0] ?? ''] : [],
    ratings: next() < 0.4 ? { [memberIds[0] ?? '']: 3 + Math.floor(next() * 3) } : {},
    createdAt,
  }));
  const activities: Activity[] = ACTIVITIES.map(([name, kindId, placeName], index) => ({
    id: `bulk-act-${index + 1}`,
    name,
    kindId,
    placeName,
    description: placeName ? `${name} – ${placeName}.` : undefined,
    favoriteOf: next() < 0.2 ? [memberIds[0] ?? ''] : [],
    ratings: next() < 0.3 ? { [memberIds[0] ?? '']: 3 + Math.floor(next() * 3) } : {},
    createdBy: memberIds[0] ?? '',
    createdAt,
    remembered: true,
  }));

  const planEntries: MealPlanEntry[] = [];
  const mains = recipes.filter((recipe) => recipe.course === 'main');
  const base = { eaterIds: [...memberIds], guests: 0, variants: [], sort: 0 };
  for (let offset = -90; offset <= 30; offset += 1) {
    const date = addDays(today, offset);
    if (next() < 0.85) {
      const recipe = pick(mains, next);
      planEntries.push({
        ...base,
        id: `bulk-plan-${planEntries.length + 1}`,
        date,
        slotId: slots.dinner,
        kind: 'recipe',
        recipeId: recipe.id,
        portions: recipe.servings,
      });
    }
    if (next() < 0.12) {
      planEntries.push({
        ...base,
        id: `bulk-plan-${planEntries.length + 1}`,
        date,
        slotId: slots.lunch,
        kind: 'restaurant',
        restaurantId: pick(restaurants, next).id,
        portions: 2,
      });
    }
    if (next() < 0.15) {
      planEntries.push({
        ...base,
        id: `bulk-plan-${planEntries.length + 1}`,
        date,
        slotId: slots.morning,
        kind: 'activity',
        activityId: pick(activities, next).id,
        portions: 2,
      });
    }
  }
  // "Zuletzt gekocht" and "n-mal" from the past dinners.
  const cooked = new Map<Id, { count: number; last: ISODate }>();
  for (const entry of planEntries) {
    if (entry.kind !== 'recipe' || !entry.recipeId || !entry.date || entry.date >= today) continue;
    const seen = cooked.get(entry.recipeId);
    cooked.set(entry.recipeId, {
      count: (seen?.count ?? 0) + 1,
      last: seen && seen.last > entry.date ? seen.last : entry.date,
    });
  }
  const withStats = recipes.map((recipe) => {
    const stats = cooked.get(recipe.id);
    return stats ? { ...recipe, cookedCount: stats.count, lastCookedOn: stats.last } : recipe;
  });
  return { recipes: withStats, restaurants, activities, planEntries };
}

const DEFAULT_SLOTS = { morning: SLOT_MORNING, lunch: SLOT_LUNCH, dinner: SLOT_DINNER };

/**
 * The local seed's third household "Großhaushalt" with the invented data (spec 0069, REQ-022).
 * Only Test-Nadja is a member: every sign-in syncs all of a person's households, and most tests
 * sign in as Test-Enrico, whose start stays as light as before.
 */
export function buildBulkHousehold(today: ISODate): HouseholdData {
  const articles = buildArticles(`${addDays(today, -120)}T12:00:00.000Z`);
  const memberIds = [NADJA];
  const content = bulkContent(today, articles, memberIds, DEFAULT_SLOTS);
  return {
    household: {
      id: BULK_HOUSEHOLD_ID,
      name: 'Großhaushalt',
      memberIds,
      mealSlots: mealSlots(),
      timeZone: 'Europe/Berlin',
    },
    areas: buildAreas(),
    articles,
    stores: [],
    collectionRecipes: [],
    activityKinds: defaultActivityKinds(),
    activitySeries: [],
    activitySeriesExceptions: [],
    seriesNotes: [],
    items: [],
    recurringItems: [],
    aiChats: [],
    selectionItems: [],
    savedPrompts: [],
    shoppingRuns: [],
    workouts: [],
    sportTypes: [],
    equipment: [],
    exercises: [],
    bodyProfiles: [],
    weightEntries: [],
    sportGoals: [],
    workoutTemplates: [],
    circuitTemplates: [],
    workoutSync: {},
    itemComments: [],
    chores: [],
    choreEvents: [],
    trips: [],
    feedback: [],
    packingBags: [],
    packingBagItems: [],
    packingListBags: [],
    packingItems: [],
    ...content,
  };
}

/** The preview's "Enrico & Nadja" with the invented data added (its people use it). */
export function withBulkContent(data: HouseholdData, today: ISODate): HouseholdData {
  const content = bulkContent(today, data.articles, data.household.memberIds, DEFAULT_SLOTS);
  return {
    ...data,
    recipes: [...data.recipes, ...content.recipes],
    restaurants: [...data.restaurants, ...content.restaurants],
    activities: [...data.activities, ...content.activities],
    planEntries: [...data.planEntries, ...content.planEntries],
  };
}
