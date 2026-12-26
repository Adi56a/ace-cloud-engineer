/** Shapes of real provider secrets. */
export interface SecretPattern {
  label: string;
  re: RegExp;
  /** Extra check for matches that are only sometimes secret (`after`: the text that follows). */
  accept?: (value: string, after: string) => boolean;
}

export const SECRET_PATTERNS: SecretPattern[] = [
  { label: 'AWS access key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  {
    label: 'GitHub token',
    re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}/g,
  },
  { label: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{32,}/g },
  { label: 'OpenAI-style API key', re: /\bsk-(?:proj-|svcacct-)?(?!ant-)[A-Za-z0-9_-]{32,}/g },
  { label: 'Stripe live secret key', re: /\b[rs]k_live_[0-9a-zA-Z]{20,}/g },
  { label: 'Supabase secret key', re: /\bsb_secret_[A-Za-z0-9_-]{20,}/g },
  {
    // The public "anon" key has the same shape, so the role inside decides.
    label: 'Supabase service-role key',
    re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}/g,
    accept: (value) => {
      const payload = Buffer.from(value.split('.')[1] ?? '', 'base64url').toString('utf8');
      // Every local Supabase install ships the same "supabase-demo" key.
      return /"role"\s*:\s*"service_role"/.test(payload) && !payload.includes('supabase-demo');
    },
  },
  { label: 'Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  {
    label: 'Private key',
    re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY-----/g,
    // Docs and libraries mention the header; a real key continues with its body.
    accept: (_value, after) => /^(?:\\[rn]|[\s"'`+,])*[A-Za-z0-9+/=]{40}/.test(after),
  },
  {
    label: 'Database URL with password',
    re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:'"`@/]+:[^\s@'"`/]{3,}@[^\s'"`]+/g,
    accept: (value) => !isPlaceholderPassword(/:\/\/[^:]*:([^@]*)@/.exec(value)?.[1] ?? ''),
  },
];

const isPlaceholderPassword = (p: string) =>
  /^[[{$<%(]|^[A-Z_-]+$|^(?:my|your|db|the|some|user|super)?[_-]?(?:password|passwd|pass|pwd|pw|secret|user|username|postgres|root|admin|test|dev)$/i.test(
    p,
  ) && !/^[A-Z]{12,}$/.test(p);

/** Sample values such as AKIA1234567890ABCDEF: random keys do not contain long runs. */
export function looksFake(value: string): boolean {
  let up = 1;
  let same = 1;
  for (let i = 1; i < value.length; i++) {
    const d = value.toLowerCase().charCodeAt(i) - value.toLowerCase().charCodeAt(i - 1);
    up = d === 1 ? up + 1 : 1;
    same = d === 0 ? same + 1 : 1;
    if (up >= 6 || same >= 6) return true;
  }
  return false;
}
