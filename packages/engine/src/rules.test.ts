import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCheck } from './check.js';
import { lockedPackages } from './lockfiles.js';
import { compareVersions } from './rules/dependencies.js';
import { loadWorkspace } from './workspace.js';

const dirs: string[] = [];
async function project(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ace-rules-'));
  dirs.push(dir);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

const VITE = '{"scripts":{"build":"vite build"},"devDependencies":{"vite":"7.0.0"}}';
const found = async (dir: string, rule: string) =>
  (await runCheck(dir, { rules: [rule] })).report.findings;

describe('workspace', () => {
  it('follows .gitignore files in subfolders and keeps large lockfiles', async () => {
    const dir = await project({
      'package.json': VITE,
      'api/.gitignore': '.env\n!keep.txt\n',
      'api/.env': 'X=1',
      'api/keep.txt': 'x',
      '.gitignore': 'keep.txt\n',
      'package-lock.json': `{"packages":{},"pad":"${'x'.repeat(1_200_000)}"}`,
    });
    const ws = await loadWorkspace(dir);
    expect(ws.files).not.toContain('api/.env');
    expect(ws.files).toContain('api/keep.txt');
    expect(ws.files).toContain('package-lock.json');
  });

  it('finds an app one folder down and says when there is none', async () => {
    const nested = await runCheck(await project({ 'my-app/package.json': VITE }));
    expect(nested.app.services).toHaveLength(1);
    expect(nested.report.notes).toBeUndefined();
    const none = await runCheck(await project({ 'README.md': '# hi' }));
    expect(none.report.notes?.[0]).toMatch(/No app was recognised/);
  });
});

describe('secrets in the built website', () => {
  it('finds private .env values and provider keys, not public ones', async () => {
    const jwt = (role: string) =>
      ['{"alg":"HS256"}', JSON.stringify({ iss: 'supabase', role }), 'signature-signature-sig']
        .map((p) => Buffer.from(p).toString('base64url'))
        .join('.');
    const dir = await project({
      'package.json': VITE,
      '.gitignore': '.env\ndist\n',
      '.env': 'MAIL_API_KEY=q7w8e9r0t1y2u3i4o5p6\nVITE_PUBLIC_KEY=publicvalue1234567890\n',
      'dist/assets/a.js': `const a="q7w8e9r0t1y2u3i4o5p6",b="publicvalue1234567890",c="${jwt('anon')}",d="-----BEGIN ${'PRIVATE'} KEY-----"+x;`,
      'dist/assets/b.js': `const k="${jwt('service_role')}";`,
    });
    const findings = await found(dir, 'ACE-SEC-002');
    expect(findings.map((f) => f.message).join('\n')).toMatch(/value of MAIL_API_KEY/);
    expect(findings.map((f) => f.file).sort()).toEqual(['dist/assets/a.js', 'dist/assets/b.js']);
    expect(JSON.stringify(findings)).not.toContain('q7w8e9r0t1y2u3i4o5p6');
  });
});

describe('packages', () => {
  it('reads every lockfile format', async () => {
    const dir = await project({
      'a/package-lock.json': JSON.stringify({
        lockfileVersion: 3,
        packages: {
          '': { version: '1.0.0' },
          'node_modules/a': { version: '1.2.3' },
          'node_modules/a/node_modules/@s/b': { version: '2.0.0' },
          'node_modules/devtool': { version: '3.0.0', dev: true },
        },
      }),
      'b/pnpm-lock.yaml':
        "lockfileVersion: '9.0'\nimporters:\n  .:\n    x: 1\npackages:\n\n  '@s/c@4.0.0':\n    resolution: {}\n  d@5.0.1:\n    resolution: {}\n",
      'c/yarn.lock':
        '"@s/e@^1.0.0", "@s/e@^1.1.0":\n  version "1.1.5"\n\nf@^2.0.0:\n  version "2.0.1"\n',
      'd/bun.lock': '{\n  "packages": {\n    "g": ["g@6.0.0", "", {}, "sha"],\n  }\n}\n',
      'e/requirements.txt': 'Flask==2.0.0\nrequests>=2\nuvicorn[standard]==0.30.0\n',
      'f/uv.lock': '[[package]]\nname = "h"\nversion = "7.0.0"\n',
    });
    const names = (await lockedPackages(await loadWorkspace(dir))).map(
      (p) => `${p.name}@${p.version}`,
    );
    expect(names.sort()).toEqual(
      [
        '@s/b@2.0.0',
        '@s/c@4.0.0',
        '@s/e@1.1.5',
        'Flask@2.0.0',
        'a@1.2.3',
        'd@5.0.1',
        'f@2.0.1',
        'g@6.0.0',
        'h@7.0.0',
        'uvicorn@0.30.0',
      ].sort(),
    );
  });

  it('compares versions', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('2.0.0-rc.1', '2.0.0')).toBe(-1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
  });

  const LOCK = JSON.stringify({ packages: { 'node_modules/left': { version: '1.0.0' } } });

  it('asks osv.dev only when allowed, and sends names and versions only', async () => {
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.body) sent.push(String(init.body));
      return Response.json(
        url.endsWith('/querybatch')
          ? { results: [{ vulns: [{ id: 'GHSA-1' }, { id: 'GHSA-2' }] }] }
          : url.endsWith('GHSA-1')
            ? {
                id: 'GHSA-1',
                database_specific: { severity: 'HIGH' },
                affected: [
                  {
                    package: { name: 'left' },
                    ranges: [{ events: [{ introduced: '0' }, { fixed: '1.0.4' }] }],
                  },
                ],
              }
            : { id: 'GHSA-2', database_specific: { severity: 'LOW' } },
      );
    });
    const dir = await project({ 'package.json': VITE, 'package-lock.json': LOCK });
    expect(await found(dir, 'ACE-SEC-008')).toEqual([]);
    expect(sent).toEqual([]);
    const { report } = await runCheck(dir, { rules: ['ACE-SEC-008'], online: true });
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]?.message).toBe(
      'left 1.0.0 has 1 known serious security hole(s). Fixed in 1.0.4.',
    );
    expect(sent).toEqual([
      '{"queries":[{"package":{"name":"left","ecosystem":"npm"},"version":"1.0.0"}]}',
    ]);
  });

  it('says so when osv.dev cannot be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline');
    });
    const dir = await project({ 'package.json': VITE, 'package-lock.json': LOCK });
    const { report } = await runCheck(dir, { online: true });
    expect(report.notes?.[0]).toMatch(/not checked.*offline/);
  });
});

