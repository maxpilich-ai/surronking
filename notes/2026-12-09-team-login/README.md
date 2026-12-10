# Module 11 step 1: the team login (2026-12-09)

## Owner's decisions (2026-12-09)

1. Built by hand (Node's built-in scrypt), no login library.
2. Forgotten password: reset by running `npm run team-account` again on the PC. No reset emails.
3. A login lasts 7 days.
4. Privacy wording for the visit counts approved, with daily totals kept 2 years. The Privacy page
   changes only when the counting is built (step 3):

   > **Cookies and visit counts.** Our website sets no cookies for visitors and uses no outside
   > analytics or advertising trackers. The only cookie is the one that keeps our own team logged in
   > to our private pages.
   >
   > To see how the site is used, our own server keeps daily totals: which pages were viewed, which
   > site linked to us (its name only, such as Google), the type of device (phone, tablet or
   > computer), how long a page stayed open, how far it was scrolled, and which of our buttons were
   > pressed. These totals contain nothing about you: we keep no IP address and no identifier for any
   > visitor, and we never share them.

   Added to "How long we keep it": "Daily visit totals: 2 years."
5. The owner's account on live is created only after the owner says yes.

## What was built

- `src/lib/auth.ts`: passwords (scrypt, N=2^17 r=8 p=1, salted, OWASP's setting), sessions, the
  wrong-password pause, the action log, and `isTeamPath()`. Database version 4 (`db.ts`): `accounts`,
  `sessions`, `login_failures`, `action_log`.
- `src/middleware.ts`: every `/team` and `/api/team` address (any spelling: `/TEAM`, `//team`,
  `/%74eam`) needs a team login, checked on the server before the page runs. Pages without one are
  sent to `/team/login` (303); `/api/team` gets 401. Team pages get `Cache-Control: no-store` and
  `X-Robots-Tag: noindex`; `/team` is closed in robots.txt.
- `src/pages/team/login.astro` (form, works without JavaScript), `team/index.astro` ("You're
  logged in as ..."), `team/logout.ts` (POST only: deletes the session on the server and the cookie).
- `tools/team-account.ts` = `npm run team-account -- <live|stage|dev>`: creates the account, or for
  an existing email sets a new password and ends all its logins. Password typed twice, not shown.
  On live it asks you to type `live` first.
- Cookie `__Host-team`: HttpOnly, Secure, SameSite=Strict, Path=/, expires with the login (7 days).
  Browsers accept Secure cookies on `http://localhost`, so stage works on this PC.
- Rules: 12 to 256 characters; 5 wrong tries in 15 minutes, counted per visitor and per email, pause
  logging in for 15 minutes (the page says so); an empty form is never a wrong try; "Wrong email or
  password." for both cases, after the same slow check; the visitor's address is kept only as a
  keyed hash (key random per database, in `meta`), and wrong tries are deleted after 24 hours.
- A per-email pause also stops the owner for 15 minutes if someone else guesses at the owner's email: the
  handbook's rule, accepted. Waiting it out is the fix.

## Tests

`tests/auth.test.ts`, 15 tests: the hash (salted, never the password), the 12-character minimum,
reset ends logins, the empty form twice, six wrong passwords, the pause per account and per visitor,
unknown email same answer and time, no plain visitor address and the 24-hour clean-up, the cookie
key stored only as a hash and useless after logout, the 7-day end, the cookie flags, every spelling
of a team address, the guard running before any page, robots.txt.

## Checked on stage (2026-12-09)

Built in a separate folder (scratchpad), so the live copy kept running untouched. A test account
`stage-test@example.com` (random password, not kept) was made with `npm run team-account -- stage`.
With real requests: `/team` and every spelling of it sent to the login (303); `/api/team/orders` 401;
empty form "Enter your email and password."; right password 303 to `/team` with the cookie
`__Host-team=...; Path=/; Expires=(7 days); HttpOnly; Secure; SameSite=Strict`; logged-in page
shows the account; logout 303, and a copy of the old cookie then gets the login page; a form posted
from another website 403; six wrong passwords, then the right one, all refused with "Too many wrong
tries. Logging in is paused for 15 minutes."; the action log shows account-created, login, logout,
login-paused; no session left after logout. `browser-login.mjs` repeats the login in headless Edge.
- In headless Edge at phone width (`browser-login.mjs`, run after 6:07 PM as the owner asked): wrong
  password shows "Wrong email or password."; the right one opens `/team` ("You're logged in as Stage
  Test"); Edge keeps `__Host-team` (HttpOnly, Secure, SameSite=Strict) on `http://localhost`; the
  login holds on reopening `/team`; Log out returns to the login page, and `/team` then sends there too.
