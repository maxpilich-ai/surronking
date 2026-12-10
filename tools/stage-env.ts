// Which environment variables the stage copy gets (Module 12). Stage keeps the
// Stripe TEST keys and every ordinary variable; every other key is removed
// (Stripe live, Maton, Cloudflare, and anything named like a key or password),
// so even a bug on stage cannot charge a card, send an email or change DNS.
import { looksLikeSecretName } from './secrets.ts';
import { KEY_NAMES } from '../src/lib/stripe-keys.ts';

/** The only keys the stage copy keeps: Stripe's test keys. */
export const STAGE_KEPT_KEYS: readonly string[] = [KEY_NAMES.test.keyVar, KEY_NAMES.test.webhookVar];

/** True for a variable the stage copy must not see. */
export function isRemovedOnStage(name: string): boolean {
  const upper = name.toUpperCase();
  if (STAGE_KEPT_KEYS.includes(upper)) return false;
  return upper.startsWith('SK_') || upper.startsWith('CLOUDFLARE_') || upper.includes('MATON') || looksLikeSecretName(name);
}

/** The stage copy's environment: this one minus the removed keys, plus the stage settings. Names only are reported. */
export function stageEnvironment(env: Record<string, string | undefined>, settings: Record<string, string>): { env: Record<string, string>; removed: string[] } {
  const out: Record<string, string> = {};
  const removed: string[] = [];
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) continue;
    if (isRemovedOnStage(name)) removed.push(name);
    else out[name] = value;
  }
  // The settings file wins over anything of the same name in the environment.
  for (const [name, value] of Object.entries(settings)) {
    for (const existing of Object.keys(out)) if (existing.toUpperCase() === name.toUpperCase()) delete out[existing];
    out[name] = value;
  }
  return { env: out, removed: removed.sort() };
}
