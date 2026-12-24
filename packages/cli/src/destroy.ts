import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sha256 } from '@ace/safety';
import { runApproved } from './safety.js';
import { awsEnv, must, runTool, ToolError } from './tools.js';

export interface DestroyFlags {
  confirm?: string | undefined;
  all?: boolean | undefined;
}

const out = (s = '') => process.stdout.write(`${s}\n`);
const lines = (s: string) => s.split(/\r?\n/).filter(Boolean);

/** Resources whose deletion loses the user's data for good. */
export function dataLoss(resources: string[]): string[] {
  const L: string[] = [];
  if (resources.some((r) => r.includes('aws_dynamodb_table.')))
    L.push('the database table and EVERYTHING stored in it (there is no backup)');
  if (resources.some((r) => r.includes('module.site.aws_s3_bucket.')))
    L.push('all published site files, including older releases');
  return L;
}

/** Only ever empty the state bucket ACE made for this exact app. */
export function isStateBucketOf(app: string, bucket: string): boolean {
  const prefix = `ace-${app}-state-`;
  return bucket.startsWith(prefix) && /^\d+$/.test(bucket.slice(prefix.length));
}

/**
 * `ace destroy`: removes an app from AWS. Shows what would go; deletes only when the app name is
 * typed with --confirm. Touches only what is in this app's own OpenTofu state.
 */
export async function cmdDestroy(path: string, flags: DestroyFlags): Promise<number> {
  try {
    return await destroy(resolve(path), flags);
  } catch (e) {
    if (!(e instanceof ToolError)) throw e;
    process.stderr.write(`ace destroy: ${e.message}\n`);
    return 1;
  }
}

