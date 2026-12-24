import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export type Tool = 'aws' | 'tofu' | 'gh';

const WINDOWS_PATHS: Record<Tool, string[]> = {
  aws: [
    join(process.env.LOCALAPPDATA ?? '', 'Programs/Amazon/AWSCLIV2/aws.exe'),
    'C:/Program Files/Amazon/AWSCLIV2/aws.exe',
  ],
  tofu: ['C:/Program Files/OpenTofu/tofu.exe'],
  gh: ['C:/Program Files/GitHub CLI/gh.exe'],
};
const OVERRIDE: Record<Tool, string> = { aws: 'ACE_AWS_CLI', tofu: 'ACE_TOFU', gh: 'ACE_GH' };

/** The command for a tool: an override, a usual Windows install folder, or the name on PATH. */
export function toolPath(tool: Tool): string {
  const override = process.env[OVERRIDE[tool]];
  if (override) return override;
  if (process.platform === 'win32') {
    const found = WINDOWS_PATHS[tool].find((p) => existsSync(p));
    if (found) return found;
  }
  return tool;
}

export interface ToolResult {
  ok: boolean;
  missing: boolean;
  stdout: string;
  stderr: string;
}

/** Runs a tool with an argument array (never through a shell). */
export function runTool(
  tool: Tool,
  args: readonly string[],
  opts: { cwd?: string; env?: Record<string, string> } = {},
): Promise<ToolResult> {
  return new Promise((resolve) => {
    execFile(
      toolPath(tool),
      args,
      {
        cwd: opts.cwd,
        env: { ...process.env, ...opts.env },
        windowsHide: true,
        maxBuffer: 64 << 20,
      },
      (err, stdout, stderr) =>
        resolve({
          ok: !err,
          missing: (err as NodeJS.ErrnoException | null)?.code === 'ENOENT',
          stdout,
          stderr,
        }),
    );
  });
}

/** A problem to show the user as is, without a stack trace. */
export class ToolError extends Error {}

const INSTALL: Record<Tool, string> = {
  aws: 'Get the AWS CLI: https://aws.amazon.com/cli/',
  tofu: 'Get OpenTofu: https://opentofu.org/docs/intro/install/',
  gh: 'Get the GitHub CLI: https://cli.github.com/',
};

/** Runs a tool and returns its output; throws a ToolError starting with `what` when it fails. */
export async function must(
  tool: Tool,
  args: readonly string[],
  what: string,
  opts?: Parameters<typeof runTool>[2],
): Promise<string> {
  const r = await runTool(tool, args, opts);
  if (r.missing) throw new ToolError(`"${tool}" is not installed. ${INSTALL[tool]}`);
  if (!r.ok) throw new ToolError(`${what}\n${(r.stderr || r.stdout).trim().slice(-1500)}`);
  return r.stdout.trim();
}

/** OpenTofu cannot read `aws login` sessions: hand it short-lived credentials, in memory only. */
export async function awsEnv(): Promise<Record<string, string>> {
  const cred = JSON.parse(
    await must(
      'aws',
      ['configure', 'export-credentials', '--format', 'process'],
      'Could not read your AWS login. Sign in first: aws login',
    ),
  ) as { AccessKeyId: string; SecretAccessKey: string; SessionToken?: string };
  return {
    AWS_ACCESS_KEY_ID: cred.AccessKeyId,
    AWS_SECRET_ACCESS_KEY: cred.SecretAccessKey,
    ...(cred.SessionToken ? { AWS_SESSION_TOKEN: cred.SessionToken } : {}),
    TF_IN_AUTOMATION: '1',
  };
}
