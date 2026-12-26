import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sha256 } from '@ace/safety';
import { runApproved } from './safety.js';
import { awsEnv, must, runTool, ToolError } from './tools.js';

export interface ConnectFlags {
  yes?: boolean | undefined;
}

const OIDC_HOST = 'token.actions.githubusercontent.com';
const OIDC_ADDRESS = 'module.bootstrap.aws_iam_openid_connect_provider.github[0]';
const PLAN_FILE = 'ace-connect.tfplan';

type Say = (line?: string) => void;
const print: Say = (s = '') => void process.stdout.write(`${s}\n`);

export interface PlannedChange {
  address: string;
  type: string;
  actions: string[];
}

/** Real changes in `tofu show -json <plan>` (reads and no-ops left out). */
export function plannedChanges(planJson: string): PlannedChange[] {
  const plan = JSON.parse(planJson) as {
    resource_changes?: { address: string; type: string; change: { actions: string[] } }[];
  };
  return (plan.resource_changes ?? [])
    .map((r) => ({ address: r.address, type: r.type, actions: r.change.actions }))
    .filter((r) => !r.actions.every((a) => a === 'no-op' || a === 'read'));
}

/**
 * AWS allows one GitHub sign-in provider per account, shared by every app. Create it only when the
 * account has none, or keep managing it when this app's own state still does.
 */
export function shouldCreateProvider(state: string[], accountProviders: string[]): boolean {
  if (state.includes(OIDC_ADDRESS)) return true;
  return !accountProviders.some((arn) => arn.endsWith(`oidc-provider/${OIDC_HOST}`));
}

/**
 * `ace connect`: sets up the AWS side once (role, registry, state bucket) and tells the GitHub
 * repository about it. Shows what it will do; does it only with --yes.
 */
export async function cmdConnect(path: string, flags: ConnectFlags): Promise<number> {
  try {
    await connect(resolve(path), { yes: flags.yes === true });
    return 0;
  } catch (e) {
    if (!(e instanceof ToolError)) throw e;
    process.stderr.write(`ace connect: ${e.message}\n`);
    return 1;
  }
}

export interface ConnectOptions {
  yes: boolean;
  /** Digest of the changes the person saw; a different plan is refused. */
  seen?: string | undefined;
  say?: Say | undefined;
}

