import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ShipPlan } from '@ace/ship';
import { connect } from './connect.js';
import { originRepository } from './git.js';
import { makePlan, writeBundle } from './ship.js';
import { runTool, type Tool } from './tools.js';

/** The deploy steps of the app. They use the same code as `ace ship`, `ace connect` and `ace diagnose`. */
export interface ShipView {
  plan: ShipPlan;
  repo: string | null;
  tools: Record<Tool, 'ready' | 'signed-out' | 'missing'>;
  /** Deployment files are in the project. */
  written: boolean;
  /** The one-time AWS and GitHub setup was done from this computer. */
  connected: boolean;
}

const LOGIN: Record<Tool, string[]> = {
  aws: ['sts', 'get-caller-identity'],
  gh: ['auth', 'status', '--hostname', 'github.com'],
  tofu: ['version'],
};

async function toolState(tool: Tool): Promise<'ready' | 'signed-out' | 'missing'> {
  const r = await runTool(tool, LOGIN[tool]);
  return r.missing ? 'missing' : r.ok ? 'ready' : 'signed-out';
}

export async function shipView(path: string): Promise<ShipView> {
  const root = resolve(path);
  const [{ plan }, repo, aws, gh, tofu] = await Promise.all([
    makePlan(root),
    originRepository(root),
    toolState('aws'),
    toolState('gh'),
    toolState('tofu'),
  ]);
  return {
    plan,
    repo: repo ?? null,
    tools: { aws, gh, tofu },
    written:
      existsSync(join(root, 'infra/bootstrap/main.tf')) &&
      existsSync(join(root, '.github/workflows/ace-deploy.yml')),
    connected: existsSync(join(root, 'infra/bootstrap/terraform.tfvars')),
  };
}

export async function shipWrite(
  path: string,
  body: Record<string, unknown>,
): Promise<{ written: string[]; kept: string[] }> {
  const planned = await makePlan(path);
  if (planned.plan.planHash !== body.planHash)
    throw new Error('Your app changed since this plan was made. Look at the new plan first.');
  const repo = await originRepository(planned.root);
  if (!repo) throw new Error('This project is not connected to a GitHub repository yet.');
  return writeBundle(planned, repo, 'Confirmed in the ACE app');
}

/** Without `digest` it only shows the changes; with the digest of what was shown it makes them. */
export async function shipConnect(
  path: string,
  body: Record<string, unknown>,
): Promise<{ digest: string; connected: boolean; output: string }> {
  const lines: string[] = [];
  const seen = typeof body.digest === 'string' ? body.digest : undefined;
  const result = await connect(resolve(path), {
    yes: seen !== undefined,
    seen,
    say: (l = '') => lines.push(l),
  });
  const output = lines
    .filter((l) => !/ace connect --yes|^Preparing/.test(l))
    .join('\n')
    .trim();
  return { ...result, output };
}
