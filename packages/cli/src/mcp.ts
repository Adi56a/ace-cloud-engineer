import { resolve } from 'node:path';
import { agentBrief } from '@ace/ai';
import {
  detectApp,
  ENGINE_VERSION,
  getRule,
  loadWorkspace,
  planFixes,
  RULES,
  runCheck,
} from '@ace/engine';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

/**
 * MCP server exposing ACE as tools for AI coding agents (Claude Code, Cursor, ...).
 *
 * Security (docs/SECURITY.md §1.1 rule 5 and rule 14): the agent can read and preview,
 * but there is deliberately NO tool that writes files. Applying fixes requires a human
 * (`ace fix --apply`, `ace ui`, or the desktop app).
 */
const TOOLS = [
  {
    name: 'ace_check',
    description:
      'Run the ACE Production Readiness check on a local project. Returns the score (0-100), per-pillar scores and findings (security, configuration, reliability) with file locations. Runs locally; no code leaves the machine.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description:
            'Project directory (absolute, or relative to the current directory). Defaults to ".".',
        },
        rules: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional rule IDs to run, e.g. ["ACE-SEC-001"].',
        },
        online: {
          type: 'boolean',
          description:
            'Also check packages for known security holes. Sends package names and versions (never code) to osv.dev, so ask the user first.',
        },
      },
    },
  },
  {
    name: 'ace_explain',
    description:
      'Explain an ACE rule in plain language: why it matters and how to fix it. Omit ruleId to list all rules.',
    inputSchema: { type: 'object', properties: { ruleId: { type: 'string' } } },
  },
  {
    name: 'ace_detect',
    description:
      'Detect the services in a project (stack, build/start commands, ports, databases, environment variables).',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
  },
  {
    name: 'ace_fix_preview',
    description:
      'Preview ACE automatic fixes as a unified diff. Does NOT modify files. To apply, the user must run "ace fix --apply" (or use "ace ui"); you may also apply equivalent edits yourself with the user\'s approval.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        ids: {
          type: 'array',
          items: { type: 'string' },
          description: 'Finding IDs or rule IDs to fix. Default: all auto-fixable.',
        },
      },
    },
  },
  {
    name: 'ace_review_brief',
    description:
      'Get instructions and a prioritised file list for a deeper production review that YOU (the agent) perform after ace_check: authorization gaps, injection, trusted client input, data loss, unbounded cost. ACE itself calls no AI and sends nothing.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
  },
] as const;

type Args = Record<string, unknown>;
const str = (v: unknown, d: string) => (typeof v === 'string' && v.length > 0 ? v : d);
const strs = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });

async function callTool(name: string, args: Args) {
  switch (name) {
    case 'ace_check': {
      const { report } = await runCheck(resolve(str(args.path, '.')), {
        rules: strs(args.rules),
        online: args.online === true,
      });
      return text(JSON.stringify(report, null, 2));
    }
    case 'ace_explain': {
      if (typeof args.ruleId !== 'string') {
        return text(RULES.map((r) => `${r.id} [${r.severity}] ${r.title}`).join('\n'));
      }
      const rule = getRule(args.ruleId);
      if (!rule) return { ...text(`Unknown rule ${args.ruleId}`), isError: true };
      return text(
        `${rule.id}: ${rule.title}\nSeverity: ${rule.severity}\n\nWhy it matters: ${rule.why}\n\nHow to fix: ${rule.howToFix}`,
      );
    }
    case 'ace_detect': {
      const app = await detectApp(await loadWorkspace(resolve(str(args.path, '.'))));
      return text(JSON.stringify(app.model, null, 2));
    }
    case 'ace_fix_preview': {
      const result = await runCheck(resolve(str(args.path, '.')));
      const plan = await planFixes(result, strs(args.ids));
      if (plan.patches.length === 0) return text('No automatic fixes available.');
      return text(
        `${plan.diff}\n\n${plan.findingIds.length} finding(s) fixable. Nothing was written. Ask the user to run "ace fix --apply" to apply.`,
      );
    }
    case 'ace_review_brief':
      return text(await agentBrief(resolve(str(args.path, '.'))));
    default:
      return { ...text(`Unknown tool ${name}`), isError: true };
  }
}

export async function startMcpServer(): Promise<void> {
  const server = new Server(
    { name: 'ace', version: ENGINE_VERSION },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [...TOOLS] }));
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    try {
      return await callTool(req.params.name, (req.params.arguments ?? {}) as Args);
    } catch (e) {
      return { ...text(`ACE error: ${e instanceof Error ? e.message : String(e)}`), isError: true };
    }
  });
  await server.connect(new StdioServerTransport());
}
