import { describe, expect, it } from 'vitest';
import { plannedChanges, shouldCreateProvider } from './connect.js';

const github = 'arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com';
const managed = 'module.bootstrap.aws_iam_openid_connect_provider.github[0]';

describe('ace connect', () => {
  it('creates the GitHub sign-in provider only when the account has none', () => {
    expect(shouldCreateProvider([], [])).toBe(true);
    expect(shouldCreateProvider([], ['arn:aws:iam::1:oidc-provider/example.com'])).toBe(true);
    // A second app in the same account must reuse it (AWS allows one per URL).
    expect(shouldCreateProvider([], [github])).toBe(false);
  });
  it('keeps the provider when this app already manages it, so a re-run never deletes it', () => {
    expect(shouldCreateProvider([managed], [github])).toBe(true);
  });
  it('lists real changes and keeps deletes visible', () => {
    const rc = (address: string, ...actions: string[]) => ({
      address,
      type: 't',
      change: { actions },
    });
    const json = JSON.stringify({
      resource_changes: [
        rc('a', 'no-op'),
        rc('b', 'read'),
        rc('c', 'create'),
        rc('d', 'delete', 'create'),
      ],
    });
    expect(plannedChanges(json).map((c) => c.address)).toEqual(['c', 'd']);
    expect(plannedChanges(json)[1]?.actions).toContain('delete');
    expect(plannedChanges('{}')).toEqual([]);
  });
});
