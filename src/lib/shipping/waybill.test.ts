import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { channelOrderFromRecord } from "./channel-order.ts";
import {
  packageWeightBreakdown,
  pricedQuote,
  quoteRates,
  simpleRateCodeFor,
} from "./engine.ts";
import { chargeCard } from "./processor.ts";
import { orderReleasesLabels, type AddressInput, type PackageInput } from "./types.ts";
import { pacificMidnightIso, periodDueDate, periodStart } from "./billing-period.ts";
import { addressGaps } from "./validate.ts";

const from: AddressInput = {
  name: "Shipping Desk",
  company: "Parcelship USA",
  street1: "410 Terry Ave N",
  city: "Seattle",
  state: "WA",
  postalCode: "98109",
  country: "US",
  isResidential: false,
};

const to: AddressInput = {
  name: "Ada Lovelace",
  street1: "1 Infinite Loop",
  city: "Cupertino",
  state: "CA",
  postalCode: "95014",
  country: "US",
  isResidential: true,
};

const box: PackageInput = {
  weightLb: 2,
  lengthIn: 12,
  widthIn: 10,
  heightIn: 6,
  packageType: "customer_packaging",
};

describe("Parcelship USA rating", () => {
  it("defaults a missing markup to 15%", () => {
    const quote = pricedQuote({
      serviceCode: "ground",
      wholesaleCents: 1000,
      fuelCents: 100,
      surchargeCents: 50,
      zone: 4,
      billableLb: 2,
      markupPercent: Number.NaN,
    });
    assert.equal(quote.markupPercent, 15);
    assert.equal(quote.markupCents, 173);
    assert.equal(quote.totalCents, 1323);
  });

  it("gives each customer their own markup on the same box", () => {
    const standard = quoteRates(from, to, box, 15);
    const contract = quoteRates(from, to, box, 8);
    const ground15 = standard.find((q) => q.serviceCode === "ground");
    const ground8 = contract.find((q) => q.serviceCode === "ground");
    assert.ok(ground15 && ground8);
    assert.equal(ground15.markupPercent, 15);
    assert.equal(ground8.markupPercent, 8);
    assert.ok(ground15.totalCents > ground8.totalCents);
    assert.equal(ground15.wholesaleCents, ground8.wholesaleCents);
    assert.ok(ground15.totalCents > ground15.wholesaleCents);
  });

  it("bills dimensional weight when the box is larger than the scale weight", () => {
    const light = packageWeightBreakdown({
      weightLb: 1,
      lengthIn: 24,
      widthIn: 18,
      heightIn: 12,
      packageType: "customer_packaging",
    });
    assert.equal(light.dimWins, true);
    assert.ok(light.billableLb > light.scaleLb);
    assert.equal(light.divisor, 139);
  });

  it("does not let size raise the rate when scale weight is higher", () => {
    const heavy = packageWeightBreakdown({
      weightLb: 20,
      lengthIn: 8,
      widthIn: 6,
      heightIn: 4,
      packageType: "customer_packaging",
    });
    assert.equal(heavy.dimWins, false);
  });

  it("assigns Simple Rate by cube and stops above 1,728 cu in", () => {
    assert.equal(simpleRateCodeFor({ ...box, lengthIn: 4, widthIn: 4, heightIn: 4 }), "XS");
    assert.equal(simpleRateCodeFor({ ...box, lengthIn: 12, widthIn: 12, heightIn: 12 }), "XL");
    assert.equal(simpleRateCodeFor({ ...box, lengthIn: 13, widthIn: 12, heightIn: 12 }), null);
  });
});

describe("Parcelship USA payment and labels", () => {
  const card = {
    expMonth: 12,
    expYear: 2030,
    cvc: "123",
    amountCents: 3520,
    postalCode: "98109",
  };

  it("verifies the sample card and declines the sample decline", () => {
    const ok = chargeCard({ ...card, pan: "4242424242424242" });
    const declined = chargeCard({ ...card, pan: "4000000000000002" });
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.status, "verified");
    assert.equal(declined.ok, false);
    if (!declined.ok) assert.match(declined.reason, /declined/i);
  });

  it("releases a label only after paid or weekly release", () => {
    assert.equal(orderReleasesLabels("pending_payment"), false);
    assert.equal(orderReleasesLabels("failed"), false);
    assert.equal(orderReleasesLabels("voided"), false);
    assert.equal(orderReleasesLabels("paid"), true);
    assert.equal(orderReleasesLabels("on_account"), true);
  });

  it("puts a label on the California statement that is open that day", () => {
    const tuesday = new Date("2026-12-15T14:17:00-08:00");
    assert.equal(periodStart("weekly", tuesday), "2026-12-14");
    assert.equal(periodDueDate("weekly", "2026-12-14"), "2026-12-21");
    assert.equal(periodStart("biweekly", tuesday), "2026-12-14");
    assert.equal(periodDueDate("biweekly", "2026-12-14"), "2026-12-28");
    assert.equal(periodStart("monthly", tuesday), "2026-12-01");
    assert.equal(periodDueDate("monthly", "2026-12-01"), "2027-01-01");

    const sundayEvening = new Date("2026-12-20T16:00:00-08:00");
    assert.equal(periodStart("weekly", sundayEvening), "2026-12-14");
    const mondayMorning = new Date("2026-12-21T00:30:00-08:00");
    assert.equal(periodStart("weekly", mondayMorning), "2026-12-21");

    const due = new Date(pacificMidnightIso("2026-12-21"));
    assert.equal(due.toISOString(), "2026-12-21T08:00:00.000Z");
    const spring = new Date(pacificMidnightIso("2026-03-09"));
    assert.equal(spring.toISOString(), "2026-03-09T07:00:00.000Z");
  });
});

describe("Parcelship USA addresses and stores", () => {
  it("lists every missing ship-to field", () => {
    assert.deepEqual(
      addressGaps({
        name: "",
        street1: "1 Main",
        city: "",
        state: "California",
        postalCode: "950",
        country: "US",
      }),
      ["name", "city", "state", "ZIP"],
    );
  });

  it("rejects a store order until the ship-to is complete", () => {
    assert.throws(
      () =>
        channelOrderFromRecord({
          externalId: "AMZ-1",
          buyerName: "Mina Chen",
          ship_city: "Seattle",
          ship_state: "WA",
        }),
      /incomplete/,
    );
    const order = channelOrderFromRecord({
      external_id: "AMZ-104821",
      buyer_name: "Mina Chen",
      ship_street1: "410 Terry Ave N",
      ship_city: "Seattle",
      ship_state: "wa",
      zip: "98109",
      weight_lb: 1.2,
    });
    assert.equal(order.externalId, "AMZ-104821");
    assert.equal(order.ship.state, "WA");
    assert.equal(order.ship.postalCode, "98109");
    assert.equal(order.weightLb, 1.2);
  });
});