describe('localhost', () => {
  it('accepts a development branch that spans lines', async () => {
    const dir = await project({
      'package.json': VITE,
      'src/a.ts':
        "export const url =\n  process.env.NODE_ENV === 'production'\n    ? 'https://x.test'\n    : 'http://localhost:3001';\n",
      'src/b.ts': "export const url = 'http://localhost:3001';\n",
    });
    expect((await found(dir, 'ACE-CFG-002')).map((f) => f.file)).toEqual(['src/b.ts']);
  });
});

describe('secrets in the code', () => {
  it('reports real values, not documentation and samples', async () => {
    const body = 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEA';
    const header = `-----BEGIN ${'PRIVATE'} KEY-----`;
    const url = (password: string) => `postgres://app:${password}@db.acme.io/x`;
    const dir = await project({
      'package.json': VITE,
      'docs/setup.md': `Paste ${header} here\n${url('PASSWORD')}\n${url('[YOUR-PASS]')}\nAKIA${'1234567890'}ABCDEF\n`,
      'src/key.js': `const k = "${header}\\n${body}";`,
      'src/db.js': `const u = "${url('h7Gk2pQz')}";`,
    });
    expect((await found(dir, 'ACE-SEC-001')).map((f) => f.file)).toEqual([
      'src/db.js',
      'src/key.js',
    ]);
  });
});

describe('Express error handling', () => {
  it('covers controllers and accepts wrapped or guarded handlers', async () => {
    const dir = await project({
      'package.json': '{"scripts":{"start":"node a.js"},"dependencies":{"express":"^4.18.0"}}',
      'a.js': 'export const bad = async (req, res) => { res.json(await load()); };\n',
      'b.js':
        'export const ok = wrap(async (req, res) => { res.json(await load()); });\nexport const ok2 = async (req, res) => { try { await load(); } catch (e) { next(e); } };\n',
    });
    const [finding, ...rest] = await found(dir, 'ACE-REL-003');
    expect(rest).toEqual([]);
    expect(finding).toMatchObject({ file: 'a.js', line: 1 });
    expect(finding?.message).toMatch(/^1 async/);
  });
});

describe('unprotected writes', () => {
  const pkg = '{"scripts":{"start":"node a.js"},"dependencies":{"express":"^5.0.0"}}';
  const controller =
    'export const addClub = async (req, res) => {\n  const club = new Club(req.body);\n  await club.save();\n  res.json(club);\n};\n';

  it('follows an Express route to its controller', async () => {
    const files = {
      'package.json': pkg,
      'routes/clubs.js':
        "import { addClub } from '../controllers/clubs.js';\nrouter.get('/', list);\nrouter.post('/', addClub);\n",
      'controllers/clubs.js': controller,
    };
    expect(await found(await project(files), 'ACE-SEC-006')).toMatchObject([
      { file: 'routes/clubs.js', line: 3 },
    ]);
    const guarded = {
      ...files,
      'routes/clubs.js': files['routes/clubs.js'].replace("'/', addClub", "'/', member, addClub"),
    };
    expect(await found(await project(guarded), 'ACE-SEC-006')).toEqual([]);
    const login = { ...files, 'app.js': "app.use('/auth', authRoutes);\n" };
    expect(await found(await project(login), 'ACE-SEC-006')).toHaveLength(1);
    const central = { ...files, 'app.js': "app.use('/api', requireAuth, routes);\n" };
    expect(await found(await project(central), 'ACE-SEC-006')).toEqual([]);
  });

  it('knows that a FastAPI database session is not a login check', async () => {
    const route = (extra: string) =>
      `@router.put("/{id}", response_model=Town)\ndef change(id: int, db: Session = Depends(get_db)${extra}):\n    return save(db, id)\n`;
    const dir = await project({
      'requirements.txt': 'fastapi==0.120.0\n',
      'open.py': route(''),
      'closed.py': route(', user: User = Depends(get_operator)'),
    });
    expect((await found(dir, 'ACE-SEC-006')).map((f) => f.file)).toEqual(['open.py']);
  });
});
