// The stage copy's environment (Module 12): live keys removed, Stripe test keys kept.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isRemovedOnStage, stageEnvironment } from '../tools/stage-env.ts';

describe('stageEnvironment', () => {
  const env = {
    PATH: 'C:\Windows',
    SK_STRIPE_SECRET_KEY: 'live1',
    SK_STRIPE_WEBHOOK_SECRET: 'live2',
    SK_STRIPE_TEST_SECRET_KEY: 'test1',
    SK_STRIPE_TEST_WEBHOOK_SECRET: 'test2',
    SK_MATON_KEY: 'mail',
    CLOUDFLARE_API_KEY: 'cf1',
    CLOUDFLARE_EMAIL: 'cf2',
    CLOUDFLARE_ACCOUNT_ID: 'cf3',
    GITHUB_TOKEN: 'gh',
    SOME_PASSWORD: 'pw',
    PORT: '9999',
  };
  const settings = { SITE_COPY: 'stage', PORT: '8081', MAIL_MODE: 'log' };

  test('removes every live key, keeps the Stripe test keys and ordinary variables', () => {
    const { env: out, removed } = stageEnvironment(env, settings);
    assert.deepEqual(removed, ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_KEY', 'CLOUDFLARE_EMAIL', 'GITHUB_TOKEN', 'SK_MATON_KEY', 'SK_STRIPE_SECRET_KEY', 'SK_STRIPE_WEBHOOK_SECRET', 'SOME_PASSWORD']);
    for (const name of removed) assert.equal(out[name], undefined, name);
    assert.equal(out.SK_STRIPE_TEST_SECRET_KEY, 'test1');
    assert.equal(out.SK_STRIPE_TEST_WEBHOOK_SECRET, 'test2');
    assert.equal(out.PATH, 'C:\Windows');
  });

  test('the stage settings file wins over the environment', () => {
    const { env: out } = stageEnvironment({ ...env, mail_mode: 'send' }, settings);
    assert.equal(out.PORT, '8081');
    assert.equal(out.MAIL_MODE, 'log');
    assert.equal(out.mail_mode, undefined, 'names differing only in case are replaced too (Windows ignores case)');
  });

  test('names are compared without case, as on Windows', () => {
    assert.equal(isRemovedOnStage('sk_stripe_secret_key'), true);
    assert.equal(isRemovedOnStage('sk_stripe_test_secret_key'), false);
    assert.equal(isRemovedOnStage('Cloudflare_Email'), true);
  });
});
