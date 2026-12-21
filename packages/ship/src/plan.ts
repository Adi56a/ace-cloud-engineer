import type { DetectedApp, DetectedService } from '@ace/engine';
import { canonicalJson, sha256 } from '@ace/safety';
import { PRICES, round2 } from './pricing.js';

export interface PlannedResource {
  name: string;
  aws: string;
  module: 'aws-bootstrap' | 'aws-starter';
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
    cpu: string;
    memory: string;
    maxInstances: number;
  };
  /** Env vars that look secret: created as Secrets Manager entries by the user, values never seen by ACE. */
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
  maxInstances?: number | undefined;
}

const SUPPORTED = new Set(['nextjs', 'node', 'fastapi', 'python']);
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
      'No deployable server found (supported: Next.js, Node, FastAPI/Python). Static-only sites come later.',
    );
  const others = app.services.filter((s) => s !== svc);
  if (others.length)
    warnings.push(
      `Only "${svc?.name ?? '?'}" is deployed in the starter tier; ${others.map((s) => s.name).join(', ')} not included.`,
    );

  const s = svc?.service;
  const stack = s?.stack ?? 'unknown';
  const port = s?.port ?? DEFAULT_PORT[stack] ?? 3000;
  if (s && !s.port)
    warnings.push(
      `Port not detected; using ${port}. Make sure the app listens on process.env.PORT or ${port}.`,
    );
  const health = s?.health ?? '/';
  if (s && !s.health)
    warnings.push(
      'No health-check route found; App Runner will check "/". Run `ace fix` to add one.',
    );
  if (s?.databases.length) {
    warnings.push(
      `Database detected (${s.databases.join(', ')}). The starter tier does not create one: keep your existing hosted database (Neon, Supabase, etc.) and add its URL as a secret.`,
    );
  }
  if (s && !s.start && stack !== 'nextjs')
    blockers.push(`No start command found for "${svc?.name}". Add a "start" script.`);

  const env = s?.env ?? [];
  const secrets = env.filter((e) => e.secret).map((e) => e.name);
  const plain = env.filter((e) => !e.secret && !e.public).map((e) => e.name);
  const maxInstances = Math.min(Math.max(opts.maxInstances ?? 2, 1), 10);
  const memGb = 1;
  const vcpu = 0.5;
  const H = PRICES.hoursPerMonth;
  const idle = PRICES.appRunner.memoryGbHour * memGb * H;
  const busy =
    maxInstances * (PRICES.appRunner.memoryGbHour * memGb + PRICES.appRunner.vcpuHour * vcpu) * H;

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
      name: `App service (0.5 vCPU, 1 GB, 1–${maxInstances} instances)`,
      aws: 'App Runner',
      module: 'aws-starter',
      purpose: 'Runs your app on a public HTTPS URL with automatic scaling.',
      keepsRunning: true,
      monthlyUsd: { min: round2(idle), max: round2(busy) },
      note: 'Bills every hour it exists, even with no visitors. Min = idle; max = all instances busy all month.',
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
  ];
  if (secrets.length) {
    resources.push({
      name: `${secrets.length} secret(s)`,
      aws: 'Secrets Manager',
      module: 'aws-starter',
      purpose: `Holds ${secrets.join(', ')}. You enter the values; ACE never sees them.`,
      keepsRunning: false,
      monthlyUsd: {
        min: round2(secrets.length * PRICES.secretsManager.perSecretMonth),
        max: round2(secrets.length * PRICES.secretsManager.perSecretMonth),
      },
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
      healthDetected: Boolean(s?.health),
      cpu: '512',
      memory: '1024',
      maxInstances,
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
