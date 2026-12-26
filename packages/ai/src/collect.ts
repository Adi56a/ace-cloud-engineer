import type { Workspace } from '@ace/engine';
import { redact } from './redact.js';

export interface BundledFile {
  path: string;
  /** Redacted text: exactly what the AI sees. */
  text: string;
}

export interface Bundle {
  files: BundledFile[];
  /** Files left out because of size limits. Always shown to the user. */
  skipped: string[];
  redactions: number;
  chars: number;
}

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|sql|rules)$/;
const CONFIG =
  /(^|\/)(package\.json|pyproject\.toml|requirements\.txt|Dockerfile|firebase\.json|vercel\.json|serverless\.ya?ml)$/;
const NOISE =
  /(^|\/)(__tests__|tests?|spec|__mocks__|fixtures?|e2e|cypress|playwright|stories|vendor|generated|public)(\/|$)|\.(test|spec|stories|min|d|generated)\.[^/]+$|(^|\/)test_[^/]+\.py$/i;
const IMPORTANT =
  /api|route|server|auth|login|session|middleware|admin|user|account|pay|billing|checkout|order|webhook|upload|db|database|model|schema|quer|policy|rules|permission|action/i;

/** Never sent, whatever they contain. */
function isSecretFile(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  return name.startsWith('.env') || /credential|secret.*\.json$|\.(pem|key|p12|pfx)$/.test(name);
}

const rank = (p: string) => (CONFIG.test(p) ? 1 : IMPORTANT.test(p) ? 0 : 2);

/** Pick the files that matter most for a review, redact them, and stop at the size limit. */
export async function collect(
  ws: Workspace,
  limits: { file: number; total: number },
): Promise<Bundle> {
  const candidates = ws.files
    .filter((f) => (CODE.test(f) || CONFIG.test(f)) && !NOISE.test(f) && !isSecretFile(f))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const bundle: Bundle = { files: [], skipped: [], redactions: 0, chars: 0 };
  for (const path of candidates) {
    const raw = await ws.read(path);
    if (!raw?.trim()) continue;
    const { text, count } = redact(raw);
    if (text.length > limits.file || bundle.chars + text.length > limits.total) {
      bundle.skipped.push(path);
      continue;
    }
    bundle.files.push({ path, text });
    bundle.redactions += count;
    bundle.chars += text.length;
  }
  return bundle;
}
