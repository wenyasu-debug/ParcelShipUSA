# Waybill — Developer Handover Specification

| | |
|---|---|
| **Product** | Waybill |
| **Shipper / brand** | Parcelship USA |
| **Type** | UPS label desk: quote → pay by card → print |
| **Status** | Working application (not a mock) |
| **Version** | 1.0 — 21 October 2026 |
| **Audience** | Engineer taking over implementation, deploy, or extension |
| **Companion** | Requirements (shall / acceptance): `docs/WAYBILL-SRS.md` |
| **Source of truth** | This file describes intent and contracts. **The repository is canonical** if they disagree. |

**Non-negotiable invariant**

> Tracking numbers, UPS Ship API calls, and printable label bytes are created **only after** payment `status = verified`. Never before. Never on decline. Never on “pending.”

Product line: **Quote. Pay. Print. Never the other way around.**

---

## 0. First hour for the receiving engineer

```bash
npm install
npm run db:migrate
npm run dev          # always via scripts/with-app-env.mjs — do not start vite bare
npm run typecheck
npm run test
npm run build
```

Dev server listens on port **8080**.

| Concern | Contract |
|---|---|
| Database | `DATABASE_URL` set → Neon Postgres. Unset **or blank** → embedded PGLite. Empty string is treated as unset so a bad deploy UI does not silently use the fallback while looking configured. |
| Auth | Better Auth. Email + password is local. Google and X go through the Grok auth broker (`GROK_AUTH_ISSUER`). This app does **not** hold Google or X client secrets. |
| First user | The **first** `profiles` row is `operator`. Later users are `customer`. Do not mint extra operators. |
| UPS secrets | Operator pastes them on **UPS** (`/ups-setup`). Stored in `platform_settings` only. Never `.env`, never this document, never returned to the browser. |
| Rotation | A Client ID, secret, and account number were pasted into the product chat. **Rotate the UPS client secret** on developer.ups.com before production, then save the new secret in the app. Do not copy the old secret into git or docs. |
| Cards | Stand-in processor. PAN and CVC are not persisted. Last 4, brand, and processor ref only. |

---

## 1. Problem and product

ELS sells UPS labels to customers (or prints them at the desk) at **account rate + markup**.

Without this app, someone would quote on UPS.com, take payment separately, then generate labels — easy to print unpaid labels. Waybill binds those steps:

1. Shop UPS (or estimated fallback if UPS is not connected).
2. Show **Published | Contract | Markup | Waybill** so the desk can see list vs negotiated vs what the customer pays.
3. Collect **one card charge** for N shipments.
4. On **verified**, mint labels (UPS Ship if connected; otherwise synthetic `1Z` + ELS artwork).
5. Download **thermal 4×6** or **letter landscape ½ sheet**.

---

## 2. Users

| Role | Assignment | Capabilities |
|---|---|---|
| **Anonymous** | — | Home, sample rate widget, track lookup, login |
| **Customer** | Default after the first user | Quote, cart, pay, own labels, address book, orders, account |
| **Operator** | **First profile created** becomes operator | Customer capabilities + UPS credentials, default/per-customer markup, label templates, customer list |

Auth is **required** for the desk. All mutating `createServerFn` handlers use `authMiddleware` and filter by `context.userId`. Never trust a client-sent user id.

Sign-in: **Google**, **X**, or **email + password** (Better Auth).

---

## 3. End-to-end flows

### 3.1 Single parcel (`/ship`)

1. Ship-from / ship-to (US). Address book can fill either side.
2. Scale weight (lb) + L × W × H (in), or a UPS box type (`letter` / `pak` / `express box`).
3. Mode: **Shop** (all services) or **Simple Rate** (XS–XL; UPS must be connected).
4. Rate table: Published, Contract, Markup %, Waybill (customer total).
5. Pick a service → row stored `status = quoted` (cart).

**Billable pounds** = `max(scale lb, DIM lb)`  
`DIM lb = ceil(L × W × H / 139)` (UPS daily-pickup divisor). UI must keep explaining this.

### 3.2 Bulk (`/ship/bulk`)

CSV → parse → rate each row at the user’s `markup_percent` → cart. Cap 200 rows per import.

Shipment CSV header:

