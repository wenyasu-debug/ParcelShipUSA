# Waybill — Software Requirements Specification

| | |
|---|---|
| **Document** | Software Requirements Specification (SRS) |
| **Product** | Waybill |
| **Organization** | Parcelship USA |
| **Version** | 1.0 |
| **Date** | 4 November 2026 |
| **Status** | Baseline — describes the working desk plus the contracts a change must not break |
| **Audience** | Developers, reviewers, and the operator taking the desk live |
| **Companion** | Implementation map: `docs/WAYBILL-DEVELOPER-HANDOVER.md` |
| **Precedence** | If this SRS and the repository disagree, **the repository is canonical** until this document is revised. |

**Product line.** Quote. Pay. Print. Never the other way around.

**Governing invariant.** A tracking number, a UPS Ship call, and printable label bytes shall exist only after a payment row reaches `status = verified`. Decline, pending, and “about to charge” shall not mint a label.

---

## 1. Introduction

### 1.1 Purpose

This SRS states what Waybill shall do so an engineer can implement, review, or extend it without rediscovering product rules from the UI. It is a requirements document, not a tutorial and not an API dump. File paths and function names live in the handover.

### 1.2 Scope

Waybill is the ELS desk for selling **domestic US UPS labels**.

In scope:

- Public sample quote and public tracking lookup.
- Signed-in quoting (one parcel or CSV), cart, one card charge for many labels.
- UPS Rating (Shop and Simple Rate) and UPS Ship after payment verifies.
- Estimated rates and in-house labels when UPS is not connected.
- Operator control of credentials, environment, markup, and 4×6 templates.
- Download and print: thermal 4×6, and landscape letter half-sheet.

Out of scope today (shall not be implied by the UI):

- International origin or destination.
- Multi-piece shipments.
- Void, refund, or UPS void.
- Live card acquiring (the processor is a stand-in).
- Live UPS scan events (the track timeline is synthetic).
- GS1-128 / SSCC carton or pallet labels.
- ZPL sent to a thermal printer.
- A second operator role or multi-company tenancy.

### 1.3 Definitions

| Term | Meaning |
|---|---|
| **Published / list** | UPS public tariff for the shipment |
| **Contract / negotiated** | The account rate UPS returns in `NegotiatedRateCharges`, when present |
| **Wholesale** | What ELS treats as its cost: negotiated total if greater than zero, otherwise published total |
| **Waybill / customer rate** | Wholesale, plus fuel and surcharge when they are not already inside a negotiated all-in total, plus markup. This is the card amount |
| **CIE / sandbox** | UPS Customer Integration Environment (`wwwcie.ups.com`). Test money and sample labels. Not a pickup |
| **Production** | `onlinetools.ups.com`. Real contract rates. UPS bills the shipper account |
| **Mint** | Create tracking and label bytes after payment is verified |
| **Stock template** | Print the official UPS label image when Ship returned one |
| **Operator** | The first profile created. Owns UPS keys, markup, and templates |
| **Customer** | Every later profile. Quotes, pays, and prints only their own shipments |

### 1.4 References

- UPS OAuth 2.0 Client Credentials, Rating Shop, Simple Rate, and Shipping REST.
- ISO/IEC 15417 (Code 128). ISO/IEC 16023 (MaxiCode).
- GS1-128 is a related logistics barcode and is **not** the UPS 1Z symbol.
- Companion handover in this repository.

### 1.5 Document overview

Section 2 is the product context. Section 3 is the testable requirements. Section 4 is acceptance. Section 5 is deferred work, not current scope.

---

## 2. Overall description

### 2.1 Product perspective

Without Waybill, a desk quotes on UPS.com, takes payment somewhere else, then prints a label. That sequence can release an unpaid label. Waybill binds quote, pay, and print.

```
Quote (Shop or estimate)
  → cart row, status quoted
  → one card charge for N rows
      failed     → back to quoted, no tracking
      verified   → mint
          UPS on  → UPS Ship only
          UPS off → synthetic 1Z + ELS artwork
  → download 4×6 or letter half-sheet
```

### 2.2 User classes

| Class | How assigned | Shall be able to |
|---|---|---|
| Anonymous | Not signed in | Open home, run the sample rate, look up a tracking number, sign in |
| Customer | Every profile after the first | Quote, import CSV, pay, see own labels, orders, and address book, edit own profile |
| Operator | **First profile only** | Everything a customer can do, plus UPS credentials, default markup, per-customer markup, label templates, customer list |

A client-supplied user id shall never select whose rows are read or written. The server session is the only identity.

