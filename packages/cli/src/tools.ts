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
