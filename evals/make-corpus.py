"""Creates the deploy corpus in evals/apps/: small but real apps across the stacks ACE ships.

Each app answers GET <health> with 200 and GET / with a page containing "ACE corpus <name>".
CI (`ship-corpus` in ci.yml) runs `ace ship --write` on every app, builds the generated container,
starts it and checks both routes. Lockfiles are produced with the real package managers.

usage: python evals/make-corpus.py   (needs node/npm; pnpm and yarn via corepack/npx)
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "apps")
NPM = "npm.cmd" if os.name == "nt" else "npm"
NPX = "npx.cmd" if os.name == "nt" else "npx"
PNPM = shutil.which("pnpm") or "pnpm"

HEALTH_OK = '{"status":"ok"}'


def write(app: str, files: dict[str, str]) -> None:
    d = os.path.join(ROOT, app)
    if os.path.exists(d):
        shutil.rmtree(d)
    for rel, text in files.items():
        p = os.path.join(d, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf8", newline="\n") as f:
            f.write(text.lstrip("\n"))


def pkg(name: str, deps: dict | None = None, dev: dict | None = None, scripts: dict | None = None, **extra) -> str:
    p = {"name": name, "version": "1.0.0", "private": True, "scripts": scripts or {"start": "node server.js"}}
    if deps:
        p["dependencies"] = deps
    if dev:
        p["devDependencies"] = dev
    p["engines"] = {"node": ">=22"}
    p.update(extra)
    return json.dumps(p, indent=2) + "\n"


def lock(app: str, pm: str = "npm") -> None:
    d = os.path.join(ROOT, app)
    if pm == "npm":
        cmd = [NPM, "install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"]
    elif pm == "pnpm":
        cmd = [PNPM, "install", "--lockfile-only", "--ignore-scripts"]
    else:
        cmd = [NPX, "--yes", "yarn@1.22.22", "install", "--ignore-scripts", "--no-progress", "--non-interactive"]
    # Run outside this repository, so package managers do not pick up the ACE workspace settings.
    env = {**os.environ, "COREPACK_ENABLE_STRICT": "0"}
    with tempfile.TemporaryDirectory() as tmp:
        work = os.path.join(tmp, app)
        shutil.copytree(d, work)
        subprocess.run(cmd, cwd=work, check=True, stdout=subprocess.DEVNULL, env=env)
        for f in ("package-lock.json", "pnpm-lock.yaml", "yarn.lock"):
            if os.path.exists(os.path.join(work, f)):
                shutil.copy(os.path.join(work, f), os.path.join(d, f))


COMMON_NODE = {".gitignore": "node_modules\n.next\ndist\n", ".nvmrc": "22\n"}
COMMON_PY = {".gitignore": "__pycache__\n.venv\n", ".python-version": "3.12\n"}


def node_http(name: str, health: str, esm: bool = False, port_fallback: str = "3000") -> None:
    body = f"""
const port = Number(process.env.PORT) || {port_fallback};
http
  .createServer((req, res) => {{
    if (req.url === '{health}') {{
      res.writeHead(200, {{ 'content-type': 'application/json' }});
      res.end('{HEALTH_OK}');
      return;
    }}
    res.writeHead(200, {{ 'content-type': 'text/plain' }});
    res.end('ACE corpus {name}\\n');
  }})
  .listen(port, () => console.log(`listening on ${{port}}`));
"""
    imp = "import http from 'node:http';\n" if esm else "const http = require('node:http');\n"
    extra = {"type": "module"} if esm else {}
    write(name, {**COMMON_NODE, "package.json": pkg(name, **extra), "server.js": imp + body})
    lock(name)


def express(name: str, health: str, pm: str = "npm", router: bool = False, static: bool = False) -> None:
    route = (
        f"const api = express.Router();\napi.get('{health.removeprefix('/api')}', (_req, res) => res.json({{ status: 'ok' }}));\napp.use('/api', api);\n"
        if router
        else f"app.get('{health}', (_req, res) => res.json({{ status: 'ok' }}));\n"
    )
    files = {
        **COMMON_NODE,
        "package.json": pkg(name, {"express": "5.1.0"}, **({"packageManager": "pnpm@12.30.1"} if pm == "pnpm" else {})),
        "server.js": f"""
