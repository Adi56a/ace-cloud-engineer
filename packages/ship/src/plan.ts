import type { DetectedApp, DetectedService } from '@ace/engine';
import { canonicalJson, sha256 } from '@ace/safety';
import { PRICES, round2 } from './pricing.js';

export interface PlannedResource {
  name: string;
  aws: string;
  module: 'aws-bootstrap' | 'aws-starter' | 'aws-static';
  purpose: string;
  /** True when it bills continuously while it exists (compute), not just for stored bytes. */
  keepsRunning: boolean;
  monthlyUsd: { min: number; max: number };
  note?: string;
}

export interface ShipPlan {
  version: 1;
  appName: string;
  region: string;
  tier: 'starter';
  service: {
    name: string;
    path: string;
    stack: string;
    port: number;
    health: string;
    healthDetected: boolean;
    memory: number;
    /** Folder the build writes the static site to (static sites only). */
    staticDir?: string | undefined;
    /** Python ASGI app for uvicorn, e.g. "app.main:app" (FastAPI only). */
    asgiApp?: string | undefined;
    /** DynamoDB table created for the app; its name reaches the app as ACE_TABLE. */
    database?: 'dynamodb' | undefined;
  };
  /** Env vars that look secret: stored by the user in SSM Parameter Store, values never seen by ACE. */
  secrets: string[];
  env: string[];
  resources: PlannedResource[];
  monthly: { min: number; max: number };
  warnings: string[];
  blockers: string[];
  planHash: string;
}

export interface PlanOptions {
  appName?: string | undefined;
  region?: string | undefined;
}

const SUPPORTED = new Set(['nextjs', 'node', 'fastapi', 'python', 'vite-static']);
const DEFAULT_PORT: Record<string, number> = {
  nextjs: 3000,
  node: 3000,
  fastapi: 8000,
  python: 8000,
};

export function slug(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^[^a-z]+/, '');
  return (s || 'app').slice(0, 30).replace(/-+$/, '') || 'app';
}

function pickService(app: DetectedApp): DetectedService | undefined {
  const deployable = app.services.filter((s) => SUPPORTED.has(s.service.stack));
  return deployable.sort((a, b) => b.service.confidence - a.service.confidence)[0];
}

