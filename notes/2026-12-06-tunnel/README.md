# Module 5: the tunnel (2026-12-06)

Goal: `https://new.surronking.com` shows the site on the owner's PC through a Cloudflare Tunnel. `surronking.com` stays on GitHub Pages.

The handbook's steps were reordered so the test name is locked before it can be reached:

1. Server made safe behind the tunnel (this commit).
2. Cloudflare Access login on `new.surronking.com`.
3. Tunnel created; `cloudflared` installed by the owner.
4. Route `new.surronking.com` → `http://localhost:8080`.
5. PC kept awake; checklist.

## Step 2: Cloudflare Access on new.surronking.com (done 2026-12-06)

The owner switched on Zero Trust (Free plan; team domain `bold-shadow-e713.cloudflareaccess.com`). The API answers "Access is not enabled" until that is done, and sign-up may involve billing, so it is the owner's part.

After the owner's yes to the exact requests, three were sent through the API (account-level `access/...` endpoints, Global API Key):

1. Identity provider "One-time PIN" (`type: onetimepin`). Only the `cloudflare` type existed.
2. Reusable policy "Only the owner": `decision: allow`, include one email rule (the owner's address; kept at Cloudflare only, in no file), session 24h.
3. Self-hosted application "surronking test site":
   - domain `new.surronking.com`;
   - session 24h;
   - only the one-time PIN login, with auto-redirect;
   - hidden from the app launcher;
   - policy "Only the owner".

Read back afterwards: all fields as approved, and the policy's email rule matches. DNS still has its 10 records. The login page can only be seen once `new.surronking.com` has a DNS record (step 4).

## Step 3: the tunnel (done 2026-12-06)

After the owner's yes: `POST /accounts/{id}/cfd_tunnel` `{"name":"surronking-pc","config_src":"cloudflare"}`.

- Tunnel id `5f6f3340-408f-43fa-a0ef-ab8e02262aef`. The script printed only id, name and status, never the token.
- The owner installed `cloudflared` 2026.12.0 (`winget install --id Cloudflare.cloudflared --exact`, the official MSI from Cloudflare's GitHub). They then ran the dashboard's `cloudflared.exe service install <token>` in an admin terminal.
- Read back:
  - tunnel `healthy`, 4 connections (ord11, ord12, msp01 x2);
  - Windows service `cloudflared` Running, Automatic.

## Step 4: the route (done 2026-12-06)

After the owner's yes:

1. `PUT /accounts/{id}/cfd_tunnel/{tunnel}/configurations`: `new.surronking.com` → `http://localhost:8080`, then `http_status:404` for anything else.
2. DNS: `CNAME new` → `5f6f3340-….cfargotunnel.com`, proxied (orange). This is the only orange record; `surronking.com` and `www` stay grey on GitHub Pages.

Checked:

- `scripts/cf.mjs dns` shows 11 records.
- `https://new.surronking.com/` and `/healthz` without a login: 302 to `bold-shadow-e713.cloudflareaccess.com/cdn-cgi/access/login/...`.
- `https://surronking.com/`: 200, `Server: GitHub.com`.

## Step 5: PC awake and the checklist (done 2026-12-06)

Power settings, read with `powercfg` (nothing changed):

- sleep when plugged in: Never;
- hibernate when plugged in: Never;
- Windows Update active hours 10:00 to 01:00, so restarts happen only at night.

After a restart, `cloudflared` comes back by itself (Automatic service), but the site needs `npm start` until Module 13.

Handbook checklist:

- Tunnel Healthy: yes.
- Phone on mobile data: login page, email code, bike page, padlock: yes (owner).
- Without a login it asks for a code first: yes (curl 302, and the owner's phone).
- Stop the server: Cloudflare "Bad gateway" 502. Start it: the page is back (owner's phone, with their yes to stop the live copy).
- `surronking.com` still the old site from GitHub Pages: yes.

## Step 1: the server behind the tunnel

`src/middleware.ts` runs before every page and endpoint, using `src/lib/request-guard.ts`.

1. **Only our names.** Any name not in `ALLOWED_HOSTS` gets 421 "Unknown host name.". If the setting is unset, it is `localhost,127.0.0.1`.
2. **Real visitor address.** `CF-Connecting-IP` is used only when `BEHIND_CLOUDFLARE=1` and the connection came from this PC (127.0.0.1 or ::1), which is where `cloudflared` delivers requests. `config.ts` refuses `BEHIND_CLOUDFLARE=1` on stage and dev.
3. **noindex.** `X-Robots-Tag: noindex` on every name except `surronking.com` and `www.surronking.com`.
4. **https.** `locals.secure` is true when `X-Forwarded-Proto` is `https`, with the same trust rule as 2.

Settings files (git-ignored):

- live: `ALLOWED_HOSTS=surronking.com,www.surronking.com,new.surronking.com,localhost,127.0.0.1`, `BEHIND_CLOUDFLARE=1`
- stage and dev: `ALLOWED_HOSTS=localhost,127.0.0.1`, `BEHIND_CLOUDFLARE=0`

### Found on the way

- **Astro puts "localhost" in the page address.** Without `security.allowedDomains`, Astro 7 sets the request URL's host to `localhost` for every request (`node_modules/astro/dist/core/app/node.js`). The first version read `context.url.hostname`, so it let every name through. The stage test caught this. The guard now reads the Host header (`hostnameFromHostHeader`, tested).
- **Forwarded headers.** Astro also ignores `X-Forwarded-Host`/`-Proto`/`-For` unless `allowedDomains` is set, so `context.clientAddress` is the real connection address. We leave it that way and read Cloudflare's headers ourselves.
- **Static files skip the middleware.** Files in `dist/client` (photos, CSS) are served by the Node adapter before the middleware runs. They get no host check and no noindex header. The Access login (step 2) covers the test name.
- **Later (Module 7).** Astro's `checkOrigin` compares a form's `Origin` (https://new.surronking.com) with the request URL (http://localhost:8080). Forms posted through the tunnel may get 403 until that is handled.

### Checked

- `npm run check`: 0 type errors, 44/44 tests, no secrets.
- The new tests were proven to fail on purpose:
  - trusting Cloudflare's headers from any address: tests 2 and 4 fail;
  - no noindex: test 3 fails.
- **Stage (8081):**
  - localhost: 200 with noindex;
  - `Host: evil.example`: 421;
  - `Host: new.surronking.com`: 421;
  - `X-Forwarded-Host: evil.example`: ignored, 200.
- **Throwaway live-settings copy** (port 8090, empty temporary data folder, deleted afterwards):
  - `surronking.com` and `www`: 200 without noindex;
  - `new.surronking.com`: 200 with noindex;
  - `evil.example`: 421.