const express = require('express');
const app = express();
{route}{"app.use(express.static('public'));" if static else f"app.get('/', (_req, res) => res.type('text').send('ACE corpus {name}'));"}
const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`listening on ${{port}}`));
""",
    }
    if static:
        files["public/index.html"] = f"<!doctype html><title>{name}</title><p>ACE corpus {name}</p>\n"
    write(name, files)
    lock(name, pm)


def express_ts(name: str) -> None:
    write(
        name,
        {
            **COMMON_NODE,
            "package.json": pkg(
                name,
                {"express": "5.1.0"},
                {"typescript": "5.9.3", "@types/express": "5.0.3", "@types/node": "22.20.8"},
                {"build": "tsc", "start": "node dist/server.js"},
            ),
            "tsconfig.json": json.dumps(
                {"compilerOptions": {"target": "ES2022", "module": "commonjs", "outDir": "dist", "strict": True, "esModuleInterop": True, "skipLibCheck": True}, "include": ["src"]},
                indent=2,
            )
            + "\n",
            "src/server.ts": f"""
import express from 'express';

const app = express();
app.get('/health', (_req, res) => {{
  res.json({{ status: 'ok' }});
}});
app.get('/', (_req, res) => {{
  res.type('text').send('ACE corpus {name}');
}});
const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`listening on ${{port}}`));
""",
        },
    )
    lock(name)


def fastify(name: str) -> None:
    write(
        name,
        {
            **COMMON_NODE,
            "package.json": pkg(name, {"fastify": "5.4.0"}),
            "server.js": f"""
const fastify = require('fastify')();
fastify.get('/api/health', async () => ({{ status: 'ok' }}));
fastify.get('/', async (_req, reply) => reply.type('text/plain').send('ACE corpus {name}'));
fastify.listen({{ port: Number(process.env.PORT) || 3000, host: '0.0.0.0' }});
""",
        },
    )
    lock(name)


def koa(name: str) -> None:
    write(
        name,
        {
            **COMMON_NODE,
            "package.json": pkg(name, {"koa": "3.0.1"}),
            "server.js": f"""
const Koa = require('koa');
const app = new Koa();
app.use((ctx) => {{
  if (ctx.path === '/healthz') ctx.body = {{ status: 'ok' }};
  else ctx.body = 'ACE corpus {name}';
}});
app.listen(Number(process.env.PORT) || 3000);
""",
        },
    )
    lock(name)


def hono(name: str) -> None:
    write(
        name,
        {
            **COMMON_NODE,
            "package.json": pkg(name, {"hono": "4.9.4", "@hono/node-server": "1.19.0"}, type="module"),
            "server.js": f"""
import {{ serve }} from '@hono/node-server';
import {{ Hono }} from 'hono';

const app = new Hono();
app.get('/api/health', (c) => c.json({{ status: 'ok' }}));
app.get('/', (c) => c.text('ACE corpus {name}'));
serve({{ fetch: app.fetch, port: Number(process.env.PORT) || 3000 }});
""",
        },
    )
    lock(name)


NEXT_DEPS = {"next": "15.5.31", "react": "19.1.10", "react-dom": "19.1.10"}
NEXT_DEV = {"typescript": "5.9.3", "@types/react": "19.1.17", "@types/node": "22.20.8"}
NEXT_SCRIPTS = {"dev": "next dev", "build": "next build", "start": "next start"}
TSCONFIG = json.dumps(
    {
        "compilerOptions": {
            "target": "ES2022", "lib": ["dom", "dom.iterable", "esnext"], "skipLibCheck": True, "strict": True,
            "noEmit": True, "esModuleInterop": True, "module": "esnext", "moduleResolution": "bundler",
            "resolveJsonModule": True, "isolatedModules": True, "jsx": "preserve", "incremental": True,
            "plugins": [{"name": "next"}],
        },
        "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
        "exclude": ["node_modules"],
    },
    indent=2,
) + "\n"
NEXT_ENV = '/// <reference types="next" />\n/// <reference types="next/image-types/global" />\n'


def next_app(name: str, src: bool = False, standalone: bool = False, pm: str = "npm", api_only: bool = False) -> None:
    base = "src/app" if src else "app"
    files = {
        **COMMON_NODE,
        "package.json": pkg(name, NEXT_DEPS, NEXT_DEV, NEXT_SCRIPTS, **({"packageManager": "pnpm@12.30.1"} if pm == "pnpm" else {})),
        "tsconfig.json": TSCONFIG,
        "next-env.d.ts": NEXT_ENV,
        f"{base}/layout.tsx": f"""
