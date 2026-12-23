import type { Page } from '@playwright/test';

import { endStream, fakeAgent, pushEvents } from './agent-fake';
import {
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0075, REQ-020: an answer is comfortable to read and its Markdown, tables included, shows as
// text of the app — also while it is being written. The answer is written by the test.

let household: { id: string; name: string };

test.beforeAll(async () => {
  const name = `Antworttext ${unique()}`;
  household = { id: await createTestHousehold(name), name };
});
test.afterAll(async () => {
  await deleteTestHousehold(household.id);
});

async function ask(page: Page): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await tid(page, 'agent-input').fill('Was koche ich?');
  await tid(page, 'agent-send').click();
}

async function answer(page: Page, text: string): Promise<void> {
  await ask(page);
  await pushEvents(page, 0, [{ type: 'text', delta: text }, { type: 'done' }]);
  await endStream(page, 0);
  await expect(tid(page, 'agent-turn-1-copy')).toBeVisible();
}

const TABLE = `| Tag | Gericht | Menge | Zeit |
|---|---|---|---|
| Mo, 07.12. | **Linsen-Dal** mit Reis und Koriander | 300 g | 35 Min. |
| Mi, 09.12. | Ofengemüse mit Feta, dazu Joghurt | 1.200 g | 5 Min. |`;

for (const viewport of [undefined, { width: 1440, height: 900 }]) {
  test.describe(viewport ? 'desktop' : 'phone', () => {
    if (viewport) test.use({ viewport });

    test('AC-045: answer and question are 17 px on lines of 27 px, at most 680 px wide', async ({
      page,
    }) => {
      const long = 'Für diese Woche passt am besten eine Mischung aus schnellen Gerichten. '.repeat(
        4,
      );
      await answer(page, `${long}\n\nZweiter Absatz.`);
      const first = tid(page, 'agent-turn-1-text').getByText(long.trim());
      await expect(first).toHaveCSS('font-size', '17px');
      await expect(first).toHaveCSS('line-height', '27px');
      const question = tid(page, 'agent-turn-0').getByText('Was koche ich?');
      await expect(question).toHaveCSS('font-size', '17px');
      // In one go: the chat may still be scrolling to the question.
      const { width, gap } = await first.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const next = [...document.querySelectorAll('[dir="auto"]')].find(
          (other) => other.textContent === 'Zweiter Absatz.',
        );
        return { width: box.width, gap: (next?.getBoundingClientRect().top ?? 0) - box.bottom };
      });
      expect(width).toBeLessThanOrEqual(680);
      expect(Math.round(gap)).toBe(16);
    });
  });
}

const MARKDOWN = `## Wochenplan

Das ist **fett**, *kursiv*, ~~alt~~ und \`a < b\`.

24. Dezember: Linsen-Dal
    - mit Reis
      - und Koriander
26. Dezember: Ofengemüse

> Tipp: *kalt* stellen

---

\`\`\`
let a = b + 1;
\`\`\`

### Einkauf

- [ ] Milch
- [x] Brot`;

