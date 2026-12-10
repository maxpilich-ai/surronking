# Contact form sent twice from one press (2026-12-09)

## Checked

The live mail log (read only) had two "Contact form: Max p" rows at 2026-12-07 21:04:42 UTC
(3:04 PM Minnesota time), both `ok`, both `attempts` 1, taking 1,875 ms and 900 ms. So it wasn't
the email retry (that is one row with attempts 2): the form reached the server twice, about a
second apart. Sending takes about 2 seconds and the page showed nothing meanwhile, so a second press
(or a double click) sent it again. The hourly limit only counts messages after they're sent, so it
didn't stop the second one.

## Changed

- `src/lib/contact.ts`: `createRepeatGuard`. The same message (same visitor, email and text) within
  `REPEAT_MINUTES` (10) is not sent again; the visitor still sees "sent". The message is claimed
  before sending, so a press that arrives while the first is still sending is caught too. A failed
  send releases it, so the visitor can try again. Kept in memory.
- `src/pages/contact.astro`: a small script (the site's first). After the first press the button
  says "Sending…" and ignores more presses; Back makes it work again. The form still works
  without JavaScript; the server guard is the real fix.
- `tests/contact.test.ts`: 3 tests (a press during sending, a different message or visitor still
  goes, retry after a failure and after the window).

## Proof on stage

- Two identical posts at the same moment: both answered "sent", one email printed. A different
  message from the same visitor: sent.
- `double-click.mjs`, two real mouse clicks 80 ms apart in headless Edge: the button showed
  "Sending…", the page ended on "Thanks, your message is on its way", one email printed.