### 2.3 Operating environment

- Browser UI. Sign-in: email and password, Google, or X.
- Server functions for every mutation. Postgres: Neon when `DATABASE_URL` is set; embedded Postgres when it is unset or blank.
- UPS REST from the server only. Secrets are not shipped to the browser.
- Brand strings: company **Parcelship USA**, short **Parcelship**, site **Parcelshipusa.com**.

### 2.4 Constraints

- Domestic US addresses and the six domestic services listed in FR-RATE-03.
- Money is integer cents. No floating currency in storage or on the card amount.
- UPS Client Credentials (not an auth-code user login). The UPS app must include Rating, Shipping, and Tracking, for the shipper’s own account.
- Production Ship spends real UPS money. Environment is an operator switch, not a code change.
- Credentials that appeared in chat or logs shall be rotated before production. This SRS does not contain them.

### 2.5 Assumptions

- The operator has a UPS shipper number (normally 6 characters) and a developer.ups.com app.
- Until a live gateway is connected, card results come from the stand-in processor and the test numbers in FR-PAY-06.
- Customers accept that sandbox rates are not the signed-in UPS.com contract rate.

---

## 3. Specific requirements

Priority: **Must** = ship blocker. **Should** = required for a correct desk, may follow a Must.

### 3.1 External interface requirements

#### UI-01 Screens

| Path | Who | Requirement |
|---|---|---|
| `/` | Public | ELS wordmark and a sample rate for any weight and dimensions |
| `/login` | Public | Google, X, and email + password |
| `/desk` | Signed in | Desk summary |
| `/ship` | Signed in | One-parcel quote |
| `/ship/bulk` | Signed in | CSV quote |
| `/cart` | Signed in | Select, re-rate, pay |
| `/labels`, `/labels/$id` | Signed in | Released labels and downloads |
| `/labels/templates` | Operator | Template studio |
| `/print/$orderId` | Owner of the order | Print set |
| `/addresses` | Signed in | Address book |
| `/orders` | Signed in | Payment history |
| `/account` | Signed in | Name, company, email |
| `/track` | Public | Lookup by tracking number (`?n=` allowed) |
| `/ups-setup` | Operator | Credentials, environment, pickup, negotiated flag, callback URL |
| `/admin` | Operator | Default and per-customer markup |
| `/ups/callback` | Public placeholder | Stable URL UPS requires when the app is created. Client Credentials does not send the user here |

#### UI-02 Callback URL

The UPS setup screen shall show a copyable callback URL equal to the public origin plus `/ups/callback`. The operator pastes that exact string into developer.ups.com.

#### IF-UPS UPS Web Services

| Concern | Requirement |
|---|---|
| Grant | OAuth 2.0 `client_credentials`, HTTP Basic with Client ID and secret |
| Headers | `transId` (32 hex), `transactionSrc` = `ParcelshipUSA`, `x-merchant-id` = shipper number |
| Sandbox host | `https://wwwcie.ups.com` |
| Production host | `https://onlinetools.ups.com` |
| Token | `{host}/security/v1/oauth/token` |
| Shop | Rating shop, versioned path with a v1 fallback |
| Simple Rate | Simple Rate path, with Rate fallbacks |
| Ship | Shipments ship, versioned path with a v1 fallback |
| Pickup | `01` Daily Pickup (default), `03` Customer Counter, `06` One-time |
| Secrets | Stored only in the platform settings row. Not in environment files. Not returned to the browser. Token may be cached until expiry |

#### IF-PAY Card processor

The current processor is in-process and stand-in. A replacement gateway shall keep the same contract: mint only on `verified`; persist last 4, brand, and processor reference; never persist PAN or CVC; prefer a webhook over a browser “paid” signal.

### 3.2 Functional requirements

#### Identity and access

| ID | Pri | Requirement |
|---|---|---|
| FR-AUTH-01 | Must | The system shall require a session for quote, cart, pay, labels, addresses, orders, account, desk, UPS setup, templates, and admin |
| FR-AUTH-02 | Must | The first profile created shall be `operator`. Every later profile shall be `customer`. The system shall not create extra operators |
| FR-AUTH-03 | Must | A customer shall read and write only rows whose `user_id` is the session user. An operator may list customers only to set markup |
| FR-AUTH-04 | Must | Sign-in shall offer email + password, Google, and X. Google and X secrets shall stay at the auth broker, not in this app |
| FR-AUTH-05 | Should | The account screen shall let the signed-in user update display name, company, and email |

#### Quoting

