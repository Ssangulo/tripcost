// Where the page's own files live, and where each language's page is (Tursum T9, D-138).
// The same app runs at /, /en/ and /es/ (and under the old /tripcost/ project path), so data and
// strings are found from this module's URL, never from the page's: the project root is two folders up.

export const ROOT = new URL('../../', import.meta.url);

/** A project file's URL, e.g. asset('data/countries/no.json'). */
export const asset = (path) => new URL(path, ROOT).href;

/** The three pages: Bokmål at the root, English and Spanish in their folders (D-138). */
export const PAGE_LANGS = ['nb', 'en', 'es'];
export const pageDir = (lang) => (lang === 'nb' ? '' : `${lang}/`);

/** The path of a language's page, e.g. '/en/' (or '/tripcost/en/' under the old project path). */
export const pagePath = (lang) => new URL(pageDir(lang), ROOT).pathname;

/** The site's name for the share card: host and root path, no trailing slash ('tursum.no'). */
export const siteName = () => `${ROOT.host}${ROOT.pathname.replace(/\/$/, '')}`;