export const metadata = {{ title: '{name}' }};

export default function RootLayout({{ children }}: {{ children: React.ReactNode }}) {{
  return (
    <html lang="en">
      <body>{{children}}</body>
    </html>
  );
}}
""",
        f"{base}/api/health/route.ts": "export function GET() {\n  return Response.json({ status: 'ok' });\n}\n",
    }
    if api_only:
        files[f"{base}/route.ts"] = f"export function GET() {{\n  return new Response('ACE corpus {name}');\n}}\n"
        del files[f"{base}/layout.tsx"]
    else:
        files[f"{base}/page.tsx"] = f"export default function Home() {{\n  return <main>{{'ACE corpus {name}'}}</main>;\n}}\n"
    if standalone:
        files["next.config.mjs"] = "export default { output: 'standalone' };\n"
    write(name, files)
    lock(name, pm)


def next_pages(name: str) -> None:
    write(
        name,
        {
            **COMMON_NODE,
            "package.json": pkg(name, NEXT_DEPS, NEXT_DEV, NEXT_SCRIPTS),
            "tsconfig.json": TSCONFIG,
            "next-env.d.ts": NEXT_ENV,
            "pages/index.tsx": f"export default function Home() {{\n  return <main>{{'ACE corpus {name}'}}</main>;\n}}\n",
            "pages/api/health.ts": "import type { NextApiRequest, NextApiResponse } from 'next';\n\nexport default function handler(_req: NextApiRequest, res: NextApiResponse) {\n  res.status(200).json({ status: 'ok' });\n}\n",
        },
    )
    lock(name)


FASTAPI_REQ = "fastapi==0.115.6\nuvicorn==0.34.0\n"


def fastapi_app(name: str, health: str = "/api/health", module: str = "main.py", extra: str = "") -> None:
    code = f"""
from fastapi import FastAPI
from fastapi.responses import PlainTextResponse

app = FastAPI()
{extra}

@app.get("{health}")
def health() -> dict:
    return {{"status": "ok"}}


@app.get("/", response_class=PlainTextResponse)
def home() -> str:
    return "ACE corpus {name}"
"""
    files = {**COMMON_PY, "requirements.txt": FASTAPI_REQ, module: code}
    if "/" in module:
        files[os.path.join(os.path.dirname(module), "__init__.py")] = ""
    write(name, files)


def flask_app(name: str, health: str = "/health") -> None:
    write(
        name,
        {
            **COMMON_PY,
            "requirements.txt": "flask==3.1.1\nwaitress==3.0.2\n",
            "main.py": f"""
import os

from flask import Flask
from waitress import serve

app = Flask(__name__)


@app.get("{health}")
def health():
    return {{"status": "ok"}}


@app.get("/")
def home():
    return "ACE corpus {name}"