| ID | Pri | Requirement |
|---|---|---|
| FR-RATE-01 | Must | A signed-in user shall quote one domestic parcel: ship-from, ship-to, scale weight in pounds, and length, width, height in inches, or a UPS letter / pak / express box |
| FR-RATE-02 | Must | Billable weight shall be the greater of scale pounds and dimensional pounds. Dimensional pounds shall be `ceil(L × W × H / 139)`. The sample-rate and quote screens shall show scale, dimensional, and billable weight |
| FR-RATE-03 | Must | Shop shall offer Ground `03`, 3 Day Select `12`, 2nd Day Air `02`, Next Day Air Saver `13`, Next Day Air `01`, and Next Day Air Early `14` |
| FR-RATE-04 | Must | Each quoted service shall show **Published**, **Contract**, **markup percent**, and **Waybill** (customer total) side by side |
| FR-RATE-05 | Must | Wholesale shall be the negotiated total when UPS returns one greater than zero; otherwise the published total. A historical defect used the list rate (~$85) as if it were the contract (~$35). That shall not return |
| FR-RATE-06 | Must | When the negotiated total is all-in, the system shall not add fuel or a residential surcharge on top of it. Estimated (non-UPS) quotes may add fuel at 16.25% and a residential surcharge of 545 cents |
| FR-RATE-07 | Must | Customer total in cents shall be wholesale (plus fuel and surcharge when FR-RATE-06 allows) plus `round(preMarkup × markupPercent / 100)` |
| FR-RATE-08 | Must | Default markup shall be 15% until the operator changes the platform default. A customer profile markup shall override the default for that customer’s quotes |
| FR-RATE-09 | Must | Choosing a service shall store the parcel as `quoted` (the cart). It shall not create a tracking number |
| FR-RATE-10 | Must | If UPS is not connected, Shop shall return estimated UPS-style rates and label the source as estimated. Simple Rate shall be refused until UPS is connected |
| FR-RATE-11 | Should | Simple Rate shall quote UPS sizes XS, S, M, L, and XL and shall persist the size code on the shipment so Ship uses the same size |
| FR-RATE-12 | Must | The home sample rate shall accept any weight and dimensions and shall explain dimensional weight. It shall not create a shipment or a label |
| FR-RATE-13 | Must | Sandbox and production shall be visibly distinct. Sandbox copy shall say CIE rates are often list rates and are not the signed-in UPS.com contract |

#### Bulk

| ID | Pri | Requirement |
|---|---|---|
| FR-BULK-01 | Must | A signed-in user shall import a shipment CSV of at most 200 rows and place successfully rated rows in the cart at that user’s markup |
| FR-BULK-02 | Must | The shipment CSV header shall be: `from_name,from_company,from_street1,from_street2,from_city,from_state,from_postal,from_phone,from_residential,to_name,to_company,to_street1,to_street2,to_city,to_state,to_postal,to_phone,to_residential,weight_lb,length_in,width_in,height_in,service` |
| FR-BULK-03 | Must | `service` shall accept `ground`, `3day`, `2day`, `nda`, `nda_saver`, `nda_early`, and UPS codes `03`, `12`, `02`, `01`, `13`, `14` |
| FR-BULK-04 | Should | A row that fails validation shall be reported and shall not be charged |

#### Addresses

| ID | Pri | Requirement |
|---|---|---|
| FR-ADDR-01 | Must | A signed-in user shall save, list, and delete their own addresses, and shall fill ship-from or ship-to from the book |
| FR-ADDR-02 | Must | Address kind shall be `ship_from`, `ship_to`, or `both` |
| FR-ADDR-03 | Should | Address CSV header shall be: `label,kind,name,company,street1,street2,city,state,postal,phone,residential` |

#### Payment and mint

| ID | Pri | Requirement |
|---|---|---|
| FR-PAY-01 | Must | The cart shall charge **one** amount for the selected quoted shipments (1 to 200). The amount shall equal the sum of those rows’ customer totals |
| FR-PAY-02 | Must | Changing service in the cart shall re-rate that row before it can be paid |
| FR-PAY-03 | Must | Checkout shall create an order and a payment, and shall move the selected shipments to `pending_payment`, before the processor result is known |
| FR-PAY-04 | Must | On processor `failed`, the order shall be `failed` and the shipments shall return to `quoted`. No tracking number, no UPS Ship call, no label bytes |
| FR-PAY-05 | Must | On processor `verified`, the system shall mint each shipment. Mint shall not be callable from a public route |
| FR-PAY-06 | Must | Until a live gateway replaces it, the stand-in shall accept a Luhn-valid PAN, a future expiry, and a 3- or 4-digit CVC. `4000000000000002` declines, `4000000000000069` is insufficient funds, `4000000000000127` is incorrect CVC, `4000000000000119` is a processing error. Any other Luhn-valid PAN (including `4242424242424242`) verifies |
| FR-PAY-07 | Must | The system shall store card brand, last 4, and processor reference only. It shall not store PAN or CVC |
| FR-PAY-08 | Must | If UPS **is** connected, mint shall call UPS Ship and shall not invent a `1Z`. If Ship fails, the shipment stays paid, `label_error` is set, and **Retry UPS label** is offered. Retry shall not charge again |
| FR-PAY-09 | Must | If UPS is **not** connected, mint shall assign a synthetic tracking number `1Z` + shipper `WABL01` + service + sequence + check digit, and ELS artwork |
| FR-PAY-10 | Must | A shipment that already has a tracking number or label payload shall not be charged again |

