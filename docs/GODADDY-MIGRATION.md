# Move Parcelship USA to ParcelShipUSA.com (GoDaddy)

This app is a Node server (TanStack Start + Nitro), with sign-in, a Postgres database, and carrier rating. It is not a static site and not a WordPress site.

**Do not buy GoDaddy Web Hosting, WordPress, or Website Builder for this app.** Those plans serve PHP and HTML. They will not run this server, keep the database, or stay up for label printing.

Use GoDaddy for the **domain**. Run the app on a **Node server**.

## What to buy

| Piece | Where | Why |
|---|---|---|
| Domain `ParcelShipUSA.com` | Already at GoDaddy | Public address. DNS only. |
| Node server | GoDaddy VPS (2 GB RAM or more), or any Node host | Runs `node`. Needs HTTPS on port 443. |
| Postgres | Neon, or Postgres installed on the VPS | Accounts, shipments, labels, markups. The sandbox database does not move. |
| EasyPost production key | EasyPost dashboard | Test keys do not buy real labels. |

If everything must stay at GoDaddy, buy a **VPS**, not shared hosting. Install Node 22, Nginx, and Certbot. Point the app at hosted Postgres so a server rebuild does not wipe orders.

## What does not copy

- The Grok sandbox URL (`*.grok.me`) and its login gate.
- The in-memory preview database. Create the operator account again after go-live.
- `node_modules`. Install on the server with `npm ci`.
- Test EasyPost key. Replace it with the production key in the operator screen after launch.
- Secrets that lived only in the sandbox.

Copy the source: `src`, `public`, `migrations`, `scripts`, `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`.

## Server settings

Set these in the server environment. Do not commit them.

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Postgres connection string (SSL on) |
| `BETTER_AUTH_URL` | `https://parcelshipusa.com` |
| `BETTER_AUTH_SECRET` | Long random string, at least 32 characters |
| `VITE_AUTH_ENABLED` | `true` |

Google and X sign-in, if you keep them, need the new callback URLs registered with each provider:

- `https://parcelshipusa.com/api/auth/callback/google`
- `https://parcelshipusa.com/api/auth/callback/twitter`

Email and password sign-in does not need those.

## Build and start

On the server, from the app folder:

```bash
npm ci
npm run build
node .output/server/index.mjs
```

`npm run build` also runs database migrations. Put Nginx (or Caddy) in front of the Node process and keep Node running with systemd so it restarts after a reboot. Listen on `127.0.0.1` and let Nginx own ports 80 and 443.

## DNS at GoDaddy

1. In the domain’s DNS, remove any Website Builder or parking records for `@` and `www`.
2. Add an **A** record for `@` to the VPS public IP.
3. Add an **A** or **CNAME** record for `www` to the same server.
4. Wait for DNS (often under an hour, sometimes up to 24).
5. Issue a certificate: `certbot --nginx -d parcelshipusa.com -d www.parcelshipusa.com`.
6. Redirect `www` to `https://parcelshipusa.com`.

Do not turn on GoDaddy “forwarding” and an A record at the same time. Pick one. An A record plus your own certificate is the one that works with sign-in.

## After the site answers

1. Open `https://parcelshipusa.com` and confirm the logo, contact line (`info@parcelshipusa.com`, Brea, California), and the 繁體中文 switch.
2. Sign in once as the system admin. That email is still the only operator account.
3. In the operator screen, paste the **EasyPost production** key and connect the carrier accounts you will bill.
4. Quote a real ZIP pair and confirm the price is the account rate plus that customer’s markup (default 15%).
5. Buy one low-value label and download both the 4×6 PDF and the letter half-sheet.
6. Track that number on `/track`.
7. Update any store ingest URL from the old sandbox host to `https://parcelshipusa.com`.

## Cutover order

1. Staging on the VPS with a hosts-file or a temporary hostname. Prove sign-in, quote, pay, and print.
2. Lower DNS TTL to 600 a day before the switch.
3. Point `@` and `www` at the VPS.
4. Smoke-test the checklist above.
5. Leave the sandbox up until one real label has printed from the new host. Then stop using the sandbox for orders.

## What will break if this is skipped

- Shared GoDaddy hosting: the site will not boot.
- No `DATABASE_URL`: data disappears every restart.
- Auth URL still set to a `grok.me` host: sign-in cookies will not stick on ParcelShipUSA.com.
- EasyPost test key left in place: quotes and labels are fake.
- HTTP only: card checkout and sign-in cookies will fail.
