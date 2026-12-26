import { asRecord } from '../detect.js';
import { type LockedPackage, lockedPackages } from '../lockfiles.js';
import { lineAt } from '../source.js';
import type { RawFinding, Rule } from './types.js';

const API = 'https://api.osv.dev/v1';
const BATCH = 500;

interface Vulnerability {
  id: string;
  summary?: string;
  withdrawn?: string;
  database_specific?: { severity?: string };
  affected?: {
    package?: { name?: string; ecosystem?: string };
    ranges?: { events?: { introduced?: string; fixed?: string }[] }[];
  }[];
}

export const vulnerableDependency: Rule = {
  id: 'ACE-SEC-008',
  pillar: 'security',
  severity: 'high',
  title: 'Package with a known serious security hole',
  why: 'This version of a package your app uses has a published security hole. Attackers scan the internet for apps that still run such versions.',
  howToFix:
    'Update the package to the fixed version and test your app. If another package brings it in, update that one, or run "npm audit fix" (pnpm: "pnpm audit --fix").',
  fix: 'guided',
  online: true,
  async check({ ws, app, online }) {
    if (!online) return [];
    const direct = new Set(app.services.flatMap((s) => Object.keys(asRecord(s.pkg?.dependencies))));
    // Packages the app asks for itself come first: those are the ones the user can update.
    const packages = (await lockedPackages(ws)).sort(
      (a, b) => Number(direct.has(b.name)) - Number(direct.has(a.name)),
    );
    const ids = await findIds(packages);
    const details = new Map<string, Vulnerability>();
    await inParallel([...new Set(ids.flat())], 12, async (id) => {
      details.set(id, (await request(`/vulns/${encodeURIComponent(id)}`)) as Vulnerability);
    });

    const out: RawFinding[] = [];
    for (const [i, pkg] of packages.entries()) {
      const serious = (ids[i] ?? [])
        .map((id) => details.get(id))
        .filter((v): v is Vulnerability => v !== undefined && !v.withdrawn && isSerious(v));
      if (serious.length === 0) continue;
      const malicious = serious.some((v) => v.id.startsWith('MAL-'));
      const fixed = fixedVersion(pkg, serious);
      const text = (await ws.read(pkg.file)) ?? '';
      out.push({
        message: malicious
          ? `${pkg.name} ${pkg.version} is known malware. Remove it and change every secret this computer or server could read.`
          : `${pkg.name} ${pkg.version} has ${serious.length} known serious security hole(s).${fixed ? ` Fixed in ${fixed}.` : ' No fixed version is listed.'}`,
        file: pkg.file,
        line: lineAt(text, pkg.at),
        evidence: serious
          .map((v) => v.id)
          .slice(0, 5)
          .join(', '),
        // Most holes in packages need special conditions, so only malware blocks a launch.
        severity: malicious ? 'critical' : 'high',
      });
    }
    return out;
  },
};

const isSerious = (v: Vulnerability) =>
  v.id.startsWith('MAL-') || /^(CRITICAL|HIGH)$/.test(v.database_specific?.severity ?? '');

/** Only package names and versions are sent. */
async function findIds(packages: readonly LockedPackage[]): Promise<string[][]> {
  const out: string[][] = [];
  for (let i = 0; i < packages.length; i += BATCH) {
    const chunk = packages.slice(i, i + BATCH);
    const res = (await request('/querybatch', {
      queries: chunk.map((p) => ({
        package: { name: p.name, ecosystem: p.ecosystem },
        version: p.version,
      })),
    })) as { results?: { vulns?: { id: string }[] }[] };
    for (let j = 0; j < chunk.length; j++)
      out.push((res.results?.[j]?.vulns ?? []).map((v) => v.id));
  }
  return out;
}

async function request(path: string, body?: unknown): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${API}${path}`, {
        method: body ? 'POST' : 'GET',
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`osv.dev answered ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
}

async function inParallel<T>(items: T[], limit: number, run: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item);
    }),
  );
}

/** The lowest version that closes every listed hole, or null when one has no fix. */
function fixedVersion(pkg: LockedPackage, vulns: Vulnerability[]): string | null {
  let best: string | null = null;
  for (const v of vulns) {
    let fix: string | null = null;
    for (const a of v.affected ?? []) {
      if (a.package?.name?.toLowerCase() !== pkg.name.toLowerCase()) continue;
      for (const r of a.ranges ?? []) {
        let from: string | undefined;
        for (const e of r.events ?? []) {
          if (e.introduced !== undefined) from = e.introduced;
          else if (e.fixed && from !== undefined) {
            if (
              compareVersions(from, pkg.version) <= 0 &&
              compareVersions(pkg.version, e.fixed) < 0
            )
              fix = e.fixed;
          }
        }
      }
    }
    if (!fix) return null;
    if (!best || compareVersions(fix, best) > 0) best = fix;
  }
  return best;
}

/** Compares dotted versions; a pre-release (1.0.0-rc.1) comes before its release. */
export function compareVersions(a: string, b: string): number {
  const split = (v: string): [number[], string] => {
    const m = /^v?([\d.]+)(.*)$/.exec(v.split('+')[0] ?? '');
    return [(m?.[1] ?? '0').split('.').map(Number), m?.[2] ?? ''];
  };
  const [x, preX] = split(a);
  const [y, preY] = split(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  if (preX === preY) return 0;
  if (!preX) return 1;
  if (!preY) return -1;
  return preX.localeCompare(preY, 'en', { numeric: true });
}
