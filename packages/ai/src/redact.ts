import { SECRET_PATTERNS } from '@ace/engine';

const MARK = '[REDACTED]';

/** Formats the rules engine does not report but that must still never reach an AI. */
const EXTRA: RegExp[] = [
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bwhsec_[A-Za-z0-9+/=]{16,}/g,
  /\b[rs]k_test_[0-9a-zA-Z]{16,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/g,
];
const KEY_BLOCK =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
/** password: "…", API_KEY = '…', "client_secret": "…" */
const ASSIGNED =
  /((?:secret|passwd|password|passphrase|token|api[_-]?key|access[_-]?key|private[_-]?key|credential)[\w-]*["']?\s*(?::\s*\w+\s*)?[:=]\s*)(["'`])([^"'`\n]{6,})\2/gi;
/** user:password@host in any URL. */
const URL_LOGIN = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/'"`@]*:)([^\s@'"`/]+)(@)/gi;

/** Replace secret values. Line breaks are kept, so line numbers still match the real file. */
export function redact(text: string): { text: string; count: number } {
  let count = 0;
  const hide = (m: string) => {
    count++;
    return MARK + '\n'.repeat(m.split('\n').length - 1);
  };
  let out = text.replace(KEY_BLOCK, hide);
  out = out.replace(URL_LOGIN, (m, a: string, value: string, b: string) =>
    value.startsWith('${') ? m : `${a}${hide(value)}${b}`,
  );
  for (const re of [...SECRET_PATTERNS.map((p) => p.re), ...EXTRA]) {
    out = out.replace(new RegExp(re.source, re.flags), (m) => (m.includes(MARK) ? m : hide(m)));
  }
  out = out.replace(ASSIGNED, (m, name: string, q: string, value: string) =>
    value.includes(MARK) || value.startsWith('${') ? m : `${name}${q}${hide(value)}${q}`,
  );
  return { text: out, count };
}
