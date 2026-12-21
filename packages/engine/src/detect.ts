import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PackageManager, Service, Stack } from '@ace/schemas';
import { Service as ServiceSchema } from '@ace/schemas';

/**
 * Stage 0 skeleton detector: identifies the stack of a single service directory
 * from its package.json. Stage 1 replaces this with full, AST-based detection
 * (monorepos, Python, env-var usage, ports) as specified in ARCHITECTURE.md §4.
 */
export async function detectService(dir: string, relPath = '.'): Promise<Service | null> {
  const pkg = await readJson(join(dir, 'package.json'));
  if (!pkg) return null;

  const deps = { ...asRecord(pkg.dependencies), ...asRecord(pkg.devDependencies) };
  const scripts = asRecord(pkg.scripts);

  let stack: Stack = 'node';
  let confidence = 0.5;
  if ('next' in deps) {
    stack = 'nextjs';
    confidence = 0.9;
  } else if ('vite' in deps && !('express' in deps || 'fastify' in deps)) {
    stack = 'vite-static';
    confidence = 0.7;
  } else if ('express' in deps || 'fastify' in deps) {
    confidence = 0.8;
  }

  const packageManager = await detectPackageManager(dir, pkg);

  return ServiceSchema.parse({
    path: relPath,
    stack,
    packageManager,
    build: typeof scripts.build === 'string' ? `${packageManager} run build` : undefined,
    start: typeof scripts.start === 'string' ? `${packageManager} start` : undefined,
    confidence,
  });
}

async function detectPackageManager(
  dir: string,
  pkg: Record<string, unknown>,
): Promise<PackageManager> {
  if (typeof pkg.packageManager === 'string') {
    const name = pkg.packageManager.split('@')[0];
    if (name === 'pnpm' || name === 'yarn' || name === 'bun' || name === 'npm') return name;
  }
  if (await exists(join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (await exists(join(dir, 'yarn.lock'))) return 'yarn';
  if ((await exists(join(dir, 'bun.lock'))) || (await exists(join(dir, 'bun.lockb')))) return 'bun';
  return 'npm';
}

async function readJson(file: string): Promise<Record<string, unknown> | null> {
  try {
    return asRecord(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return null;
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await readFile(file);
    return true;
  } catch {
    return false;
  }
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