test('AC-046: headings, lists, marks, code, quote and rule show without a Markdown sign; 24. and 26. keep their numbers', async ({
  page,
}) => {
  await answer(page, MARKDOWN);
  const text = tid(page, 'agent-turn-1-text');
  await expect(text.getByRole('heading', { name: 'Wochenplan' })).toBeVisible();
  await expect(text.getByRole('heading', { name: 'Einkauf' })).toBeVisible();
  const shown = (await text.textContent()) ?? '';
  expect(shown).not.toMatch(/#|\*|~~|`|^>|---|\[[ x]\]/m);
  for (const marker of ['24.', '26.'])
    await expect(text.getByText(marker, { exact: true })).toBeVisible();
  await expect(text.getByText('25.', { exact: true })).toHaveCount(0);
  await expect(text.getByText('und Koriander', { exact: true })).toBeVisible();
  // Bold is the theme's strong face: its own family, or a weight in the themes without one.
  const face = (word: string) =>
    text.getByText(word, { exact: true }).evaluate((node) => {
      const style = getComputedStyle(node);
      return `${style.fontFamily} ${style.fontWeight}`;
    });
  expect(await face('fett')).not.toBe(await face('kursiv'));
  await expect(text.getByText('kursiv', { exact: true })).toHaveCSS('font-style', 'italic');
  await expect(text.getByText('alt', { exact: true })).toHaveCSS(
    'text-decoration-line',
    'line-through',
  );
  await expect(text.locator('[data-testid$="-code"]')).toContainText('let a = b + 1;');
  await expect(text.locator('[data-testid$="-rule"]')).toHaveCount(1);
  expect(shown).toContain('☐ Milch');
  expect(shown).toContain('☑ Brot');
});

test('AC-047: on the phone a table scrolls sideways inside itself, never the page; numbers align', async ({
  page,
}) => {
  await answer(page, `Der Plan:\n\n${TABLE}\n\nPasst das?`);
  const table = tid(page, 'agent-turn-1-text').getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText(['Tag', 'Gericht', 'Menge', 'Zeit']);
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByText('300 g')).toHaveCSS('text-align', 'right');
  await expect(table.getByText('Mo, 07.12.')).toHaveCSS('text-align', 'left');
  const right = async (text: string) => {
    const box = await table.getByText(text, { exact: true }).boundingBox();
    return Math.round((box?.x ?? 0) + (box?.width ?? 0));
  };
  expect(await right('300 g')).toBe(await right('1.200 g'));

  const scroller = tid(page, 'agent-turn-1-text-1-table-scroll');
  const width = (what: 'scrollWidth' | 'clientWidth') =>
    scroller.evaluate((node, key) => node[key], what);
  expect(await width('scrollWidth')).toBeGreaterThan(await width('clientWidth'));
  await scroller.hover();
  await page.mouse.wheel(300, 0);
  await expect.poll(() => scroller.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  await expect(table.getByText('35 Min.')).toBeInViewport({ ratio: 1 });
  const chat = await tid(page, 'agent-messages').boundingBox();
  expect(chat?.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('AC-048: a table and bold text being written never show raw marks', async ({ page }) => {
  const text = tid(page, 'agent-turn-1-text');
  await ask(page);
  const pieces = [
    'Nimm **Lin',
    'sen-Dal** am Montag.\n\n| Tag | Ger',
    'icht |\n|--',
    '-|---|\n| M',
  ];
  const seen: string[] = [];
  for (const piece of [...pieces, 'o | **Da', 'l** |\n| Di | Reste |\n\nPas', 'st das?']) {
    await pushEvents(page, 0, [{ type: 'text', delta: piece }]);
    await page.waitForFunction(
      () =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))),
    );
    seen.push((await text.textContent()) ?? '');
  }
  for (const shown of seen) expect(shown).not.toMatch(/[|*]|--/);
  expect(seen[0]).toBe('Nimm Lin');
  await pushEvents(page, 0, [{ type: 'done' }]);
  await endStream(page, 0);
  await expect(text.getByRole('row')).toHaveCount(3);
  await expect(text).toContainText('Passt das?');
});

test('AC-049: HTML stays text and a foreign picture is only a link', async ({ page, requests }) => {
  await answer(
    page,
    'a <img src="https://boese.example/a.png" onerror="alert(1)"> b\n\n![Foto](https://boese.example/b.png)',
  );
  const text = tid(page, 'agent-turn-1-text');
  await expect(text).toContainText('<img src=');
  await expect(text.locator('img')).toHaveCount(0);
  await expect(text.getByRole('link', { name: 'Foto' })).toBeVisible();
  expect(requests.filter((url) => url.includes('boese.example'))).toEqual([]);
});

test('AC-049: only https is a link; a huge broken answer shows and the app goes on', async ({
  page,
}) => {
  await answer(
    page,
    '[sicher](https://gut.example/) [alt](http://alt.example/) [code](javascript:alert(1))',
  );
  const text = tid(page, 'agent-turn-1-text');
  await expect(text.getByRole('link')).toHaveCount(1);
  await expect(text.getByRole('link', { name: 'sicher' })).toBeVisible();

  await tid(page, 'agent-input').fill('Noch einmal');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 1, [
    { type: 'text', delta: '**a '.repeat(4_000) },
    { type: 'text', delta: `${'> '.repeat(2_000)}|x|\n${'|-'.repeat(2_000)}` },
    { type: 'done' },
  ]);
  await endStream(page, 1);
  await expect(tid(page, 'agent-turn-3-copy')).toBeVisible();
  await tid(page, 'agent-input').fill('Geht noch');
  await expect(tid(page, 'agent-input')).toHaveValue('Geht noch');
});

test('AC-050: a larger text size of the browser enlarges question and answer', async ({ page }) => {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Page.setFontSizes', { fontSizes: { standard: 24 } });
  await answer(page, `Der Plan steht.\n\n${TABLE}`);
  const line = await tid(page, 'agent-turn-1-text').getByText('Der Plan steht.').boundingBox();
  expect(Math.round(line?.height ?? 0)).toBeGreaterThanOrEqual(40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('AC-051, spec 0193 REQ-012: "Kopieren" gives the answer as plain text, its table included', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await answer(page, `Der **Plan**:\n\n${TABLE}`);
  await tid(page, 'agent-turn-1-copy').click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(
      [
        'Der Plan:',
        '',
        'Tag · Gericht · Menge · Zeit',
        'Mo, 07.12. · Linsen-Dal mit Reis und Koriander · 300 g · 35 Min.',
        'Mi, 09.12. · Ofengemüse mit Feta, dazu Joghurt · 1.200 g · 5 Min.',
      ].join('\n'),
    );
});

// Nachtrag 04.12.2026, REQ-025: underline, a part that folds and footnotes.
const EXTRAS = `Das ist <u>wichtig</u>, <b>das</b> nicht. Linsen haben Eiweiß[^1].

<details>
<summary>Das **Geheimrezept**</summary>

Viel **Butter**.

</details>

Ende.

[^1]: Etwa 9 g je 100 g.`;

test('AC-081 – AC-083: underline, a folding part and footnotes show without a sign of Markdown', async ({
  page,
}) => {
  await answer(page, EXTRAS);
  const text = tid(page, 'agent-turn-1-text');
  await expect(text.getByText('wichtig', { exact: true })).toHaveCSS(
    'text-decoration-line',
    'underline',
  );
  await expect(text).toContainText('<b>das</b> nicht');
  const head = text.getByRole('button', { name: 'Das Geheimrezept' });
  await expect(head).toHaveAttribute('aria-expanded', 'false');
  await expect(text.getByText('Viel')).toHaveCount(0);
  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await expect(text.getByText('Butter', { exact: true })).toBeVisible();
  await expect(text.getByText('¹', { exact: true })).toBeVisible();
  await expect(text.locator('[data-testid$="-notes"]')).toContainText('1.Etwa 9 g je 100 g.');
  expect((await text.textContent()) ?? '').not.toMatch(/<\/?u>|<\/?details|<\/?summary|\[\^/);
});
