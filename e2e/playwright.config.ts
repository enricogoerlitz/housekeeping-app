import { defineConfig } from '@playwright/test';

// Walk-through of spec 0001, 0002 and 0003 against the local backend (spec 0003, AC-034).
// Global setup: `pnpm db:reset`, the production web export with the developer switch (rebuilt
// when its inputs changed) and a static server on port 8790 (see global-setup.ts).
//
// One worker: all tests share one local database. Walk-throughs that assert on the pristine demo
// reset it in `beforeAll` (helpers.ts `freshSeed`); the spec 0003 cases create their own
// households or uniquely named rows.
const PORT = 8790;

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts$/,
  // The dev-mode smoke test has its own config and server (playwright.dev.config.ts).
  testIgnore: 'dev/**',
  outputDir: './test-results',
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  // In CI a hanging shard stops itself and still writes its report (spec 0031, REQ-002).
  globalTimeout: process.env.CI ? 35 * 60_000 : 0,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: './playwright-report', open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'de-DE',
    // The seed is dated in Berlin time (supabase/seed.sql); the app's "today" must match it.
    timezoneId: 'Europe/Berlin',
    // The service worker would serve a cached build; only the offline-start test (AC-004) uses it.
    serviceWorkers: 'block',
    // A fake microphone and camera; dictation fakes the device's speech recognition (helpers.ts).
    launchOptions: {
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
      },
    },
    {
      // Only the files with width-specific criteria (layout, sidebar, split views), the
      // restaurants, which run completely at both widths, the version hint (spec 0014) and the
      // list-and-detail pages of the household (spec 0011), the articles (spec 0007), the
      // overview and the calendar at desktop width (specs 0020, 0021) and the day window of the
      // calendar beside the grid and dragging with the mouse (spec 0016), the desktop half of the
      // operating patterns (spec 0054), the unfinished recipes beside the list (spec 0061) and the
      // tooltip of a Notiz (spec 0071), the lists and dragging of spec 0076, the overview and the
      // navigation of spec 0057, the main paths of the December specs (0074, 0077, 0079, 0080, 0082, 0084) and
      // "Zutat tauschen" in the pantry check (spec 0025, REQ-016), the dialogs fading out (spec 0090) and
      // the sidebar's plane of spec 0095, the tree "Zeitraum" of spec 0100 (panel and window), and
      // the side column and computer cases of spec 0107, the cursor of a new agent chat (spec 0117), "Geplant" (specs 0122, 0125), "Serie bearbeiten" (spec 0126), the tab "Übersicht" (spec 0129), the origins on the list (spec 0147), the sidebar entry „Körper“ of Sport (spec 0133), Heute and Fortschritt of Sport (spec 0137), the centred training page and the studio without sidebar (spec 0154).
      name: 'desktop',
      testMatch:
        /rundgang-(shell|restaurants|version|haushalt|artikel|uebersicht|kalender-0021|kalender-tag|kalender-ziehen|bedienmuster-0054|unfertige-rezepte-0061|notiz-0071|uebersicht-0057|uebersicht-eintrag-0074|listen-0076|neu-websuche-0076|planen-0076|erleben-0074|untergruppen-0077|besuche-0079|urlaub-reise-0080|zutat-tauschen-1204|kalender-bewerten-0079|vorgemerkt-hinzufuegen-0076|uebersicht-serie-wischen-0082|kalender-serie-monat-0084|uebergaenge-blaetter-0090|runde-0712-0095|reisen-zeitraum-0100|runde-1012-0107|agent-fokus-0117|geplant-0122|geplant-fenster-0125|serie-bearbeiten-0126|uebersicht-tab-0129|herkunft-liste-0147|sport-koerper-0133|sport-fortschritt-0137|sport-ziele-0138|sport-0140|sport-vorlagen-0142|sport-0154)\.spec\.ts$/,
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
    },
  ],
});
