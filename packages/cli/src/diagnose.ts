import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { type DeployRecord, type Diagnosis, diagnose, type LogLine } from '@ace/ship';
import { toolPath } from './tools.js';

export interface DiagnoseFlags {
  name?: string | undefined;
  region?: string | undefined;
  since?: string | undefined;
  json?: boolean | undefined;
}

const run = promisify(execFile);
const out = (s = '') => process.stdout.write(`${s}\n`);

/** App name and region from the files `ace ship --write` generated. */
function shippedApp(dir: string): { name?: string; region?: string } {
  const main = join(dir, 'infra/app/main.tf');
  if (!existsSync(main)) return {};
  const tf = readFileSync(main, 'utf8');
  const name = tf.match(/app_name\s*=\s*"([^"]+)"/)?.[1];
  const region = tf.match(/region\s*=\s*"([a-z]{2}-[a-z]+-\d)"/)?.[1];
  return { ...(name ? { name } : {}), ...(region ? { region } : {}) };
}

function deployRecords(dir: string): DeployRecord[] {
  const d = join(dir, '.ace/deploys');
  if (!existsSync(d)) return [];
  return readdirSync(d)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => {
      try {
        return [JSON.parse(readFileSync(join(d, f), 'utf8')) as DeployRecord];
      } catch {
        return [];
      }
    });
}

/** Reads recent Lambda logs with the AWS CLI (the user's own login; read-only, free API). */
async function fetchLogs(app: string, region: string, sinceMs: number): Promise<LogLine[]> {
  const lines: LogLine[] = [];
  let token: string | undefined;
  for (let page = 0; page < 20; page++) {
    const args = [
      'logs',
      'filter-log-events',
      '--log-group-name',
      `/aws/lambda/ace-${app}`,
      '--start-time',
      String(sinceMs),
      '--region',
      region,
      '--output',
      'json',
      '--max-items',
      '1000',
      ...(token ? ['--starting-token', token] : []),
    ];
    const { stdout } = await run(toolPath('aws'), args, { maxBuffer: 64 << 20 });
    const res = JSON.parse(stdout) as {
      events?: { timestamp: number; message: string }[];
      NextToken?: string;
    };
    for (const e of res.events ?? []) lines.push({ at: e.timestamp, message: e.message });
    token = res.NextToken;
    if (!token) break;
  }
  return lines;
}

const when = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);

export function renderDiagnoses(app: string, hours: number, n: number, found: Diagnosis[]): string {
  const L = [`ACE diagnose: ${app}, last ${hours}h (${n} log lines read)`, ''];
  if (!found.length) {
    L.push('No known failure patterns found. If users still see problems, check the alert emails');
    L.push('and run with a longer --since.');
    return L.join('\n');
  }
  for (const d of found) {
    L.push(
      `[${d.severity.toUpperCase()}] ${d.title}  (${d.count}x, ${when(d.firstAt)} → ${when(d.lastAt)} UTC)`,
    );
    L.push(`  Cause: ${d.cause}`);
    L.push(`  Fix:   ${d.fix}`);
    if (d.likelyDeploy)
      L.push(
        `  Started around the deploy of ${d.likelyDeploy.image ?? '?'} at ${d.likelyDeploy.at}` +
          (d.likelyDeploy.health === 'failure' ? ' (health check failed; ACE rolled it back)' : ''),
      );
    L.push(`  Log:   ${d.example}`);
    L.push('');
  }
  return L.join('\n');
}

export async function cmdDiagnose(path: string, flags: DiagnoseFlags): Promise<number> {
  const dir = resolve(path);
  const shipped = shippedApp(dir);
  const app = flags.name ?? shipped.name;
  if (!app) {
    process.stderr.write(
      'ace diagnose: no app name. Run it in a repo set up with `ace ship --write`, or pass --name.\n',
    );
    return 2;
  }
  const region = flags.region ?? shipped.region ?? 'us-east-1';
  const hours = Number(flags.since ?? '24');
  if (!(hours > 0 && hours <= 24 * 14)) {
    process.stderr.write('ace diagnose: --since must be between 1 and 336 hours.\n');
    return 2;
  }
  let lines: LogLine[];
  try {
    lines = await fetchLogs(app, region, Date.now() - hours * 3_600_000);
  } catch (e) {
    const msg = String((e as { stderr?: string }).stderr || (e as Error).message);
    if (/ResourceNotFoundException/.test(msg)) {
      out(`No logs for ace-${app} in ${region} yet (the app has not run, or it was deleted).`);
      return 0;
    }
    process.stderr.write(
      `ace diagnose: could not read logs with the AWS CLI. Sign in first (aws login).\n${msg.trim()}\n`,
    );
    return 1;
  }
  const found = diagnose(lines, deployRecords(dir));
  out(
    flags.json
      ? JSON.stringify({ app, region, hours, lines: lines.length, findings: found }, null, 2)
      : renderDiagnoses(app, hours, lines.length, found),
  );
  return found.some((d) => d.severity === 'critical') ? 3 : 0;
}
