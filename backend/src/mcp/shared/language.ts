// GENERATED from mcp/src/language.ts by mcp/scripts/sync-shared.mjs. Edit that file and rerun the script.
/*
 * Advice about the two languages (#950), returned beside a write's diff. It
 * never blocks a write. The Hebrew wording rules are the API's glossary
 * warnings; these catch text in the wrong language, or claiming another
 * version than the English.
 */

export type LanguageWarning = { rule: "not-hebrew" | "version-mismatch" | "hebrew-in-english"; path: string };

const HEBREW = /[א-ת]/;
const versions = (s: string) => [...s.matchAll(/(?<![\d.])\d+(?:\.\d+)+(?![\d.])/g)].map((m) => m[0]).sort().join(" ");

/* For Hebrew about to be written beside `en`. A name or a short label may stay Latin; a sentence may not. */
export function hebrewWarnings(changes: { path: string; en: string; after: string | null }[]): LanguageWarning[] {
  return changes.flatMap(({ path, en, after }) => {
    if (!after) return [];
    const out: LanguageWarning[] = [];
    if (!HEBREW.test(after) && en.trim().split(/\s+/).length >= 3) out.push({ rule: "not-hebrew", path });
    const said = versions(after);
    if (said && said !== versions(en)) out.push({ rule: "version-mismatch", path });
    return out;
  });
}

/* For English about to be written: every string under it, `he` branches left out. */
export function englishWarnings(value: unknown, path: string): LanguageWarning[] {
  if (typeof value === "string") return HEBREW.test(value) ? [{ rule: "hebrew-in-english", path }] : [];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) => (k === "he" ? [] : englishWarnings(v, `${path}.${k}`)));
}

/* Every `{ en }` without Hebrew, by its path; a list item by its slug or id. */
export function untranslated(value: unknown, path: string): string[] {
  if (!value || typeof value !== "object") return [];
  const o = value as Record<string, unknown>;
  if (typeof o.en === "string") return typeof o.he === "string" && o.he.trim() ? [] : [path];
  return Object.entries(o).flatMap(([k, v]) => {
    const name = Array.isArray(value) ? ((v as { slug?: string; id?: string })?.slug ?? (v as { id?: string })?.id ?? k) : k;
    return untranslated(v, `${path}.${name}`);
  });
}
