import {
  firebaseOpenRules,
  noRateLimit,
  supabaseOpenTables,
  unauthenticatedWrite,
} from './access.js';
import { devServerStart, hardcodedLocalhost, runtimeNotPinned, undocumentedEnv } from './config.js';
import { vulnerableDependency } from './dependencies.js';
import { missingHealthCheck, missingLockfile } from './reliability.js';
import {
  endlessCalls,
  envNotInBrowser,
  fixedServerPort,
  llmWithoutLimit,
  noErrorHandler,
  noErrorTracking,
  noGracefulShutdown,
  noMigrations,
  swallowedErrors,
} from './runtime.js';
import {
  clientSideSdk,
  committedSecret,
  corsWildcardCredentials,
  envNotIgnored,
  publicSecretEnv,
} from './security.js';
import type { Rule } from './types.js';

export type { FilePatch, RawFinding, Rule, RuleContext } from './types.js';

/** All rules shipped with this version of the Production Readiness Standard. */
export const RULES: readonly Rule[] = [
  committedSecret,
  publicSecretEnv,
  clientSideSdk,
  corsWildcardCredentials,
  envNotIgnored,
  undocumentedEnv,
  hardcodedLocalhost,
  devServerStart,
  runtimeNotPinned,
  missingHealthCheck,
  missingLockfile,
  supabaseOpenTables,
  firebaseOpenRules,
  unauthenticatedWrite,
  noRateLimit,
  fixedServerPort,
  envNotInBrowser,
  noMigrations,
  noErrorHandler,
  noGracefulShutdown,
  swallowedErrors,
  noErrorTracking,
  llmWithoutLimit,
  endlessCalls,
  vulnerableDependency,
];

export function getRule(id: string): Rule | undefined {
  return RULES.find((r) => r.id === id.toUpperCase());
}
