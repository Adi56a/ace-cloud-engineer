import { type ParserPlugin, parse } from '@babel/parser';
import type { Workspace } from './workspace.js';

/** The parts of a syntax-tree node the rules rely on; everything else is read through `get`. */
export interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

const JS = /\.[cm]?[jt]sx?$/;
const cache = new WeakMap<Workspace, Map<string, Node | null>>();

/** Syntax tree of a JS/TS file, or null when it is another language or cannot be parsed. */
export async function astOf(ws: Workspace, path: string): Promise<Node | null> {
  if (!JS.test(path) || path.endsWith('.d.ts')) return null;
  let files = cache.get(ws);
  if (!files) {
    files = new Map();
    cache.set(ws, files);
  }
  const known = files.get(path);
  if (known !== undefined) return known;
  let ast: Node | null = null;
  const text = await ws.read(path);
  // Minified files are other people's code.
  if (text && text.length / (text.split('\n').length + 1) < 400) {
    // In .ts files `<T>x` is a type cast; everywhere else JSX is allowed.
    const plugins: ParserPlugin[] = /\.[cm]?ts$/.test(path)
      ? ['typescript', 'decorators']
      : /\.tsx$/.test(path)
        ? ['typescript', 'jsx', 'decorators']
        : ['jsx', 'decorators'];
    try {
      ast = parse(text, {
        sourceType: 'unambiguous',
        errorRecovery: true,
        allowReturnOutsideFunction: true,
        plugins,
      }).program as unknown as Node;
    } catch {
      ast = null;
    }
  }
  files.set(path, ast);
  return ast;
}

const isNode = (v: unknown): v is Node =>
  typeof v === 'object' && v !== null && typeof (v as Node).type === 'string';

export function child(node: Node | undefined, key: string): Node | undefined {
  const v = node?.[key];
  return isNode(v) ? v : undefined;
}
export function children(node: Node | undefined, key: string): Node[] {
  const v = node?.[key];
  return Array.isArray(v) ? v.filter(isNode) : [];
}

/** Depth-first walk. Return false from `visit` to skip a node's children. */
export function walk(
  node: Node,
  // biome-ignore lint/suspicious/noConfusingVoidType: visitors usually return nothing
  visit: (n: Node, parents: readonly Node[]) => boolean | void,
  parents: Node[] = [],
): void {
  if (visit(node, parents) === false) return;
  parents.push(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key.endsWith('Comments')) continue;
    const v = node[key];
    if (isNode(v)) walk(v, visit, parents);
    else if (Array.isArray(v)) for (const x of v) if (isNode(x)) walk(x, visit, parents);
  }
  parents.pop();
}

/** Dotted name of an expression: `client.chat.completions.create` (calls become `f()`). */
export function dotted(node: Node | undefined): string {
  if (!node) return '';
  switch (node.type) {
    case 'Identifier':
      return String(node.name);
    case 'ThisExpression':
      return 'this';
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      return `${dotted(child(node, 'object'))}.${node.computed ? '[]' : dotted(child(node, 'property'))}`;
    case 'CallExpression':
    case 'OptionalCallExpression':
      return `${dotted(child(node, 'callee'))}()`;
    case 'AwaitExpression':
    case 'TSNonNullExpression':
    case 'TSAsExpression':
    case 'ParenthesizedExpression':
      return dotted(child(node, node.type === 'AwaitExpression' ? 'argument' : 'expression'));
    case 'NewExpression':
      return `new ${dotted(child(node, 'callee'))}`;
    default:
      return '';
  }
}

export const isCall = (n: Node) =>
  n.type === 'CallExpression' || n.type === 'OptionalCallExpression';
export const isFunction = (n: Node | undefined): n is Node =>
  n !== undefined &&
  (n.type === 'ArrowFunctionExpression' ||
    n.type === 'FunctionExpression' ||
    n.type === 'FunctionDeclaration');

/** Property names of an object literal, or null when a spread hides some of them. */
export function objectKeys(node: Node): string[] | null {
  const keys: string[] = [];
  for (const p of children(node, 'properties')) {
    if (p.type === 'SpreadElement') return null;
    const k = child(p, 'key');
    keys.push(String(k?.name ?? k?.value ?? ''));
  }
  return keys;
}
