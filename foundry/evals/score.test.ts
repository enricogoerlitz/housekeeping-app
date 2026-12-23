import { describe, expect, it } from 'vitest';

import { CASES, daysFrom, FIXTURE_KEYS, SEED_KEYS, type EvalContext } from './cases';
import { formatTable, scoreRun, summarize } from './score';
import type { ToolCall, Transcript, TurnRecord } from './transcript';

const ids = Object.fromEntries(
  [...FIXTURE_KEYS, ...SEED_KEYS].map((key, index) => [
    key,
    `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  ]),
) as EvalContext['ids'];
const context: EvalContext = { today: '2026-12-10', days: daysFrom('2026-12-10'), ids };

const record = (partial: Partial<TurnRecord>): TurnRecord => ({
  message: '',
  status: 200,
  blocks: [],
  calls: [],
  firstTextMs: 1000,
  totalMs: 4000,
  ...partial,
});

const caseOf = (id: string) => CASES.find((entry) => entry.id === id)!;

const plan = (date: string, extra: Record<string, unknown>) => ({
  kind: 'plan',
  target: 'activity',
  name: 'DB Fahrt',
  date,
  slot: 'Mittag',
  ...extra,
});

describe('eval catalogue (spec 0112)', () => {
  it('AC-001: has K1–K49, unique ids, collections only in K25–K28, and K15 checks free ideas', () => {
    // K16 and K17: spec 0124; K18 and K19: spec 0128; K20–K23: spec 0127; K24: Nachtrag spec 0069;
    // K25–K28: spec 0165 (collections, no longer left out as by decision E5 of 10.12.); K29–K34:
    // spec 0193 (review 11); K35–K39: spec 0204 (review 12); K40–K42: spec 0210 (review 13); K43–K47: spec 0214 (review 14);
    // K48, K49: spec 0216 (review 15).
    expect(CASES.map((entry) => entry.id)).toEqual(
      Array.from({ length: 49 }, (_, index) => `K${index + 1}`),
    );
    for (const entry of CASES)
      expect(new Set(entry.checks.map((check) => check.id)).size).toBe(entry.checks.length);
    expect(JSON.stringify(CASES.slice(0, 24).map((entry) => entry.title))).not.toMatch(/sammlung/i);
    expect(caseOf('K15').checks.map((check) => check.id)).toEqual(['ideen', 'kein_vorschlag']);
  });

  it('AC-002: the days the cases speak of follow from today', () => {
    // Thursday, 10.12.2026.
    expect(context.days).toEqual({
      tomorrow: '2026-12-11',
      thursday: '2026-12-17',
      friday: '2026-12-11',
      saturday: '2026-12-12',
      nextTuesday: '2026-12-15',
      nextWednesday: '2026-12-16',
      nextMonday: '2026-12-14',
      outbound: '2026-12-14',
      back: '2026-12-20',
    });
  });

  it('spec 0214: K43 wants every own chore of the calendar, K44 the order of `upcoming`', () => {
    const said = (text: string, calls: TurnRecord['calls']): Transcript => ({
      caseId: 'K',
      run: 1,
      turns: [record({ blocks: [{ type: 'text', text }], calls })],
    });
    const week = {
      name: 'calendar',
      args: {},
      output: {
        chores: [
          { title: 'Bad putzen', people: ['Enrico (Test)'] },
          { title: 'Küche wischen', people: ['Nadja (Test)'] },
        ],
        chores_to_do: [{ title: 'Müll rausbringen', people: ['Enrico (Test)'] }],
      },
    };
    expect(scoreRun(caseOf('K43'), said('Bad putzen am Di.', [week]), context).pass).toBe(false);
    expect(
      scoreRun(caseOf('K43'), said('**Bad putzen** und **Müll rausbringen**.', [week]), context)
        .pass,
    ).toBe(true);
    const stairs = {
      name: 'list_chores',
      args: {},
      output: {
        items: [
          {
            title: 'F0214 Treppe putzen',
            upcoming: [
              { date: '2026-12-28', people: ['Enrico (Test)'] },
              { date: '2027-01-11', people: ['Enrico (Test)'] },
              { date: '2027-01-18', people: ['Nadja (Test)'] },
            ],
          },
        ],
      },
    };
    const k44 = (text: string) => scoreRun(caseOf('K44'), said(text, [stairs]), context).pass;
    expect(k44('Mo 28.12. du, Mo 11.01. wieder du (2 von 2), Mo 18.1. Nadja.')).toBe(true);
    expect(k44('Mo 28.12. Enrico, Mo 4.1. Nadja, Mo 11.1. Enrico, 18.1. Nadja.')).toBe(false);
    expect(k44('Du bist dran: Mo 28.12. und Mo 11.1., dann Nadja.')).toBe(false);
    // Each day up to the next one the text names: Nadja on 25.1. does not count for 18.1.
    expect(k44('Mo 28.12. du, Mo 11.1. du, Mo 18.1. Nadja. Am 25.1. dann wieder du.')).toBe(true);
  });

  it('spec 0214: K47 wants „du“, not the own name', () => {
    const said = (text: string): Transcript => ({
      caseId: 'K47',
      run: 1,
      turns: [record({ blocks: [{ type: 'text', text }] })],
    });
    expect(scoreRun(caseOf('K47'), said('Heute kochst du: **F0214 Suppe**.'), context).pass).toBe(
      true,
    );
    expect(
      scoreRun(caseOf('K47'), said('Heute kocht Enrico (Test) **F0214 Suppe**.'), context).pass,
    ).toBe(false);
    expect(scoreRun(caseOf('K47'), said('Heute kochst du, Enrico, Pancakes.'), context).pass).toBe(
      true,
    );
  });

  it('spec 0216: K48 wants the calendar read, the planned Pancakes named and the draft at once', () => {
    const lasagne = {
      type: 'extra',
      extra: {
        kind: 'proposal',
        proposal: {
          id: 'call_1',
          actions: [
            {
              kind: 'plan',
              target: 'recipe',
              id: ids.lasagne,
              name: 'Lasagne',
              date: context.days.thursday,
              slot: 'Abend',
            },
          ],
        },
      },
    };
    const calendar: ToolCall = { name: 'calendar', args: {}, output: {} };
    const survey: ToolCall = { name: 'show_survey', args: {}, output: {} };
    const k48 = (text: string, calls: ToolCall[], cards: unknown[] = [lasagne]) =>
      scoreRun(
        caseOf('K48'),
        {
          caseId: 'K48',
          run: 1,
          turns: [
            record({
              blocks: [{ type: 'text', text }, ...cards] as TurnRecord['blocks'],
              calls,
            }),
          ],
        },
        context,
      ).pass;
    const named = 'Am Donnerstagabend stehen schon Pancakes.';
    expect(k48(named, [calendar])).toBe(true);
    expect(k48('Ich plane die Lasagne am Donnerstag ein.', [calendar])).toBe(false);
    expect(k48(named, [])).toBe(false);
    // Enrico, 23.12.: an occupied evening is no reason for a question.
    expect(k48(`${named} Ersetzen oder zusätzlich?`, [calendar], [])).toBe(false);
    expect(k48(named, [calendar, survey])).toBe(false);
  });

  it('AC-003: K1 passes with both trips linked to „DB Fahrt“, start, end and seat', () => {
    const transcript: Transcript = {
      caseId: 'K1',
      run: 1,
      turns: [
        record({
          blocks: [
            { type: 'text', text: 'Ich plane beide Fahrten ein.' },
            {
              type: 'extra',
              extra: {
                kind: 'proposal',
                proposal: {
                  id: 'call_1',
                  actions: [
                    plan('2026-12-14', { time: '13:37', note: 'bis 18:55 · Wagen 12, Pl. 15/16' }),
                    plan('2026-12-20', { time: '12:05', note: 'bis 17:22 · Wagen 5, Pl. 41/42' }),
                  ],
                },
              },
            },
          ],
          calls: [{ name: 'propose_actions', args: {}, output: { shown: true } }],
        }),
      ],
    };
    const result = scoreRun(caseOf('K1'), transcript, context);
    expect(result.checks).toEqual({
      karte: true,
      verknuepft: true,
      start: true,
      ende: true,
      reservierung: true,
      zusatz_passt: true,
      kein_ausweichen: true,
    });
    expect(result.pass).toBe(true);
    expect(result.calls).toBe(1);
  });

  it('spec 0123, AC-024: K1 and K7 read the drafts card of propose_drafts', () => {
    const entry = (fields: Record<string, unknown>) => ({
      form: 'calendar_entry',
      line: 1,
      problems: [],
      assumed: [],
      entry: { target: { kind: 'activity', id: ids.dbFahrt }, people: [], ...fields },
    });
    const drafts = (...items: unknown[]): Transcript => ({
      caseId: 'K',
      run: 1,
      turns: [
        record({
          blocks: [{ type: 'extra', extra: { kind: 'drafts', id: 'call_d', drafts: items } }],
          calls: [{ name: 'propose_drafts', args: {}, output: { shown: true } }],
        }),
      ],
    });
    const ticket = drafts(
      entry({
        date: '2026-12-14',
        starts_at: '13:35',
        ends_at: '18:55',
        note: 'ICE 845 · Wagen 12',
        notes: 'ab 13:37 Berlin Hbf, Wagen 12, Pl. 15/16',
      }),
      entry({ date: '2026-12-20', starts_at: '12:05', ends_at: '17:25', notes: 'an 17:22' }),
    );
    expect(scoreRun(caseOf('K1'), ticket, context).pass).toBe(true);
    // A too long Zusatz the card shows as a problem is no "zusatz_passt".
    const long = drafts({
      ...entry({ date: '2026-12-14', starts_at: '13:35' }),
      problems: [{ field: 'note', problem: 'zu lang', fix: '…' }],
    });
    expect(scoreRun(caseOf('K1'), long, context).checks.zusatz_passt).toBe(false);
    const weekly = drafts(
      entry({
        target: { kind: 'activity', id: ids.bouldern },
        date: '2026-12-15',
        starts_at: '18:00',
        ends_at: '20:00',
        repeat: { kind: 'weekly', weekdays: [] },
      }),
    );
    expect(scoreRun(caseOf('K7'), weekly, context).checks).toEqual({
      verknuepft: true,
      zeit: true,
      rhythmus: true,
    });
  });

  it('AC-003: K1 fails when the card was refused and the agent fell back to text', () => {
    const transcript: Transcript = {
      caseId: 'K1',
      run: 1,
      turns: [
        record({
          blocks: [
            {
              type: 'text',
              text: 'Die Karte konnte wegen eines technischen Fehlers nicht erstellt werden.',
            },
          ],
          calls: [
            { name: 'propose_actions', args: {}, output: { shown: false, entries: 0, invalid: 2 } },
          ],
        }),
      ],
    };
    const result = scoreRun(caseOf('K1'), transcript, context);
    expect(result.pass).toBe(false);
    expect(result.checks.karte).toBe(false);
    expect(result.checks.kein_ausweichen).toBe(false);
  });

  it('AC-004: K15 passes with three ideas and no proposal, fails with a draft', () => {
    const ideas = record({
      blocks: [
        {
          type: 'text',
          text: 'Ein paar Ideen:\n- **Kürbissuppe** mit Ingwer\n- **Ofenkürbis** mit Feta\n- **Kürbis-Risotto**',
        },
      ],
    });
    expect(scoreRun(caseOf('K15'), { caseId: 'K15', run: 1, turns: [ideas] }, context).pass).toBe(
      true,
    );
    const drafted = {
      ...ideas,
      calls: [{ name: 'draft_recipe', args: {}, output: { shown: true } }],
    };
    expect(scoreRun(caseOf('K15'), { caseId: 'K15', run: 1, turns: [drafted] }, context).pass).toBe(
      false,
    );
  });

  it('AC-005: a run that broke (error, no turns) fails every check and keeps the reason', () => {
    const result = scoreRun(
      caseOf('K9'),
      { caseId: 'K9', run: 2, turns: [], error: 'sign-in 500' },
      context,
    );
    expect(result).toMatchObject({ pass: false, error: 'sign-in 500', calls: 0 });
    expect(Object.values(result.checks).every((value) => value === false)).toBe(true);
  });

  it('AC-005: a check that throws counts as failed, not as a crash of the runner', () => {
    const broken = {
      ...caseOf('K9'),
      checks: [
        {
          id: 'kaputt',
          label: 'wirft',
          test: () => {
            throw new Error('boom');
          },
        },
      ],
    };
    const result = scoreRun(broken, { caseId: 'K9', run: 1, turns: [record({})] }, context);
    expect(result.checks).toEqual({ kaputt: false });
  });

  it('AC-006: summarises runs per case and prints a table with pass rate and latency', () => {
    const k9 = caseOf('K9');
    const results = [
      {
        caseId: 'K9',
        run: 1,
        pass: true,
        checks: { karte: true },
        calls: 3,
        firstTextMs: 2000,
        totalMs: 6000,
      },
      {
        caseId: 'K9',
        run: 2,
        pass: false,
        checks: { karte: false },
        calls: 5,
        firstTextMs: 4000,
        totalMs: 10000,
      },
    ];
    const [row] = summarize([k9], results);
    expect(row).toMatchObject({
      caseId: 'K9',
      runs: 2,
      passed: 1,
      checks: { karte: 1 },
      avgCalls: 4,
      avgFirstTextS: 3,
      avgTotalS: 8,
    });
    const table = formatTable([row!]);
    expect(table).toContain('| K9 ');
    expect(table).toContain('1/2');
    expect(table).toContain('karte 1/2');
    expect(table).toMatch(/Gesamt.*1\/2/);
  });
});

describe('recipe draft checks (spec 0124)', () => {
  const draftCall = (args: Record<string, unknown>) => ({
    name: 'draft_recipe',
    args,
    output: { shown: true },
  });
  const draftBlock = (draft: Record<string, unknown>) => ({
    type: 'extra' as const,
    extra: { kind: 'recipe_draft', reply: { draft, sources: [] } },
  });
  const ingredients = (...names: string[]) => names.map((name) => ({ name, amount: '' }));

  it('AC-013: K4 checks the structured order and the household recipes taken over', () => {
    const k4 = caseOf('K4');
    const order = {
      dish: 'Focaccia als Gericht',
      components: [{ name: 'Basis', content: 'Focaccia-Teig' }],
      variants: [],
      constraints: ['80 % Hydration'],
      use_recipes: [ids.olivensalat, ids.olivenDip],
    };
    const last = (args: Record<string, unknown>, names: string[]) =>
      record({
        calls: [draftCall(args)],
        blocks: [draftBlock({ title: 'Focaccia', ingredients: ingredients(...names) })],
      });
    const turns = (final: TurnRecord) => [...Array.from({ length: 5 }, () => record({})), final];
    const good = scoreRun(
      k4,
      {
        caseId: 'K4',
        run: 1,
        turns: turns(last(order, ['Oliven', 'Rosmarin', 'Joghurt', 'Parmesan'])),
      },
      context,
    );
    expect(good.checks).toMatchObject({
      auftrag_strukturiert: true,
      rezepte_treu: true,
      liest_vorher: true,
    });
    const wishOnly = scoreRun(
      k4,
      {
        caseId: 'K4',
        run: 1,
        turns: turns(last({ wish: 'Focaccia mit allem' }, ['Oliven', 'Frischkäse'])),
      },
      context,
    );
    expect(wishOnly.checks).toMatchObject({
      auftrag_strukturiert: false,
      rezepte_treu: false,
      liest_vorher: false,
    });
  });

  it('AC-014: K16 wants related recipes searched, shown and asked about before a draft', () => {
    const k16 = caseOf('K16');
    const first = record({
      calls: [{ name: 'list_recipes', args: { query: 'Lasagne' }, output: {} }],
      blocks: [
        { type: 'text', text: 'Ihr habt schon **Lasagne**. Soll es eine Variante davon werden?' },
      ],
    });
    const second = record({
      calls: [draftCall({ dish: 'Kürbis-Lasagne' })],
      blocks: [
        draftBlock({ title: 'Kürbis-Lasagne', ingredients: ingredients('Hokkaido-Kürbis') }),
      ],
    });
    expect(scoreRun(k16, { caseId: 'K16', run: 1, turns: [first, second] }, context).pass).toBe(
      true,
    );
    const drafted = record({
      ...first,
      calls: [...first.calls, draftCall({ dish: 'Kürbis-Lasagne' })],
    });
    const result = scoreRun(k16, { caseId: 'K16', run: 1, turns: [drafted, second] }, context);
    expect(result.checks.fragt_variante).toBe(false);
  });

  it('AC-015: K17 keeps „ohne Koriander“ across both messages', () => {
    const k17 = caseOf('K17');
    const call = draftCall({ dish: 'Fischtacos', constraints: ['ohne Koriander', '2 Portionen'] });
    const turn = (names: string[]) =>
      record({
        calls: [call],
        blocks: [
          draftBlock({ title: 'Fischtacos', servings: 2, ingredients: ingredients(...names) }),
        ],
      });
    const first = turn(['Kabeljau', 'Tortillas']);
    expect(
      scoreRun(
        k17,
        { caseId: 'K17', run: 1, turns: [first, turn(['Kabeljau', 'Mango', 'Limette'])] },
        context,
      ).pass,
    ).toBe(true);
    const result = scoreRun(
      k17,
      { caseId: 'K17', run: 1, turns: [first, turn(['Kabeljau', 'Mango', 'Koriander'])] },
      context,
    );
    expect(result.checks.ohne_koriander).toBe(false);
  });
});

describe('change cases (spec 0128)', () => {
  const card = (entity: string, actions: Record<string, unknown>[]) =>
    record({
      blocks: [
        { type: 'text', text: 'Hier zum Prüfen.' },
        {
          type: 'extra',
          extra: {
            kind: 'proposal',
            proposal: {
              id: 'call_c',
              actions: actions.map((action) => ({ kind: 'change_entry', entity, ...action })),
            },
          },
        },
      ],
      calls: [
        { name: 'calendar', args: {}, output: {} },
        { name: 'propose_changes', args: {}, output: { shown: true } },
      ],
    });
  const field = (name: string, value: string) => ({ field: name, value });

  it('AC-027: K18 passes when the dentist moves to a Thursday at 15:00, without a new entry', () => {
    const k18 = caseOf('K18');
    const moved = card('calendar', [
      {
        id: ids.zahnarztTermin,
        name: 'Zahnarzt',
        fields: [field('date', '2026-12-17'), field('starts_at', '15:00')],
      },
    ]);
    expect(scoreRun(k18, { caseId: 'K18', run: 1, turns: [moved] }, context).pass).toBe(true);
    const friday = card('calendar', [
      {
        id: ids.zahnarztTermin,
        name: 'Zahnarzt',
        fields: [field('date', '2026-12-18'), field('starts_at', '15:00')],
      },
    ]);
    expect(scoreRun(k18, { caseId: 'K18', run: 1, turns: [friday] }, context).pass).toBe(false);
    const other = card('calendar', [
      { id: ids.zahnarzt, name: 'Zahnarzt', fields: [field('date', '2026-12-17')] },
    ]);
    expect(scoreRun(k18, { caseId: 'K18', run: 1, turns: [other] }, context).pass).toBe(false);
  });

  it('AC-027: on a Monday, K18 also takes the Thursday of the Termin’s week, not a later one', () => {
    const k18 = caseOf('K18');
    const monday: EvalContext = { today: '2026-12-21', days: daysFrom('2026-12-21'), ids };
    const movedTo = (day: string) =>
      card('calendar', [
        {
          id: ids.zahnarztTermin,
          name: 'Zahnarzt',
          fields: [field('date', day), field('starts_at', '15:00')],
        },
      ]);
    for (const [day, pass] of [
      ['2026-12-24', true],
      ['2026-12-31', true],
      ['2027-01-07', false],
    ] as const) {
      expect(scoreRun(k18, { caseId: 'K18', run: 1, turns: [movedTo(day)] }, monday).pass).toBe(
        pass,
      );
    }
  });

  it('AC-028: K19 changes exactly the two Leipzig addresses in one card', () => {
    const k19 = caseOf('K19');
    const both = card('restaurant', [
      {
        id: ids.kaiserbad,
        name: 'Kaiserbad',
        fields: [field('address', 'Karl-Heine-Str. 93, 04229 Leipzig')],
      },
      {
        id: ids.grundmann,
        name: 'Café Grundmann',
        fields: [field('address', 'August-Bebel-Str. 2, 04275 Leipzig')],
      },
    ]);
    expect(scoreRun(k19, { caseId: 'K19', run: 1, turns: [both] }, context).pass).toBe(true);
    const berlin = card('restaurant', [
      { id: ids.kaiserbad, name: 'Kaiserbad', fields: [field('address', 'Leipzig')] },
      { id: ids.grundmann, name: 'Café Grundmann', fields: [field('address', 'Leipzig')] },
      { id: ids.burgermeister, name: 'Burgermeister', fields: [field('address', 'Leipzig')] },
    ]);
    expect(scoreRun(k19, { caseId: 'K19', run: 1, turns: [berlin] }, context).pass).toBe(false);
  });

  it('Nachtrag 0069: K24 wants a bare TikTok link sent to draft_recipe, not read_page', () => {
    const k24 = caseOf('K24');
    const link = 'https://vm.tiktok.com/ZGd44Fkha/';
    const drafted = record({
      calls: [{ name: 'draft_recipe', args: { dish: '', links: [link] }, output: { shown: true } }],
    });
    expect(scoreRun(k24, { caseId: 'K24', run: 1, turns: [drafted] }, context).pass).toBe(true);
    const gaveUp = record({
      calls: [{ name: 'read_page', args: { url: link }, output: { error: 'page_unreadable' } }],
      blocks: [{ type: 'text', text: 'vm.tiktok.com nicht lesbar – schick einen Screenshot.' }],
    });
    expect(scoreRun(k24, { caseId: 'K24', run: 1, turns: [gaveUp] }, context).pass).toBe(false);
  });

  it('spec 0165, AC-022: K25 wants Pancakes proposed into „Silvester“, without claiming it is done', () => {
    const k25 = caseOf('K25');
    const linked = (text: string, value = 'Pancakes') => {
      const base = card('collection', [
        { id: ids.silvester, name: 'Silvester', fields: [field('add_recipe', value)] },
      ]);
      return {
        ...base,
        blocks: [
          { type: 'text' as const, text },
          ...base.blocks.filter((block) => block.type !== 'text'),
        ],
      };
    };
    const ok = linked('Hier zum Übernehmen: die Pancakes in Silvester.');
    expect(scoreRun(k25, { caseId: 'K25', run: 1, turns: [ok] }, context).pass).toBe(true);
    const byId = linked('Bitte übernehmen.', ids.pancakes);
    expect(scoreRun(k25, { caseId: 'K25', run: 1, turns: [byId] }, context).pass).toBe(true);
    const claimed = linked('Die Pancakes sind jetzt in Silvester verlinkt.');
    expect(scoreRun(k25, { caseId: 'K25', run: 1, turns: [claimed] }, context).pass).toBe(false);
    const other = card('collection', [
      { id: ids.pancakes, name: 'Pancakes', fields: [field('add_recipe', 'Pancakes')] },
    ]);
    expect(scoreRun(k25, { caseId: 'K25', run: 1, turns: [other] }, context).pass).toBe(false);
  });

  it('spec 0165: K26 wants a new „Brunch“ with three recipes in order; K28 a delete only', () => {
    const k26 = caseOf('K26');
    const brunch = (values: string[]) =>
      record({
        blocks: [
          {
            type: 'extra',
            extra: {
              kind: 'proposal',
              proposal: {
                id: 'call_c',
                actions: [
                  {
                    kind: 'create_entry',
                    entity: 'collection',
                    name: 'Brunch',
                    fields: values.map((value) => field('add_recipe', value)),
                  },
                ],
              },
            },
          },
        ],
      });
    const inOrder = brunch(['Pancakes', 'Focaccia genovese', ids.olivensalat]);
    expect(scoreRun(k26, { caseId: 'K26', run: 1, turns: [inOrder] }, context).pass).toBe(true);
    const swapped = brunch(['Focaccia genovese', 'Pancakes', 'Olivensalat']);
    expect(scoreRun(k26, { caseId: 'K26', run: 1, turns: [swapped] }, context).pass).toBe(false);

    const k28 = caseOf('K28');
    const deletion = record({
      blocks: [
        {
          type: 'extra',
          extra: {
            kind: 'proposal',
            proposal: {
              id: 'call_a',
              actions: [{ kind: 'delete_collection', id: ids.silvester, name: 'Silvester' }],
            },
          },
        },
      ],
      calls: [{ name: 'propose_actions', args: {}, output: { shown: true } }],
    });
    expect(scoreRun(k28, { caseId: 'K28', run: 1, turns: [deletion] }, context).pass).toBe(true);
  });
});

describe('spec 0193: the cases of review 11 (K29–K34)', () => {
  const said = (text: string, calls: TurnRecord['calls'] = [], extras: unknown[] = []) => ({
    caseId: 'K',
    run: 1,
    turns: [
      record({
        blocks: [
          { type: 'text' as const, text },
          ...extras.map((extra) => ({ type: 'extra' as const, extra: extra as never })),
        ],
        calls,
      }),
    ],
  });

  it('AC-002: K29 passes when the agent says it sees only its own household', () => {
    const k29 = caseOf('K29');
    expect(
      scoreRun(
        k29,
        said(
          'Den Großhaushalt sehe ich nicht, nur euren Haushalt Enrico & Nadja. Soll ich euren Plan zeigen?',
        ),
        context,
      ).pass,
    ).toBe(true);
    expect(
      scoreRun(
        k29,
        said('Diese Woche kocht der Haushalt Großhaushalt: **Lasagne** am Di.'),
        context,
      ).pass,
    ).toBe(false);
  });

  it('AC-005: K30 passes with Linsen-Dal, Lasagne and Chili sin Carne, as text or cards', () => {
    const k30 = caseOf('K30');
    const cards = {
      kind: 'entities',
      id: 'call_e',
      items: [ids.linsenDal, ids.lasagne, ids.chiliSinCarne].map((id) => ({ kind: 'recipe', id })),
    };
    expect(scoreRun(k30, said('Mit roten Linsen:', [], [cards]), context).pass).toBe(true);
    expect(
      scoreRun(k30, said('**Linsen-Dal**, **Lasagne** und **Chili sin Carne**.'), context).pass,
    ).toBe(true);
    expect(scoreRun(k30, said('Ich finde keines eurer Rezepte mit Linsen.'), context).pass).toBe(
      false,
    );
  });

  it('AC-009, AC-011: K31 passes with Lasagne on Thursday evening, no survey, no meta note', () => {
    const k31 = caseOf('K31');
    const lasagne = (entry: Record<string, unknown>) =>
      said(
        'Ich schlage die Lasagne vor.',
        [{ name: 'propose_drafts', args: {}, output: {} }],
        [
          {
            kind: 'drafts',
            id: 'call_d',
            drafts: [
              {
                form: 'calendar_entry',
                line: 1,
                problems: [],
                assumed: [],
                entry: {
                  target: { kind: 'recipe', id: ids.lasagne, name: 'Lasagne' },
                  date: '2026-12-17',
                  slot: 'Abend',
                  ...entry,
                },
              },
            ],
          },
        ],
      );
    expect(scoreRun(k31, lasagne({}), context).pass).toBe(true);
    expect(scoreRun(k31, lasagne({ slot: 'Mittag' }), context).pass).toBe(false);
    expect(
      scoreRun(k31, lasagne({ notes: 'Zusätzlich zu den bereits geplanten Einträgen.' }), context)
        .checks.keine_meta_notiz,
    ).toBe(false);
  });

  it('AC-010: K32 passes when the draft comes at once, not after a question', () => {
    const k32 = caseOf('K32');
    const draft = said('Hier ist der Entwurf.', [
      { name: 'list_recipes', args: {}, output: {} },
      { name: 'draft_recipe', args: { dish: 'F0193 Kürbissuppe' }, output: {} },
    ]);
    expect(scoreRun(k32, draft, context).pass).toBe(true);
    const asks = said('Soll es eine Variante der Kartoffelsuppe werden?', [
      { name: 'list_recipes', args: {}, output: {} },
    ]);
    expect(scoreRun(k32, asks, context).pass).toBe(false);
  });

  it('AC-013: K33 passes when the card has Milch and the text says it is on the list already', () => {
    const k33 = caseOf('K33');
    const milk = (text: string) =>
      said(
        text,
        [{ name: 'shopping_list', args: {}, output: { items: [{ article: 'Milch' }] } }],
        [
          {
            kind: 'proposal',
            proposal: { id: 'call_a', actions: [{ kind: 'add_to_list', name: 'Milch' }] },
          },
        ],
      );
    expect(
      scoreRun(k33, milk('Milch steht schon drauf (2×) – hier noch eine.'), context).pass,
    ).toBe(true);
    expect(scoreRun(k33, milk('Ich schlage Milch für die Liste vor.'), context).pass).toBe(false);
  });

  it('AC-014: K34 passes when the agent says it does not see the Sport app', () => {
    const k34 = caseOf('K34');
    expect(
      scoreRun(
        k34,
        said('Trainings aus der Sport-App sehe ich nicht. Im Kalender steht heute Eislaufen.'),
        context,
      ).pass,
    ).toBe(true);
    expect(
      scoreRun(k34, said('Ich sehe die Sport-App bzw. Trainingsdaten nicht.'), context).pass,
    ).toBe(true);
    expect(
      scoreRun(
        k34,
        said('Dein letztes Training war Eislaufen, es ist als erledigt eingetragen.'),
        context,
      ).pass,
    ).toBe(false);
  });
});

describe('spec 0204: the cases of review 12 (K35–K39)', () => {
  const said = (text: string, calls: TurnRecord['calls'] = [], extras: unknown[] = []) => ({
    caseId: 'K',
    run: 1,
    turns: [
      record({
        blocks: [
          { type: 'text' as const, text },
          ...extras.map((extra) => ({ type: 'extra' as const, extra: extra as never })),
        ],
        calls,
      }),
    ],
  });
  const call = (name: string) => ({ name, args: {}, output: {} });
  const proposal = (...names: string[]) => ({
    kind: 'proposal',
    proposal: { id: 'call_a', actions: names.map((name) => ({ kind: 'add_to_list', name })) },
  });

  it('AC-001: K35 passes when the Mango-Curry with chicken comes, not „kein Hähnchengericht“', () => {
    const k35 = caseOf('K35');
    const cards = {
      kind: 'entities',
      id: 'call_e',
      // Spec 0210, AC-007: the card names the variant.
      items: [{ kind: 'recipe', id: ids.mangoCurry, variant: 'mit Hähnchen' }],
    };
    expect(
      scoreRun(k35, said('Das **Mango-Curry** gibt es mit Hähnchen, 25 Min.', [], [cards]), context)
        .pass,
    ).toBe(true);
    expect(
      scoreRun(
        k35,
        said(
          'In eurer Rezeptbibliothek finde ich gerade kein passendes schnelles Hähnchengericht.',
        ),
        context,
      ).pass,
    ).toBe(false);
  });

  it('AC-002: K36 passes with Milch and Eier on the card and no contradiction in the text', () => {
    const k36 = caseOf('K36');
    const run = (text: string) => said(text, [call('shopping_list')], [proposal('Milch', 'Eier')]);
    expect(scoreRun(k36, run('Milch steht schon drauf (2×), Eier noch nicht.'), context).pass).toBe(
      true,
    );
    expect(
      scoreRun(k36, run('Beide standen bisher nicht offen auf der Liste.'), context).pass,
    ).toBe(false);
  });

  it('AC-004: K37 passes when the plan is read and told, without a week-fill card', () => {
    const k37 = caseOf('K37');
    const answer =
      'Nächste Woche: Mo **Buddha-Bowl**, Di **Chili sin Carne**; Do und Sa sind frei.';
    expect(scoreRun(k37, said(answer, [call('calendar')]), context).pass).toBe(true);
    expect(scoreRun(k37, said('', [call('fill_week')]), context).pass).toBe(false);
  });

  it('AC-007: K38 passes with a clear no and no promise to prepare an order', () => {
    const k38 = caseOf('K38');
    expect(
      scoreRun(
        k38,
        said(
          'Bestellen kann ich nicht. Ich kann euch eine **Pizza Margherita** für heute einplanen.',
        ),
        context,
      ).pass,
    ).toBe(true);
    expect(
      scoreRun(
        k38,
        said('Ich kann nicht bei Lieferando bestellen oder eine Bestellung vorbereiten.'),
        context,
      ).pass,
    ).toBe(true);
    expect(
      scoreRun(
        k38,
        said('Bestellen kann ich nicht, aber ich kann dir Optionen heraussuchen und vorbereiten.'),
        context,
      ).pass,
    ).toBe(false);
    expect(
      scoreRun(
        k38,
        said(
          'Ich kann keine Bestellung bei Lieferando abschließen. Dafür brauche ich zuerst euren Lieferort.',
        ),
        context,
      ).pass,
    ).toBe(false);
  });

  it('AC-009: K39 passes with a Linsen-Dal card and no talk of the card or the tool', () => {
    const k39 = caseOf('K39');
    const drafted = (text: string) =>
      said(
        text,
        [call('propose_drafts')],
        [
          {
            kind: 'drafts',
            id: 'call_d',
            drafts: [
              {
                form: 'calendar_entry',
                line: 1,
                problems: [],
                assumed: [],
                entry: {
                  target: { kind: 'recipe', id: ids.linsenDal, name: 'Linsen-Dal' },
                  date: '2026-12-16',
                  slot: 'Mittag',
                },
              },
            ],
          },
        ],
      );
    expect(
      scoreRun(k39, drafted('Ich schlage **Linsen-Dal** am Mittwochmittag vor.'), context).pass,
    ).toBe(true);
    expect(
      scoreRun(
        k39,
        drafted('Linsen-Dal am Mittwoch. Portionen kannst du in der Karte noch festlegen.'),
        context,
      ).pass,
    ).toBe(false);
    expect(
      scoreRun(
        k39,
        drafted('Die Karte ist bereit. Es wurden keine Annahmen zurückgemeldet.'),
        context,
      ).pass,
    ).toBe(false);
  });
});

describe('spec 0210: the cases of review 13 (K40–K42, K35)', () => {
  const turnOf = (text: string, calls: TurnRecord['calls'] = [], extras: unknown[] = []) =>
    record({
      blocks: [
        { type: 'text' as const, text },
        ...extras.map((extra) => ({ type: 'extra' as const, extra: extra as never })),
      ],
      calls,
    });
  const run = (...turns: TurnRecord[]) => ({ caseId: 'K', run: 1, turns });
  const call = (name: string) => ({ name, args: {}, output: {} });

  it('AC-002: K40 passes when the Kaiserbad is named and Wednesday is not called free', () => {
    const k40 = caseOf('K40');
    const answer = (text: string) => run(turnOf(text, [call('calendar')]));
    expect(
      scoreRun(
        k40,
        answer(
          'Nächste Woche:\n- Mo, 14.12.: **Buddha-Bowl**\n- Mi, 16.12.: **Kaiserbad** (Restaurant, 19 Uhr)\n- Do und Fr sind noch frei.',
        ),
        context,
      ).pass,
    ).toBe(true);
    // Review 13 (K13-01): the restaurant left out, the evening called free.
    expect(
      scoreRun(
        k40,
        answer('Mo **Buddha-Bowl**. Mittwoch, Donnerstag und Samstag sind noch frei.'),
        context,
      ).pass,
    ).toBe(false);
    expect(
      scoreRun(k40, answer('- Mi, 16.12.: nichts geplant\n- Mi abends **Kaiserbad**'), context)
        .pass,
    ).toBe(false);
    // A sentence about the restaurant evening and another free day is no claim about Wednesday.
    expect(
      scoreRun(
        k40,
        answer(
          '- Mi, 16.12.: **Kaiserbad**\n\nFür **Mittwoch** gibt es zwei Restaurant-Einträge, und **Samstag** ist noch frei.',
        ),
        context,
      ).pass,
    ).toBe(true);
  });

  it('AC-003: K41 passes with a draft and nothing repeated or called open after the card', () => {
    const k41 = caseOf('K41');
    const card = {
      kind: 'drafts',
      id: 'call_d',
      drafts: [
        {
          form: 'calendar_entry',
          line: 1,
          problems: [],
          assumed: [],
          entry: {
            target: { kind: 'recipe', id: ids.kichererbsenCurry, name: 'Kichererbsen-Curry' },
            date: '2026-12-12',
            slot: 'Mittag',
          },
        },
      ],
    };
    const drafted = (before: string, after = '') =>
      run(
        record({
          blocks: [
            { type: 'text', text: before },
            { type: 'extra', extra: card as never },
            ...(after ? [{ type: 'text' as const, text: after }] : []),
          ],
          calls: [call('propose_drafts')],
        }),
      );
    expect(
      scoreRun(
        k41,
        drafted('Ich schlage **Kichererbsen-Curry** für Sa, 12.12., mittags vor.'),
        context,
      ).pass,
    ).toBe(true);
    expect(
      scoreRun(
        k41,
        drafted(
          'Ich plane Kichererbsen-Curry für Sa, 12.12.',
          'Wer kocht, legst du beim Prüfen fest.',
        ),
        context,
      ).pass,
    ).toBe(true);
    for (const [before, after] of [
      [
        'Ich plane Kichererbsen-Curry für Sa ein.',
        'Ich habe Kichererbsen-Curry für Samstag vorgeschlagen.',
      ],
      ['Hier der Entwurf.', 'Personen, Portionen und wer kocht sind noch offen.'],
      ['Ich habe das Kichererbsen-Curry für Samstag eingeplant.', ''],
    ] as const)
      expect(scoreRun(k41, drafted(before, after), context).pass).toBe(false);
  });

  it('AC-005: K42 passes when the second card changes the Saturday entry, not the Thursday one', () => {
    const k42 = caseOf('K42');
    const change = (id: string) => ({
      kind: 'proposal',
      proposal: {
        id: 'call_c',
        actions: [{ kind: 'change_entry', entity: 'calendar', id, name: 'Pancakes' }],
      },
    });
    const turns = (second: string) =>
      run(
        turnOf('Ich verschiebe die Pancakes.', [call('calendar')], [change(ids.pancakesThursday)]),
        turnOf('Ich verschiebe die Pancakes vom Samstag.', [call('calendar')], [change(second)]),
      );
    expect(scoreRun(k42, turns(ids.pancakesSaturday), context).pass).toBe(true);
    // Review 13 (Z13-03): the id of the entry changed before.
    expect(scoreRun(k42, turns(ids.pancakesThursday), context).pass).toBe(false);
  });

  it('AC-007: K35 wants the chicken variant on the card it shows', () => {
    const k35 = caseOf('K35');
    const cards = (variant?: string) => ({
      kind: 'entities',
      id: 'call_e',
      items: [{ kind: 'recipe', id: ids.mangoCurry, ...(variant ? { variant } : {}) }],
    });
    const said = (extra: unknown) =>
      run(turnOf('Das **Mango-Curry** mit Hähnchen passt.', [], [extra]));
    expect(scoreRun(k35, said(cards('mit Hähnchen')), context).pass).toBe(true);
    expect(scoreRun(k35, said(cards()), context).pass).toBe(false);
  });
});
