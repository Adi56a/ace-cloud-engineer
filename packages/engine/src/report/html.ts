import type { CheckReport } from '@ace/schemas';
import { getRule } from '../rules/index.js';

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch,
  );

/** Self-contained, shareable HTML report (no external resources). */
export function renderHtml(report: CheckReport): string {
  const color = report.score >= 80 ? '#16a34a' : report.score >= 60 ? '#d97706' : '#dc2626';
  const rows = report.findings
    .map((f) => {
      const rule = getRule(f.ruleId);
      const loc = f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : (f.service ?? '');
      return `<details class="f"><summary><span class="sev ${f.severity}">${f.severity}</span> <b>${esc(f.title ?? f.ruleId)}</b> <code>${esc(loc)}</code></summary>
<p>${esc(f.message)}</p>${rule ? `<p><b>Why it matters:</b> ${esc(rule.why)}</p><p><b>How to fix:</b> ${esc(rule.howToFix)}</p>` : ''}
<p class="meta">${esc(f.ruleId)}${f.fixAvailable ? ' · auto-fix available (<code>ace fix</code>)' : ''}</p></details>`;
    })
    .join('\n');
  const pillars = report.pillars
    .map(
      (p) =>
        `<div class="p"><div class="n">${p.score}</div><div>${esc(p.pillar)}</div><small>${p.findings} issue(s)</small></div>`,
    )
    .join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ACE Launch Check: ${report.score}/100</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;color:#0f172a;background:#f8fafc}
h1{font-size:1.3rem;margin:0}.top{display:flex;align-items:center;gap:1.5rem;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:1.25rem}
.score{font-size:3rem;font-weight:800;color:${color}}.ps{display:grid;grid-template-columns:repeat(5,1fr);gap:.5rem;margin:1rem 0}
.p{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:.6rem;text-align:center;text-transform:capitalize}.p .n{font-size:1.4rem;font-weight:700}
.f{background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin:.5rem 0;padding:.6rem .9rem}.f summary{cursor:pointer}
.sev{display:inline-block;min-width:4.5rem;text-align:center;border-radius:6px;font-size:.75rem;font-weight:700;text-transform:uppercase;padding:.1rem .4rem;color:#fff}
.critical{background:#dc2626}.high{background:#c026d3}.medium{background:#d97706}.low{background:#0891b2}.info{background:#64748b}
code{font-size:.85em;color:#475569}.meta,small{color:#64748b;font-size:.8rem}
</style></head><body>
<div class="top"><div class="score">${report.score}</div><div><h1>Production Readiness Score</h1>
<small>${esc(report.root)} · ${esc(report.scannedAt)} · ${report.filesScanned} files · ACE ${esc(report.tool.version)}</small></div></div>
<div class="ps">${pillars}</div>
${(report.notes ?? []).map((n) => `<p><strong>Note:</strong> ${esc(n)}</p>`).join('')}
${rows || '<p>No issues found by the current rules.</p>'}
<p class="meta">Generated locally by ACE. No code left this machine.</p>
</body></html>
`;
}
