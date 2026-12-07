# Module 7: email (2026-12-06 to 2026-12-07)

Goal: customers can write to `hello@surronking.com`, and the server can send email.
Addresses in these notes are limited to the public ones. The business Gmail and the owner's
private addresses stay out of the project (only Cloudflare and Maton hold them).

## Part 1: receiving mail at hello@surronking.com (Cloudflare Email Routing)

The owner made a business Gmail with two-step login. After the owner's yes to the exact requests,
these were sent through the Cloudflare API:

- **A.** Deleted the dead Porkbun mail records: MX `fwd1`/`fwd2.porkbun.com` and the Porkbun SPF TXT.
  Porkbun stopped forwarding when the domain moved (Module 6).
- **B.** `POST /zones/{zone}/email/routing/enable`. Status `ready`. Cloudflare added:
  - MX `route1`, `route2`, `route3.mx.cloudflare.net`;
  - SPF `v=spf1 include:_spf.mx.cloudflare.net ~all`;
  - DKIM `cf2024-1._domainkey`.
- **C.** Destination address added (the business Gmail). The owner clicked Cloudflare's link, so it
  became verified.
- **D.** Rule "hello to business Gmail": `hello@surronking.com` → the business Gmail.
  - Only hello@ for now (owner: no orders@ or support@).
  - The catch-all stays off, so any other @surronking.com address bounces.

Test: the owner wrote to `hello@surronking.com` from another account. It arrived in the inbox.

### The old site (legacy-live, not published)

- `surronking@gmail.com` belongs to someone else (owner, 2026-12-06). All 7 places now say
  `hello@surronking.com`:
  - shop data (JSON-LD);
  - the footer;
  - the no-JavaScript notice;
  - two error messages;
  - the privacy policy and the terms.

  The "Email us" buttons, which opened mail to a private address, now open mail to hello@ too
  (43aafec).
- The owner's private phone number is gone (92400c5):
  - the TEXT US button now opens the "Email us" pop-up;
  - the footer "Text Us" link is removed;
  - the texts now say "email us".
- The contact and newsletter forms (FormSubmit) now deliver to `hello@surronking.com`, not to a
  base64-hidden private address (a2083fb).
  - **FormSubmit asks a new address to confirm once.** As far as we know, it sends that email to
    hello@ on the first message from the published site. FormSubmit's site was down (HTTP 521) on
    2026-12-07, so this could not be checked.
  - After publishing, the owner sends one test message from the site and clicks the confirmation
    link.
- Old-site bug check after these changes (`../2026-12-06-bug-check/bugcheck.mjs`): 0 problem lines on
  every old-home size. The run hit a time limit before its report file was written.
- The bug check's report now keeps only `hello@surronking.com` readable (011dfe0).

## Part 2: the server sends mail (Maton)

**Step 4 (owner).**
- Maton account made with the business Gmail, free Starter plan.
- One Gmail connection, ACTIVE.
- Key stored in the Windows variable `SK_MATON_KEY`.

Read-only check: the key works; the gateway's profile is the business mailbox.

**Step 5: `src/lib/mail.ts`, `sendMail()`.** Maton's current docs (docs.maton.ai, read 2026-12-06)
use `https://api.maton.ai`. The handbook says `gateway.maton.ai`.

- `MAIL_MODE=log` prints `MAIL to … | subject | first 300 characters` and sends nothing.
- `send` builds a MIME message:
  - plain text plus optional HTML;
  - UTF-8 subject;
  - posted as base64url `{ raw }` to `/google-mail/gmail/v1/users/me/messages/send`.
- 30 second timeout. One retry after 3 seconds, only for timeouts, 429 and 5xx.
- From is `"Surron King" <mailbox Gmail reports>`, read once per run from
  `/google-mail/gmail/v1/users/me/profile`. Reply-To defaults to `hello@surronking.com`.
- Database version 2 adds `mail_log`: time, to, subject, mode, ok, error, attempts, ms.
- Tests: 11, with a fake gateway. They were proven to fail when:
  - retries cover every error;
  - log mode sends;
  - Reply-To is wrong;
  - the address check is gone;
  - the key leaks into an error.
