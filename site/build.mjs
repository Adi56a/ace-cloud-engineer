// Builds the documentation site (site/dist) from the rule catalogue and the getting-started guide.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const { RULES } = await import(pathToFileURL(join(root, 'packages/engine/dist/index.js')).href);
const REPO = 'https://github.com/Adi56a/ace-cloud-engineer';

const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https:[^)\s]+)\)/g, '<a href="$2">$1</a>');

/** Enough Markdown for our own guide: headings, lists, code blocks, paragraphs. */
function markdown(text) {
  const out = [];
  let list = null;
  let code = null;
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('```')) {
      if (code) out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      else close();
      code = code ? null : [];
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const heading = /^(#{1,3}) (.+)/.exec(line);
    const item = /^(?:(-)|\d+\.) (.+)/.exec(line);
    if (heading) {
      close();
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
    } else if (item) {
      const kind = item[1] ? 'ul' : 'ol';
      if (list !== kind) {
        close();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline(item[2])}</li>`);
    } else if (line.trim()) {
      close();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  close();
  return out.join('\n');
}

const CSS = `:root{color-scheme:light dark;--bg:#fff;--fg:#0f172a;--dim:#475569;--line:#e2e8f0;--soft:#f8fafc;--accent:#4338ca}
@media(prefers-color-scheme:dark){:root{--bg:#0b1120;--fg:#e2e8f0;--dim:#94a3b8;--line:#1e293b;--soft:#111a2e;--accent:#a5b4fc}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,sans-serif}
main,header{max-width:46rem;margin:auto;padding:0 1.25rem}header{display:flex;flex-wrap:wrap;gap:.25rem 1.25rem;padding-block:1rem;border-bottom:1px solid var(--line)}
header b{margin-right:auto}a{color:var(--accent)}h1{font-size:2rem;line-height:1.2;margin-top:2.5rem}h2{margin-top:2.5rem}
pre{overflow:auto;background:var(--soft);border:1px solid var(--line);border-radius:.5rem;padding:1rem}code{font-size:.875em}
details{border-bottom:1px solid var(--line);padding:.75rem 0}summary{cursor:pointer;font-weight:600}summary small{color:var(--dim);font-weight:400}
.dim{color:var(--dim)}footer{margin:4rem 0 2rem;color:var(--dim);font-size:.875rem}`;

const page = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="ACE checks apps built with AI before launch, explains problems in plain language and fixes some of them.">
<style>${CSS}</style></head><body>
<header><b>ACE</b><a href="index.html">Home</a><a href="start.html">Get started</a><a href="rules.html">Rules</a><a href="${REPO}">GitHub</a></header>
<main>${body}<footer>Open source under Apache-2.0. ACE runs on your computer; this site uses no cookies or tracking.</footer></main></body></html>
`;

const PILLARS = {
  security: 'Security',
  configuration: 'Configuration',
  reliability: 'Reliability',
  observability: 'Observability',
  cost: 'AI cost',
};
const rules = Object.entries(PILLARS)
  .map(
    ([id, name]) =>
      `<h2>${name}</h2>${RULES.filter((r) => r.pillar === id)
        .map(
          (r) =>
            `<details id="${r.id}"><summary>${esc(r.title)} <small>${r.severity} · ${r.id}${r.fix === 'auto' ? ' · automatic fix' : ''}${r.online ? ' · only with --online' : ''}</small></summary><p>${esc(r.why)}</p><p><strong>How to fix:</strong> ${esc(r.howToFix)}</p></details>`,
        )
        .join('')}`,
  )
  .join('');

const home = `<h1>Check your AI-built app before you launch it</h1>
<p>ACE looks for the problems that AI coding tools often leave behind: leaked keys, databases open to everyone, settings that only work on your computer. You get a score out of 100 and a plain explanation of each problem. ACE can fix some of them for you.</p>
<p><a href="start.html">Get started</a></p>
<h2>What it does</h2>
<ul><li><strong>Check:</strong> ${RULES.length} rules for Next.js, Node.js, Vite and Python apps. Runs on your computer.</li>
<li><strong>Fix:</strong> shows the exact change first and writes nothing until you confirm.</li>
<li><strong>Guard:</strong> a GitHub Action that checks every pull request.</li>
<li><strong>Go live:</strong> puts the app in your own AWS account, with the price shown first and automatic rollback.</li></ul>
<h2>What we saw in 51 public apps</h2>
<p>We checked 51 public repositories that carry marks of AI coding tools. 40 use a package with a known serious security hole, 30 have no health check, and 21 contain an address that only works on the developer's computer. This was a keyword search, not a random sample. <a href="${REPO}/blob/main/docs/research/corpus-log.md">Method and numbers</a></p>`;

await mkdir(join(here, 'dist'), { recursive: true });
const write = (name, title, body) => writeFile(join(here, 'dist', name), page(title, body));
await write('index.html', 'ACE: check your AI-built app before launch', home);
await write(
  'start.html',
  'Get started with ACE',
  markdown(await readFile(join(root, 'docs/GETTING_STARTED.md'), 'utf8')),
);
await write(
  'rules.html',
  'ACE rules',
  `<h1>What ACE checks</h1><p class="dim">Critical issues keep the score at 59 or lower.</p>${rules}`,
);
console.log(`site built: 3 pages, ${RULES.length} rules`);
