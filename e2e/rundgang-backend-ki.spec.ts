import {
  aiFixtures,
  expect,
  freshSeed,
  fulfilError,
  only,
  open,
  test,
  tid,
  tidPrefix,
} from './helpers';

// Spec 0003 — short links (REQ-009). The edge functions are stubbed with contract-shaped replies
// (helpers.ts), so the normal run never reaches Foundry.
// AC-026, AC-027, AC-028, AC-029, 0075 AC-043 and the live test: removed in spec 0166 (the AI
// assistant behind features.ai is gone; replaced by the AI Agent, covered by its own specs).

only('phone');
// AC-031 creates „Café Kurzlink“, as the maps tests of other files do: start from the pristine seed.
freshSeed();

test('AC-031: a short link is resolved by the server: name and coordinates of the shared place', async ({
  page,
  context,
}) => {
  await context.route(/^https:\/\/(maps\.apple\.com|www\.google\.com\/maps)/, (route) =>
    route.fulfill({ body: 'map stub', contentType: 'text/plain' }),
  );
  const place = aiFixtures.resolveMapsLink();
  await open(page, '/rezepte?ansicht=restaurants');
  await tid(page, 'restaurant-new').click();
  // The window focuses the name on opening; on a slow runner that landed mid-fill and the link
  // went into the name (release run 50698487700).
  await expect(tid(page, 'restaurant-name')).toBeFocused();
  await tid(page, 'restaurant-link').fill('https://maps.app.goo.gl/Kurz123');
  await expect(tid(page, 'restaurant-link-short')).toBeVisible();
  await tid(page, 'restaurant-save').click();
  await expect(tid(page, 'restaurant-title')).toHaveText(place.name);
  await tid(page, 'restaurant-route').click();
  const [popup] = await Promise.all([
    page.context().waitForEvent('page'),
    tid(page, 'route-google').click(),
  ]);
  await popup.waitForLoadState();
  expect(popup.url()).toContain(`destination=${place.location?.lat},${place.location?.lng}`);
  await popup.close();
});

test('AC-032: a link that does not lead to Google Maps: "Das ist kein Karten-Link", nothing saved', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/^Failed to load resource: the server responded with a status of 422/);
  await page.route('**/functions/v1/resolve-maps-link', (route) =>
    fulfilError(route, 'not_a_maps_link'),
  );
  await open(page, '/rezepte?ansicht=restaurants');
  const count = await tid(page, 'restaurant-count').innerText();
  await tid(page, 'restaurant-new').click();
  // The window focuses the name on opening; on a slow runner that landed mid-fill and the link
  // went into the name (release run 50698487700).
  await expect(tid(page, 'restaurant-name')).toBeFocused();
  await tid(page, 'restaurant-link').fill('https://maps.app.goo.gl/Umleitung');
  await tid(page, 'restaurant-save').click();
  await expect(tid(page, 'restaurant-link-error')).toHaveText('Das ist kein Karten-Link');
  await expect(tid(page, 'restaurant-sheet')).toBeVisible();
  await tid(page, 'restaurant-sheet-close').click();
  await tid(page, 'confirm-discard-confirm').click();
  await expect(tid(page, 'restaurant-count')).toHaveText(count);
  await expect(tidPrefix(page, 'restaurant-').filter({ hasText: 'Umleitung' })).toHaveCount(0);
});