Shipment states:

```
draft → quoted → pending_payment → paid → labeled
                     └ failed pay → quoted
              paid + label_error (UPS Ship failed; retry)
voided is reserved and not implemented
```

#### Labels and print

| ID | Pri | Requirement |
|---|---|---|
| FR-LBL-01 | Must | A labeled shipment shall offer two downloads: thermal 4×6 PDF, and US Letter landscape half-sheet PDF |
| FR-LBL-02 | Must | Thermal shall be 4 in × 6 in, portrait, one label per page |
| FR-LBL-03 | Must | Letter shall be 11 in × 8.5 in landscape. The 4×6 label shall be rotated to a 6×4 landscape image on the **top** half. A fold or cut guide shall sit at 4.25 in |
| FR-LBL-04 | Must | The operator shall choose one platform template: `stock`, `classic`, `brand` (default), `split`, or `bold`. Toggles: show logo, show ship-from, show MaxiCode, footer text (default `Parcelship USA · prepaid`) |
| FR-LBL-05 | Must | Saved template settings shall drive the on-screen label, the thermal PDF, and the letter PDF |
| FR-LBL-06 | Must | `stock` shall embed the official UPS GIF or PNG when Ship returned one; otherwise it shall fall back to Classic |
| FR-LBL-07 | Must | ELS layouts shall draw a real Code 128 subset B (ISO/IEC 15417) of the tracking number, including start, checksum, and stop |
| FR-LBL-08 | Must | The MaxiCode drawn on ELS layouts shall be presented as a visual stand-in. It is not ISO/IEC 16023 and shall not be described as hub-sortable. Hub scan requires production UPS Ship and the `stock` template |
| FR-LBL-09 | Should | Routing (ZIP plus service) shall appear as human-readable text on ELS layouts. A second postal Code 128 is not required on ELS art |
| FR-LBL-10 | Must | ZPL from UPS, if ever returned, shall not be painted as if it were a GIF |

#### Tracking

| ID | Pri | Requirement |
|---|---|---|
| FR-TRK-01 | Must | Anyone shall look up a tracking number without signing in |
| FR-TRK-02 | Must | Until UPS Tracking is connected, events shall be a synthetic timeline from labeled-at plus the service’s transit days, and the screen shall not claim they are carrier scans |

#### Operator administration

| ID | Pri | Requirement |
|---|---|---|
| FR-ADM-01 | Must | Only the operator shall save Client ID, client secret, account number, environment (`sandbox` or `production`), pickup type, and the negotiated-rates flag |
| FR-ADM-02 | Must | Save-and-test shall request a token and a shop (or equivalent) call and shall store the last error on failure. Disconnect shall clear the connected state |
| FR-ADM-03 | Must | The operator shall set the platform default markup and a per-customer markup. The next quote for that customer shall use the new percent |
| FR-ADM-04 | Must | UPS setup shall tell the operator to enable Rating, Shipping, and Tracking, and to choose “I will perform these API functions for my UPS shipping account.” Error `250002` means Rating is not enabled on the UPS app |
| FR-ADM-05 | Must | Switching to production shall be an explicit operator action. The screen shall state that production Ship bills the UPS account |

### 3.3 Data requirements

All of the following are required. Names match the current schema.

| Store | Shall hold |
|---|---|
| `profiles` | Auth user id, email, display name, company, role, markup percent |
| `platform_settings` | Singleton. Default markup. UPS credentials, environment, token cache, pickup, negotiated flag, last error. Label template, footer, and three show-toggles |
| `addresses` | Per user. Kind, postal fields, residential flag |
| `shipments` | Flattened from/to, package, optional simple-rate code, quote money, status, and after mint: tracking, label payload JSON, UPS shipment id, labeled-at, label error |
| `orders` | One row per checkout. Subtotal, markup, total, shipment count, status, paid-at |
| `payments` | Amount, status (`pending`, `verified`, `failed`), last 4, brand, processor ref, failure reason. No PAN, no CVC |

