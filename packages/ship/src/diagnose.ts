/**
 * Incident diagnosis from the app's own logs (Stage 4 "Watch", local and $0: no ACE server).
 * Pure: takes log lines and deploy records, returns findings. The CLI fetches the logs.
 */

export interface LogLine {
  /** Milliseconds since the epoch. */
  at: number;
  message: string;
}

export interface DeployRecord {
  at: string;
  image?: string;
  previousImage?: string;
  health?: string;
  status?: string;
}

export interface Diagnosis {
  id: string;
  title: string;
  cause: string;
  fix: string;
  severity: 'critical' | 'high' | 'medium';
  count: number;
  firstAt: number;
  lastAt: number;
  example: string;
  /** The deploy that went out shortly before the first occurrence, if any. */
  likelyDeploy?: DeployRecord | undefined;
}

interface Rule {
  id: string;
  title: string;
  severity: Diagnosis['severity'];
  test: RegExp;
  cause: (m: RegExpMatchArray, lastError?: string) => string;
  fix: (m: RegExpMatchArray) => string;
}

const RULES: Rule[] = [
  {
    // Written by the Lambda Web Adapter, not by the app: it could not reach the app's process.
    // Must come before the database rule, because it also says "Connection refused".
    id: 'app-stopped',
    title: 'The app stopped while visitors were using it',
    severity: 'critical',
    test: /Lambda runtime invoke\{.*(?:IncompleteMessage|ConnectionRefused|ConnectionReset)/,
    cause: (_m, lastError) =>
      lastError
        ? `An error that nothing handled ended the whole app: ${lastError}`
        : 'The app process ended, so requests got an error page until AWS started it again.',
    fix: () =>
      'Find the file and line named above (or the last error in the log) and handle that error with try/catch, so one bad request cannot stop the app for everyone.',
  },
  {
    id: 'missing-module',
    title: 'A package is missing from the deployed app',
    severity: 'critical',
    test: /Cannot find (?:module|package) '([^']+)'|ModuleNotFoundError: No module named '([^']+)'/,
    cause: (m) => `The code imports "${m[1] ?? m[2]}", but it is not installed in the image.`,
    fix: (m) =>
      `Add "${m[1] ?? m[2]}" to dependencies (not devDependencies) in package.json or requirements.txt, commit the lockfile, and push.`,
  },
  {
    id: 'missing-env',
    title: 'A required setting (environment variable) is missing',
    severity: 'critical',
    // Case matters: only UPPER_CASE names are settings (KeyError: 'name' is an ordinary code bug).
    test: /(?:[Ee]nvironment [Vv]ariable|[Ee]nv var(?:iable)?|[Cc]onfig(?:uration)?)\W+["'`]?([A-Z][A-Z0-9_]{2,})["'`]?\W+(?:is )?(?:missing|not set|required|undefined)|KeyError: '([A-Z][A-Z0-9_]{2,})'|[Mm]issing (?:required )?(?:env(?:ironment)? variable|secret)s?:? ["'`]?([A-Z][A-Z0-9_]{2,})/,
    cause: (m) => `The app needs ${m[1] ?? m[2] ?? m[3]}, but it was not set in AWS.`,
    fix: (m) =>
      `Add ${m[1] ?? m[2] ?? m[3]} to .env.example (so ACE knows about it), store its value in SSM Parameter Store under /ace/<app>/, then redeploy.`,
  },
  {
    id: 'timeout',
    title: 'Requests are timing out',
    severity: 'high',
    test: /Task timed out after ([\d.]+) seconds/,
    cause: (m) => `A request ran longer than the ${m[1]}s Lambda limit.`,
    fix: () =>
      'Find the slow call (database, external API) and add a timeout to it; if the work is genuinely long, raise "timeout" in infra/app/main.tf (max 900s) or move it to a background job.',
  },
  {
    id: 'out-of-memory',
    title: 'The app ran out of memory',
    severity: 'high',
    test: /Runtime exited with error: signal: killed|JavaScript heap out of memory|MemoryError|Memory Size: (\d+) MB\s+Max Memory Used: \1 MB/,
    cause: () => 'The function used all of its memory and was killed.',
    fix: () =>
      'Look for large in-memory work (big files, unbounded arrays); otherwise raise "memory" in infra/app/main.tf (1024 MB is the starter default; more memory costs more per request).',
  },
  {
    id: 'database-unreachable',
    title: 'The app cannot reach its database or an outside service',
    severity: 'critical',
    test: /(ECONNREFUSED|ENOTFOUND|ETIMEDOUT|getaddrinfo [A-Z]+|Connection refused|could not connect to server)\s*([^\s]*)/,
    cause: (m) => `A network call failed (${m[1]}${m[2] ? ` ${m[2]}` : ''}).`,
    fix: () =>
      'Check that the database or API URL secret is correct and that the service allows connections from AWS Lambda (public endpoint, allowed IPs).',
  },
  {
    id: 'aws-permission',
    title: 'The app is not allowed to use an AWS service',
    severity: 'high',
    test: /AccessDenied(?:Exception)?(?:.*?not authorized to perform:?\s*([\w:]+))?|not authorized to perform:?\s*([\w:]+)/,
    cause: (m) => `AWS refused a call${(m[1] ?? m[2]) ? ` (${m[1] ?? m[2]})` : ''}.`,
    fix: () =>
      "The app's role only has what ACE planned (logs, and its own DynamoDB table). If the app needs another AWS service, add it to infra/app/main.tf in a reviewed pull request.",
  },
  {
    id: 'crash-on-start',
    title: 'The app crashes when it starts',
    severity: 'critical',
    test: /Runtime exited with error: exit status (\d+)|Runtime\.ExitError|INIT_REPORT.*Status: error|Error: listen EADDRINUSE/,
    cause: (m) =>
      m[1]
        ? `The process exited with code ${m[1]} before serving requests.`
        : 'The process stopped before serving requests.',
    fix: () =>
      'Run the app locally with the same settings (`npm start` with the values from .env.example) and read the first error it prints; ACE has already rolled back to the last working version if the health check failed.',
  },
  {
    id: 'unhandled-error',
    title: 'The app throws unhandled errors',
    severity: 'medium',
    test: /(Uncaught|Unhandled)\s*(?:Promise\s*)?(?:Rejection|Exception)?:?\s*(\w*Error[^\n]{0,120})|Traceback \(most recent call last\)/,
    cause: (m) => (m[2] ? `Unhandled ${m[2].trim()}.` : 'An exception reached the top of the app.'),
    fix: () =>
      'Open the example line below, find the file and line in the stack trace, and handle that error.',
  },
];

const SYMPTOMS = new Set(['crash-on-start', 'app-stopped']);

/** Groups log lines by known failure patterns; the most severe come first. */
export function diagnose(lines: LogLine[], deploys: DeployRecord[] = []): Diagnosis[] {
  const found = new Map<string, Diagnosis>();
  const sorted = [...lines].sort((a, b) => a.at - b.at);
  let lastError: { at: number; text: string; place?: string } | undefined;
  for (const line of sorted) {
    const text = line.message.trim();
    if (/^(?:Uncaught )?[\w.]*(?:Error|Exception)(?: \[\w+\])?: \S/.test(text))
      lastError = { at: line.at, text: text.split('\n')[0]?.slice(0, 200) ?? '' };
    if (lastError && !lastError.place && !text.includes('node_modules')) {
      const place = /\bat .*?\/app\/([^\s):]+:\d+)/.exec(text)?.[1];
      if (place) lastError.place = place;
    }
    for (const rule of RULES) {
      const m = line.message.match(rule.test);
      if (!m) continue;
      const d = found.get(rule.id);
      if (d) {
        d.count++;
        d.lastAt = line.at;
      } else {
        found.set(rule.id, {
          id: rule.id,
          title: rule.title,
          cause: rule.cause(
            m,
            lastError && line.at - lastError.at < 60_000
              ? `${lastError.text}${lastError.place ? ` (${lastError.place})` : ''}`
              : undefined,
          ),
          fix: rule.fix(m),
          severity: rule.severity,
          count: 1,
          firstAt: line.at,
          lastAt: line.at,
          example: line.message.trim().slice(0, 300),
        });
      }
      break; // one rule per line: the first (most specific) wins
    }
  }
  const rank = { critical: 0, high: 1, medium: 2 };
  const result = [...found.values()].sort(
    (a, b) =>
      rank[a.severity] - rank[b.severity] ||
      // A crash is a symptom: show a known cause (missing package, setting...) before it.
      Number(SYMPTOMS.has(a.id)) - Number(SYMPTOMS.has(b.id)) ||
      b.count - a.count,
  );
  for (const d of result) d.likelyDeploy = deployBefore(d.firstAt, deploys);
  return result;
}

/**
 * The deploy closest to when a failure first appeared. Records are written when a deploy
 * finishes (after its health check and any rollback), so a failure caused by a deploy can come
 * up to ~15 minutes before its record, or up to 30 minutes after it.
 */
function deployBefore(at: number, deploys: DeployRecord[]): DeployRecord | undefined {
  let best: DeployRecord | undefined;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const d of deploys) {
    const t = Date.parse(d.at);
    if (Number.isNaN(t) || t - at > 15 * 60_000 || at - t > 30 * 60_000) continue;
    const gap = Math.abs(at - t);
    if (gap < bestGap) [best, bestGap] = [d, gap];
  }
  return best;
}
