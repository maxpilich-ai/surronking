# Audit 2, item 5: adversarial security review (2026-12-10)

Read-only. Nothing was built, started or requested over the network. What I ran: reading the code, `icacls` on
the project and data folders, `Get-ScheduledTask`, `npm audit --omit=dev`, a scan of `git log --all -p` for
key-shaped strings, and three small `node` experiments that only import pure functions (Astro's image-path helpers,
`createRateLimiter`). No secret value was printed.

I formed my own view first and read `notes/2026-12-10-pre-launch-audit-results/05-security-static.md` afterwards.
What that audit missed is listed at the end.

## Findings, most severe first

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| 1 | high (once protect-backups is installed) | The SYSTEM task `seal-backups.ps1` follows junctions that the site account plants. Result: SYSTEM changes permissions on, or deletes, any folder the site account chooses | confirmed by reading; PS 5.1 behaviour needs a sandbox test |
| 2 | medium | Astro's built-in `/_image` endpoint returns any file under `dist/`, including server code and the Astro manifest key | confirmed by reading and a function test; needs a live test |
| 3 | medium | Login: parallel tries get past the 5-try pause, and scrypt fills the libuv thread pool, which slows the whole site | confirmed by reading; still open from audit 1 |
| 4 | medium | Contact form: the hourly limit is checked before sending but counted only after, so parallel posts all go through. Gmail quota | confirmed by reading |
| 5 | low-medium | Rate limiter: with rotating IPv6 addresses its map keeps growing and each request scans the whole map (cost grows with the square) | confirmed by experiment |
| 6 | low-medium | `/_image` re-encodes our photos on request (AVIF, any quality): free CPU work for anyone | confirmed by reading; needs a live test |
| 7 | low | Anyone who knows a team email can lock it out. `npm run team-account` does not clear the pause | confirmed by reading |
| 8 | low | No HSTS and no http to https redirect in the app (`locals.secure` is set but never used) | confirmed by reading; check Cloudflare at go-live |
| 9 | low | Admin and SYSTEM scripts trust files that the site account can write (`service.lock` PID, the access-test result file). Any non-admin local account can edit `scripts\windows\*.ps1` | confirmed by reading and icacls |
| 10 | low | `C:\SiteData\surronking\*` gives Modify to every local account: the live DB, the service request file (stop and restart live), and the backups (protection not installed yet) | confirmed by icacls (same as audit 1, #1) |
| 11 | info | Unpaid "started" orders are never pruned. Checkout spam makes Stripe sessions. Funnel counts can be inflated | confirmed by reading |
| 12 | info | No secrets in git history. Only the old GA measurement ID and the public Stripe Payment Link URLs (both public on the old site) | confirmed |

---

### 1. High (conditional): SYSTEM task follows junctions planted by the site account

`scripts/windows/seal-backups.ps1` runs every hour as SYSTEM in Windows PowerShell 5.1. It is not installed yet:
only `surronking-live` exists. After `protect-backups.ps1`, the site account keeps `CreateDirectories` on
`BACKUP_DIR` and `OFFSITE_DIR`, plus `CREATOR OWNER: Modify` on folders it creates (`protect-backups.ps1:103-107`).
That is enough to create a directory junction, either as a new top-level folder or inside its own folder.

- **Re-permission anything** (`seal-backups.ps1:296-302`, `Protect-Folder` at `:247-265`). The attacker runs, as the
  site account, `mklink /J C:\SiteData\surronking\backups\x <the owner's profile folder>`. `Get-ChildItem -Directory`
  lists `x`. `Test-Sealed` reads the target's permissions and finds it not sealed. If nothing in the target changed
  in the last hour, `Protect-Folder` calls `SetAccessControl` on `x`, and that call acts on the junction's target.
  The target then gets a protected ACL with **`surronking-site: ReadAndExecute`** and owner Administrators. Every
  item below (`Get-ChildItem -Recurse`) loses its own rules. Result: the site account can now read the owner's
  profile (browser data, Drive data, keys), and the original permissions are gone.
- **Delete anything** (`Remove-OldNightly`, `:274-288`). The attacker creates `backups\nightly-x\backup.json`
  containing `{"kind":"nightly","copy":"live","madeAt":"2000-01-01T00:00:00Z"}` and a junction
  `backups\nightly-x\l` pointing at `backups\` itself (or at any other folder). SYSTEM then runs
  `Remove-Item -Recurse -Force`. In Windows PowerShell 5.1 this goes through junctions, so it deletes the target's
  contents. That includes the sealed pre-deploy backups that are meant to be kept forever, which is the very thing
  the script exists to protect.
- The same pattern appears in `protect-backups.ps1:159-161`: as admin, it runs `Remove-Item -Recurse` on any
  `zz-access-test-*` folder. The same applies to `Undo-Protection` at `:67-73`.

**Smallest fix:** skip reparse points everywhere. List with `Get-ChildItem -Attributes !ReparsePoint`. Before
sealing or deleting a folder, refuse it if it, or anything inside it, has `[IO.FileAttributes]::ReparsePoint`
(check with a non-following walk). Delete with `cmd /c rd /s /q`, which does not follow junctions, or
`[IO.Directory]::Delete($p, $true)` after that check. Seal only folder names the site makes
(`^(nightly|pre-deploy|stage|replaced)-`).

**Sandbox test.** Run this as a normal user in `powershell.exe` (5.1), not on stage. It only touches `%TEMP%`:

```powershell
$t = Join-Path $env:TEMP 'jtest'; New-Item -ItemType Directory "$t\victim","$t\bk\nightly-x" -Force | Out-Null
Set-Content "$t\victim\keep.txt" 'x'
New-Item -ItemType Junction -Path "$t\bk\nightly-x\l" -Target "$t\victim" | Out-Null
(Get-ChildItem -LiteralPath "$t\bk" -Recurse -Force).FullName   # lists ...\l\keep.txt => recursion follows junctions
Remove-Item -LiteralPath "$t\bk\nightly-x" -Recurse -Force
Test-Path "$t\victim\keep.txt"                                   # False => the delete went through the junction
```

### 2. Medium: `/_image` reads any file under `dist/`

The build includes Astro's image endpoint (`^\/_image\/?$`, served by `node_modules/astro/dist/assets/endpoint/node.js`)
because `Base.astro` imports `astro:assets` (for `<Font>`) and `sharp` is installed. The site never uses it. The
endpoint's base folder is `outDir` = `dist/` (`dist-stage/` on stage), not `dist/client/`. Two checks read the same
`href` differently:

- `inferSourceFormat` cuts at the **last** `?`.
- `new URL()` in `loadLocalImage` cuts at the **first** `?`.

So `href=/server/entry.mjs?/a.svg?b` passes the "SVG source only" check (`shared.js:44-48`), then reads
`dist/server/entry.mjs`. The SVG "transform" passes the bytes through unchanged (`sharp.js:87-98`, and `detector()`
returns `undefined` for JS). The answer is 200 `image/svg+xml` with the file's bytes, `Cache-Control: public,
max-age=31536000`.

I checked each step with the real Astro 7.4.14 functions in a node experiment: format `svg`, path
`dist\server\entry.mjs`, inside `outDir`. What can be read: all server code and chunks (file names are in
`entry.mjs`), and the serialized manifest, which includes the server-islands encryption `key`. No data or `.env`
files: they are outside `dist/`. The middleware does run for `/_image`, but it allows it.

**Fix (smallest):** in `src/middleware.ts`, right after the host check, answer 404 for
`/^\/_(image|server-islands)(\/|$)/i` (test the decoded path). Don't switch to the `noop` image service: it passes
through any format. Report it to Astro.

**Stage test:**

```
curl -s -D - "http://localhost:8081/_image?href=%2Fserver%2Fentry.mjs%3F%2Fa.svg%3Fb&f=svg" | head -c 400
```

A 200 `image/svg+xml` answer with JavaScript in the body means the bug is there; 404 after the fix. Control:
`...?href=%2Fserver%2Fentry.mjs&f=svg` answers 403.

### 3. Medium: login pause race and thread-pool starvation (still open)

In `src/lib/auth.ts`, `lockMinutes` (`:186`) runs before `await verifyPassword` (`:192`/`:196`), and the failure is
only inserted at `:199`. Parallel posts all pass the pause check. Scrypt (N=2^17, about 128 MiB) runs in libuv's
4-thread pool, which also serves `fs` (static files, `/_image` reads) and `dns.lookup`, which the `fetch` calls to
Stripe and Maton need. A steady stream of logins with made-up emails therefore slows checkout and email for
everyone.

**Fix:** insert the failure row (or an in-memory "in progress" count per email and per visitor) before hashing.
Add a global cap of 1 to 2 scrypt calls at once and answer 429 beyond it. Add a Cloudflare rate rule on
`POST /team/login`.

**Stage test:**

```
seq 1 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:8081/team/login -H "Content-Type: application/x-www-form-urlencoded" --data "email=race-test@example.com&password=wrong-password-{}" | sort | uniq -c
```

The bug shows as about 30 × 401. Fixed means at most 4 × 401 and the rest 429.

### 4. Medium: the contact limit can be beaten with parallel posts

In `src/lib/contact.ts`, `limiter.allowed()` runs at `:393`, but `limiter.record()` only runs at `:406`, after
`await deps.send(...)`. With `MAIL_MODE=send`, that is a network round trip of a second or more. Posts sent at the
same moment, with different messages (which also gets past the repeat guard), all pass. Each one is saved
(`messages` table) and sent from the business Gmail through Maton. A few hundred posts can use up Gmail's daily
sending limit, and then **order confirmations and shipping emails fail**.

**Fix:** call `record()` right after `allowed()`, and give the slot back on failure. Add a site-wide cap
(e.g. 30 an hour) and key IPv6 addresses by /64.

**Stage note:** on stage `MAIL_MODE=log`, so the send finishes almost at once and the window is tiny. This one
cannot be shown reliably on stage. It is confirmed by reading.

### 5. Low-medium: rate limiter cost grows with the square of the address count

`createRateLimiter` (`src/lib/contact.ts:320-334`): once the map holds more than 1000 entries, every `record()`
scans all of them and makes a new array for each. Entries younger than an hour are never removed. Through
Cloudflare, every IPv6 address is a new key. Experiment: 20,000 different addresses took 21 s of CPU in total, and
one request at 20k entries took 2 ms, growing in step with the count. `/api/visit` (300 an hour per address,
always 204) is the cheapest way to drive it. Audit 1 said "memory stays small": that is not true under address
rotation.

**Fix:** clean up at most once a minute, cap the map (e.g. 10k entries, then refuse), and key IPv6 by /64.

### 6. Low-medium: `/_image` as a CPU sink

`/_image?href=/client/photos/ultra-bee-2026-carbon-black.png&f=avif&q=<1..100>&w=<1..1500>`: each different
query re-encodes a photo of about 1 MB. Sharp's `withoutEnlargement` stops images from being made bigger, but
nothing caches the results. The fix for #2 removes this too.

**Stage test** (timings):

```
for q in 91 92 93 94 95; do curl -s -o /dev/null -w "%{http_code} %{time_total}\n" "http://localhost:8081/_image?href=%2Fclient%2Fphotos%2Fultra-bee-2026-carbon-black.png&f=avif&q=$q"; done
```

### 7. Low: lockout used against the team

`lockMinutes` also counts per email (`auth.ts:171`). Five wrong tries every 15 minutes keep a team member out.
A password reset (`saveTeamAccount`, `:126-139`) does not delete that email's `login_failures` rows.

**Fix:** delete them on reset. Optionally, count per-email failures only toward a CAPTCHA or delay, not a hard
pause.

**Stage test:** 5 wrong posts for the stage team email, then the right password: answers 429.

### 8. Low: HTTPS not enforced by the app

`SECURITY_HEADERS` (`request-guard.ts:191-197`) has no `Strict-Transport-Security`, and `locals.secure` is never
read. If Cloudflare's "Always Use HTTPS" is off, `http://surronking.com/team/login` sends the password in clear
text. **Fix:** turn on Always Use HTTPS and HSTS at Cloudflare on go-live day, or redirect in the middleware when
`!locals.secure` on live.

### 9. Low: admin and SYSTEM scripts trust site-writable or user-writable files

- `setup-site-user.ps1:265-270` (admin) reads `DATA_DIR\service\service.lock` and runs `Stop-Process -Force` on
  that PID if it is any `node`. The site account can name another node process.
- `protect-backups.ps1:144-169` treats `DATA_DIR\service\backup-access-test.txt` as proof that the protection
  works. The site account can write that file in advance with a passing result.
- The SYSTEM task runs `C:\Projects\surronking\scripts\windows\seal-backups.ps1` and reads `.env.live` and
  `src\data\policies.ts` (`nightlyBackupDays`) from the project folder. `Authenticated Users: (M)` there means any
  future non-admin local account could edit them and run code as SYSTEM, or set `nightlyBackupDays: 0`. The site
  account itself is blocked by its deny rule. Today only two accounts are enabled.

**Fix:** copy the SYSTEM script to an admin-only folder (e.g. `C:\ProgramData\surronking\`). Pass it the folder
paths and keep-days as arguments. Have the access test write its result under the admin's profile.

### 10. Low: data folders open to every local account

`icacls`: `Authenticated Users: (M)` is inherited on `C:\SiteData\surronking`, `live`, `backups` and
`offsite-copy`. Any local account can read or change the live database, stop or restart live through the request
file read by `live-service.mjs:145-158`, and delete backups. `protect-backups.ps1` is not installed yet
(`surronking-protect-backups` task: absent). Same as audit 1 #1; still open.

### 11. Info

- `/api/checkout` runs `startOrder` and creates a Stripe session per try (10 an hour per address). "started" rows
  are never pruned.
- `press-buy` is counted before the limit, and `/api/visit` reports can be scripted, so funnel counts can be
  inflated.
- `npm audit`: 5 moderate (css-what via svgo), build time only.
- Good: the webhook checks the signature, the session id, `payment_status`, amount and currency, and marks an
  order paid only once. Prices come from `products.ts`. Order ids are 10 random characters and the keys are 24
  random bytes, compared in constant time. The order page is `no-store` and `no-referrer`. Every SQL statement
  uses placeholders. There is no `set:html` with visitor input (only JSON-LD with `<` escaped, and CSS built from
  products). Mail headers can't be injected: the subject is checked for line breaks and the addresses are checked.
  Tracking URLs must be https. Team pages check the login in the middleware and again in each page. The cookie is
  `__Host-`, `SameSite=Strict` and `HttpOnly`. Forged cross-site posts are refused. Cloudflare headers are trusted
  only from loopback when `BEHIND_CLOUDFLARE=1`. `CLOUDFLARE_API_KEY` is not copied to the site account.

### 12. Git history

`git log --all -p` was scanned for `sk_/rk_/pk_ live|test`, `whsec_`, AWS, GitHub, Google API and Slack tokens,
private-key blocks, `key|secret|token|password = <20+ chars>`, and 40+ hex strings. The only hits were the old GA
measurement ID (`G-9…`, in `legacy/index.html` across 11 diff lines) and Stripe **Payment Link** URLs
(`buy.stripe.com/…`, 107 lines, legacy site). Both are public by design. No secret was found.

## What audit 1 (`05-security-static.md`) missed

- #2 and #6: the `/_image` endpoint (file read under `dist/`, and the CPU sink). Audit 1 never looked at the
  routes Astro adds by itself.
- #1: the junction problems in the SYSTEM and admin PowerShell scripts. These scripts are newer than audit 1, so
  it could not have seen them.
- #4: the contact limit race (record after the send). Audit 1 only covered IPv6 rotation.
- #5: audit 1 said the limiter's memory "stays small". Under address rotation it grows, and each request scans
  the whole map.
- #7: a password reset does not clear the pause.
- #9: admin scripts trusting files the site account can write, and the SYSTEM script running from a folder that
  every account can modify.

Already fixed since audit 1: #3 (`/checkout` body size) and #4 (`?checkout=` prototype keys,
`checkoutProblemText`).
