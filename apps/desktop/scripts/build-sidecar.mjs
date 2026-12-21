// Compiles the ACE engine (packages/cli) into a standalone binary that Tauri bundles as a sidecar.
// Tauri expects the file name `ace-<rust target triple>[.exe]` in src-tauri/binaries.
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
const bunTarget = BUN_TARGETS[triple];
if (!bunTarget) throw new Error(`Unsupported target: ${triple}`);

const outDir = join(here, '../src-tauri/binaries');
mkdirSync(outDir, { recursive: true });
const outfile = join(outDir, `ace-${triple}${triple.includes('windows') ? '.exe' : ''}`);
const bun = process.env.BUN ?? 'bun';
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
console.log(`Sidecar ready: ${outfile}`);
