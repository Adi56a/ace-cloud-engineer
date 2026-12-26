/** Helpers for lightweight lexical analysis of source files. */

export const JS_EXT = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/;
export const PY_EXT = /\.py$/;

export function isCode(path: string): boolean {
  return JS_EXT.test(path) || PY_EXT.test(path);
}

/** Tests, fixtures, mocks and examples are excluded from most production rules. */
export function isTestOrExample(path: string): boolean {
  return (
    /(^|\/)(__tests__|(?:[\w-]+[_-])?tests?|spec|__mocks__|fixtures?|examples?|e2e|cypress|playwright|stories)(\/|$)/i.test(
      path,
    ) ||
    /\.(test|spec|stories)\.[^/]+$/.test(path) ||
    /(^|\/)test_[^/]+\.py$/.test(path)
  );
}

/** Config files that legitimately reference localhost etc. */
export function isToolingConfig(path: string): boolean {
  // Build and maintenance scripts run on a developer machine or in CI, not in production.
  if (/(^|\/)scripts\//.test(path)) return true;
  const name = path.slice(path.lastIndexOf('/') + 1);
  return /^(vite|vitest|next|nuxt|svelte|astro|tailwind|postcss|jest|playwright|cypress|eslint|webpack|rollup|tsup|babel|drizzle|prettier)\.config\.[^/]+$/.test(
    name,
  );
}

/** 1-based line number of a character offset. */
export function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/** Mask a secret for display: keep a short prefix, hide the rest. */
export function mask(value: string): string {
  if (value.length <= 8) return '****';
  return `${value.slice(0, Math.min(6, Math.floor(value.length / 4)))}…(${value.length} chars)`;
}

/** Remove // and /* *\/ comments (approximate; good enough for heuristics). */
export function stripJsComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (_m, p1: string) => p1);
}

/** True when a JS/TS module is browser code in Next.js ('use client') terms. */
export function hasUseClient(text: string): boolean {
  return /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*\s*['"]use client['"]/.test(text);
}
