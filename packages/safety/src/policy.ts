import type { ActionType, Environment, RiskLevel } from '@ace/schemas';

type Params = Record<string, string | number | boolean>;

interface ActionSpec {
  /** Risk per environment. */
  risk: Record<Environment, RiskLevel>;
  /** Allowed params and their checks. Unknown params are rejected. */
  params: Record<string, (v: string | number | boolean) => boolean>;
  required?: readonly string[];
}

const isInt = (min: number, max: number) => (v: string | number | boolean) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isRef = (v: string | number | boolean) =>
  typeof v === 'string' && /^[A-Za-z0-9._:/@-]{1,200}$/.test(v);
const isName = (v: string | number | boolean) =>
  typeof v === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(v);
const isBool = (v: string | number | boolean) => typeof v === 'boolean';

/** The allow-list: action types, their risk, and bounded parameters (docs/SECURITY.md rule 4). */
export const ACTIONS: Record<ActionType, ActionSpec> = {
  'fix.apply': {
    risk: { local: 2, preview: 2, production: 2 },
    params: { findings: isInt(1, 500) },
  },
  'ship.bundle': { risk: { local: 2, preview: 2, production: 2 }, params: { files: isInt(1, 50) } },
  'deploy.create': {
    risk: { local: 2, preview: 2, production: 3 },
    params: { image: isRef, commit: isRef },
    required: ['image'],
  },
  'deploy.rollback': {
    risk: { local: 2, preview: 2, production: 3 },
    params: { toImage: isRef },
    required: ['toImage'],
  },
  'service.scale': {
    risk: { local: 2, preview: 2, production: 3 },
    params: { min: isInt(0, 10), max: isInt(1, 20) },
    required: ['min', 'max'],
  },
  'secret.rotate': {
    risk: { local: 3, preview: 3, production: 3 },
    params: { name: isName },
    required: ['name'],
  },
  'infra.setup': {
    risk: { local: 3, preview: 3, production: 3 },
    params: { resources: isInt(0, 100) },
  },
  'infra.destroy': { risk: { local: 4, preview: 4, production: 4 }, params: { keepData: isBool } },
};

export function classify(type: ActionType, environment: Environment): RiskLevel {
  return ACTIONS[type].risk[environment];
}

export function validateParams(type: ActionType, params: Params): string[] {
  const spec = ACTIONS[type];
  const errors: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    const check = spec.params[k];
    if (!check) errors.push(`Parameter "${k}" is not allowed for ${type}.`);
    else if (!check(v)) errors.push(`Parameter "${k}" has an invalid value.`);
  }
  for (const k of spec.required ?? [])
    if (!(k in params)) errors.push(`Parameter "${k}" is required for ${type}.`);
  if (type === 'service.scale' && Number(params.min) > Number(params.max))
    errors.push('min must not exceed max.');
  return errors;
}

export interface Requirement {
  /** 'none': may run without approval. 'approve': explicit yes. 'confirm': type the target name. */
  approval: 'none' | 'approve' | 'confirm';
  /** Who may request it. Agents can never request level 4. */
  agentMayRequest: boolean;
}

export function requirement(risk: RiskLevel): Requirement {
  switch (risk) {
    case 1:
      return { approval: 'none', agentMayRequest: true };
    case 2:
      return { approval: 'approve', agentMayRequest: true };
    case 3:
      return { approval: 'approve', agentMayRequest: true };
    case 4:
      return { approval: 'confirm', agentMayRequest: false };
  }
}

export const RISK_LABEL: Record<RiskLevel, string> = {
  1: 'read',
  2: 'low-risk write',
  3: 'high-risk write',
  4: 'destructive',
};