Label payload shall include tracking number, service, zone, billable pounds, from, to, ship date, source (`ups` or `waybill`), and when present the official image as base64 plus format `GIF` or `PNG`.

Package type codes sent to UPS: customer packaging `02`, letter `01`, pak `04`, express box `21`.

### 3.4 Non-functional requirements

| ID | Pri | Requirement |
|---|---|---|
| NFR-SEC-01 | Must | UPS client secret and access token shall not appear in browser responses, client bundles, or this specification |
| NFR-SEC-02 | Must | PAN and CVC shall not be written to the database or to logs |
| NFR-SEC-03 | Must | Every mutating server function except public tracking shall require the auth middleware |
| NFR-MNY-01 | Must | Persisted money and the charged amount shall be integer cents |
| NFR-REL-01 | Must | A failed UPS Ship after a verified payment shall leave the order paid and the shipment retryable. It shall not roll the charge back and it shall not mint a fake tracking number |
| NFR-USE-01 | Should | Rate comparison, sandbox-versus-production, and dimensional weight shall be understandable without reading this SRS |
| NFR-BRD-01 | Must | Customer-visible chrome shall say Parcelship USA and Parcelshipusa.com, not a retired brand name |

### 3.5 Requirement priority summary

Must-not-regress, in order:

1. No label before `verified`.
2. No PAN storage.
3. Session-scoped data.
4. Negotiated total wins over published when UPS sends it.
5. Connected UPS never gets a synthetic `1Z`.
6. Production is a spend switch.
7. First profile is the only operator.

---

## 4. Verification and acceptance

A build meets this SRS when every row below is true. The companion handover repeats these as a checklist.

| ID | Pass condition |
|---|---|
| AC-01 | Home shows the ELS wordmark and a sample rate whose billable pounds follow FR-RATE-02 |
| AC-02 | A second account is a customer and cannot open UPS setup, templates admin, or markup admin |
| AC-03 | Operator save-and-test on sandbox returns Shop services after Rating is enabled |
| AC-04 | The rate table shows Published, Contract, markup, and Waybill. When UPS sends a negotiated total, Waybill’s wholesale equals that total, not the list total |
| AC-05 | Decline PAN `4000000000000002` leaves every selected shipment `quoted` and without a tracking number |
| AC-06 | Success PAN charges once. Labels appear only after the payment is `verified` |
| AC-07 | With UPS connected, a Ship failure after payment stays paid, shows Retry, and does not invent a `1Z` |
| AC-08 | With UPS disconnected, a verified payment yields a `1Z` ELS label |
| AC-09 | Thermal PDF is 4×6 portrait. Letter PDF is landscape, with the label rotated onto the top half and a guide at 4.25 in |
| AC-10 | Template studio previews `brand` by default; Save changes screen and both PDFs |
| AC-11 | Changing a customer’s markup changes that customer’s next Waybill column and does not rewrite an already quoted row until it is re-rated |
| AC-12 | `/track` answers when signed out and does not present synthetic events as UPS scans |
| AC-13 | Browser network responses contain no client secret and no full PAN |

---

## 5. Deferred requirements

These are not acceptance criteria for the current baseline. They are the next requirements when the operator asks for them.

| ID | Future requirement |
|---|---|
| DEF-01 | Replace the stand-in processor with a live gateway and webhooks. PAN leaves the request path |
| DEF-02 | Operator enables production and checks one parcel against signed-in UPS.com |
| DEF-03 | Void a labeled shipment at UPS and refund the payment. Status `voided` |
| DEF-04 | UPS Tracking replaces the synthetic timeline |
| DEF-05 | Move `ups_client_secret` to a secret store. The settings row keeps a pointer, not the secret |
| DEF-06 | International services and non-US addresses |
| DEF-07 | Multi-piece: one family, many packages, one commercial invoice where required |
| DEF-08 | Real MaxiCode only if ELS artwork itself must be hub-scanned. Default remains stock |

---

## 6. Approval

| Role | Name | Date | Decision |
|---|---|---|---|
| Product owner (ELS) | | | |
| Receiving engineer | | | |
| Operator (UPS account) | | | |

Revision history:

| Version | Date | Notes |
|---|---|---|
| 1.0 | 4 November 2026 | Baseline SRS taken from the working Waybill desk |
