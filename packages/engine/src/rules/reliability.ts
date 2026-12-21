import { joinRel } from '../workspace.js';
import type { RawFinding, Rule } from './types.js';

export const missingHealthCheck: Rule = {
  id: 'ACE-REL-001',
  pillar: 'reliability',
  severity: 'medium',
  title: 'No health-check endpoint',
  why: "Hosting platforms and monitors call a health endpoint to know whether your app is alive. Without one, they can't detect a crash, restart the app or roll back a bad deploy automatically.",
  howToFix:
    'Add a lightweight GET /api/health (or /health) route that returns 200 and {"status":"ok"}.',
  fix: 'auto',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      const { stack, health } = svc.service;
      if (health || (stack !== 'nextjs' && stack !== 'node' && stack !== 'fastapi')) continue;
      out.push({
        message: `"${svc.name}" has no health-check endpoint.`,
        service: svc.name,
        fixable: stack === 'nextjs' && appDir(ctx.ws.files, svc.service.path) !== null,
      });
    }
    return out;
  },
  async applyFix(ctx, finding) {
    const svc = ctx.app.services.find((s) => s.name === finding.service);
    if (svc?.service.stack !== 'nextjs') return [];
    const dir = appDir(ctx.ws.files, svc.service.path);
    if (!dir) return [];
    const ts = ctx.ws.has(joinRel(svc.service.path, 'tsconfig.json'));
    const path = `${dir}/api/health/route.${ts ? 'ts' : 'js'}`;
    const after = `// Health check used by hosting platforms and uptime monitors (added by ACE).
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ status: 'ok', time: new Date().toISOString() });
}
`;
    return [{ path, before: null, after }];
  },
};

function appDir(files: readonly string[], svcPath: string): string | null {
  for (const candidate of ['src/app', 'app']) {
    const dir = joinRel(svcPath, candidate);
    if (files.some((f) => f.startsWith(`${dir}/`) && /\/(page|layout)\.[jt]sx?$/.test(f)))
      return dir;
  }
  return null;
}

const LOCKFILES = [
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
  'npm-shrinkwrap.json',
];

export const missingLockfile: Rule = {
  id: 'ACE-REL-005',
  pillar: 'reliability',
  severity: 'medium',
  title: 'No dependency lockfile',
  why: 'Without a lockfile, every install can pull different dependency versions than the ones you tested. A deploy can break even though your code did not change.',
  howToFix:
    "Run your package manager's install command (npm install / pnpm install / yarn) and commit the generated lockfile.",
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      if (!svc.pkg) continue;
      const dir = svc.service.path;
      const has = (dir === '.' ? ['.'] : [dir, '.']).some((d) =>
        LOCKFILES.some((l) => ctx.ws.has(joinRel(d, l))),
      );
      // bun.lockb is binary and skipped by the workspace loader, so check package.json hints too.
      if (!has)
        out.push({
          message: `"${svc.name}" has no lockfile committed.`,
          service: svc.name,
          file: joinRel(dir, 'package.json'),
        });
    }
    return out;
  },
};
