// Spec 0195 (P11-04): what the bundle gets for zod's language packs (metro.config.js): English
// only. zod sets it itself (zod/v4/classic/schemas.js); the app never chooses another language.
export { default as en } from 'zod/v4/locales/en.js';
