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
    '@housekeeping/ui': {
      EDGE_SWIPE_START: {},
      nextEdgeSwipe: (state) => state,
      systemSwipeNavigation: () => false,
    },
    'expo-router/js-stack': {
      CardStyleInterpolators: { forFadeFromCenter: 'fade', forHorizontalIOS: 'slide' },
    },
    'expo-router/tabs': { SceneStyleInterpolators: { forFade: 'fade' } },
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

// Spec 0082, REQ-004: a page outside the tab bar (the agent, "Verwalten" …) slides by its place
// in the tab order. Back from a recipe opened in the chat ("Prüfen und anlegen") the agent, later
// in that order, came in from the right; after a way back the page shown comes in from the left.
/** Where a page tab's interpolator puts the page at progress -1, 0 and 1. */
function slideRange(options) {
  const progress = { interpolate: (config) => config };
  const { sceneStyle } = options.sceneStyleInterpolator({ current: { progress } });
  const { inputRange, outputRange } = sceneStyle.transform[0].translateX;
  assert.deepEqual(inputRange, [-1, 0, 1]);
  return outputRange;
}

test('AC-006, AC-007: after a way back the page shown comes in from the left', () => {
  const { phoneTabOptions, backStackTransition } = loadStackTransition();
  backStackTransition();
  assert.deepEqual(slideRange(phoneTabOptions(false, true, true)), ['-100%', '0%', '-100%']);
  // The page left behind slides by the order as before; reduced motion only fades.
  assert.deepEqual(slideRange(phoneTabOptions(false, true, false)), ['-100%', '0%', '100%']);
  assert.equal(phoneTabOptions(true, true, true).sceneStyleInterpolator, 'fade');
});

test('AC-006: opening a page still slides it by the tab order', () => {
  const { phoneTabOptions } = loadStackTransition();
  assert.deepEqual(slideRange(phoneTabOptions(false, true, true)), ['-100%', '0%', '100%']);
});
