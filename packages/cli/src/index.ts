#!/usr/bin/env node
import { resolve } from 'node:path';
import { detectService, ENGINE_VERSION } from '@ace/engine';

const HELP = `ace — AI Cloud Engineer (pre-release ${ENGINE_VERSION})

Usage:
  ace detect [path]   Show what ACE detects about a project (Stage 0 preview)
  ace --version       Print the version
  ace --help          Show this help

Coming in Stage 1: ace check, ace fix, ace ui, ace mcp
`;

async function main(argv: string[]): Promise<number> {
  const [command, arg] = argv;
  if (!command || command === '--help' || command === '-h') {
    process.stdout.write(HELP);
    return 0;
  }
  if (command === '--version' || command === '-v') {
    process.stdout.write(`${ENGINE_VERSION}\n`);
    return 0;
  }
  if (command === 'detect') {
    const dir = resolve(arg ?? '.');
    const service = await detectService(dir);
    if (!service) {
      process.stderr.write(`No supported project found in ${dir}\n`);
      return 1;
    }
    process.stdout.write(`${JSON.stringify(service, null, 2)}\n`);
    return 0;
  }
  process.stderr.write(`Unknown command: ${command}\n\n${HELP}`);
  return 1;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err: unknown) => {
    process.stderr.write(`ace: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  },
);
