// Spec 0195, REQ-004 (P11-06): the fonts of the default design (Markthalle) are preloaded from
// index.html, so the browser requests them with the bundle instead of after the bundle ran. Only
// the Housekeeping export gets them (finish-web-export.mjs); font-preload.test.mjs keeps the list
// equal to the fonts of packages/ui/src/themes/markthalle.ts.

/** The font keys of Markthalle; each file is `<key>.<md5>.ttf` in the export. */
export const DEFAULT_FONTS = [
  'Fraunces_600SemiBold',
  'Fraunces_500Medium_Italic',
  'InstrumentSans_400Regular',
  'InstrumentSans_500Medium',
  'InstrumentSans_600SemiBold',
];

/**
 * `html` with a preload link before `</head>` for each default font, found among `files` (paths
 * relative to the export). Throws when one is missing: a renamed font must not go unnoticed.
 */
export function withFontPreloads(html, files) {
  const links = DEFAULT_FONTS.map((key) => {
    const file = files.find((name) => new RegExp(`(^|/)${key}\\.[0-9a-f]{32}\\.ttf$`).test(name));
    if (!file) throw new Error(`font-preload: the export has no file for ${key}`);
    const href = `/${file.split('\\').join('/')}`;
    return `    <link rel="preload" href="${href}" as="font" type="font/ttf" crossorigin />`;
  });
  return html.replace('</head>', `${links.join('\n')}\n  </head>`);
}
