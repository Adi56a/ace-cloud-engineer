import { child, children, dotted, isCall, type Node, objectKeys } from '../ast.js';

/** Calls that cost money per use. Anthropic's messages.create always needs max_tokens. */
const LLM_CALL =
  /(?:\.chat\.completions\.(?:create|parse|stream)|\.responses\.(?:create|parse|stream)|\.messages\.(?:create|stream)|\.generateContent(?:Stream)?|\.images\.(?:generate|edit))$|^(?:generateText|streamText|generateObject|streamObject)$/;
const LIMIT = /^(?:max_?(?:completion_|output_)?tokens|maxTokens|maxOutputTokens|max_tokens)$/i;

export function isLlmCall(n: Node): boolean {
  return isCall(n) && LLM_CALL.test(dotted(child(n, 'callee')));
}

/** True only when the call's options are fully visible and contain no output limit. */
export function lacksTokenLimit(n: Node): boolean {
  const name = dotted(child(n, 'callee'));
  if (/\.(?:messages|images)\./.test(name)) return false;
  const arg = children(n, 'arguments')[0];
  if (arg?.type !== 'ObjectExpression') return false;
  // Other libraries also have a generateObject(); the AI SDK's always takes a model.
  if (!name.includes('.') && !objectKeys(arg)?.includes('model')) return false;
  const visit = (o: Node): boolean => {
    const keys = objectKeys(o);
    if (keys === null || keys.some((k) => LIMIT.test(k))) return true;
    return children(o, 'properties').some((p) => {
      const key = String(child(p, 'key')?.name ?? '');
      if (!/^(config|generationConfig)$/.test(key)) return false;
      const value = child(p, 'value');
      return value?.type !== 'ObjectExpression' || visit(value);
    });
  };
  return !visit(arg);
}

export const PY_LLM =
  /\.(?:chat\.completions\.create|responses\.create|messages\.create|generate_content|ChatCompletion\.create)\s*\(/g;

/** Text of a Python call from its opening parenthesis to the matching one. */
export function pyCall(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}