export async function connect(
  root: string,
  { yes, seen, say: out = print }: ConnectOptions,
): Promise<{ digest: string; connected: boolean }> {
  const dir = join(root, 'infra/bootstrap');
  const mainFile = join(dir, 'main.tf');
  if (!existsSync(mainFile))
    throw new ToolError('no infra/bootstrap here. Run `ace ship --write` first.');
  const tf = await readFile(mainFile, 'utf8');
  const repo = tf.match(/github_repository\s*=\s*"([^"]+)"/)?.[1];
  if (!repo) throw new ToolError('infra/bootstrap/main.tf has no github_repository.');
  if (!/variable "create_oidc_provider"/.test(tf))
    throw new ToolError(
      'infra/bootstrap/main.tf is from an older ACE. Delete it and run `ace ship --write` again.',
    );
  const isStatic = existsSync(join(root, 'infra/modules/aws-static'));

  // Check both logins before anything is created.
  const identity = JSON.parse(
    await must(
      'aws',
      ['sts', 'get-caller-identity', '--output', 'json'],
      'Sign in first: aws login',
    ),
  ) as { Account: string; Arn: string };
  await must('gh', ['auth', 'status', '--hostname', 'github.com'], 'Sign in first: gh auth login');
  await must('gh', ['repo', 'view', repo, '--json', 'name'], `Cannot open ${repo} on GitHub.`);

  const opts = { cwd: dir, env: await awsEnv() };

  out('Preparing (nothing is created yet)...');
  await must('tofu', ['init', '-input=false', '-no-color'], 'OpenTofu setup failed.', opts);
  const listed = await runTool('tofu', ['state', 'list'], opts); // fails when there is no state yet
  const state = listed.ok ? listed.stdout.split(/\r?\n/).filter(Boolean) : [];
  const providers = JSON.parse(
    await must(
      'aws',
      ['iam', 'list-open-id-connect-providers', '--output', 'json'],
      'Could not list GitHub sign-in providers.',
    ),
  ) as { OpenIDConnectProviderList: { Arn: string }[] };
  const create = shouldCreateProvider(
    state,
    providers.OpenIDConnectProviderList.map((p) => p.Arn),
  );

  try {
    await must(
      'tofu',
      [
        'plan',
        '-input=false',
        '-no-color',
        `-var=create_oidc_provider=${create}`,
        `-out=${PLAN_FILE}`,
      ],
      'Planning failed.',
      opts,
    );
    const changes = plannedChanges(
      await must('tofu', ['show', '-json', PLAN_FILE], 'Could not read the plan.', opts),
    );

    const digest = sha256(JSON.stringify([identity.Account, repo, changes]));
    if (seen !== undefined && seen !== digest)
      throw new ToolError('The planned changes are different now. Look at them again first.');

    out(`\nAWS account ${identity.Account}, GitHub repository ${repo}`);
    if (identity.Arn.endsWith(':root'))
      out(
        'Note: you are signed in as the AWS root user. An IAM admin user is safer for daily use.',
      );
    out(
      changes.length
        ? '\nWill change in AWS (IAM and storage only, about $0/month):'
        : '\nAWS is already set up.',
    );
    for (const c of changes) out(`  ${c.actions.join('+').padEnd(7)} ${c.address}`);
    const names = ['ACE_ROLE_ARN', 'ACE_STATE_BUCKET', ...(isStatic ? [] : ['ACE_ECR_URL'])];
    out(`Will set in GitHub: ${names.join(', ')} (repository variables, not secrets)`);

    if (changes.some((c) => c.actions.includes('delete')))
      throw new ToolError(
        'this plan would delete something, so ACE will not run it. Review it with `tofu plan` in infra/bootstrap.',
      );
    if (!yes) {
      out('\nNothing was changed. To go ahead: ace connect --yes');
      return { digest, connected: false };
    }

    await runApproved(
      {
        type: 'infra.setup',
        environment: 'production',
        target: repo,
        params: { resources: changes.length },
        planHash: sha256(JSON.stringify(changes)),
        reason: seen === undefined ? 'ace connect --yes' : 'Confirmed in the ACE app',
      },
      async () => {
        // The saved plan holds the value already; OpenTofu refuses the plan if this file repeats it.
        await rm(join(dir, 'terraform.tfvars'), { force: true });
        await must(
          'tofu',
          ['apply', '-input=false', '-no-color', PLAN_FILE],
          'AWS setup failed. Fix the problem and run `ace connect --yes` again; it continues where it stopped.',
          opts,
        );
        // The provider serves every app in the account, so no single app may delete it later.
        if (create) {
          await must('tofu', ['state', 'rm', OIDC_ADDRESS], 'Could not share the provider.', opts);
        }
        await writeFile(
          join(dir, 'terraform.tfvars'),
          '# Written by `ace connect`: the account already has the GitHub sign-in provider.\ncreate_oidc_provider = false\n',
        );
        const o = JSON.parse(
          await must('tofu', ['output', '-json'], 'Could not read the outputs.', opts),
        ) as Record<string, { value: string }>;
        const values: Record<string, string | undefined> = {
          ACE_ROLE_ARN: o.deploy_role_arn?.value,
          ACE_STATE_BUCKET: o.state_bucket?.value,
          ACE_ECR_URL: o.ecr_repository_url?.value,
        };
        for (const name of names) {
          const value = values[name];
          if (!value) throw new ToolError(`AWS setup returned no value for ${name}.`);
          await must(
            'gh',
            ['variable', 'set', name, '--body', value, '--repo', repo],
            `Could not set ${name} on ${repo}.`,
          );
        }
      },
    );
    out(
      '\nConnected. Commit and push to main: GitHub builds, deploys, checks health and rolls back.',
    );
    return { digest, connected: true };
  } finally {
    await rm(join(dir, PLAN_FILE), { force: true });
  }
}
