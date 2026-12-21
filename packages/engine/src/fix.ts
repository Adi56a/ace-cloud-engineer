import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createTwoFilesPatch } from 'diff';
import type { CheckResult } from './check.js';
import type { FilePatch } from './rules/index.js';

export interface FixPlan {
  /** Finding ids that will be fixed. */
  findingIds: string[];
  /** One patch per file (patches to the same file are merged in order). */
  patches: FilePatch[];
  /** Unified diff of all patches. */
  diff: string;
}

/**
 * Compute fixes for auto-fixable findings. Nothing is written to disk.
 * @param ids finding ids or rule ids to fix; all auto-fixable findings when empty.
 */
export async function planFixes(
  result: CheckResult,
  ids: readonly string[] = [],
): Promise<FixPlan> {
  const wanted = (findingId: string, ruleId: string) =>
    ids.length === 0 || ids.includes(findingId) || ids.some((i) => i.toUpperCase() === ruleId);

  const byPath = new Map<string, FilePatch>();
  const findingIds: string[] = [];
  for (const f of result.report.findings) {
    if (!f.fixAvailable || !f.id || !wanted(f.id, f.ruleId)) continue;
    const entry = result.raw.get(f.id);
    if (!entry?.rule.applyFix) continue;
    const patches = await entry.rule.applyFix(result.ctx, entry.finding);
    if (patches.length === 0) continue;
    findingIds.push(f.id);
    for (const p of patches) {
      const existing = byPath.get(p.path);
      // Rules compute patches from the original file; skip a second patch to the same file
      // rather than silently overwriting the first one. Re-running `ace fix` applies it.
      if (existing) continue;
      byPath.set(p.path, p);
    }
  }
  const patches = [...byPath.values()];
  const diff = patches
    .map((p) =>
      createTwoFilesPatch(
        p.before === null ? '/dev/null' : `a/${p.path}`,
        `b/${p.path}`,
        p.before ?? '',
        p.after,
        '',
        '',
        {
          context: 3,
        },
      ),
    )
    .join('\n');
  return { findingIds, patches, diff };
}

/** Write patches to disk. Refuses to overwrite files that changed since the check ran. */
export async function applyFixes(root: string, patches: readonly FilePatch[]): Promise<string[]> {
  const written: string[] = [];
  for (const p of patches) {
    if (p.path.includes('..') || p.path.startsWith('/'))
      throw new Error(`Refusing unsafe path: ${p.path}`);
    const abs = join(root, ...p.path.split('/'));
    const current = await readFile(abs, 'utf8').catch(() => null);
    if (current !== p.before) {
      throw new Error(
        `${p.path} changed since the check ran. Run "ace check" again before fixing.`,
      );
    }
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, p.after, 'utf8');
    written.push(p.path);
  }
  return written;
}