```
from_name,from_company,from_street1,from_street2,from_city,from_state,from_postal,from_phone,from_residential,to_name,to_company,to_street1,to_street2,to_city,to_state,to_postal,to_phone,to_residential,weight_lb,length_in,width_in,height_in,service
```

`service` aliases: `ground`, `3day`, `2day`, `nda`, `nda_saver`, `nda_early`, or UPS codes `03`/`12`/`02`/`01`/`13`/`14`.

### 3.3 Pay (`/cart`)

1. Select quoted shipments (service can be changed → re-rate).
2. `checkoutAndPay` creates `orders` + `payments`, sets shipments `pending_payment`.
3. Stand-in processor (`chargeCard`) returns `verified` or `failed`.
4. **Failed:** order `failed`, shipments return to `quoted`. **No tracking.**
5. **Verified:** `mintLabel` per shipment. If UPS is connected, **only** UPS Ship (no fake 1Z). If Ship fails, shipment stays paid and **Retry UPS label** is available. If UPS is **not** connected, synthesize `1Z` + ELS artwork.

### 3.4 Print

| Format | Geometry |
|---|---|
| Thermal 4×6 PDF / print | 4" × 6" portrait, one label per page, full bleed |
| Letter ½ sheet PDF / print | US Letter **landscape** 11" × 8.5"; 4×6 rotated to **6×4** on the **top half**; fold/cut at 4.25" |

### 3.5 Track (`/track`)

Public lookup by tracking number (no login required). Events are **synthetic timeline** from labeled-at + transit days unless/until a real UPS Tracking integration is added.

---

## 4. Screens

| Path | Auth | Purpose |
|---|---|---|
| `/` | Public | ELS brand, sample rate (any weight/dims, DIM vs scale) |
| `/login` | Public | Google / X / email |
| `/desk` | Auth | Dashboard |
| `/ship` | Auth | Quote one parcel |
| `/ship/bulk` | Auth | CSV import |
| `/cart` | Auth | Pay |
| `/labels` | Auth | Released labels |
| `/labels/$id` | Auth | One label + downloads |
| `/labels/templates` | Operator | 4×6 template studio |
| `/print/$orderId` | Auth | Order print set |
| `/addresses` | Auth | Address book + CSV |
| `/orders` | Auth | Payment history |
| `/account` | Auth | Name, company, email |
| `/track` | Public | Tracking lookup (`?n=`) |
| `/ups-setup` | Operator | UPS Client Credentials, env, pickup, negotiated flag, **callback URL** |
| `/admin` | Operator | Default + per-customer markup |
| `/ups/callback` | — | Placeholder. Client Credentials is server-to-server; UPS still requires a Callback URL when creating the app. |

Callback URL (copy exactly from the UPS page):

```
{publicOrigin}/ups/callback
```

---

## 5. Data model

Postgres. Neon when `DATABASE_URL` is set; otherwise embedded PGLite (preview). Migrations: `migrations/0001_auth.sql` … `0006_label_templates.sql`. Better Auth owns auth tables.

### 5.1 `profiles`

`user_id` (auth id, PK), `email`, `display_name`, `company_name`, `role` (`customer` | `operator`), `markup_percent` (default from platform).

### 5.2 `platform_settings` (singleton `id = 1`)

- `default_markup_percent`
- UPS: `ups_client_id`, `ups_client_secret`, `ups_account_number`, `ups_environment` (`sandbox` | `production`), token cache (`ups_access_token`, `ups_token_expires_at`), `ups_connected_at`, `ups_last_error`, `ups_pickup_type` (`01` | `03` | `06`), `ups_negotiated_rates` (bool)
- Labels: `label_template`, `label_footer`, `label_show_logo`, `label_show_from`, `label_show_maxicode`

**Do not put UPS secrets in `.env`.** Operator pastes them on **UPS**. They live in this table. Rotate if they ever appeared in chat or logs.

### 5.3 `addresses`

Per-user. `kind`: `ship_from` | `ship_to` | `both`.

Address CSV:

```
label,kind,name,company,street1,street2,city,state,postal,phone,residential
```

### 5.4 `shipments`

Flattened from/to, package (`weight_oz`, inches, `package_type`, optional `simple_rate_code`), quote fields, then after pay: `tracking_number`, `label_payload` (JSON text of `LabelPayload`), `ups_shipment_id`, `labeled_at`, `label_error`.

