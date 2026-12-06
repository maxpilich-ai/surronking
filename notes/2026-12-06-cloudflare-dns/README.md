# Module 4: DNS moved to Cloudflare (2026-12-06)

The owner did every step at Cloudflare and Porkbun. Claude only read public DNS and, once the key was set, read the Cloudflare API. Nothing at Cloudflare was created, changed or deleted by a script.

## What the owner did

1. Created a Cloudflare account with two-step login.
2. Added `surronking.com` on the Free plan. Cloudflare's scan found all 10 records. The A and `www` records were set to "DNS only" (grey), so GitHub Pages keeps serving the site and its certificate.
3. Checked that DNSSEC was off at Porkbun (0 records). Changed the nameservers at Porkbun:
   - from `curitiba`, `fortaleza`, `maceio`, `salvador` `.ns.porkbun.com`
   - to `addilyn.ns.cloudflare.com`, `joaquin.ns.cloudflare.com`

   To undo, put the four Porkbun nameservers back.
4. Waited for "Active". Then both `https://surronking.com` and `https://www.surronking.com` opened with the padlock.
5. Saved `CLOUDFLARE_API_KEY` (Global API Key), `CLOUDFLARE_EMAIL` and `CLOUDFLARE_ACCOUNT_ID` as Windows user environment variables. They are in no file.

The test email was skipped: the owner uses no @surronking.com address. Porkbun email forwarding (MX `fwd1`/`fwd2.porkbun.com`, SPF TXT) was copied unchanged. The domain's own email comes in Module 7.

## What was checked

**Before the switch** (public DNS through 1.1.1.1):

- 4 A records to GitHub Pages (185.199.108-111.153);
- `www` CNAME to `maxpilich-ai.github.io`;
- the 2 Porkbun MX records and the SPF TXT record;
- no AAAA, CAA or DMARC records;
- no DS record, so DNSSEC is off.

**After the switch:**

- 1.1.1.1 and 8.8.8.8 both return the Cloudflare nameservers.
- Cloudflare's nameservers give the same A, MX and `www` answers as before.
- `https://surronking.com` returns 200.

**`scripts/cf.mjs check`:**

- the key works;
- two-step login is on;
- the zone is active on the Free plan;
- the account ID matches.

**`scripts/cf.mjs dns`:** the 10 records, all grey where a cloud applies.

- The two `_acme-challenge` TXT records were already at Porkbun: they are left over from an old certificate check. They are harmless and were left alone.

**`scripts/cf.mjs traffic`:** 0 requests. This is expected: with "DNS only", visitors go straight to GitHub, so Cloudflare sees no web traffic until Modules 5 and 6.

## Changed in the project

- `scripts/cf.mjs`: the read-only helper (`check`, `dns`, `traffic`).
