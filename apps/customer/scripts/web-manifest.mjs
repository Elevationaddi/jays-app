/**
 * The installable web app manifest (A12: test on a phone from a private web link, no store
 * accounts). Name and language come from app.json so branding changes in one place.
 */
export function webManifest(appJson, icons) {
  const expo = appJson.expo ?? {};
  return {
    name: expo.name ?? 'App',
    short_name: expo.name ?? 'App',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: expo.web?.backgroundColor ?? '#ffffff',
    theme_color: expo.web?.themeColor ?? '#ffffff',
    lang: 'en',
    dir: 'auto',
    icons,
  };
}
