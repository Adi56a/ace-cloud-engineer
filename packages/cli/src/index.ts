#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { ENGINE_VERSION } from '@ace/engine';
import { cmdAI } from './ai.js';
import { cmdBadge, cmdCheck, cmdDetect, cmdExplain, cmdFix } from './commands.js';
import { cmdConnect } from './connect.js';
import { cmdDestroy } from './destroy.js';
import { cmdDiagnose } from './diagnose.js';
import { cmdAudit, cmdRequests } from './safety.js';
import { cmdShip } from './ship.js';

const HELP = `ace ${ENGINE_VERSION}: AI Cloud Engineer, the production engineer for apps built with AI

Usage:
  ace check [path]          Production Readiness check (score + findings)
      --format <f>          text (default) | json | sarif | html
      --output <file>       Write the report to a file
      --fail-on <severity>  Exit 1 if a finding at or above this severity exists (for CI)
      --rule <id>           Only run this rule (repeatable)
      --online              Also check your packages for known security holes (sends only
                            package names and versions to osv.dev)
      --verbose             Explain why each issue matters
  ace fix [path]            Preview automatic fixes as a diff (writes nothing)
      --apply               Write the fixes to disk
      --branch <name>       Apply on a new git branch and commit
      --pr                  Apply on a new branch, push, and open a pull request (needs gh)
      --id <id>             Only fix this finding or rule ID (repeatable)
  ace ai                    Show or change the optional AI (off by default)
  ace ai setup --provider <ollama|claude|openai-compatible> [--model <m>] [--base-url <url>]
  ace ai review [path]      Let the AI look for problems the rules cannot see
      --yes                 Send the code (online AI only; without it you see what would be sent)
      --json                Print the result as JSON
  ace ai off                Turn AI off and delete the saved key
  ace explain [rule-id]     Explain a rule in plain language (no id: list all rules)
  ace badge [path]          Write a score badge for your README (.ace/badge.svg)
  ace detect [path]         Show the detected services (stack, commands, env vars)
  ace ui [path]             Open the visual interface in your browser (local only)
      --port <n>            Port to use (default: random)
      --no-open             Don't open a browser automatically
  ace serve --desktop       Engine server for ACE Desktop (started by the desktop app)
  ace ship [path]           Plan an AWS deployment and show what it costs (creates nothing)
      --write               Add Dockerfile, infra/ (OpenTofu) and the deploy workflow to the repo
      --repo <owner/name>   GitHub repository (default: the origin remote)
      --region <r>          AWS region (default us-east-1)
      --name <app>          App name used for AWS resources
      --json                Print the plan as JSON
  ace connect [path]        Show the one-time AWS + GitHub setup for a shipped app
      --yes                 Do it (needs aws, tofu and gh, signed in)
  ace destroy [path]        Show what removing the app from AWS would delete (deletes nothing)
      --confirm <app>       Delete it: type the app name
      --all                 Also remove the one-time setup (role, registry, state bucket)
  ace diagnose [path]       Read the deployed app's AWS logs and explain failures (read-only)
      --since <hours>       How far back to look (default 24)
      --name <app>          App name (default: from infra/app/main.tf)
      --json                Print findings as JSON (exit 3 if a critical one is found)
  ace requests [list]       Action requests waiting for your approval
  ace requests create <type> --target <name> [--env preview|production] [--param k=v]
  ace requests approve <id> [--confirm <target>]   Sign with your local approval key
  ace requests reject <id>
  ace audit [--verify]      Show the tamper-evident audit log, or check it is intact
  ace mcp                   Run as an MCP server for Claude Code, Cursor and other AI agents

Everything runs on your computer. Code is only sent out if you set up an online AI and confirm.
`;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      format: { type: 'string', short: 'f', default: 'text' },
      output: { type: 'string', short: 'o' },
      'fail-on': { type: 'string' },
      rule: { type: 'string', multiple: true },
      verbose: { type: 'boolean' },
      online: { type: 'boolean' },
      apply: { type: 'boolean' },
      branch: { type: 'string' },
      pr: { type: 'boolean' },
      id: { type: 'string', multiple: true },
      port: { type: 'string' },
      'no-open': { type: 'boolean' },
      desktop: { type: 'boolean' },
      env: { type: 'string' },
      target: { type: 'string' },
      param: { type: 'string', multiple: true },
      plan: { type: 'string' },
      reason: { type: 'string' },
      confirm: { type: 'string' },
      agent: { type: 'boolean' },
      verify: { type: 'boolean' },
      write: { type: 'boolean' },
      repo: { type: 'string' },
      region: { type: 'string' },
      name: { type: 'string' },
      json: { type: 'boolean' },
      since: { type: 'string' },
      yes: { type: 'boolean' },
      all: { type: 'boolean' },
      provider: { type: 'string' },
      model: { type: 'string' },
      'base-url': { type: 'string' },
    },
  });
  const [command, arg] = positionals;
  if (values.version) {
    process.stdout.write(`${ENGINE_VERSION}\n`);
    return 0;
  }
  if (values.help || !command || command === 'help') {
    process.stdout.write(HELP);
    return 0;
  }
  const path = arg ?? '.';
  switch (command) {
    case 'check':
      return cmdCheck(path, {
        format: values.format ?? 'text',
        output: values.output,
        failOn: values['fail-on'],
        rules: values.rule,
        verbose: values.verbose,
        online: values.online,
      });
    case 'fix':
      return cmdFix(path, {
        apply: values.apply,
        branch: values.branch,
        pr: values.pr,
        ids: values.id,
      });
    case 'ai':
      return cmdAI(arg, positionals[2], {
        provider: values.provider,
        model: values.model,
        baseUrl: values['base-url'],
        yes: values.yes,
        json: values.json,
      });
    case 'explain':
      return cmdExplain(arg);
    case 'badge':
      return cmdBadge(path);
    case 'detect':
      return cmdDetect(path);
    case 'ui':
    case 'serve': {
      const { startServer } = await import('./server.js');
      const port = values.port ? Number(values.port) : undefined;
      if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
        process.stderr.write('--port must be a number between 1 and 65535\n');
        return 2;
      }
      await startServer({
        projectPath: command === 'ui' ? path : arg,
        port,
        open: command === 'ui' && !values['no-open'],
        desktop: command === 'serve' && values.desktop === true,
      });
      return -1; // keep running
    }
    case 'ship':
      return cmdShip(path, {
        write: values.write,
        repo: values.repo,
        region: values.region,
        name: values.name,
        json: values.json,
      });
    case 'connect':
      return cmdConnect(path, { yes: values.yes });
    case 'destroy':
      return cmdDestroy(path, { confirm: values.confirm, all: values.all });
    case 'diagnose':
      return cmdDiagnose(path, {
        name: values.name,
        region: values.region,
        since: values.since,
        json: values.json,
      });
    case 'requests':
      return cmdRequests(arg, positionals[2], values);
    case 'audit':
      return cmdAudit(arg === 'verify' || values.verify === true);
    case 'mcp': {
      const { startMcpServer } = await import('./mcp.js');
      await startMcpServer();
      return -1; // keep running
    }
    default:
      process.stderr.write(`Unknown command: ${command}\n\n${HELP}`);
      return 2;
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    if (code >= 0) process.exitCode = code;
  },
  (e: unknown) => {
    process.stderr.write(`ace: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  },
);
