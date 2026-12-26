import type { FixKind, Pillar, Severity } from '@ace/schemas';
import type { DetectedApp, DetectedService } from '../detect.js';
import type { Workspace } from '../workspace.js';

export interface RuleContext {
  ws: Workspace;
  app: DetectedApp;
  /** The user allowed looking up package names on osv.dev. */
  online: boolean;
  /** Files belonging to a service (nested services excluded). */
  filesOf(service: DetectedService): string[];
}

/** What a rule reports before it is turned into a public Finding. */
export interface RawFinding {
  message: string;
  file?: string | undefined;
  line?: number | undefined;
  service?: string | undefined;
  evidence?: string | undefined;
  /** Whether this specific occurrence can be fixed automatically. */
  fixable?: boolean | undefined;
  /** Overrides the rule's severity for this occurrence. */
  severity?: Severity | undefined;
}

/** A full-file replacement. `before` is null when the file is new. */
export interface FilePatch {
  path: string;
  before: string | null;
  after: string;
}

export interface Rule {
  id: string;
  pillar: Pillar;
  severity: Severity;
  title: string;
  /** Plain-language explanation of why this matters, for non-experts. */
  why: string;
  /** What to do about it, in plain language. */
  howToFix: string;
  fix: FixKind;
  /** Needs the internet; skipped unless the user turned online checks on. */
  online?: boolean;
  check(ctx: RuleContext): Promise<RawFinding[]>;
  applyFix?(ctx: RuleContext, finding: RawFinding): Promise<FilePatch[]>;
}
