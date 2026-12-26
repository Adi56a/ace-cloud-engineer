// Builds the publishable npm package in packages/cli/npm: one bundled file plus the web interface.
// Run after `pnpm build`. Nothing is published by this script.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINE_VERSION as version } from '@ace/engine';
import { build } from 'esbuild';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(cli, '../..');
const out = join(cli, 'npm');
const REPO = 'https://github.com/Adi56a/ace-cloud-engineer';
const MCP_NAME = 'io.github.Adi56a/ace-cloud-engineer';

await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'dist'), { recursive: true });
await build({
  entryPoints: [join(cli, 'dist/index.js')],
  outfile: join(out, 'dist/index.js'),
  bundle: true,
  minifySyntax: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  legalComments: 'linked',
  // Some dependencies are CommonJS and call require().
  banner: {
    js: "import{createRequire as aceRequire}from'node:module';const require=aceRequire(import.meta.url);",
  },
});
await cp(join(root, 'packages/ui/dist'), join(out, 'dist/ace-ui'), { recursive: true });
await cp(join(root, 'LICENSE'), join(out, 'LICENSE'));
await cp(join(cli, 'README.md'), join(out, 'README.md'));

const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
await writeFile(
  join(out, 'package.json'),
  json({
    name: 'ace-cloud-engineer',
    version,
    description:
      'Checks apps built with AI before launch: leaked secrets, open databases, broken deploys. Explains and fixes. Runs on your computer.',
    license: 'Apache-2.0',
    type: 'module',
    bin: { ace: 'dist/index.js', 'ace-cloud-engineer': 'dist/index.js' },
    files: ['dist'],
    engines: { node: '>=22' },
    keywords: ['production', 'security', 'deploy', 'aws', 'mcp', 'nextjs', 'ai'],
    homepage: `${REPO}#readme`,
    repository: { type: 'git', url: `git+${REPO}.git` },
    bugs: `${REPO}/issues`,
    mcpName: MCP_NAME,
  }),
);
// For the MCP registry (`mcp-publisher publish`), once the npm package is public.
await writeFile(
  join(out, 'server.json'),
  json({
    $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    name: MCP_NAME,
    description: 'Production readiness checks for apps built with AI. Runs locally.',
    repository: { url: REPO, source: 'github' },
    version,
    packages: [
      {
        registryType: 'npm',
        identifier: 'ace-cloud-engineer',
        version,
        transport: { type: 'stdio' },
        packageArguments: [{ type: 'positional', value: 'mcp' }],
      },
    ],
  }),
);
const kb = Math.round((await readFile(join(out, 'dist/index.js'))).length / 1024);
console.log(`npm package ready in packages/cli/npm (version ${version}, ${kb} KB)`);
