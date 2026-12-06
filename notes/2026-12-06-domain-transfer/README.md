# Module 6: domain registration moved from Porkbun to Cloudflare (2026-12-06)

The owner asked for this in their own words, and did every step at Porkbun and Cloudflare: unlock, transfer code, payment, contacts, approval. Claude only read the official .com registry (RDAP, `https://rdap.verisign.com/com/v1/domain/surronking.com`) and the Cloudflare API. One change was made through the API, after the owner's yes: DNSSEC on.

## Before

From RDAP:

- registrar Porkbun (IANA 1861);
- created 2026-02-21, expires 2027-02-21;
- status `client delete prohibited`, `client transfer prohibited`;
- Cloudflare nameservers; no DNSSEC.

Nothing else blocked a transfer. The owner confirmed:

- no Porkbun email-forwarding rules they need (they use no @surronking.com address);
- no contact change in the last 60 days;
- they can read the mailbox Porkbun has on file.

## Steps (owner)

1. Domain Lock off at Porkbun. RDAP status then showed only `active`.
2. Transfer code from Porkbun, pasted straight into Cloudflare (never into the chat). Paid one year; contacts confirmed.
3. Approved the transfer out at Porkbun, so it finished the same day.

## After

From RDAP:

- registrar Cloudflare, Inc.;
- expires 2028-02-21;
- status `client transfer prohibited`;
- nameservers unchanged.

From the Cloudflare registrar API:

- `auto_renew: true`, `locked: true`;
- statuses `clienttransferprohibited, transferperiod`. That is the 60-day rule after a move: no further move until it ends.

`https://surronking.com` still returns 200 from GitHub Pages.

**DNSSEC.** After the owner's yes: `PATCH /zones/{zone}/dnssec {"status":"active"}`. The answer was `pending`, algorithm 13, key tag 2371, DS record present. Cloudflare then publishes the DS record at the registry, which can take hours. Check with RDAP (`secureDNS.delegationSigned`) and `scripts/cf.mjs`.

## Email

The MX records still point to `fwd1`/`fwd2.porkbun.com`. Porkbun no longer forwards for this domain, so mail to @surronking.com goes nowhere. Nobody uses such an address. Module 7 Part 1 replaces these records with Cloudflare Email Routing.
