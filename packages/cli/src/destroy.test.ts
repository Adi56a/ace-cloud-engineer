import { describe, expect, it } from 'vitest';
import { dataLoss, isStateBucketOf } from './destroy.js';

describe('ace destroy', () => {
  it('only accepts the state bucket ACE made for this exact app', () => {
    expect(isStateBucketOf('shop', 'ace-shop-state-20261224131556218400000001')).toBe(true);
    // Another app, whose name merely starts the same.
    expect(isStateBucketOf('shop', 'ace-shop-state-api-state-2026122413155')).toBe(false);
    expect(isStateBucketOf('shop', 'ace-shop-api-state-20261224131556')).toBe(false);
    expect(isStateBucketOf('shop', 'my-photos')).toBe(false);
    expect(isStateBucketOf('shop', 'ace-shop-state-')).toBe(false);
  });
  it('warns about data that cannot come back', () => {
    expect(dataLoss(['module.app.aws_lambda_function.app'])).toEqual([]);
    expect(dataLoss(['module.app.aws_dynamodb_table.app[0]'])[0]).toContain('database');
    expect(dataLoss(['module.site.aws_s3_bucket.site'])[0]).toContain('site files');
  });
});
