# Parcelship USA — Shipping Label & Payment Platform

**Developer documents:** [Software Requirements Specification](docs/WAYBILL-SRS.md) · [Handover](docs/WAYBILL-DEVELOPER-HANDOVER.md)

Production-ready shipping label sales platform. Customers get UPS rates, pay by card, and download/print labels **only after payment is verified**.

## Transaction workflow

1. Customer signs in
2. Enter shipment(s) — single form or bulk CSV
3. Get UPS rates
4. Apply customer-specific markup
5. Pay by credit card (one charge for many labels)
6. Verify payment
7. Generate UPS label(s) + tracking numbers
8. Download / print

**Labels are never generated or released until payment status is `verified`.**

## Connect UPS Web Services

The first account on a new desk is the **operator**. Open **UPS** in the sidebar.

1. Copy the Callback URL shown on that page.
2. On [developer.ups.com](https://developer.ups.com/) create an app, paste the Callback URL, and add **Rating**, **Shipping**, and **Tracking**.
3. Choose “I will perform these API functions for my UPS shipping account.”
4. Paste Client ID, Client Secret, and the 6-character shipper number into Waybill. Start on **Sandbox**.
5. **Save and test**.

| Field | Where to get it |
|---|---|
| Callback URL | UPS page in Waybill — copy exactly |
| Client ID | developer.ups.com → your app |
| Client secret | Same app |
| Account number | UPS shipper number (usually 6 characters) |
| Pickup type | Daily Pickup, Customer Counter, or One-time |
| Environment | Sandbox (CIE) while testing, Production when live |

- **Not connected:** Waybill uses estimated UPS-style rates and in-house 4×6 labels so the desk still works.
- **Connected:** Quotes come from UPS Rating Shop. After the card verifies, Waybill calls UPS Shipping and stores the official GIF label + 1Z tracking number. Secrets never leave the server and are not returned to the browser.

If a UPS label request fails after a successful payment, the order stays paid and **Retry UPS label** appears on the Labels page. No fake tracking is minted when UPS is connected.

## Features

- Email/password accounts with per-user data
- Individual shipments and bulk CSV import
- Address book + bulk address import
- Customer-specific markup (admin-configurable)
- One payment covering multiple labels
- Live UPS rates and labels when credentials are saved
- 4×6 thermal-style labels (UPS GIF or Waybill SVG/PNG)
- Public tracking lookup (no login)
- Order history, print sheets, and downloads

## Test cards (demo processor)

Card numbers are never stored (PAN is not persisted). Last 4 + brand only.

| Number | Result |
|---|---|
| `4242 4242 4242 4242` | Success |
| `4000 0000 0000 0002` | Declined |
| Any other Luhn-valid card | Success |

Use any future expiry and any 3-digit CVC.

## Stack

- React 19 + TanStack Start / Router / Query
- Tailwind CSS v4 + Radix UI
- Postgres (Neon in production, PGLite for local preview)
- Better Auth
- UPS REST (OAuth 2.0, Rating Shop, Ship)
- Simulated card processor until a live gateway is connected

## Run locally

```bash
npm install
npm run db:migrate
npm run dev
```

The app listens on port 8080. Production build:

```bash
npm run build
npm run typecheck
```

Do not put UPS secrets in a `.env` file. Enter them on **UPS** so they stay in the database.

## Project layout

```
src/
  routes/           Pages: ship, bulk, cart, labels, print, track, addresses, admin
  components/       Shell, payment form, label sheet, address fields
  lib/server/       Checkout, shipments, UPS credentials, tracking
  lib/shipping/     Rate engine, UPS REST client, labels, CSV, card processor
migrations/         Auth + Waybill schema + UPS columns
```

## Payment → label gate

Checkout charges the card, writes a `payments` row, and only then calls UPS Ship (or mints a desk label if UPS is not connected). Unpaid orders stay `pending_payment` with no labels.
