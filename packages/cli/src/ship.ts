import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { type DetectedApp, detectApp, loadWorkspace } from '@ace/engine';
import { sha256 } from '@ace/safety';
import { bundleShip, planShip, type ShipPlan } from '@ace/ship';
import { originRepository } from './git.js';
import { runApproved } from './safety.js';
import { runTool } from './tools.js';

export interface ShipFlags {
  write?: boolean | undefined;
  repo?: string | undefined;
  region?: string | undefined;
  name?: string | undefined;
  json?: boolean | undefined;
}

const out = (s = '') => process.stdout.write(`${s}\n`);
const usd = (n: number) => `$${n.toFixed(2)}`;

export function renderPlan(plan: ShipPlan): string {
  const L: string[] = [];
  L.push(`ACE Ship plan: ${plan.appName} → AWS ${plan.region} (${plan.tier} tier)`);
  L.push(
    plan.service.stack === 'vite-static'
      ? `Service: ${plan.service.name} (static site, built into ${plan.service.staticDir ?? 'dist'}/; served by CloudFront)`
      : `Service: ${plan.service.name} (${plan.service.stack}) port ${plan.service.port}, health ${plan.service.health}`,
  );
  L.push('');
  L.push('What will be created in YOUR AWS account:');
  for (const r of plan.resources) {
    const cost =
      r.monthlyUsd.min === r.monthlyUsd.max
        ? usd(r.monthlyUsd.min)
        : `${usd(r.monthlyUsd.min)}–${usd(r.monthlyUsd.max)}`;
    L.push(
      `  ${r.keepsRunning ? 'RUNS 24/7' : 'idle = $0'}  ${r.aws.padEnd(16)} ${cost.padStart(14)}/mo  ${r.name}`,
    );
    if (r.note) L.push(`               ${r.note}`);
  }
  L.push(
    `  Estimated total: ${usd(plan.monthly.min)}–${usd(plan.monthly.max)} per month (estimate; your AWS bill is the source of truth)`,
  );
  L.push('  Delete the app any time: ace destroy');
  for (const w of plan.warnings) L.push(`  ! ${w}`);
  for (const b of plan.blockers) L.push(`  x ${b}`);
  if (plan.secrets.length) {
    L.push('');
    L.push(
      `Secrets to create yourself in AWS Parameter Store (free; ACE never sees the values): ${plan.secrets.join(', ')}`,
    );
  }
  L.push(`\nPlan hash: ${plan.planHash}`);
  return L.join('\n');
}

export interface PlannedShip {
  root: string;
  app: DetectedApp;
  plan: ShipPlan;
}

export async function makePlan(
  path: string,
  flags: Pick<ShipFlags, 'name' | 'region'> = {},
): Promise<PlannedShip> {
  const root = resolve(path);
  const app = await detectApp(await loadWorkspace(root));
  return { root, app, plan: planShip(app, { appName: flags.name, region: flags.region }) };
}

/** Adds the deployment files to the project. Existing files are never overwritten. */
export async function writeBundle(
  { root, app, plan }: PlannedShip,
  repo: string,
  how: string,
): Promise<{ written: string[]; kept: string[] }> {
  if (plan.blockers.length) throw new Error(plan.blockers.join(' '));
  const svc = app.services.find((s) => s.name === plan.service.name);
  const ids = await githubIds(repo);
  const patches = bundleShip(plan, {
    githubRepository: repo,
    packageManager: svc?.service.packageManager,
    githubOwnerId: ids?.owner,
    githubRepositoryId: ids?.repo,
  });
  const fresh = patches.filter((p) => !existsSync(join(root, p.path)));
  const kept = patches.filter((p) => !fresh.includes(p)).map((p) => p.path);
  const written = await runApproved(
    {
      type: 'ship.bundle',
      environment: 'local',
      target: root,
      params: { files: Math.max(1, fresh.length) },
      planHash: sha256(fresh.map((p) => `${p.path}\n${p.after}`).join('\n')),
      reason: `${how} (plan ${plan.planHash.slice(0, 12)})`,
    },
    async () => {
      for (const p of fresh) {
        const file = resolve(root, p.path);
        if (!file.startsWith(root)) throw new Error(`Unsafe path ${p.path}`);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, p.after, { encoding: 'utf8', flag: 'wx' });
      }
      return fresh.map((p) => p.path);
    },
  );
  return { written, kept };
}

/** `ace ship [path]`: plan + cost table; `--write` adds Dockerfile, infra/ and the deploy workflow to the repo. */
export async function cmdShip(path: string, flags: ShipFlags): Promise<number> {
  const planned = await makePlan(path, flags);
  const { root, plan } = planned;
  if (flags.json) {
    out(JSON.stringify(plan, null, 2));
    return plan.blockers.length ? 1 : 0;
  }
  out(renderPlan(plan));
  if (plan.blockers.length) return 1;
  if (!flags.write) {
    out('\nNothing was written and nothing was created in AWS.');
    out(
      `Next: ace ship --write   (adds ${plan.service.stack === 'vite-static' ? '' : 'Dockerfile, '}infra/ and .github/workflows/ace-deploy.yml to this repo)`,
    );
    return 0;
  }

  const repo = flags.repo ?? (await originRepository(root));
  if (!repo) {
    process.stderr.write('Could not find the GitHub repository. Pass --repo owner/name.\n');
    return 2;
  }
  const { written, kept } = await writeBundle(planned, repo, 'ace ship --write');
  out(`\nWrote: ${written.join(', ') || 'nothing new'}`);
  if (kept.length) out(`Kept your existing: ${kept.join(', ')}`);
  out(`
Still nothing exists in AWS. To go live (you run these, with your own AWS login):
  1. ace connect          (shows the one-time AWS and GitHub setup; ~$0, storage and IAM only)
  2. ace connect --yes    (does it)
  3. Commit and push to main. The workflow builds, deploys, checks health and rolls back on failure.
     ${plan.service.stack === 'vite-static' ? 'The site costs $0 while idle (CloudFront free tier);' : 'Lambda costs $0 while idle;'} you pay only beyond the free tier. Remove: ace destroy`);
  return 0;
}

/** Public GitHub IDs of a repository (no login needed for public repos). Undefined if unavailable. */
async function githubIds(repo: string): Promise<{ owner: number; repo: number } | undefined> {
  // Private repositories need a login: use the GitHub CLI's when it is signed in.
  const token =
    process.env.GITHUB_TOKEN || (await runTool('gh', ['auth', 'token'])).stdout.trim() || undefined;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'ace-cli',
        // Optional: avoids the 60-requests-per-hour limit for anonymous calls (e.g. on shared CI runners).
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { id?: number; owner?: { id?: number } };
    return data.id && data.owner?.id ? { owner: data.owner.id, repo: data.id } : undefined;
  } catch {
    return undefined;
  }
}
