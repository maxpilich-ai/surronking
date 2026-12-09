// Which Stripe keys a copy of the site may use (Module 8, step 6).
//
// Both copies run on one PC, so they read DIFFERENT variable names: the live
// copy reads the live names, stage and dev read the test names. A key of the
// wrong kind is refused (a live key on stage could charge a real card). Keys
// live only in environment variables; this file never prints a value, only
// variable names.
import type { SiteCopy } from './config.ts';

export const KEY_NAMES = {
  live: { keyVar: 'SK_STRIPE_SECRET_KEY', webhookVar: 'SK_STRIPE_WEBHOOK_SECRET' },
  test: { keyVar: 'SK_STRIPE_TEST_SECRET_KEY', webhookVar: 'SK_STRIPE_TEST_WEBHOOK_SECRET' },
} as const;

export type StripeKeys =
  | { ok: true; mode: 'live' | 'test'; secretKey: string; webhookSecret: string }
  | { ok: false; mode: 'live' | 'test'; problems: string[] };

type Env = Record<string, string | undefined>;

/** The keys for this copy, or the problems (variable names only, never values). */
export function stripeKeys(siteCopy: SiteCopy, env: Env = process.env): StripeKeys {
  const mode = siteCopy === 'live' ? 'live' : 'test';
  const names = KEY_NAMES[mode];
  const secretKey = env[names.keyVar]?.trim() ?? '';
  const webhookSecret = env[names.webhookVar]?.trim() ?? '';
  const problems: string[] = [];
  if (!secretKey) problems.push(`${names.keyVar} is not set.`);
  else if (!new RegExp(`^(sk|rk)_${mode}_`).test(secretKey)) {
    problems.push(`${names.keyVar} is not a Stripe ${mode} key (it should start with rk_${mode}_ or sk_${mode}_).`);
  }
  if (!webhookSecret) problems.push(`${names.webhookVar} is not set.`);
  else if (!webhookSecret.startsWith('whsec_')) problems.push(`${names.webhookVar} is not a Stripe webhook signing secret (it should start with whsec_).`);
  return problems.length ? { ok: false, mode, problems } : { ok: true, mode, secretKey, webhookSecret };
}