async function destroy(root: string, flags: DestroyFlags): Promise<number> {
  const appDir = join(root, 'infra/app');
  const setupDir = join(root, 'infra/bootstrap');
  if (!existsSync(join(appDir, 'main.tf')) || !existsSync(join(setupDir, 'main.tf')))
    throw new ToolError('no infra/app here. Run it in a repo set up with `ace ship --write`.');
  const appTf = await readFile(join(appDir, 'main.tf'), 'utf8');
  const setupTf = await readFile(join(setupDir, 'main.tf'), 'utf8');
  const app = setupTf.match(/app_name\s*=\s*"([a-z0-9-]+)"/)?.[1];
  const repo = setupTf.match(/github_repository\s*=\s*"([^"]+)"/)?.[1];
  const region = setupTf.match(/region\s*=\s*"([a-z0-9-]+)"/)?.[1];
  if (!app || !repo || !region)
    throw new ToolError('infra/bootstrap/main.tf is missing the app name, repository or region.');
  if (flags.confirm !== undefined && flags.confirm !== app)
    throw new ToolError(`--confirm must be the app name: ${app}. Nothing was deleted.`);

  const identity = JSON.parse(
    await must(
      'aws',
      ['sts', 'get-caller-identity', '--output', 'json'],
      'Sign in first: aws login',
    ),
  ) as { Account: string };
  const env = await awsEnv();
  const setup = { cwd: setupDir, env };
  const running = { cwd: appDir, env };

  // The setup state lives on the computer that ran `ace connect`; GitHub knows the bucket too.
  await must('tofu', ['init', '-input=false', '-no-color'], 'OpenTofu setup failed.', setup);
  const setupList = await runTool('tofu', ['state', 'list'], setup);
  const setupResources = setupList.ok
    ? lines(setupList.stdout).filter((r) => !/(^|\.)data\./.test(r))
    : [];
  let bucket = '';
  if (setupResources.length) {
    const o = JSON.parse(
      await must('tofu', ['output', '-json'], 'Could not read the setup.', setup),
    ) as Record<string, { value: string }>;
    bucket = o.state_bucket?.value ?? '';
  }
  if (!bucket) {
    const v = await runTool('gh', ['variable', 'get', 'ACE_STATE_BUCKET', '--repo', repo]);
    bucket = v.ok ? v.stdout.trim() : '';
  }
  if (!bucket)
    throw new ToolError(
      `cannot find where ${app} keeps its state (no local setup, no ACE_STATE_BUCKET on ${repo}).`,
    );
  if (flags.all && !setupResources.length)
    throw new ToolError(
      '--all needs the setup state in infra/bootstrap: run it on the computer where you ran `ace connect`.',
    );
  if (flags.all && !isStateBucketOf(app, bucket))
    throw new ToolError(
      `"${bucket}" is not the state bucket ACE made for ${app}; not touching it.`,
    );

  await must(
    'tofu',
    [
      'init',
      '-input=false',
      '-no-color',
      '-reconfigure',
      `-backend-config=bucket=${bucket}`,
      `-backend-config=region=${region}`,
    ],
    'Could not open the app state.',
    running,
  );
  const appList = await runTool('tofu', ['state', 'list'], running);
  if (!appList.ok && !/No state file/i.test(appList.stderr))
    throw new ToolError(`Could not read the app state.\n${appList.stderr.trim()}`);
  const appResources = lines(appList.stdout).filter((r) => !/(^|\.)data\./.test(r));

  out(`App "${app}" in AWS account ${identity.Account} (${region}), repository ${repo}\n`);
  out(appResources.length ? 'Running app:' : 'Running app: nothing deployed.');
  for (const r of appResources) out(`  delete  ${r}`);
  if (flags.all) {
    out('One-time setup:');
    for (const r of setupResources) out(`  delete  ${r}`);
    out(`  delete  every stored version in ${bucket}`);
    out(`  delete  ACE_* variables on ${repo}`);
  } else if (setupResources.length) {
    out('Kept: the one-time setup (~$0), so you can deploy again. Add --all to remove it too.');
  }
  const lost = dataLoss(appResources);
  if (lost.length) out(`\nWARNING: this permanently deletes ${lost.join(', and ')}.`);
  out(`Not touched: your code, the GitHub repository, and secrets you stored under /ace/${app}/.`);

  if (!appResources.length && !flags.all) return 0;
  if (flags.confirm === undefined) {
    out(
      `\nNothing was deleted. This cannot be undone. To go ahead: ace destroy --confirm ${app}${flags.all ? ' --all' : ''}`,
    );
    return 0;
  }

  await runApproved(
    {
      type: 'infra.destroy',
      environment: 'production',
      target: app,
      params: { keepData: false },
      planHash: sha256(JSON.stringify([appResources, flags.all ? setupResources : []])),
      reason: `ace destroy --confirm ${app}${flags.all ? ' --all' : ''}`,
    },
    async () => {
      if (flags.all) {
        // First, so that a push during the removal cannot deploy the app again.
        for (const name of ['ACE_ROLE_ARN', 'ACE_ECR_URL', 'ACE_STATE_BUCKET'])
          await runTool('gh', ['variable', 'delete', name, '--repo', repo]);
      }
      if (appResources.length) {
        out('\nDeleting the app (a CloudFront site can take several minutes)...');
        await must(
          'tofu',
          [
            'destroy',
            '-auto-approve',
            '-input=false',
            '-no-color',
            ...(/variable "image"/.test(appTf) ? ['-var=image=removed:removed'] : []),
          ],
          'Could not delete everything. Run the same command again to continue.',
          running,
        );
      }
      // A last request can recreate the log group after OpenTofu deleted it.
      await runTool('aws', [
        'logs',
        'delete-log-group',
        '--log-group-name',
        `/aws/lambda/ace-${app}`,
        '--region',
        region,
      ]);
      if (flags.all) {
        out('Deleting the one-time setup...');
        await emptyBucket(bucket, region);
        await must(
          'tofu',
          ['destroy', '-auto-approve', '-input=false', '-no-color'],
          'Could not delete the whole setup. Run the same command again to continue.',
          setup,
        );
      }
    },
    flags.confirm,
  );
  out(`\nDone. "${app}" is gone from AWS${flags.all ? '' : '; its setup is kept (~$0)'}.`);
  return 0;
}

async function emptyBucket(bucket: string, region: string): Promise<void> {
  for (let round = 0; round < 1000; round++) {
    const page = JSON.parse(
      (await must(
        'aws',
        [
          's3api',
          'list-object-versions',
          '--bucket',
          bucket,
          '--region',
          region,
          '--max-items',
          '500',
          '--output',
          'json',
        ],
        'Could not list the state bucket.',
      )) || '{}',
    ) as Record<'Versions' | 'DeleteMarkers', { Key: string; VersionId: string }[] | undefined>;
    const objects = [...(page.Versions ?? []), ...(page.DeleteMarkers ?? [])];
    if (!objects.length) return;
    // One at a time: a batch would not fit on a Windows command line.
    for (const o of objects)
      await must(
        'aws',
        [
          's3api',
          'delete-object',
          '--bucket',
          bucket,
          '--region',
          region,
          '--key',
          o.Key,
          '--version-id',
          o.VersionId,
        ],
        `Could not delete ${o.Key}.`,
      );
  }
}