if __name__ == "__main__":
    serve(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
""",
        },
    )


def python_stdlib(name: str) -> None:
    write(
        name,
        {
            **COMMON_PY,
            "requirements.txt": "# standard library only\n",
            "main.py": f"""
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/api/health":
            body, kind = json.dumps({{"status": "ok"}}).encode(), "application/json"
        else:
            body, kind = b"ACE corpus {name}", "text/plain"
        self.send_response(200)
        self.send_header("content-type", kind)
        self.end_headers()
        self.wfile.write(body)


ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8000"))), Handler).serve_forever()
""",
        },
    )


def node_secrets(name: str) -> None:
    """Reads secrets from the environment; must still start (and say so) when they are not set."""
    write(
        name,
        {
            **COMMON_NODE,
            ".env.example": "DATABASE_URL=\nSTRIPE_SECRET_KEY=\n",
            "package.json": pkg(name),
            "server.js": f"""
const http = require('node:http');

const db = process.env.DATABASE_URL ? 'configured' : 'not configured';
const stripe = process.env.STRIPE_SECRET_KEY ? 'configured' : 'not configured';
http
  .createServer((req, res) => {{
    if (req.url === '/api/health') {{
      res.writeHead(200, {{ 'content-type': 'application/json' }});
      res.end('{HEALTH_OK}');
      return;
    }}
    res.writeHead(200, {{ 'content-type': 'text/plain' }});
    res.end(`ACE corpus {name} (database ${{db}}, payments ${{stripe}})\\n`);
  }})
  .listen(Number(process.env.PORT) || 3000);
""",
        },
    )
    lock(name)


VITE_SCRIPTS = {"dev": "vite", "build": "vite build", "preview": "vite preview"}


def vite_site(name: str, react: bool = False) -> None:
    """Static single-page site built by Vite (deployed to S3 + CloudFront, no server)."""
    files = {
        **COMMON_NODE,
        "index.html": f"""<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>{name}</title></head>
  <body>
    <div id="root">ACE corpus {name}</div>
    <script type="module" src="/src/main.{'jsx' if react else 'js'}"></script>
  </body>
</html>
""",
    }
    if react:
        files["package.json"] = pkg(
            name,
            {"react": "19.1.10", "react-dom": "19.1.10"},
            {"vite": "7.3.8", "@vitejs/plugin-react": "5.2.0"},
            VITE_SCRIPTS,
            type="module",
        )
        files["vite.config.js"] = "import react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({ plugins: [react()] });\n"
        files["src/main.jsx"] = f"""import {{ createRoot }} from 'react-dom/client';

function App() {{
  return <h1>ACE corpus {name}</h1>;
}}

createRoot(document.getElementById('root')).render(<App />);
"""
    else:
        files["package.json"] = pkg(name, None, {"vite": "7.3.8"}, VITE_SCRIPTS, type="module")
        files["src/main.js"] = f"document.getElementById('root').textContent = 'ACE corpus {name}';\n"
    write(name, files)
    lock(name)


def main() -> None:
    only = set(sys.argv[1:])
    apps = {
        "node-http-cjs": lambda n: node_http(n, "/api/health"),
        "node-http-esm": lambda n: node_http(n, "/health", esm=True),
        "node-http-port-8080": lambda n: node_http(n, "/healthz", port_fallback="8080"),
        "express-basic": lambda n: express(n, "/api/health"),
        "express-router": lambda n: express(n, "/api/health", router=True),
        "express-static": lambda n: express(n, "/health", static=True),
        "express-pnpm": lambda n: express(n, "/api/health", pm="pnpm"),
        "express-yarn": lambda n: express(n, "/api/health", pm="yarn"),
        "express-ts": express_ts,
        "fastify-basic": fastify,
        "koa-basic": koa,
        "hono-node": hono,
        "next-app-router": next_app,
        "next-src-dir": lambda n: next_app(n, src=True),
        "next-standalone": lambda n: next_app(n, standalone=True),
        "next-pnpm": lambda n: next_app(n, pm="pnpm"),
        "next-api-only": lambda n: next_app(n, api_only=True),
        "next-pages-router": next_pages,
        "fastapi-basic": fastapi_app,
        "fastapi-healthz": lambda n: fastapi_app(n, "/healthz"),
        "fastapi-app-package": lambda n: fastapi_app(n, module="app/main.py"),
        "fastapi-models": lambda n: fastapi_app(
            n, extra="from pydantic import BaseModel\n\n\nclass Item(BaseModel):\n    name: str\n\n\n@app.post('/items')\ndef create(item: Item) -> Item:\n    return item\n"
        ),
        "flask-basic": flask_app,
        "flask-api-health": lambda n: flask_app(n, "/api/health"),
        "python-stdlib": python_stdlib,
        "node-http-secrets": node_secrets,
        "flask-healthz": lambda n: flask_app(n, "/healthz"),
        "vite-react": lambda n: vite_site(n, react=True),
        "vite-vanilla": vite_site,
    }
    for name, make in apps.items():
        if only and name not in only:
            continue
        print("making", name, flush=True)
        make(name)


if __name__ == "__main__":
    main()