/** Builds the deployment plan, including a cost table the user sees before anything is created. */
export function planShip(app: DetectedApp, opts: PlanOptions = {}): ShipPlan {
  const warnings: string[] = [];
  const blockers: string[] = [];
  const svc = pickService(app);
  if (!svc)
    blockers.push(
      'Nothing deployable found (supported: Next.js, Node, FastAPI/Python servers and Vite static sites).',
    );
  const others = app.services.filter((s) => s !== svc);
  if (others.length)
    warnings.push(
      `Only "${svc?.name ?? '?'}" is deployed in the starter tier; ${others.map((s) => s.name).join(', ')} not included.`,
    );

  const s = svc?.service;
  const stack = s?.stack ?? 'unknown';
  const isStatic = stack === 'vite-static';
  const port = s?.port ?? DEFAULT_PORT[stack] ?? 3000;
  if (s && !s.port && !isStatic)
    warnings.push(
      `Port not detected; using ${port}. Make sure the app listens on process.env.PORT or ${port}.`,
    );
  const health = isStatic ? '/' : (s?.health ?? '/');
  if (s && !s.health && !isStatic)
    warnings.push(
      'No health-check route found; the Lambda readiness check will use "/". Run `ace fix` to add one.',
    );
  const useDynamo = !isStatic && !!s?.databases.includes('dynamodb');
  const otherDbs = (s?.databases ?? []).filter((d) => d !== 'dynamodb');
  if (otherDbs.length) {
    warnings.push(
      `Database detected (${otherDbs.join(', ')}). The starter tier does not create one: keep your existing hosted database (Neon, Supabase, etc.) and add its URL as a secret.`,
    );
  }
  // Python images start with uvicorn (FastAPI) or main.py; only Node needs a start script.
  if (s && !s.start && stack === 'node')
    blockers.push(`No start command found for "${svc?.name}". Add a "start" script.`);

  const env = s?.env ?? [];
  // A static site has no server: anything it uses is shipped to every visitor's browser.
  const secrets = isStatic ? [] : env.filter((e) => e.secret).map((e) => e.name);
  if (isStatic && env.some((e) => e.secret))
    warnings.push(
      `Static sites cannot keep secrets: ${env
        .filter((e) => e.secret)
        .map((e) => e.name)
        .join(', ')} would be visible to every visitor. Move that logic to a server or API.`,
    );
  const plain = env.filter((e) => !e.secret && !e.public).map((e) => e.name);
  const memGb = 1;
  const L = PRICES.lambda;
  /** Monthly Lambda bill for a request volume at ~200 ms each, after the always-free tier. */
  const lambdaCost = (requests: number) =>
    Math.max(0, requests * 0.2 * memGb - L.freeGbSeconds) * L.gbSecond +
    (Math.max(0, requests - L.freeRequests) / 1_000_000) * L.perMillionRequests;

  const resources: PlannedResource[] = [
    {
      name: 'Deploy role + permission boundary + GitHub OIDC',
      aws: 'IAM',
      module: 'aws-bootstrap',
      purpose:
        'Lets only your repo’s main-branch workflow deploy, with limited rights. No passwords or keys stored.',
      keepsRunning: false,
      monthlyUsd: { min: 0, max: 0 },
    },
    {
      name: 'State bucket',
      aws: 'S3',
      module: 'aws-bootstrap',
      purpose: 'Remembers what was created so it can be updated or deleted later.',
      keepsRunning: false,
      monthlyUsd: { min: 0, max: 0.01 },
      note: 'Kilobytes of data.',
    },
    {
      name: 'Image registry',
      aws: 'ECR',
      module: 'aws-bootstrap',
      purpose: 'Stores your app’s container images (last 10 kept for rollback).',
      keepsRunning: false,
      monthlyUsd: { min: 0, max: round2(2 * PRICES.ecr.storageGbMonth) },
      note: '500 MB free for 12 months on new accounts.',
    },
    {
      name: 'App (1 GB memory, pay per request)',
      aws: 'Lambda',
      module: 'aws-starter',
      purpose: 'Runs your app on a public HTTPS URL. Sleeps when nobody visits.',
      keepsRunning: false,
      monthlyUsd: { min: 0, max: round2(lambdaCost(3_000_000)) },
      note: 'Costs $0 when idle. Free for 1M requests/month; max shown = 3M requests/month at ~200 ms each.',
    },
    {
      name: 'Logs',
      aws: 'CloudWatch Logs',
      module: 'aws-starter',
      purpose: 'Application logs.',
      keepsRunning: false,
      monthlyUsd: { min: 0, max: round2(1 * PRICES.cloudwatchLogs.ingestGb) },
      note: '5 GB/month free.',
    },
    {
      name: 'Alerts (3 alarms + email)',
      aws: 'CloudWatch Alarms + SNS',
      module: 'aws-starter',
      purpose: 'Emails you when the app crashes, returns server errors or is throttled.',
      keepsRunning: false,
      monthlyUsd: { min: 0, max: 0.3 },
      note: '10 alarms and 1,000 emails/month are free; $0.10 per alarm-month beyond that.',
    },
    ...(useDynamo
      ? [
          {
            name: 'App database (table name in ACE_TABLE)',
            aws: 'DynamoDB',
            module: 'aws-starter' as const,
            purpose: 'Pay-per-request table the app reads and writes; only the app can reach it.',
            keepsRunning: false,
            monthlyUsd: { min: 0, max: 0.25 },
            note: '25 GB storage always free; then $1.25 per million writes and $0.25 per million reads.',
          },
        ]
      : []),
  ];
  if (isStatic) {
    const keep = resources.filter((x) => x.module !== 'aws-starter');
    resources.length = 0;
    resources.push(
      ...keep,
      {
        name: 'Site files',
        aws: 'S3',
        module: 'aws-static',
        purpose: 'Private bucket with your built site and every past build (for rollback).',
        keepsRunning: false,
        monthlyUsd: { min: 0, max: round2(1 * PRICES.s3.storageGbMonth) },
        note: 'A few MB per build; builds older than 90 days are deleted.',
      },
      {
        name: 'HTTPS site (global CDN)',
        aws: 'CloudFront',
        module: 'aws-static',
        purpose: 'Serves the site over HTTPS from edge locations worldwide.',
        keepsRunning: false,
        monthlyUsd: { min: 0, max: 0 },
        note: 'Always free: 1 TB and 10M requests a month.',
      },
    );
  }
  if (secrets.length) {
    resources.push({
      name: `${secrets.length} secret(s)`,
      aws: 'SSM Parameter Store',
      module: 'aws-starter',
      purpose: `Holds ${secrets.join(', ')} encrypted. You enter the values; ACE never sees them.`,
      keepsRunning: false,
      monthlyUsd: { min: 0, max: 0 },
      note: 'Standard parameters are free.',
    });
  }
  const monthly = {
    min: round2(resources.reduce((a, r) => a + r.monthlyUsd.min, 0)),
    max: round2(resources.reduce((a, r) => a + r.monthlyUsd.max, 0)),
  };

  const body: Omit<ShipPlan, 'planHash'> = {
    version: 1,
    appName: slug(opts.appName ?? app.model.name),
    region: opts.region ?? 'us-east-1',
    tier: 'starter',
    service: {
      name: svc?.name ?? '',
      path: s?.path ?? '.',
      stack,
      port,
      health,
      healthDetected: isStatic || Boolean(s?.health),
      memory: 1024,
      ...(isStatic ? { staticDir: 'dist' } : {}),
      ...(useDynamo ? { database: 'dynamodb' as const } : {}),
      ...(stack === 'fastapi'
        ? { asgiApp: s?.start?.startsWith('uvicorn ') ? s.start.slice(8) : 'main:app' }
        : {}),
    },
    secrets,
    env: plain,
    resources,
    monthly,
    warnings,
    blockers,
  };
  return { ...body, planHash: sha256(canonicalJson(body)) };
}
