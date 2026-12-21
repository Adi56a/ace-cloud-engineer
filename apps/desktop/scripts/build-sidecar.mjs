// Compiles the ACE engine (packages/cli) into a standalone binary that Tauri bundles as a sidecar.
// Tauri expects the file name `ace-<rust target triple>[.exe]` in src-tauri/binaries.
// For `universal-apple-darwin` both macOS binaries are built and joined with `lipo`.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const triple =
  process.env.TAURI_TARGET_TRIPLE ??
  /host: (\S+)/.exec(execFileSync('rustc', ['-vV'], { encoding: 'utf8' }))?.[1];
if (!triple) throw new Error('Could not determine the Rust target triple (is Rust installed?)');

const BUN_TARGETS = {
  'x86_64-pc-windows-msvc': 'bun-windows-x64',
  'x86_64-unknown-linux-gnu': 'bun-linux-x64',
  'aarch64-unknown-linux-gnu': 'bun-linux-arm64',
  'x86_64-apple-darwin': 'bun-darwin-x64',
  'aarch64-apple-darwin': 'bun-darwin-arm64',
};

const outDir = join(here, '../src-tauri/binaries');
mkdirSync(outDir, { recursive: true });
const bun = process.env.BUN ?? 'bun';

function compile(target) {
  const bunTarget = BUN_TARGETS[target];
  if (!bunTarget) throw new Error(`Unsupported target: ${target}`);
  const outfile = join(outDir, `ace-${target}${target.includes('windows') ? '.exe' : ''}`);
  execFileSync(
    bun,
    [
      'build',
      '--compile',
      '--minify',
      `--target=${bunTarget}`,
      join(repo, 'packages/cli/dist/index.js'),
      '--outfile',
      outfile,
    ],
    { stdio: 'inherit', shell: process.platform === 'win32' && !process.env.BUN },
  );
  return outfile;
}

if (triple === 'universal-apple-darwin') {
  const parts = ['aarch64-apple-darwin', 'x86_64-apple-darwin'].map(compile);
  const outfile = join(outDir, 'ace-universal-apple-darwin');
  execFileSync('lipo', ['-create', '-output', outfile, ...parts], { stdio: 'inherit' });
  console.log(`Sidecar ready: ${outfile}`);
} else {
  console.log(`Sidecar ready: ${compile(triple)}`);
}