- **One real send** (owner's yes) with `real-test-send.mts`:
  - first try, 1.4 seconds;
  - throwaway data folder;
  - landed in the inbox;
  - From name "Surron King", Reply-To hello@ (the owner pressed Reply and saw hello@).

**Step 6: the contact form, new site only.** The owner chose the contact form only; newsletter and
reviews come later. GitHub Pages cannot run server code, so the old site keeps FormSubmit until
the new site replaces it (Module 12).

- `/contact` (`src/pages/contact.astro`, logic in `src/lib/contact.ts`):
  - a plain form that posts back to itself, works without JavaScript;
  - name up to 100 characters; one valid email; message 10 to 5000 characters; no control
    characters;
  - forms over 20 KB are refused;
  - the hidden trap field `website`: bots that fill it are dropped silently and see "sent";
  - 5 accepted messages per visitor per hour (`locals.visitorIp`, in memory, reset on restart);
    failed sends don't count;
  - the email goes straight to the business mailbox (`OWNER_MAILBOX`, see below) with Reply-To set
    to the visitor;
  - after sending, a redirect to `/contact?sent=1`, so reloading cannot send twice.
- **Astro's checkOrigin turned off.**
  - Behind the tunnel it compares the browser's Origin (`https://new.surronking.com`) with
    `http://localhost:8080`, so browsers without `Sec-Fetch-Site` would get 403 on our own form.
  - `isCrossSiteSubmission` (`src/lib/request-guard.ts`, in the middleware) replaces it:
    - `Sec-Fetch-Site` must be `same-origin` or `none`;
    - otherwise any Origin must name the host that was asked for.
- No automatic reply to the visitor. Spammers abuse those to send mail to strangers.
- Tests: 9 for the form, 3 for the forged-form check. They were proven to fail with:
  - no trap;
  - no limit;
  - no Reply-To;
  - an empty email accepted;
  - `Sec-Fetch-Site` ignored.

  `npm run check`: 0 errors, 67/67 tests, no secrets.

### Stage test (port 8081, log mode)

| Sent | Answer |
|---|---|
| GET /contact | 200 |
| Good message | 303 to `/contact?sent=1`, shows the thank-you text |
| Bad email | 400, field marked, typed values kept |
| Bot trap filled | 303 (looks sent), nothing printed |
| From another website (`Sec-Fetch-Site: cross-site`) | 403 |
| Older browser, own Origin | passed the forged-form check |
| Older browser, other Origin | 403 |
| 30 KB form | 413 |
| 6th message within the hour | 429 |

Printed by stage: exactly the 5 accepted messages, all `MAIL to hello@surronking.com | Contact form: …`.

### Fix: contact mail goes straight to the business mailbox (2026-12-07)

The owner replied to the test email from the business Gmail and saw the reply go missing. Gmail
hides mail that comes back, through hello@ forwarding, to the account that sent it. A contact-form
email sent from the business Gmail to hello@ would vanish the same way.

- `OWNER_MAILBOX` in `mail.ts` means "the mailbox the gateway sends from". In send mode it becomes
  the address Gmail reports.
- The contact form uses it; Reply-To stays the visitor.
- The address is still never written in code. `mail_log` stores the label, not the address.
- Two tests. Proven to fail if owner mail is routed through hello@ again.
- Stage printed lines now read `MAIL to (business mailbox) | Contact form: …`.

### Step 7: the mail check

`npm run mail-check` (`scripts/mail-check.mjs`; loads `.env.live` for `DATA_DIR`):

1. `SK_MATON_KEY` set (yes/no).
2. Maton answers, with exactly one ACTIVE Gmail connection; Gmail answers through it.
3. The live `mail_log`, read-only: sent, printed and failed in 7 days, plus the top errors.
4. `-- --send` (only with the owner's yes): one test email to the business mailbox from a throwaway
   data folder. It waits up to 60 seconds and reports inbox or spam, and the seconds taken.

It never prints a key, our addresses or a message body. Checked 2026-12-07:

- normal run: all ok; mail log "not created yet" (live not restarted since mail was added);
- key missing: FAIL with how to fix it, test send skipped, exit code 1;
- wrong key: FAIL "Maton refused the key (401)".

## Finished (2026-12-07)

After the owner's yes to both:

1. `npm run mail-check -- --send`: everything ok. Test sent in 1.0 s on the first try; it arrived in
   the inbox (not spam) 4.2 s after sending.
2. The live copy was switched to `MAIL_MODE=send` (in `.env.live`, git-ignored) and restarted on the
   current build. Its startup line reads "LIVE copy … mail: send". Stage and dev stay `log`.

The owner then sent a message from their phone through `new.surronking.com/contact` (behind the
Access login):

- the thank-you page appeared;
- the email arrived in the business inbox;
- Reply went to the address typed in the form, and arrived.

`npm run mail-check` afterwards: 2 sent, 0 failed in the live mail log.

Handbook checklist:

- [x] An email to `hello@surronking.com` from another account arrives in the business Gmail.
- [x] The stage copy "sends" by printing; nothing reaches a real inbox.
- [x] The live copy sends a real email. It arrives in seconds, not in spam, and a reply goes to the
  right place. Contact mail replies go to the visitor; other mail's Reply-To is
  `hello@surronking.com`, checked on the step 5 test.
- [x] Personal email and phone number are gone from the page code: on the old site (`legacy-live`,
  not published) and never present on the new one.

## Later

- Newsletter and reviews forms (owner: later).
- The old site's FormSubmit forms need a one-time confirmation of hello@ after the old site is
  published.
- Accounts to move to the business Gmail: the owner's checklist (Stripe and Cloudflare login at
  the end of this module).
- The rate limit is in memory, so it resets when the server restarts.