**Status machine**

```
draft → quoted → pending_payment → paid
                              ↘ failed pay: back to quoted
                 paid → labeled   (mint success)
                 paid + label_error  (UPS Ship failed; retry)
                 * → voided      (not implemented)
```

### 5.5 `orders` / `payments`

One order covers N shipments. Totals in **integer cents**.

`payments`: `amount_cents`, `status` (`pending` | `verified` | `failed`), `card_last4`, `card_brand`, `processor_ref`. **Never store PAN or CVC.**

---

## 6. Money and rates

All money: **integer cents**.

```
wholesale = negotiatedTotal > 0 ? negotiatedTotal : publishedTotal
preMarkup = wholesale + fuel + surcharge
  (when negotiated all-in is used, do not stack extra surcharge on top)
markupCents = round(preMarkup * markupPercent / 100)
customerTotal (Waybill) = preMarkup + markupCents
```

Parser **must** prefer `NegotiatedRateCharges.TotalCharge` (or TotalCharges / with taxes) over published `TotalCharges`. Historical bug: desk showed **~$85 list** while UPS.com contract was **~$35** because published was used as wholesale.

Default markup: **15%** (operator-configurable; per-customer override on `profiles.markup_percent`).

### 6.1 Services

| Waybill `service_code` | UPS | Name |
|---|---|---|
| `ground` | `03` | UPS Ground |
| `3day` | `12` | 3 Day Select |
| `2day` | `02` | 2nd Day Air |
| `nda_saver` | `13` | Next Day Air Saver |
| `nda` | `01` | Next Day Air |
| `nda_early` | `14` | Next Day Air Early |

Package codes: `customer_packaging` → `02`, `ups_letter` → `01`, `ups_pak` → `04`, `ups_express_box` → `21`.

### 6.2 Estimated fallback (UPS not connected)

ZIP-band zone, DIM 139, fuel 16.25%, residential surcharge $5.45. Simple Rate **requires** UPS.

---

## 7. UPS Web Services

### 7.1 Auth

- OAuth2 **Client Credentials** (`grant_type=client_credentials`)
- HTTP Basic with Client ID / Secret
- Every Rating/Ship call: `transId` (32 hex), `transactionSrc` = `ParcelshipUSA`, `x-merchant-id` = 6-character shipper number
- Developer app products: **Rating**, **Shipping**, **Tracking**
- Account type: “I will perform these API functions for my UPS shipping account.”

### 7.2 Hosts

| Environment | Host |
|---|---|
| Sandbox (CIE) | `https://wwwcie.ups.com` |
| Production | `https://onlinetools.ups.com` |

Same keys. **Different money and labels.**

- Sandbox: often **published/list**; `NegotiatedRateCharges` frequently missing; CIE sample labels, not a real pickup.
- Production: live contract + real `1Z`. UPS **bills the shipper**. Do not enable until the desk intends to spend.

Pickup type on requests: `01` Daily Pickup (default), `03` Customer Counter, `06` One-time.

### 7.3 Endpoints used

| Action | Paths (try in order) |
|---|---|
| Token | `{host}/security/v1/oauth/token` |
| Shop | `/api/rating/v2409/shop`, `/api/rating/v1/shop` |
| Simple Rate | `/api/rating/v2409/simple-rate`, `.../SimpleRate`, `/api/rating/v1/simple-rate`, Rate fallbacks |
| Ship | `/api/shipments/v2409/ship`, `/api/shipments/v1/ship` |

Label image: GIF or PNG stored on `LabelPayload`. ZPL is not rasterized in HTML/PDF.

### 7.4 Operator setup checklist

