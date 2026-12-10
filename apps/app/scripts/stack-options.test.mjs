// Review 0003, feedback 1: on the iPhone "Einkaufen" could not be scrolled. The phone's area stack
// is the JS stack of Expo Router (spec 0034, REQ-003). Where it fills the whole window (no tab
// bar: "Einkaufen", "Kochen") its card turned into a growing page (`minHeight: 100%`) unless the
// header mode is 'float', and the app's body never scrolls. This pins both halves: our options,
// and the rule in the router that they rely on.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const babel = require('@babel/core');

function loadStackTransition() {
  const file = path.join(appDir, 'src/features/shell/stack-transition.ts');
  const { code } = babel.transformSync(readFileSync(file, 'utf8'), {
    filename: file,
    babelrc: false,
    configFile: false,
    presets: [[require.resolve('@babel/preset-typescript'), { allExtensions: true }]],
    plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
  });
  const stubs = {
    // The decision itself is tested in core (place.test.ts); here only the start pages.
    '@housekeeping/core': {
      pageTransition: ({ back, from, to }) => {
        const above = (at) => !['/', '/erleben', '/kalender', '/liste', '/haushalt'].includes(at);
        if (from === undefined) return 'cut';
        if (back) return above(from) ? 'pop' : 'cut';
        return above(to) ? 'push' : 'cut';
      },
    },
    '@housekeeping/ui': {
      EDGE_SWIPE_START: {},
      PHONE_MAX_WIDTH: 700,
      dropPageCopy: () => undefined,
      holdPageCopy: () => undefined,
      markPageLeaving: () => undefined,
      nextEdgeSwipe: (state) => state,
      slidePageCopyOut: () => false,
      slidePageIn: () => undefined,
      systemSwipeNavigation: () => false,
    },
    'expo-router/js-stack': {
      CardStyleInterpolators: { forFadeFromCenter: 'fade', forHorizontalIOS: 'slide' },
    },
    'expo-router/tabs': {},
    'react-native': { Easing: { bezier: () => (t) => t }, Platform: { OS: 'ios' } },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => stubs[name], module, module.exports);
  return module.exports;
}

test('the phone stack keeps its card a bounded box, so the page scrolls inside it', () => {
  const { phoneStackOptions } = loadStackTransition();
  for (const reducedMotion of [false, true]) {
    const options = phoneStackOptions(reducedMotion);
    assert.equal(options.headerShown, false);
    assert.equal(options.headerMode, 'float');
  }
});

test("the router grows a card with the page only when the header mode is not 'float'", () => {
  const container = require.resolve(
    'expo-router/build/react-navigation/stack/views/Stack/CardContainer.js',
    { paths: [appDir] },
  );
  assert.match(
    readFileSync(container, 'utf8'),
    /pageOverflowEnabled: headerMode !== 'float' && presentation !== 'modal'/,
  );
});

// Spec 0034, REQ-002 (H-07): the list under an open page keeps its layout and its scroll place;
// hidden with `display: none` it showed its top for two frames after iOS's edge swipe.
test('AC-004: the page below stays laid out under the open one', () => {
  const { phoneStackOptions } = loadStackTransition();
  assert.equal(phoneStackOptions(false).detachPreviousScreen, false);
  assert.equal(phoneStackOptions(true).detachPreviousScreen, false);
});

// Spec 0088 (replaces spec 0082, REQ-004 for the tabs): a page outside the tab bar or of another
// section slides in from the right over the page it was opened from, which moves a third to the
// left; on a way back the page shown stands still under the copy of the page left (page-exit.ts),
// which moves both. Between start pages of the tab bar it cuts.
/** Where a tab's interpolator puts it at progress -1, 0 and 1, or undefined when it does not move. */
function slideRange(options) {
  const progress = { interpolate: (config) => config };
  const { sceneStyle } = options.sceneStyleInterpolator({ current: { progress } });
  const move = sceneStyle.transform?.[0].translateX;
  if (!move) return undefined;
  assert.deepEqual(move.inputRange, [-1, 0, 1]);
  return move.outputRange;
}

test('AC-001, AC-004, spec 0114 AC-012: a page above the tab bar slides in by frames, not by the tabs', () => {
  const { followTabs, phoneTabOptions } = loadStackTransition();
  followTabs('index', '/');
  const shown = followTabs('verwalten', '/verwalten');
  assert.equal(shown.kind, 'push');
  // The page and the page left move in their own layers (page-exit.ts, `slidePageIn`); the tabs
  // change at once and both stay drawn.
  assert.equal(phoneTabOptions(false, 'verwalten', shown).transitionSpec.config.duration, 0);
  assert.equal(slideRange(phoneTabOptions(false, 'verwalten', shown)), undefined);
  assert.equal(slideRange(phoneTabOptions(false, 'index', shown)), undefined);
  // A tab outside the change rests unseen.
  assert.equal(slideRange(phoneTabOptions(false, 'kalender', shown)), undefined);
});

test('AC-006, AC-009: on a way back the page shown waits under the copy of the page left', () => {
  const { backStackTransition, followTabs, phoneTabOptions } = loadStackTransition();
  followTabs('index', '/');
  followTabs('verwalten', '/verwalten');
  backStackTransition();
  const shown = followTabs('index', '/');
  assert.equal(shown.kind, 'pop');
  assert.equal(slideRange(phoneTabOptions(false, 'index', shown)), undefined);
  assert.equal(slideRange(phoneTabOptions(true, 'index', shown)), undefined);
});

test('AC-010: between start pages of the tab bar nothing slides', () => {
  const { followTabs, phoneTabOptions } = loadStackTransition();
  followTabs('index', '/');
  const shown = followTabs('kalender', '/kalender');
  assert.equal(shown.kind, 'cut');
  assert.equal(slideRange(phoneTabOptions(false, 'kalender', shown)), undefined);
  assert.equal(slideRange(phoneTabOptions(false, 'index', shown)), undefined);
});
