// Metro on top of Expo's defaults, only to keep code out of the web bundle that the build never
// runs (spec 0195, P11-04). Metro does not tree-shake: whatever it can reach, it bundles.
// - Housekeeping (EXPO_PUBLIC_APP_VARIANT unset or `home`) leaves out the routes under
//   src/app/sport/: blocked files are not in Metro's file list, so Expo Router's require.context
//   does not find them; /sport/** still goes to Sport's address (root _layout.tsx, spec 0110).
// - Without the test accounts (EXPO_PUBLIC_DEV_LOGIN=1) the showroom route goes too; it shows
//   "nicht gefunden" there anyway (spec 0005, AC-059).
// - zod's 64 language packs (zod/v4/locales/index.js, re-exported by zod's index) become English
//   only, the one zod sets itself and the app uses.
// Spec 0238: the development server also answers /pdfjs/<version>/ (scripts/pdfjs-files.mjs).
const path = require('node:path');

const { getDefaultConfig } = require('expo/metro-config');

const { servePdfJs } = require('./scripts/pdfjs-files.mjs');

const config = getDefaultConfig(__dirname);
const routes = path.join(__dirname, 'src', 'app');
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const blocked = [];
const variant = process.env.EXPO_PUBLIC_APP_VARIANT?.trim() || 'home';
if (variant === 'home') blocked.push(new RegExp(`^${escape(path.join(routes, 'sport'))}[\\\\/]`));
if (process.env.EXPO_PUBLIC_DEV_LOGIN?.trim() !== '1') {
  blocked.push(new RegExp(`^${escape(path.join(routes, 'showroom.tsx'))}$`));
}
const defaults = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(defaults) ? defaults : defaults ? [defaults] : []),
  ...blocked,
];

const ZOD_LOCALES = path.join(__dirname, 'src', 'lib', 'zod-locales.ts');
const fallback = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    moduleName === '../locales/index.js' &&
    /[\\/]node_modules[\\/]zod[\\/]v4[\\/]/.test(context.originModulePath)
  ) {
    return { type: 'sourceFile', filePath: ZOD_LOCALES };
  }
  return (fallback ?? context.resolveRequest)(context, moduleName, platform);
};

const { enhanceMiddleware } = config.server;
config.server.enhanceMiddleware = (middleware, server) =>
  servePdfJs(enhanceMiddleware ? enhanceMiddleware(middleware, server) : middleware);

module.exports = config;
