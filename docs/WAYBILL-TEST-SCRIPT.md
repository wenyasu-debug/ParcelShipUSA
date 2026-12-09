# Waybill test script

Run this after a build, before handing a sandbox or production desk to a customer. Sign in as an **operator** unless a step says customer. Record Pass or Fail and the tracking number when a label prints.

Automated checks for the rating, payment, and address rules:

```bash
npm run test:waybill
```

Expected: every test passes. A failure there means do not start the manual script.

## Data

| Item | Value |
|---|---|
| Sample ship-from | Shipping Desk, 410 Terry Ave N, Seattle WA 98109 |
| Sample ship-to | Ada Lovelace, 1 Infinite Loop, Cupertino CA 95014 |
| Default markup | 15% |
| Card that pays | 4242 4242 4242 4242, any future expiry, any 3-digit CVC |
| Card that declines | 4000 0000 0000 0002 |
| Light large box | 1 lb, 24 × 18 × 12 in |
| Simple Rate box | 12 × 12 × 12 in (XL). 13 × 12 × 12 in is not Simple Rate |

UPS sandbox may return list rates instead of the contract rate. That is a sandbox limit, not a failed test, as long as the comparison says so.

## Script

### 1. Sign in and desk

1. Open the app and sign in.
2. Land on **Desk**.

Pass: the shipping details table is visible. A customer does not see a markup percent. An operator may see their own markup and a link to **Pricing**.

### 2. Default markup is 15%

1. As operator, open **Pricing**.
2. Read **Default for new customers**.

Pass: the field shows **15** until someone saved a different default. The note says saving it does not change customers who already have a rate.

### 3. Assign a markup to one customer

1. On **Pricing**, find a customer row.
2. Set markup to **8** and click **Save**.
3. Sign in as that customer and quote the sample shipment (**Ship** → **Load sample** → **Get rates**).
4. Sign back in as operator and set the customer back to **15**.

Pass: the toast names the customer and **8%**. The customer's quote page shows one Waybill price and does not show "8%", "markup", contract, or published columns. The operator's quote page still shows those columns.

### 4. Sample rate and dimensional weight

1. On the home page, open **Sample a rate**.
2. Enter the light large box: 1 lb, 24 × 18 × 12.

Pass: the note says the box is priced on size. "This box" is higher than the scale-only column. The page does not say "15% markup".

### 5. Quote, cart, decline, then pay

1. **Ship** → **Load sample** → **Get rates**.
2. Select UPS Ground and **Add to cart**.
3. On **Cart**, pay with the decline card.

Pass: the charge fails, the shipment stays in the cart, and **Labels** does not show a tracking number.

4. Pay with 4242 4242 4242 4242.

Pass: payment verifies and the print page opens. Tracking exists only now.

### 6. Print preview

1. On the print page, choose **Thermal 4×6**.
2. Choose **Letter ½ sheet**.
3. If the order has more than one label, use **Previous** and **Next**.
4. Click **Print** for 4×6, cancel the dialog, then print letter, and cancel.

Pass: 4×6 preview is a tall label filling the page. Letter preview is landscape, with the label rotated on the top half and a dashed fold line. Downloads still offer a 4×6 PDF and a letter PDF.

### 7. Weekly billing

1. As operator, set one customer to **Weekly bill** on **Pricing**.
2. Sign in as that customer, quote the sample, and open **Cart**.
3. Release the labels. Do not enter a card.
4. Open **Statement**.

Pass: labels print immediately. The order shows as weekly, not paid by card. The charge is on the open statement, due the following Monday. A prepaid customer still cannot release without a card.

### 8. Incomplete store address

1. Open **Stores**, connect any channel, and import or load sample orders.
2. Find a row whose address is incomplete.

Pass: the gaps are listed on that row (name, street, city, state, or ZIP). **Ship** does not prefill until the ship-to is complete. A complete sample opens **Ship** with the consignee filled and the channel order id on the quote.

### 9. Customer cannot change markup or billing

1. As a customer, open **Account**.

Pass: billing is shown (pay before print, or weekly statement). There is no markup percent and no control that saves a rate.

## Stop

Stop and file the step number if a label appears before payment verifies, a customer can see or edit a markup percent, or a weekly customer is asked for a card before the label prints.
