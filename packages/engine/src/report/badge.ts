import type { CheckReport } from '@ace/schemas';

/** README badge as a self-contained SVG: no badge service sees who reads the README. */
export function renderBadge(report: CheckReport): string {
  const { score } = report;
  const color = score >= 80 ? '#15803d' : score >= 60 ? '#b45309' : '#b91c1c';
  const value = `${score}/100`;
  const left = 78;
  const right = value.length * 7 + 12;
  const w = left + right;
  const label = `ACE check: ${value}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${label}">
  <title>${label}</title>
  <clipPath id="r"><rect width="${w}" height="20" rx="3"/></clipPath>
  <g clip-path="url(#r)"><rect width="${left}" height="20" fill="#334155"/><rect x="${left}" width="${right}" height="20" fill="${color}"/></g>
  <g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle"><text x="${left / 2}" y="14">ACE check</text><text x="${left + right / 2}" y="14">${value}</text></g>
</svg>
`;
}
