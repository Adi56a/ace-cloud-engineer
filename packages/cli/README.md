# ACE: AI Cloud Engineer

Checks apps built with AI before you launch them. You get a score out of 100, a plain explanation of each problem, and automatic fixes for some of them. It runs on your computer; your code is not uploaded.

```sh
npx ace-cloud-engineer check          # score and problems
npx ace-cloud-engineer check --online # also check packages for known security holes
npx ace-cloud-engineer fix            # preview automatic fixes
npx ace-cloud-engineer ui             # the same in your browser
```

Works with Next.js, Node.js (Express, Fastify, Koa, Hono), Vite and Python (FastAPI, Flask). Needs Node.js 22 or newer.

## What it looks for

25 rules in five groups: security (leaked keys, open Supabase and Firebase data, routes that change data without a login check), configuration, reliability, observability and AI cost. `ace explain` lists them all.

## Use it from an AI coding tool

ACE is also an MCP server, so tools such as Claude Code and Cursor can call it. The command is:

```sh
npx -y ace-cloud-engineer mcp
```

## Deploy

`ace ship` plans a deployment to your own AWS account and shows the price before anything is created.

Documentation and source: https://github.com/Adi56a/ace-cloud-engineer (Apache-2.0)
