// Compares `ace ai review --json` output with the planted problems.
// Usage: node evals/ai/score.mjs <app> <review.json> [minimum found]
import { readFileSync } from 'node:fs';

const [app, file, min = '1'] = process.argv.slice(2);
const expected = JSON.parse(readFileSync(new URL('./expected.json', import.meta.url), 'utf8'))[app];
const review = JSON.parse(readFileSync(file, 'utf8'));

// The right line is not enough: the explanation must describe the planted problem.
const hit = (e, f) =>
  f.file === e.file &&
  f.line >= e.lines[0] &&
  f.line <= e.lines[1] &&
  new RegExp(e.says, 'i').test(`${f.title}. ${f.problem}`);
const found = expected.filter((e) => review.findings.some((f) => hit(e, f)));
const extra = review.findings.filter((f) => !expected.some((e) => hit(e, f)));

const lines = [
  `### AI review of ${app} with ${review.model}`,
  `Found **${found.length} of ${expected.length}** planted problems; ${extra.length} other finding(s); ${review.discarded} dropped for quoting code that does not exist.`,
  ...expected.map((e) => `- ${found.includes(e) ? '✅' : '❌'} ${e.problem}`),
  ...extra.map((f) => `- ➕ ${f.file}:${f.line} ${f.title}: ${f.problem}`),
];
console.log(lines.join('\n'));
if (found.length < Number(min)) process.exit(1);
