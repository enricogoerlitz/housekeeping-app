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
      const first = page.getByText(long.trim());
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

test('AC-050: a larger text size of the browser enlarges question and answer', async ({ page }) => {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Page.setFontSizes', { fontSizes: { standard: 24 } });
  await answer(page, `Der Plan steht.\n\n${TABLE}`);
  const line = await page.getByText('Der Plan steht.').boundingBox();
  expect(Math.round(line?.height ?? 0)).toBeGreaterThanOrEqual(40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('AC-051: "Kopieren" gives the Markdown of the answer, its table included', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await answer(page, `Der **Plan**:\n\n${TABLE}`);
  await tid(page, 'agent-turn-1-copy').click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(`Der **Plan**:\n\n${TABLE}`);
});
