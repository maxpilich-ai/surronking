# Module 11 check: is the team area done? (2026-12-09)

Run on a stage copy built in a separate folder (the live copy kept running), with `npm run
stage-seed` data and a temporary login `screens-test@example.com`, deleted afterwards.

## The handbook's "Check it worked" list

1. **Not logged in, every team address goes to the login.** curl, no cookie: `/team`, `/team/`,
   `/TEAM`, `/team//funnel`, an order, messages, mail, health, funnel, `/%74eam/health`,
   `/team/./health`, `/team/health?x=1`: all 303 to `/team/login`. A Save posted without a login:
   303 to the login. A made-up cookie: 303.
2. **Wrong passwords pause further tries and say so.** Tries 1 to 4: "Wrong email or password."
   From the 5th: "Too many wrong tries. Logging in is paused for 15 minutes. Try again after that."
   The right password during the pause: refused (429). We pause at 5, one sooner than the
   handbook's 6 (`LOCK.maxFailures`, step 1 decision).
3. **A stage order shows on Orders; changing its step prints the buyer's email.**
   `team-shots.mjs`: Paid -> Sent to supplier saved (no email); Shipped without tracking refused;
   with tracking the stage log printed "MAIL to riley@example.com | Your Surron King order ...
   has shipped | Hi Riley, ..."; Cancelled without the refund box refused.
4. **The Funnel shows real visits separately from all requests.** `visit-run.mjs`: a walk from
   the home page to Stripe test checkout added 3 to all requests and 1 real visit; the Funnel shows
   both lines. The report script is on public pages, not on team pages.
5. **Every login rule has a passing test.** `node --test tests/auth.test.ts`: 15 of 15 pass
   (password hash only, 12+ characters, reset ends logins, empty form not a wrong try, pause per
   account and per visitor, same answer for unknown emails, no stored address, cookie key hashed
   and useless after logout, 7-day end, cookie flags, every spelling of a team address, middleware
   plus page check, closed to crawlers).

## Not built, on purpose

- **People page:** no customer accounts (owner, 2026-12-09).

## The weekly question (run once live has a week or two of real visits)

From the handbook, Module 11. Ask Claude Code:

```text
Run npm run funnel -- live 14 and read the team Health page data.
Tell me, in plain words and under 15 lines:
1. How many real people came, and from where.
2. Where the biggest drop in the funnel is, and whether it changed.
3. Anything broken or slow.
4. The single change most likely to help next week, and how we would know in
   the numbers that it worked.
Do not suggest more than one change.
```