1. Copy Callback URL from **UPS** in Waybill.
2. Create app on [developer.ups.com](https://developer.ups.com/).
3. Paste callback, add Rating + Shipping + Tracking.
4. Paste Client ID, Secret, 6-character account. Environment = Sandbox. Save and test.
5. Shop should return services. If `250002` / invalid authentication on Rating: product not enabled on the UPS app.
6. Production flip is an operator action, not a code change.

---

## 8. Payments (current)

`src/lib/shipping/processor.ts` — **stand-in** until Stripe (or similar).

- Luhn, expiry, CVC shape
- No PAN persistence
- Test PANs:

| PAN | Result |
|---|---|
| `4242424242424242` (any Luhn-valid not listed) | `verified` |
| `4000000000000002` | Declined by issuer |
| `4000000000000069` | Insufficient funds |
| `4000000000000127` | Incorrect CVC |
| `4000000000000119` | Processing error |

Any future expiry + 3-digit CVC.

**Handover:** replace `chargeCard` with a gateway. Keep the contract: mint only on `verified`. Store last4 / brand / processor ref only. Prefer webhooks over trusting the browser for “paid.”

---

## 9. Labels, templates, barcodes

### 9.1 Templates (`/labels/templates`, operator)

| Id | Behavior |
|---|---|
| `stock` | Official UPS GIF/PNG when Ship returned one; else Classic |
| `classic` | Service, ship-to, Code 128, ship-from |
| `brand` | **Default.** Ink ELS header, large deliver-to |
| `split` | From \| to columns |
| `bold` | Oversized service, barcode low |

Toggles: logo, ship-from, MaxiCode, footer (default `Parcelship USA · prepaid`). Saved settings drive screen, thermal PDF, and letter PDF.

### 9.2 Barcodes (do not over-claim)

| Symbol | Spec | Implementation |
|---|---|---|
| Tracking Code 128 | ISO/IEC 15417 subset B | Real (start, checksum, stop) of the `1Z` |
| MaxiCode | ISO/IEC 16023 Mode 2 | **Visual stand-in** (square grid). Not hub-sortable |
| Postal routing 128 | ZIP + service | Human-readable on ELS layouts |
| UPS stock image | Carrier | Real MaxiCode + tracking 128 + postal 128 |

**If a driver or hub must scan the parcel: Production UPS Ship + template `stock`.** ELS layouts are branded desk copies.

Synthetic tracking (no UPS): `1Z` + `WABL01` + service + sequence + check digit.

---

## 10. Architecture

**Stack:** React 19, TanStack Start / Router / Query, Tailwind v4, Radix, Better Auth, Postgres, pdf-lib.

**Brand:** `src/lib/brand.ts` — `COMPANY_NAME = "Parcelship USA"`, `COMPANY_SHORT = "Parcelship"`, `PRODUCT_NAME = "Parcelship USA"`, `SITE_DOMAIN = "Parcelshipusa.com"`. Logo: `src/components/logo.tsx`.

### 10.1 Server functions (`src/lib/server/`)

| Module | Functions |
|---|---|
| `quote.ts` | `quotesForShipment` (UPS Shop or estimate) |
| `shipments.ts` | `previewRates`, `createQuotedShipment`, `importQuotedShipments`, `updateShipmentService`, `removeShipment`, `listCart`, `listShipments`, `getShipment`, `deskSummary` |
| `checkout.ts` | `checkoutAndPay`, `listOrders`, `getOrder`, `retryLabel` |
| `mint.ts` | `mintLabel` (internal) |
| `ups.ts` | `getUpsStatus`, `getRateSource`, `saveUpsSettings`, `testUpsConnection`, `disconnectUps` |
| `label-settings.ts` | `getLabelSettings`, `saveLabelSettings` |
| `profile.ts` | `ensureProfile`, `getMyProfile`, `updateMyProfile`, `listCustomers`, `setCustomerMarkup`, `setDefaultMarkup` |
| `addresses.ts` | `listAddresses`, `saveAddress`, `deleteAddress`, `importAddresses` |
| `tracking.ts` | `publicTrack` (no auth) |

UPS HTTP client: `src/lib/shipping/ups.ts`. Rating math: `src/lib/shipping/engine.ts`.

### 10.2 Scripts

- `npm run dev` — Vite via `scripts/with-app-env.mjs` (do not invoke `vite` directly)
- `npm run build` — production build + `db:migrate`
- `npm run typecheck`
- `npm run db:migrate`

Platform env (deploy): `DATABASE_URL`, Better Auth / broker secrets (`GROK_AUTH_ISSUER` and the app’s broker client). **No UPS keys in env.** `VITE_AUTH_ENABLED` is injected by the app-env wrapper (`.grok/app-env.json` is a build flag, not a secret store; a real `process.env` value wins).

### 10.3 Checkout sequence (do not reorder)

```
quoted shipments
  → checkoutAndPay
      orders: pending_payment
      shipments: pending_payment
      → chargeCard
          failed  → order failed, shipments back to quoted, STOP (no tracking)
          verified → mintLabel per shipment
              UPS connected
                  Ship ok    → labeled + official GIF/PNG
                  Ship fail  → stay paid, label_error set, Retry UPS label
                               (no synthetic 1Z)
              UPS not connected
                  → synthetic 1Z + ELS artwork → labeled
```

`mintLabel` is not a route. Only `checkoutAndPay` and `retryLabel` call it, and both require a verified payment.

### 10.4 Where to edit

| Change | File |
|---|---|
| UPS HTTP, negotiated parser, Shop / Simple Rate / Ship | `src/lib/shipping/ups.ts` |
| Estimated rates, DIM, fuel, markup math | `src/lib/shipping/engine.ts` |
| Code 128, synthetic `1Z`, routing text | `src/lib/shipping/label.ts` |
| 4×6 and landscape letter PDFs | `src/lib/shipping/label-pdf.ts` |
| Template ids and sample payload | `src/lib/shipping/label-templates.ts` |
| On-screen layouts | `src/components/label-layouts.tsx`, `label-sheet.tsx` |
| SVG used by the PDF rasterizer | `src/lib/shipping/label-svg.ts` |
| Payment gate | `src/lib/server/checkout.ts`, `src/lib/server/mint.ts` |
| Stand-in card processor | `src/lib/shipping/processor.ts` |
| Brand strings | `src/lib/brand.ts` |
| Wordmark | `src/components/logo.tsx` |
| Schema | `migrations/0001_auth.sql` … `0006_label_templates.sql` |

---

## 11. Hard rules (do not regress)

1. No tracking / Ship / label bytes until payment is **verified**.
2. No PAN (or CVC) in DB or logs.
3. User data queries: `user_id = context.userId` (operators list customers only for markup).
4. Money in cents. Prefer **negotiated** UPS total when present.
5. Sandbox CIE ≠ contract. Keep Published vs Contract columns and sandbox copy.
6. Production Ship bills the UPS account. Treat environment as a spend switch.
7. First profile is operator; do not silently create extra operators.

---

## 12. Suggested next work (priority)

1. **Live card gateway** (Stripe/Adyen) + webhooks; delete PAN from the request path.
2. **UPS Production** — operator flip; compare Shop vs signed-in UPS.com for the same parcel.
3. **Void / refund** — UPS Void Shipment + payment refund; `voided`.
4. **UPS Tracking API** — replace synthetic `/track` events.
5. Secret store for `ups_client_secret` (still in `platform_settings`).
6. International (now US ZIP + domestic services only).
7. Multi-piece (one shipment family).
8. Real MaxiCode only if ELS artwork must be hub-scannable (usually skip; use stock).

---

## 13. Acceptance checks

- [ ] Home shows ELS wordmark and sample rate (weight + dims; DIM vs scale).
- [ ] Operator pastes Client ID / Secret / account, Sandbox, Save and test → Shop returns services.
- [ ] Rate table: Published, Contract, Waybill; contract used as wholesale when UPS sends it.
- [ ] Decline PAN → no tracking.
- [ ] Success PAN → labels only after verified.
- [ ] UPS connected + Ship fail after pay → paid order, Retry, no fake 1Z.
- [ ] Thermal PDF 4×6; letter PDF landscape ½ sheet, 6×4 on top half.
- [ ] Templates live-preview and persist (`brand` default).
- [ ] Admin markup changes Waybill column on the next quote.
- [ ] Track page works signed out.

---

## 14. Glossary

| Term | Meaning |
|---|---|
| **Wholesale / contract** | What ELS pays UPS (negotiated when returned) |
| **Published / list** | UPS public tariff |
| **Waybill / customer rate** | Wholesale (+ fuel/surcharge as applicable) + markup — charged on the card |
| **CIE** | UPS Customer Integration Environment (sandbox) |
| **Mint** | Create tracking + label after payment verifies |
| **Stock template** | Official UPS label image |

---

## 15. Out of scope (today)

International, multi-piece, refunds/voids, live card acquiring, live UPS scan events, ZPL thermal streams, GS1-128/SSCC carton labels, multi-operator orgs.
